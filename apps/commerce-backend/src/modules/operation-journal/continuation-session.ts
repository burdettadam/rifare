import { createHash } from "node:crypto";
import OperationJournalService from "./service";
import { openVerifiedAuthorityRecovery, openVerifiedAuthoritySession } from "./request-session";
import { authorityAdapters } from "./authority-assets";
import { PreparedProofAssociation } from "./proof-association";
import { PinnedRequestVerifier } from "./request-verifier";
import { NativeReceiptVerifier } from "./receipt-verifier";

type Context = Parameters<OperationJournalService["admit"]>[1];
/** A signer transfers ownership of its returned proof buffer. */
export type ManagedProofSigner = (request: Readonly<{
  commandId: string;
  requestDigest: string;
  expiresAt: number;
  compactRequest: Uint8Array;
}>, signal: AbortSignal) => Promise<Uint8Array>;
const unavailable = (): never => { throw new Error("NATIVE_CONTINUATION_UNAVAILABLE"); };

/** Internal server composition. Credential custody supplies exact proof bytes;
 * neither a public route nor a presentation signer is created here. */
export async function openNativeContinuationSession(journal: OperationJournalService, input: Uint8Array,
  descriptor: Uint8Array, context: Context, transport: unknown, requestVerifier: unknown, receiptVerifier: unknown) {
  const captured = { actor: { ...context.actor }, salesChannelIds: [...context.salesChannelIds] };
  const native = await openVerifiedAuthoritySession(journal, input, descriptor, captured, transport, requestVerifier);
  return Object.freeze({ ...await bindContinuation(journal, captured, native, transport, requestVerifier, receiptVerifier), start: native.start });
}

/** A server-owned proof consumer can join an already verified original.
 * First proof/finalization still have their own native one-use admissions. */
export async function openNativeRetainedContinuation(journal: OperationJournalService, commandId: string,
  context: Context, transport: unknown, requestVerifier: unknown, receiptVerifier: unknown) {
  const captured = { actor: { ...context.actor }, salesChannelIds: [...context.salesChannelIds] };
  const { wire } = await authorityAdapters();
  if (!(requestVerifier instanceof PinnedRequestVerifier) || !(receiptVerifier instanceof NativeReceiptVerifier) ||
      !(transport instanceof wire.PublicDelegatedUseClient) || !wire.PublicDelegatedUseClient.prototype.boundToOrigin.call(transport,
        PinnedRequestVerifier.prototype.transportBinding.call(requestVerifier).origin)) unavailable();
  const native = await openVerifiedAuthorityRecovery(journal, commandId, captured, transport, requestVerifier);
  try {
    await native.recoverVerifiedRequest();
    return Object.freeze(await bindContinuation(journal, captured, native, transport, requestVerifier, receiptVerifier));
  } catch (error) {
    native.close();
    throw error;
  }
}

/** Reopen retained results without any first-dispatch actions. */
export async function openNativeContinuationRecovery(journal: OperationJournalService, commandId: string,
  context: Context, transport: unknown, requestVerifier: unknown, receiptVerifier: unknown) {
  const captured = { actor: { ...context.actor }, salesChannelIds: [...context.salesChannelIds] };
  const native = await openVerifiedAuthorityRecovery(journal, commandId, captured, transport, requestVerifier);
  const { operation, recover, verifyRequest, recoverVerifiedRequest, describeVerifiedRequest,
    recoverProof, recoverFinalization, recoverReceipt, close } =
      await bindContinuation(journal, captured, native, transport, requestVerifier, receiptVerifier);
  return Object.freeze({ operation, recovery_only: true as const, recover, verifyRequest, recoverVerifiedRequest,
    describeVerifiedRequest, recoverProof, recoverFinalization, recoverReceipt, close });
}

async function bindContinuation(journal: OperationJournalService, captured: Context,
  native: Omit<Awaited<ReturnType<typeof openVerifiedAuthorityRecovery>>, "recovery_only">,
  transport: unknown, requestVerifier: unknown, receiptVerifier: unknown) {
  const commandId = native.operation.original_command_uuid;
  const owner = OperationJournalService.prototype, { wire, codec } = await authorityAdapters();
  const previous = await owner.prepareRecovery.call(journal, commandId, captured);
  if (!previous.authority_start || !(transport instanceof wire.PublicDelegatedUseClient)) unavailable();
  const start = codec.encodeDelegatedCommand(Buffer.from(previous.authority_start!.command_bytes));
  const prototype = wire.PublicDelegatedUseClient.prototype;
  const matchesOrigin = prototype.boundToOrigin.bind(transport);
  const sendProof = prototype.submitProofAfterAdmission.bind(transport);
  const sendFinal = prototype.finalizeAfterAdmission.bind(transport);
  const readFinal = prototype.recoverFinalAfterAdmission.bind(transport);
  const readReceipt = prototype.recoverReceiptAfterAdmission.bind(transport);
  const proofs = new WeakMap<object, { prepared: PreparedProofAssociation; ticket: string | null }>();
  const forms = new Set<PreparedProofAssociation>();
  const finals = new WeakMap<object, { bytes: string; digest: string; ticket: string | null }>();
  let closed = false, signing = false;
  let signerRequest: Buffer | undefined;
  const cancellation = new AbortController();
  const guard = () => { if (closed) unavailable(); };
  const close = () => {
    if (closed) return;
    closed = true; signerRequest?.fill(0); cancellation.abort(); native.close();
    for (const form of forms) PreparedProofAssociation.prototype.close.call(form); forms.clear();
  };
  const checkOrigin = async () => {
    guard(); if (!matchesOrigin(await owner.authorityProofOrigin.call(journal, commandId, captured))) unavailable(); guard();
  };
  const checkFinal = async () => { await checkOrigin(); const result = await owner.prepareAuthorityFinalRecovery.call(journal, commandId, captured); guard(); return result; };
  const submit = async (prepared: PreparedProofAssociation, challenge: unknown, admission: () => Promise<void>) => {
    const summary = PreparedProofAssociation.prototype.describe.call(prepared), form = PreparedProofAssociation.prototype.formBytes.call(prepared);
    try {
      const result = await sendProof(start.request, challenge, summary.query_id, form, admission, guard, cancellation.signal);
      guard();
      const ack = Buffer.from(JSON.stringify({ submission_id: result.submission_id, challenge_id: result.challenge_id,
        proof_digest: result.proof_digest, received_at: result.received_at, recovered: result.recovered }));
      const observed = await owner.observeAuthorityProof.call(journal, commandId, ack, summary.proof_digest, captured, cancellation.signal);
      await owner.checkAuthorityProofRecovery.call(journal, commandId, summary.proof_digest, captured); guard();
      return Object.freeze({ ...observed, execution_authorized: false, presentation_verified: false });
    } finally { form.fill(0); PreparedProofAssociation.prototype.close.call(prepared); forms.delete(prepared); }
  };
  const prepareProof = async (input: Uint8Array) => {
    guard();
    if (!(input instanceof Uint8Array) || !input.byteLength || input.byteLength > 262144) unavailable();
    const proof = Buffer.from(input);
    try {
      await checkOrigin();
      const result = await owner.prepareAuthorityProof.call(journal, commandId, proof, captured, requestVerifier, cancellation.signal);
      if (!result.send_ticket || closed) { result.prepared.close(); unavailable(); }
      const handle = Object.freeze(Object.create(null)); forms.add(result.prepared);
      proofs.set(handle, { prepared: result.prepared, ticket: result.send_ticket }); return handle;
    } finally { proof.fill(0); }
  };
  return {
    operation: native.operation, recover: native.recover,
    verifyRequest: native.verifyRequest, recoverVerifiedRequest: native.recoverVerifiedRequest,
    describeVerifiedRequest: native.describeVerifiedRequest,
    prepareProof,
    async prepareManagedProof(sign: ManagedProofSigner) {
      guard();
      if (signing || typeof sign !== "function" || !(requestVerifier instanceof PinnedRequestVerifier)) unavailable();
      signing = true;
      try {
        await checkOrigin();
        const { proof_retained } = await owner.prepareRecovery.call(journal, commandId, captured);
        if (proof_retained) unavailable();
        const retained = await owner.recoverVerifiedAuthorityRequest.call(journal, commandId, captured, requestVerifier);
        guard();
        const selected = PinnedRequestVerifier.prototype.describe.call(requestVerifier, retained.verification);
        const compactRequest = Buffer.from(selected.compact_jws);
        signerRequest = compactRequest;
        try {
          const expiresAt = retained.request_expires_at.getTime();
          const remaining = expiresAt - Date.now();
          if (remaining <= 0) { close(); unavailable(); }
          const request = { commandId, requestDigest: retained.request_digest, expiresAt, compactRequest };
          Object.defineProperty(request, "compactRequest", { enumerable: false });
          const clearProof = (input: Uint8Array) => {
            if (input instanceof Uint8Array) Uint8Array.prototype.fill.call(input, 0);
          };
          let abort!: () => void;
          const stopped = new Promise<never>((_resolve, reject) => {
            abort = () => { if (cancellation.signal.aborted) reject(new Error("NATIVE_CONTINUATION_UNAVAILABLE")); };
          });
          cancellation.signal.addEventListener("abort", abort);
          const deadline = setTimeout(close, remaining);
          const signed = Promise.resolve().then(() => {
            guard();
            return sign(Object.freeze(request), cancellation.signal);
          }).then(input => {
            if (closed || Date.now() >= expiresAt) {
              clearProof(input);
              close();
              unavailable();
            }
            return input;
          });
          let input: Uint8Array;
          try {
            input = await Promise.race([signed, stopped]);
          } catch { return unavailable(); }
          finally {
            clearTimeout(deadline);
            cancellation.signal.removeEventListener("abort", abort);
          }
          try { return await prepareProof(input); }
          finally { clearProof(input); }
        } finally {
          compactRequest.fill(0);
          signerRequest = undefined;
        }
      } finally { signing = false; }
    },
    async submitProof(handle: unknown, challenge: unknown) {
      guard(); const retained = handle && typeof handle === "object" ? proofs.get(handle) : undefined;
      if (!retained || !retained.ticket) unavailable();
      const ticket = retained!.ticket!; retained!.ticket = null;
      const summary = PreparedProofAssociation.prototype.describe.call(retained!.prepared);
      return submit(retained!.prepared, challenge, async () => {
        await checkOrigin(); await owner.claimAuthorityProofDispatch.call(journal, commandId, ticket, summary.proof_digest,
          captured, requestVerifier, cancellation.signal); guard();
      });
    },
    async recoverProof(input: Uint8Array, challenge?: unknown) {
      guard();
      if (!(input instanceof Uint8Array) || !input.byteLength || input.byteLength > 262144) unavailable();
      const proof = Buffer.from(input), digest = "sha256:" + createHash("sha256").update(proof).digest("hex");
      try {
        await checkOrigin();
        await owner.checkAuthorityProofRecovery.call(journal, commandId, digest, captured); guard();
        const bound = challenge === undefined ? await native.recover() : challenge;
        guard();
        const result = await owner.prepareAuthorityProof.call(journal, commandId, proof, captured, undefined, cancellation.signal);
        if (!result.recovery_only || closed) { result.prepared.close(); unavailable(); }
        forms.add(result.prepared);
        return submit(result.prepared, bound, async () => {
          await checkOrigin(); await owner.checkAuthorityProofRecovery.call(journal, commandId, digest, captured); guard();
        });
      } finally { proof.fill(0); }
    },
    async prepareFinalization() {
      await checkOrigin(); const result = await owner.prepareAuthorityFinalization.call(journal, commandId, captured); guard();
      if (!result.send_ticket) unavailable();
      const handle = Object.freeze(Object.create(null));
      finals.set(handle, { bytes: result.command_bytes, digest: result.command_digest, ticket: result.send_ticket }); return handle;
    },
    async finalize(handle: unknown) {
      await checkOrigin(); const retained = handle && typeof handle === "object" ? finals.get(handle) : undefined;
      if (!retained || !retained.ticket) unavailable();
      const ticket = retained!.ticket!; retained!.ticket = null;
      const original = codec.encodeDelegatedCommand(Buffer.from(retained!.bytes));
      const result = await sendFinal(original.request, async () => {
        await checkOrigin(); await owner.claimAuthorityFinalization.call(journal, commandId, ticket, captured, cancellation.signal); guard();
      }, guard, cancellation.signal);
      const observed = await owner.observeAuthorityFinalization.call(journal, commandId, Buffer.from(JSON.stringify(result.response)), false, captured, cancellation.signal);
      await checkFinal(); return observed;
    },
    async recoverFinalization() {
      const current = await checkFinal(), original = codec.encodeDelegatedCommand(Buffer.from(current.command_bytes));
      const result = await readFinal(original.request, codec.createDelegatedRecovery(original.request).request,
        async () => { await checkFinal(); }, guard, cancellation.signal);
      const observed = await owner.observeAuthorityFinalization.call(journal, commandId, Buffer.from(JSON.stringify(result.response)), true, captured, cancellation.signal);
      await checkFinal(); return observed;
    },
    async recoverReceipt() {
      const current = await checkFinal(); if (!current.first_response) unavailable();
      const original = codec.encodeDelegatedCommand(Buffer.from(current.command_bytes));
      const result = await readReceipt(original.request, codec.createDelegatedRecovery(original.request).request,
        async () => { await checkFinal(); }, guard, cancellation.signal);
      guard();
      await owner.observeAuthorityFinalization.call(journal, commandId, Buffer.from(JSON.stringify(result.original_response)), true, captured, cancellation.signal);
      const verified = await owner.verifyAuthorityReceipt.call(journal, commandId, Buffer.from(result.compact_jws), captured, receiptVerifier, cancellation.signal);
      await checkFinal(); guard();
      return Object.freeze({ receipt_digest: verified.receipt_digest, first_observed_at: verified.first_observed_at,
        receipt_expires_at: verified.receipt_expires_at, execution_authorized: false, live_status_verified: false });
    },
    close,
  };
}
