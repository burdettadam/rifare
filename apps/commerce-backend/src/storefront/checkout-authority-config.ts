import { open } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { configure } from "safe-stable-stringify";
import type { MedusaRequest } from "@medusajs/framework/http";
import { cartContextConfig } from "../config/local-commerce";
import { operationJournalModule } from "../modules/operation-journal";
import { authorityAdapters } from "../modules/operation-journal/authority-assets";
import { parseNativeAuthorityDescriptor } from "../modules/operation-journal/authority-start";
import type { ManagedProofSigner } from "../modules/operation-journal/continuation-session";
import type OperationJournalService from "../modules/operation-journal/service";

type Context = Parameters<OperationJournalService["admit"]>[1];
type Selection = {
  actor: Readonly<Context["actor"]>;
  channel: string;
  commandId: string;
} & ({ cartId: string } | { correlation: string });
export type AuthorityBinding = { transport: unknown; verifier: unknown; receiptVerifier?: unknown };
export type ShopCheckoutAuthorityResolver = (selection: Readonly<Selection>) =>
  Promise<(AuthorityBinding & { descriptor?: Uint8Array }) | undefined>;

export const shopCheckoutAuthority = "rifareShopCheckoutAuthority";
const stringify = configure({ strict: true, deterministic: true, bigint: false });
const encode = (value: unknown) => Buffer.from(stringify(value)!);
const invalid = () => new Error("RIFARE_SHOP_AUTHORITY_CONFIGURATION_INVALID");
const maximumBytes = 100_000;
type Scope = MedusaRequest["scope"];

function object(value: unknown, required: string[], optional: string[] = []) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      !required.every(key => Object.hasOwn(value, key)) ||
      Object.keys(value).some(key => !required.includes(key) && !optional.includes(key))) throw invalid();
  return value as Record<string, unknown>;
}

async function readBinding(path: string) {
  if (!isAbsolute(path)) throw invalid();
  const file = await open(path, "r");
  const bytes = Buffer.alloc(maximumBytes + 1);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || !stat.size || stat.size > maximumBytes) throw invalid();
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    const { request_json } = await authorityAdapters();
    return request_json.strictReceiptJson(bytes.subarray(0, length), maximumBytes);
  } finally {
    bytes.fill(0);
    await file.close();
  }
}

export async function createMountedShopAuthorityResolver(path: string, journal: OperationJournalService): Promise<ShopCheckoutAuthorityResolver> {
  const config = object(await readBinding(path), ["merchant_namespace", "store_id", "transport", "request_trust", "customers"], ["receipt_trust"]);
  const merchant = cartContextConfig(process.env);
  if (!merchant || config.merchant_namespace !== merchant.merchant_namespace || config.store_id !== merchant.store_id ||
      !Array.isArray(config.customers) || !config.customers.length) throw invalid();
  const verifier = await journal.createAuthorityRequestVerifier(encode(config.request_trust));
  let transport: Awaited<ReturnType<OperationJournalService["createAuthorityTransport"]>>;
  let receiptVerifier: Awaited<ReturnType<OperationJournalService["createAuthorityReceiptVerifier"]>> | undefined;
  try {
    const { origin, correlation } = verifier.transportBinding();
    transport = await journal.createAuthorityTransport(config.transport);
    if (!transport.boundToOrigin(origin) || !transport.boundTo(correlation)) throw invalid();
    const correlationJson = stringify(correlation);
    if (config.receipt_trust !== undefined) {
      receiptVerifier = await journal.createAuthorityReceiptVerifier(encode(config.receipt_trust));
      const { actor, organization_id, provider_ref } = config.receipt_trust as Record<string, unknown>;
      if (stringify({ actor, organization_id, provider_ref }) !== correlationJson) throw invalid();
    }
    const grants = new Map<string, Buffer>();
    for (const entry of config.customers) {
      const { customer_id, auth_identity_id, channel_id, grant } = object(entry, ["customer_id", "auth_identity_id", "channel_id", "grant"]);
      if (typeof customer_id !== "string" || !/^cus_[A-Za-z0-9]{1,100}$/.test(customer_id) ||
          typeof auth_identity_id !== "string" || !/^authid_[A-Za-z0-9]{1,100}$/.test(auth_identity_id) ||
          typeof channel_id !== "string" || !/^sc_[A-Za-z0-9]{1,100}$/.test(channel_id)) throw invalid();
      const key = stringify([customer_id, auth_identity_id, channel_id])!;
      if (grants.has(key)) throw invalid();
      const descriptor = encode({ correlation, grant });
      parseNativeAuthorityDescriptor(descriptor);
      grants.set(key, descriptor);
    }
    return async selection => {
      const { actor, channel } = selection;
      const descriptor = grants.get(stringify([actor.actor_id, actor.auth_identity_id, channel])!);
      if (actor.actor_type !== "customer" || !descriptor) return;
      if ("correlation" in selection) {
        if (selection.correlation !== correlationJson) return;
        return { transport, verifier, receiptVerifier };
      }
      return { transport, verifier, receiptVerifier, descriptor: Buffer.from(descriptor) };
    };
  } catch {
    transport?.close();
    verifier.close();
    receiptVerifier?.close();
    throw invalid();
  }
}

let mounted: { path: string; resolver: Promise<ShopCheckoutAuthorityResolver | undefined> } | undefined;

/** The configured binding is process-owned. Rotate mounted inputs by restarting
 * the runtime so in-flight work never mixes credential generations. */
export async function shopAuthorityResolver(scope: Scope): Promise<ShopCheckoutAuthorityResolver | undefined> {
  const registered = scope.resolve<ShopCheckoutAuthorityResolver | undefined>(shopCheckoutAuthority, { allowUnregistered: true });
  if (typeof registered === "function") return registered;
  const path = process.env.RIFARE_SHOP_AUTHORITY_FILE;
  if (!path) return;
  if (!mounted) {
    const journal = scope.resolve<OperationJournalService>(operationJournalModule);
    mounted = { path, resolver: createMountedShopAuthorityResolver(path, journal).catch(() => {
      process.emitWarning("RIFARE_SHOP_AUTHORITY_CONFIGURATION_INVALID");
      return undefined;
    }) };
  }
  if (mounted.path === path) return mounted.resolver;
}

async function selectRetainedShopAuthority(scope: Scope, commandId: string, context: Context, managedRun: boolean) {
  const actor = Object.freeze({ ...context.actor });
  const salesChannelIds = [...context.salesChannelIds];
  const captured: Context = { actor, salesChannelIds };
  const journal = scope.resolve<OperationJournalService>(operationJournalModule);
  const { authority_start, request_retained, proof_retained, proof_observed, finalization_retained } =
    await journal.prepareRecovery(commandId, captured);
  if (salesChannelIds.length !== 1 || !authority_start?.correlation || !request_retained ||
      (managedRun && (finalization_retained || (proof_retained && !proof_observed)))) throw invalid();
  const resolve = await shopAuthorityResolver(scope);
  if (!resolve) throw invalid();
  const binding = await resolve(Object.freeze({ actor, commandId, channel: salesChannelIds[0],
    correlation: authority_start.correlation }));
  if (!binding) throw invalid();
  return { journal, captured, binding, proof_observed };
}

async function openShopContinuation(scope: Scope, commandId: string, context: Context, managedRun: boolean) {
  const { journal, captured, binding, proof_observed } = await selectRetainedShopAuthority(scope, commandId, context, managedRun);
  if (!binding.receiptVerifier) throw invalid();
  const session = await journal.openRetainedContinuation(commandId, captured, binding.transport, binding.verifier, binding.receiptVerifier);
  return { session, proof_observed };
}

/** For a server-owned proof consumer with verified native customer context. */
export async function openShopCheckoutContinuation(scope: Scope, commandId: string, context: Context) {
  return (await openShopContinuation(scope, commandId, context, false)).session;
}

/** The credential owner supplies the exact proof for a claimed, unobserved submission. */
export async function recoverShopCheckoutProof(scope: Scope, commandId: string, context: Context, input: Uint8Array) {
  if (!(input instanceof Uint8Array) || !input.byteLength || input.byteLength > 262144) throw invalid();
  const proof = Buffer.from(input);
  try {
    const { journal, captured, binding, proof_observed } = await selectRetainedShopAuthority(scope, commandId, context, false);
    if (proof_observed) throw invalid();
    const recovery = await journal.openContinuationRecovery(commandId, captured, binding.transport, binding.verifier, binding.receiptVerifier);
    try { return await recovery.recoverProof(proof); }
    finally { recovery.close(); }
  } finally { proof.fill(0); }
}

/** The server's credential owner initiates this evidence-only continuation. */
export async function runShopCheckoutApproval(scope: Scope, commandId: string, context: Context, sign: ManagedProofSigner) {
  if (typeof sign !== "function") throw invalid();
  const { session, proof_observed } = await openShopContinuation(scope, commandId, context, true);
  try {
    if (!proof_observed) {
      const challenge = await session.recover();
      const proof = await session.prepareManagedProof(sign);
      await session.submitProof(proof, challenge);
    }
    const final = await session.finalize(await session.prepareFinalization());
    if (final.decision === "PERMIT") {
      await session.recoverReceipt();
      return { command_id: commandId, state: "approval_recorded" as const };
    }
    return { command_id: commandId, state: "approval_declined" as const };
  } finally {
    session.close();
  }
}
