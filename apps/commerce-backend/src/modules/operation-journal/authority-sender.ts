import { MedusaError } from "@medusajs/framework/utils";
import { types } from "node:util";
import OperationJournalService from "./service";
import { authorityAdapters } from "./authority-assets";
export { authorityAdapters } from "./authority-assets";

type Context = Parameters<OperationJournalService["admit"]>[1];
type RetainedStart = { command_bytes: string; command_digest: string; correlation: string };
type Selection = { original: Buffer; descriptor: Buffer; startBefore?: number } | { commandId: string };
const unavailable = () => new MedusaError(MedusaError.Types.NOT_ALLOWED, "Authority sender is unavailable");

export async function openNativeAuthoritySession(
  journal: OperationJournalService, input: Uint8Array, descriptor: Uint8Array,
  context: Context, transport: unknown, startBefore?: number,
) {
  if (!(input instanceof Uint8Array) || !(descriptor instanceof Uint8Array) ||
      input.byteLength > 1024 || descriptor.byteLength > 4096) throw unavailable();
  if (startBefore !== undefined && !Number.isSafeInteger(startBefore)) throw unavailable();
  return openSender(journal, { original: Buffer.from(input), descriptor: Buffer.from(descriptor), startBefore }, context, transport);
}

/** Restarts from the retained original, independently of the shopper's checkout preview. */
export async function openNativeAuthorityRecovery(
  journal: OperationJournalService, commandId: string, context: Context, transport: unknown,
) {
  const { operation, recover, requestArtifact, close } = await openSender(journal, { commandId }, context, transport);
  return Object.freeze({ operation, recovery_only: true as const, recover, requestArtifact, close });
}

async function openSender(journal: OperationJournalService, selection: Selection, context: Context, transport: unknown) {
  if (!(journal instanceof OperationJournalService)) throw unavailable();
  const capturedContext = { actor: { ...context.actor }, salesChannelIds: [...context.salesChannelIds] };
  const { wire, codec } = await authorityAdapters();
  if (!(transport instanceof wire.PublicDelegatedUseClient)) throw unavailable();
  const prototype = wire.PublicDelegatedUseClient.prototype;
  const boundTo = prototype.boundTo.bind(transport);
  const send = prototype.startAfterAdmission.bind(transport);
  const recover = prototype.recoverAfterAdmission.bind(transport);
  const fetchRequest = prototype.fetchRequestAfterAdmission.bind(transport);
  const owner = OperationJournalService.prototype;
  const admit = owner.admitForAuthority.bind(journal);
  const claim = owner.claimAuthorityDispatch.bind(journal);
  const recovery = owner.prepareRecovery.bind(journal);
  const observe = owner.observeAuthorityResponse.bind(journal);
  function bindStart(start: RetainedStart, commandId: string) {
    const encoded = codec.encodeDelegatedCommand(Buffer.from(start.command_bytes));
    if (encoded.request.command !== "START_USE" || encoded.canonical_json !== start.command_bytes ||
        encoded.command_digest !== start.command_digest || encoded.original_command_id !== commandId ||
        !boundTo(JSON.parse(start.correlation))) throw unavailable();
    return encoded;
  }
  const startBefore = "original" in selection ? selection.startBefore : undefined;
  const checkAdmissionTime = () => {
    if (startBefore !== undefined && Date.now() >= startBefore) {
      throw new MedusaError(MedusaError.Types.CONFLICT, "Checkout preview expired");
    }
  };
  const admitted = "original" in selection
    ? await admit(selection.original, capturedContext, { descriptor: selection.descriptor, validate: bindStart, checkAdmissionTime })
    : undefined;
  const commandId = "commandId" in selection ? selection.commandId : admitted!.operation.original_command_uuid;
  let ticket = admitted?.send_ticket ?? null;
  let retained: RetainedStart;
  if (ticket) {
    if (!admitted?.authority_start) throw unavailable();
    retained = admitted.authority_start;
  } else {
    const previous = await recovery(commandId, capturedContext);
    if (!previous.authority_start) throw unavailable();
    retained = previous.authority_start as RetainedStart;
  }
  const encoded = bindStart(retained, commandId);
  const recoveryCommand = codec.createDelegatedRecovery(encoded.request).request;
  let closed = false;
  const cancellation = new AbortController();
  const guard = () => { if (closed) throw unavailable(); };
  const guardStart = () => { guard(); checkAdmissionTime(); };
  const checkRecovery = async () => {
    guard();
    const current = await recovery(commandId, capturedContext);
    guard();
    if (!current.authority_start || current.authority_start.command_bytes !== retained.command_bytes ||
        current.authority_start.command_digest !== retained.command_digest ||
        current.authority_start.correlation !== retained.correlation) throw unavailable();
  };
  const currentOperation = await owner.status.call(journal, commandId, capturedContext);
  return Object.freeze({
    operation: Object.freeze({ ...currentOperation }),
    get recovery_only() { return ticket === null; },
    async start(): Promise<unknown> {
      guard();
      const initialTicket = ticket;
      // Consume before any await, including failures before or during TLS.
      ticket = null;
      if (!initialTicket) throw unavailable();
      guardStart();
      const response = await send(encoded.request, async () => {
        guardStart();
        await claim(commandId, initialTicket, capturedContext);
        guardStart();
      }, guardStart, cancellation.signal, startBefore);
      await observe(commandId, Buffer.from(JSON.stringify(response.response)), false, capturedContext);
      await checkRecovery();
      return response;
    },
    async recover(): Promise<unknown> {
      await checkRecovery();
      const response = await recover(encoded.request, recoveryCommand, checkRecovery, guard, cancellation.signal);
      await observe(commandId, Buffer.from(JSON.stringify(response.response)), true, capturedContext);
      await checkRecovery();
      return response;
    },
    async requestArtifact(challenge: unknown): Promise<unknown> {
      await checkRecovery();
      const retainedResponse = (await recovery(commandId, capturedContext)).authority_start?.first_response;
      guard();
      if (!retainedResponse || !challenge || typeof challenge !== "object" || types.isProxy(challenge)) throw unavailable();
      const responseProperty = Object.getOwnPropertyDescriptor(challenge, "response");
      if (!responseProperty || !Object.hasOwn(responseProperty, "value")) throw unavailable();
      codec.bindDelegatedResponse(encoded.request, responseProperty.value,
        { previous: Buffer.from(retainedResponse.bytes) });
      const artifact = await fetchRequest(encoded.request, challenge, checkRecovery, guard, cancellation.signal);
      await checkRecovery();
      return artifact;
    },
    close() { closed = true; ticket = null; cancellation.abort(); },
  });
}
