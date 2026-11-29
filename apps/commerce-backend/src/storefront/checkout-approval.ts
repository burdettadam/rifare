import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { cartId, unavailable } from "../cart-context/policy";
import { operationJournalModule } from "../modules/operation-journal";
import { authorityAdapters } from "../modules/operation-journal/authority-assets";
import { NativeReceiptVerifier } from "../modules/operation-journal/receipt-verifier";
import { PinnedRequestVerifier } from "../modules/operation-journal/request-verifier";
import type OperationJournalService from "../modules/operation-journal/service";
import { accountCartScope, cartFailure, requireShopOrigin } from "./account-cart";
import { prepareShopCheckout, previewExpectation } from "./checkout-preview";
import { shopAuthorityResolver, type AuthorityBinding } from "./checkout-authority-config";
export { shopCheckoutAuthority, type ShopCheckoutAuthorityResolver } from "./checkout-authority-config";

type Context = Parameters<OperationJournalService["admit"]>[1];
const originalId = /^(?!00000000-0000-0000-0000-000000000000$)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const authorityUnavailable = () => new MedusaError(MedusaError.Types.NOT_ALLOWED, "Checkout approval unavailable");

async function requireBoundAuthority({ transport, verifier }: AuthorityBinding) {
  const { wire } = await authorityAdapters();
  if (!(transport instanceof wire.PublicDelegatedUseClient) || !(verifier instanceof PinnedRequestVerifier)) throw authorityUnavailable();
  const { origin, correlation } = PinnedRequestVerifier.prototype.transportBinding.call(verifier);
  const owner = wire.PublicDelegatedUseClient.prototype;
  if (!owner.boundToOrigin.call(transport, origin) || !owner.boundTo.call(transport, correlation)) throw authorityUnavailable();
  return origin;
}

function approvalBody(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  requireShopOrigin(req);
  const data = req.body as Record<string, unknown> | undefined;
  if (Object.keys(req.query ?? {}).length || !data || typeof data !== "object" || Array.isArray(data)) throw unavailable();
  return data;
}

async function approvalContext(req: AuthenticatedMedusaRequest) {
  const scope = await accountCartScope(req);
  const { actor_type, actor_id, auth_identity_id } = req.auth_context;
  const actor = Object.freeze({ actor_type, actor_id, auth_identity_id });
  const context: Context = { actor, salesChannelIds: [scope.channel] };
  const resolve = await shopAuthorityResolver(req.scope);
  if (!resolve) throw authorityUnavailable();
  const journal = req.scope.resolve<OperationJournalService>(operationJournalModule);
  return { scope, context, resolve, journal };
}

export async function startCheckoutApproval(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  try {
    const data = approvalBody(req, res);
    const cart = cartId(data.cart_id);
    const expected = previewExpectation(data);
    if (!expected) throw unavailable();
    const { scope, context, resolve, journal } = await approvalContext(req);
    const { original } = await prepareShopCheckout(req, cart, scope, expected);
    const commandId = original.command.command_id;
    const binding = await resolve(Object.freeze({ actor: context.actor, channel: scope.channel, commandId, cartId: cart }));
    if (!(binding?.descriptor instanceof Uint8Array) || binding.descriptor.byteLength > 4096) throw authorityUnavailable();
    const descriptor = Buffer.from(binding.descriptor);
    const { transport, verifier } = binding;
    await requireBoundAuthority({ transport, verifier });
    if (Date.now() >= expected.expires_at) throw new MedusaError(MedusaError.Types.CONFLICT, "Checkout preview expired");
    const session = await journal.openVerifiedAuthoritySession(
      Buffer.from(original.commandBytes), descriptor, context, transport, verifier, expected.expires_at,
    );
    try {
      if (session.recovery_only) {
        res.status(202).json({ state: "recovery_required", command_id: commandId });
        return;
      }
      const handle = await session.verifyRequest(await session.start());
      await session.describeVerifiedRequest(handle);
      res.status(202).json({ state: "awaiting_approval", command_id: commandId });
    } catch {
      res.status(202).json({ state: "recovery_required", command_id: commandId });
    } finally {
      session.close();
    }
  } catch (error) {
    cartFailure(res, error);
  }
}

export async function recoverCheckoutApproval(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  try {
    const data = approvalBody(req, res);
    const commandId = data.command_id;
    if (Object.keys(data).length !== 1 || typeof commandId !== "string" || !originalId.test(commandId)) throw unavailable();
    const { scope, context, resolve, journal } = await approvalContext(req);
    const execution = await journal.readCheckoutExecutionStatus(commandId, context);
    if (execution) {
      res.status(202).json({ state: execution, command_id: commandId });
      return;
    }
    const { authority_start, request_retained, finalization_claimed } = await journal.prepareRecovery(commandId, context);
    if (!authority_start?.correlation) throw authorityUnavailable();
    const binding = await resolve(Object.freeze({ actor: context.actor, channel: scope.channel, commandId,
      correlation: authority_start.correlation }));
    if (!binding) throw authorityUnavailable();
    const { transport, verifier, receiptVerifier } = binding;
    const origin = await requireBoundAuthority({ transport, verifier });
    const session = await journal.openVerifiedAuthorityRecovery(commandId, context, transport, verifier);
    const openRecovery = () => journal.openContinuationRecovery(commandId, context, transport, verifier, receiptVerifier);
    let recovery: Awaited<ReturnType<typeof openRecovery>> | undefined;
    try {
      let final = await journal.readCheckoutApprovalDecision(commandId, context, origin);
      if (final || finalization_claimed) {
        if (!final) {
          recovery = await openRecovery();
          await recovery.recoverFinalization();
          final = await journal.readCheckoutApprovalDecision(commandId, context, origin);
          if (!final) throw authorityUnavailable();
        }
        let state = "approval_declined";
        if (final.decision === "PERMIT") {
          state = "approval_verification_pending";
          if (final.receipt_retained && receiptVerifier !== undefined) {
            await journal.recoverVerifiedAuthorityReceipt(commandId, context, receiptVerifier);
            state = "approval_recorded";
          } else if (receiptVerifier instanceof NativeReceiptVerifier) {
            recovery ??= await openRecovery();
            await recovery.recoverReceipt();
            state = "approval_recorded";
          }
        }
        res.status(202).json({ state, command_id: commandId });
        return;
      }
      const handle = request_retained
        ? await session.recoverVerifiedRequest()
        : await session.verifyRequest(await session.recover());
      await session.describeVerifiedRequest(handle);
      res.status(202).json({ state: "awaiting_approval", command_id: commandId });
    } finally {
      recovery?.close();
      session.close();
    }
  } catch (error) {
    cartFailure(res, error);
  }
}
