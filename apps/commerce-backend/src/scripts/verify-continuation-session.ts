import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:https";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { setImmediate as nextTurn } from "node:timers/promises";
import type { ServerResponse, IncomingMessage } from "node:http";
import type { Socket } from "node:net";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { ExecArgs } from "@medusajs/framework/types";
import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { createApiKeysWorkflow, linkSalesChannelsToApiKeyWorkflow } from "@medusajs/medusa/core-flows";
import { nativeReceiptFixture, bytes } from "./native-receipt-fixture";
import { authorityAdapters } from "../modules/operation-journal/authority-assets";
import { recoverCheckoutApproval, shopCheckoutAuthority } from "../storefront/checkout-approval";
import { openShopCheckoutContinuation, recoverShopCheckoutProof, runShopCheckoutApproval, shopAuthorityResolver } from "../storefront/checkout-authority-config";

/** Actual native owner + explicit mTLS composition with genuine synthetic C7/C8
 * signatures. The peer is a diagnostic, never a connected provider or VP verifier. */
export default async function verifyContinuationSession({ container }: ExecArgs) {
  if (process.env.NODE_ENV !== "test" || process.env.RIFARE_COMMERCE_VERIFY !== "disposable") throw new Error("RIFARE_DISPOSABLE_CONTINUATION_REQUIRED");
  if (process.env.RIFARE_C9_COMPILED === "true") assert.ok(__filename.endsWith(".js"));
  const helperRoot = process.env.RIFARE_TEST_FIXTURE_ROOT ?? resolve(process.cwd(), "../..");
  const helpers = await import(pathToFileURL(resolve(helperRoot, "tests/development/delegated-use-client-helpers.mts")).href);
  const seed = await helpers.delegatedUsePeer(), credentials = seed.credentials, seedConfig = seed.config; await seed.close();
  const { wire, codec } = await authorityAdapters();
  const sockets = new Set<Socket>(), requests: { path: string; raw: Buffer; tls: boolean }[] = [];
  const hash = (input: Uint8Array) => "sha256:" + createHash("sha256").update(input).digest("hex");
  const proof = Buffer.from("e30.e30.bmF0aXZlLXNlc3Npb24tcHJvb2Y"), proofDigest = hash(proof);
  let fixture: Awaited<ReturnType<typeof nativeReceiptFixture>>;
  let original: Awaited<ReturnType<typeof fixture.makeOriginal>>;
  let ack: any, finalResponse: any, compactReceipt: Buffer | undefined;
  let dropFinalReply = false;
  let dropProofReply = false;
  let proofCalls = 0, finalCalls = 0, applicationBytes = 0;
  const serve = async (request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = []; let count = 0;
    for await (const chunk of request) { count += chunk.length; if (count > 786432) throw new Error("FIXTURE_BODY_BOUND"); chunks.push(chunk); }
    const raw = Buffer.concat(chunks), socket = request.socket as import("node:tls").TLSSocket;
    requests.push({ path: request.url!, raw, tls: socket.authorized });
    response.setHeader("content-type", "application/json"); response.setHeader("cache-control", "no-store");
    response.setHeader("pragma", "no-cache"); response.setHeader("x-content-type-options", "nosniff");
    if (request.url === "/v1/flows/instances/" + original.challenge + "/submit") {
      const row = await original.row(); assert.ok(row.proof_claimed_at || proofCalls > 0); assert.equal(row.proof_digest, proofDigest);
      assert.ok(!JSON.stringify(row).includes(proof.toString()));
      const form = new URLSearchParams(raw.toString()); assert.equal(form.get("state"), original.challenge);
      assert.deepEqual(JSON.parse(form.get("vp_token")!), { machine: [proof.toString()] }); proofCalls++;
      if (!ack) ack = { submission_id: randomUUID(), challenge_id: original.challenge, proof_digest: proofDigest,
        received_at: new Date(await fixture.clock()).toISOString(), recovered: false };
      if (dropProofReply) { response.destroy(); return; }
      response.end(JSON.stringify({ ...ack, recovered: proofCalls > 1 })); return;
    }
    const command = codec.encodeDelegatedCommand(raw);
    if (request.url?.endsWith("/receipts/recover")) {
      assert.ok(finalResponse && compactReceipt); assert.equal(command.request.original_command_id, finalResponse.original_command_id);
      response.end(JSON.stringify({ original_response: { ...finalResponse, recovered: true }, receipt_ref: finalResponse.result.receipt_ref,
        receipt_digest: hash(compactReceipt!), compact_jws: compactReceipt!.toString(), semantics: "EVIDENCE_ONLY" })); return;
    }
    if (command.request.command === "FINALIZE_USE") {
      const row = await original.row(); assert.ok(row.final_claimed_at); assert.equal(row.final_command_bytes, raw.toString());
      assert.equal(command.request.proof_submission_id, ack.submission_id); assert.equal(command.request.challenge_id, original.challenge); finalCalls++;
      compactReceipt = await original.receipt();
      const payload = JSON.parse(Buffer.from(compactReceipt.toString().split(".")[1], "base64url").toString());
      finalResponse = { profile: "urn:marty:delegation-command-response:v1", original_command_id: command.original_command_id,
        command_digest: command.command_digest, recovered: false, result: { kind: "FINAL_USE", challenge_id: original.challenge, decision: "PERMIT",
          receipt_ref: "urn:marty:delegated-receipt:" + payload.id, receipt_digest: hash(compactReceipt),
          recorded_at: new Date(await fixture.clock()).toISOString(), authorization_expires_at: payload.expires_at, semantics: "EVIDENCE_ONLY" } };
      if (dropFinalReply) { response.destroy(); return; }
      response.end(JSON.stringify(finalResponse)); return;
    }
    assert.equal(command.request.command, "RECOVER_RESULT");
    if (command.request.original_command_id === original.command.command_id) {
      const row = await original.row(), retained = JSON.parse(row.start_response_bytes);
      response.setHeader("link", "<" + config.origin + "/v1/flows/instances/" + original.challenge + "/request>; rel=\"urn:marty:delegated-use:request\"");
      response.end(JSON.stringify({ ...retained, recovered: true })); return;
    }
    assert.ok(finalResponse); assert.equal(command.request.original_command_id, finalResponse.original_command_id);
    assert.equal(command.request.expected_command_digest, finalResponse.command_digest);
    response.end(JSON.stringify({ ...finalResponse, recovered: true }));
  };
  const failures: unknown[] = [];
  const server = createServer({ cert: credentials.server.certificate_pem, key: credentials.server.private_key_pem,
    ca: credentials.ca.certificate_pem, requestCert: true, rejectUnauthorized: true }, (req, res) => { void serve(req, res).catch(error => { failures.push(error); res.destroy(); }); });
  server.on("connection", socket => { sockets.add(socket); socket.once("close", () => sockets.delete(socket)); });
  server.on("secureConnection", socket => socket.on("data", bytes => { applicationBytes += bytes.length; })); server.on("tlsClientError", () => {});
  await new Promise<void>(yes => server.listen(0, "127.0.0.1", yes));
  const address = server.address(); assert.ok(address && typeof address !== "string");
  const config = { ...seedConfig, origin: "https://localhost:" + address.port, timeout_ms: 5000 };
  let client: any, session: any;
  const checks: string[] = [];
  const check = async (name: string, run: () => unknown) => { await run(); checks.push(name); console.log("CONTINUATION_SESSION_CHECK " + name); };
  try {
    fixture = await nativeReceiptFixture(container, config.origin); original = await fixture.makeOriginal();
    config.correlation = { provider_ref: fixture.trust.provider_ref, organization_id: fixture.trust.organization_id, actor: fixture.trust.actor };
    client = new wire.PublicDelegatedUseClient(config);
    const reopen = () => fixture.journal.openContinuationRecovery(original.command.command_id, fixture.context,
      client, fixture.requestVerifier, fixture.verifier);
    const assertRecoveryOnly = (value: object) => {
      assert.equal((value as { recovery_only?: boolean }).recovery_only, true);
      for (const action of ["start", "prepareProof", "prepareManagedProof", "submitProof", "prepareFinalization", "finalize"]) {
        assert.equal(action in value, false, "Recovery exposed " + action);
      }
    };
    await check("missing-original-recovery-does-not-admit-or-send", async () => {
      const count = requests.length, plaintext = applicationBytes;
      const missing = randomUUID();
      await assert.rejects(fixture.journal.openContinuationRecovery(missing, fixture.context,
        client, fixture.requestVerifier, fixture.verifier));
      assert.equal(requests.length, count);
      assert.equal(applicationBytes, plaintext);
      assert.equal(await fixture.postgres("rifare_operation").where({ original_command_uuid: missing }).first(), undefined);
    });
    await check("mounted-shop-consumer-joins-verified-original-without-START-or-admission", async () => {
      const directory = await mkdtemp(resolve(tmpdir(), "rifare-continuation-"));
      const path = resolve(directory, "binding.json");
      const previousPath = process.env.RIFARE_SHOP_AUTHORITY_FILE;
      try {
        await writeFile(path, bytes({ ...fixture.merchant, transport: config, request_trust: fixture.requestTrust,
          receipt_trust: fixture.trust, customers: [{ customer_id: fixture.customer.id, auth_identity_id: fixture.identity.id,
            channel_id: fixture.context.salesChannelIds[0], grant: original.descriptor.grant }] }), { mode: 0o600 });
        process.env.RIFARE_SHOP_AUTHORITY_FILE = path;
        const commandId = original.command.command_id;
        const before = await original.row(), requestCount = requests.length;
        const missing = randomUUID();
        await assert.rejects(openShopCheckoutContinuation(container, missing, fixture.context));
        assert.equal(await fixture.postgres("rifare_operation").where({ original_command_uuid: missing }).first(), undefined);
        const unverified = await fixture.makeOriginal(false);
        await assert.rejects(openShopCheckoutContinuation(container, unverified.command.command_id, fixture.context));
        const { authority_start } = await fixture.journal.prepareRecovery(commandId, fixture.context);
        assert.ok(authority_start?.correlation);
        const resolve = await shopAuthorityResolver(container);
        const selected = await resolve?.({ actor: fixture.context.actor, channel: fixture.context.salesChannelIds[0],
          commandId, correlation: authority_start.correlation });
        assert.ok(selected?.transport instanceof wire.PublicDelegatedUseClient);
        client.close();
        client = selected.transport;
        const retired = await fixture.journal.createAuthorityRequestVerifier(bytes(fixture.requestTrust));
        retired.close();
        await assert.rejects(fixture.journal.openRetainedContinuation(commandId, fixture.context,
          client, retired, fixture.verifier));
        session = await openShopCheckoutContinuation(container, commandId, fixture.context);
        assert.equal("start" in session, false);
        assert.equal(requests.length, requestCount);
        assert.deepEqual(await original.row(), before);
      } finally {
        if (previousPath === undefined) delete process.env.RIFARE_SHOP_AUTHORITY_FILE;
        else process.env.RIFARE_SHOP_AUTHORITY_FILE = previousPath;
        await unlink(path).catch(error => { if (error.code !== "ENOENT") throw error; });
        await rmdir(directory);
      }
    });
    const challenge = await session.recover();
    let handle: unknown;
    await check("prepared-unclaimed-restart-with-retired-C7-cannot-first-dispatch-via-recovery", async () => {
      const main = original, pending = await fixture.makeOriginal(), selected = await fixture.journal.createAuthorityRequestVerifier(bytes(fixture.requestTrust));
      original = pending;
      let pendingSession: any;
      try {
        const openPending = () => fixture.journal.openContinuationSession(bytes(pending.command), bytes(pending.descriptor), fixture.context, client, selected, fixture.verifier);
        pendingSession = await openPending();
        const input = Buffer.from(proof), prepared = pendingSession.prepareProof(input);
        input.fill(0);
        await prepared;
        assert.equal((await pending.row()).proof_digest, proofDigest);
        pendingSession.close(); selected.close();
        pendingSession = await fixture.journal.openContinuationRecovery(pending.command.command_id, fixture.context, client, selected, fixture.verifier);
        assertRecoveryOnly(pendingSession);
        const bound = await pendingSession.recover();
        const before = await pending.row(), count = requests.length, plaintext = applicationBytes;
        assert.equal(before.proof_claimed_at, null); assert.equal(before.proof_submission_bytes, null);
        await assert.rejects(pendingSession.recoverProof(proof, bound));
        assert.equal(requests.length, count, "unclaimed recovery emitted proof HTTP bytes"); assert.equal(applicationBytes, plaintext); assert.deepEqual(await pending.row(), before);
      } finally { pendingSession?.close(); selected.close(); original = main; }
    });
    await check("managed-signer-close-aborts-handoff-and-keeps-the-original-unclaimed", async () => {
      const joined = await fixture.journal.openRetainedContinuation(original.command.command_id, fixture.context, client,
        fixture.requestVerifier, fixture.verifier);
      const before = await original.row(), count = requests.length;
      let entered!: () => void, release!: () => void;
      const ready = new Promise<void>(resolve => { entered = resolve; });
      const held = new Promise<void>(resolve => { release = resolve; });
      let requestBytes: Uint8Array | undefined, signal: AbortSignal | undefined;
      const returnedProof = Buffer.from(proof);
      const pending = joined.prepareManagedProof(async (input, abort) => {
        requestBytes = input.compactRequest; signal = abort; entered();
        await held;
        return returnedProof;
      });
      const rejected = assert.rejects(pending, /NATIVE_CONTINUATION_UNAVAILABLE/);
      const failSafe = setTimeout(release, 2000);
      try {
        await Promise.race([ready, pending]);
        assert.equal(Buffer.from(requestBytes!).toString(), before.request_bytes);
        let called = false;
        await assert.rejects(joined.prepareManagedProof(async () => { called = true; return proof; }));
        assert.equal(called, false);
        joined.close();
        assert.equal(signal!.aborted, true);
        assert.ok(requestBytes!.every(byte => byte === 0));
        await rejected;
        assert.deepEqual(returnedProof, proof, "Closing waited for the signer to return");
      } finally {
        clearTimeout(failSafe); joined.close(); release();
      }
      await nextTurn();
      assert.ok(returnedProof.every(byte => byte === 0));
      assert.equal(requests.length, count);
      assert.deepEqual(await original.row(), before);
    });
    await check("managed-signer-deadline-releases-caller-and-clears-late-proof", async () => {
      const expiring = await fixture.makeOriginal(true, 4);
      const joined = await fixture.journal.openRetainedContinuation(expiring.command.command_id, fixture.context,
        client, fixture.requestVerifier, fixture.verifier);
      const before = await expiring.row(), count = requests.length;
      let release!: () => void;
      const held = new Promise<void>(resolve => { release = resolve; });
      let signal: AbortSignal | undefined, requestBytes: Uint8Array | undefined, fallback = false;
      let signerStartedAt = 0, remainingAtHandoff = 0;
      const returnedProof = Buffer.from(proof);
      const failSafe = setTimeout(() => { fallback = true; joined.close(); release(); }, 8000);
      try {
        await assert.rejects(joined.prepareManagedProof(async (input, abort) => {
          requestBytes = input.compactRequest; signal = abort;
          assert.equal(input.expiresAt, before.request_expires_at.getTime());
          remainingAtHandoff = input.expiresAt - Date.now();
          signerStartedAt = performance.now();
          await held;
          return returnedProof;
        }), /NATIVE_CONTINUATION_UNAVAILABLE/);
        assert.equal(fallback, false);
        assert.equal(signal?.aborted, true);
        // The timer waits in elapsed time. Wall time can shift before the callback.
        assert.ok(signerStartedAt > 0 && remainingAtHandoff >= 1_000, "Fixture needs at least one second of signing time");
        assert.ok(performance.now() - signerStartedAt >= remainingAtHandoff - 100,
          "Signer was canceled more than 100 ms before the expected deadline");
        assert.ok(requestBytes?.every(byte => byte === 0));
        assert.deepEqual(returnedProof, proof, "The caller waited for late proof bytes");
      } finally { clearTimeout(failSafe); joined.close(); release(); }
      await nextTurn();
      assert.ok(returnedProof.every(byte => byte === 0));
      assert.equal(requests.length, count);
      assert.deepEqual(await expiring.row(), before);
    });
    await check("managed-signer-uses-exact-request-and-post-TLS-proof-admission", async () => {
      const retained = await original.row();
      let handedOff: Uint8Array | undefined;
      const returnedProof = Buffer.from(proof);
      handle = await session.prepareManagedProof(async (input: { commandId: string; requestDigest: string;
        expiresAt: number; compactRequest: Uint8Array }, signal: AbortSignal) => {
        assert.equal(input.commandId, original.command.command_id);
        assert.equal(input.requestDigest, retained.request_digest);
        assert.equal(input.expiresAt, retained.request_expires_at.getTime());
        assert.equal(signal.aborted, false);
        assert.deepEqual(Object.keys(input), ["commandId", "requestDigest", "expiresAt"]);
        handedOff = input.compactRequest;
        assert.equal(Buffer.from(handedOff).toString(), retained.request_bytes);
        return returnedProof;
      });
      assert.ok(handedOff?.every(byte => byte === 0));
      assert.ok(returnedProof.every(byte => byte === 0));
      const before = await original.row(); assert.equal(before.proof_digest, proofDigest); assert.equal(before.proof_claimed_at, null);
      let called = false;
      await assert.rejects(session.prepareManagedProof(async () => { called = true; return proof; }));
      assert.equal(called, false);
      const observed = await session.submitProof(handle, challenge); assert.equal(observed.presentation_verified, false);
      assert.equal(observed.execution_authorized, false); assert.equal(proofCalls, 1); assert.ok((await original.row()).proof_claimed_at);
      const sent = requests.find(request => request.path.endsWith("/submit"))!; assert.equal(sent.tls, true);
    });
    await check("consumed-private-proof-handle-cannot-dispatch-again", async () => {
      const before = requests.length; await assert.rejects(session.submitProof(handle, challenge)); assert.equal(requests.length, before);
      await assert.rejects(session.submitProof({}, challenge)); assert.equal(requests.length, before);
    });
    await check("explicit-proof-recovery-preserves-original-semantic-association", async () => {
      const before = await original.row(), recovering = await reopen();
      try {
        assertRecoveryOnly(recovering);
        await recovering.recoverProof(proof, challenge);
        const after = await original.row(); assert.equal(after.proof_submission_bytes, before.proof_submission_bytes);
        assert.equal(after.proof_submission_observed_at.getTime(), before.proof_submission_observed_at.getTime()); assert.equal(proofCalls, 2);
        const count = requests.length; await assert.rejects(recovering.recoverProof(Buffer.from("a.b.c"), challenge)); assert.equal(requests.length, count);
      } finally { recovering.close(); }
    });
    await check("distinct-FINALIZE-is-durable-and-native-claimed-before-peer-body", async () => {
      const finalHandle = await session.prepareFinalization(), row = await original.row(); assert.ok(row.final_command_bytes);
      assert.notEqual(row.final_command_uuid, original.command.command_id); assert.equal(row.final_claimed_at, null);
      dropFinalReply = true;
      try { await assert.rejects(session.finalize(finalHandle)); } finally { dropFinalReply = false; }
      await assert.rejects(session.finalize(finalHandle)); assert.equal(finalCalls, 1);
      const retained = await original.row(); assert.ok(retained.final_claimed_at); assert.equal(retained.final_response_bytes, null);
    });
    const { result: [shopKey] } = await createApiKeysWorkflow(container).run({ input: { api_keys: [
      { title: "C9 shop status", type: "publishable", created_by: "rifare-local-verification" },
    ] } });
    const channel = fixture.context.salesChannelIds[0];
    await linkSalesChannelsToApiKeyWorkflow(container).run({ input: { id: shopKey.id, add: [channel] } });
    const { region_id } = await container.resolve(Modules.CART).retrieveCart(original.cart.id, { select: ["region_id"] });
    assert.ok(region_id);
    const shopResult = async (receiptVerifier?: unknown) => {
      const settings = { RIFARE_SHOP_CART_REGION_ID: region_id, RIFARE_SHOP_CART_SALES_CHANNEL_ID: channel,
        RIFARE_CATALOG_PUBLISHABLE_KEY: shopKey.token };
      const previous = Object.entries(settings).map(([name]) => [name, process.env[name]] as const);
      Object.assign(process.env, settings);
      try {
        const req = { body: { command_id: original.command.command_id }, query: {},
          headers: { origin: new URL(process.env.RIFARE_WEB_ORIGIN!).origin },
          auth_context: { ...fixture.context.actor, auth_provider: "external-oidc" },
          scope: { resolve: (key: string) => key === shopCheckoutAuthority ?
            async () => ({ transport: client, verifier: fixture.requestVerifier, receiptVerifier }) : container.resolve(key) },
        } as unknown as AuthenticatedMedusaRequest;
        const result: { status?: number; body?: unknown } = {};
        const reply = {
          setHeader: () => reply,
          status: (status: number) => { result.status = status; return reply; },
          json: (body: unknown) => { result.body = body; return reply; },
        };
        await recoverCheckoutApproval(req, reply as unknown as MedusaResponse);
        return result;
      } finally {
        for (const [name, value] of previous) {
          if (value === undefined) delete process.env[name];
          else process.env[name] = value;
        }
      }
    };
    await check("shop-recovers-lost-final-acknowledgement-without-dispatching-again", async () => {
      const before = await original.row(), count = requests.length;
      assert.deepEqual(await shopResult(), { status: 202,
        body: { state: "approval_verification_pending", command_id: original.command.command_id } });
      assert.equal(finalCalls, 1);
      assert.equal(requests.length, count + 1);
      const request = codec.encodeDelegatedCommand(requests[count].raw).request;
      assert.equal(request.command, "RECOVER_RESULT"); assert.equal(request.original_command_id, before.final_command_uuid);
      const recovered = await original.row();
      assert.equal(recovered.final_command_bytes, before.final_command_bytes);
      assert.equal(JSON.parse(recovered.final_response_bytes).result.decision, "PERMIT");
      assert.equal(recovered.receipt_bytes, null);
    });
    await check("shop-recovers-and-verifies-only-the-signed-original-receipt", async () => {
      const before = await original.row(), count = requests.length;
      assert.deepEqual(await shopResult({ verified: true }), { status: 202,
        body: { state: "approval_verification_pending", command_id: original.command.command_id } });
      assert.equal(requests.length, count);
      assert.deepEqual(await shopResult(fixture.verifier), { status: 202,
        body: { state: "approval_recorded", command_id: original.command.command_id } });
      assert.equal(requests.length, count + 1);
      assert.ok(requests[count].path.endsWith("/receipts/recover"));
      const after = await original.row();
      assert.equal(after.final_command_bytes, before.final_command_bytes);
      assert.equal(after.receipt_bytes, compactReceipt!.toString());
      assert.equal(after.state, "awaiting_authority");
    });
    await check("new-session-recovers-original-final-and-admits-only-correlated-signed-receipt", async () => {
      session.close(); client.close(); client = new wire.PublicDelegatedUseClient(config);
      session = await reopen();
      assertRecoveryOnly(session);
      const before = await original.row(), result = await session.recoverFinalization(); assert.equal(result.decision, "PERMIT"); assert.equal(finalCalls, 1);
      const observed = await session.recoverReceipt(), after = await original.row(); assert.equal(observed.execution_authorized, false);
      assert.equal(after.final_command_uuid, before.final_command_uuid); assert.equal(after.final_response_bytes, before.final_response_bytes);
      assert.equal(after.receipt_bytes, compactReceipt!.toString()); assert.equal(after.state, "awaiting_authority");
    });
    await check("shop-reports-recorded-approval-only-with-current-receipt-verification", async () => {
      const before = await original.row(), count = requests.length;
      assert.deepEqual(await shopResult(), { status: 202,
        body: { state: "approval_verification_pending", command_id: original.command.command_id } });
      assert.equal((await shopResult({ verified: true })).status, 409);
      assert.deepEqual(await shopResult(fixture.verifier), { status: 202,
        body: { state: "approval_recorded", command_id: original.command.command_id } });
      assert.equal(requests.length, count);
      assert.deepEqual(await original.row(), before);
    });
    await check("configured-origin-must-match-C7-before-proof-intent-or-I-O", async () => {
      const another = await fixture.makeOriginal(), wrong = new wire.PublicDelegatedUseClient({ ...config, origin: "https://foreign.invalid" });
      const otherSession = await fixture.journal.openContinuationSession(bytes(another.command), bytes(another.descriptor), fixture.context,
        wrong, fixture.requestVerifier, fixture.verifier);
      try { const before = requests.length; await assert.rejects(otherSession.prepareProof(proof)); assert.equal(requests.length, before); assert.equal((await another.row()).proof_digest, null); }
      finally { otherSession.close(); wrong.close(); }
    });
    await check("changed-origin-existing-final-state-cannot-send-result-or-receipt-recovery", async () => {
      // Both SANs are valid and hit this actual peer. Without the origin guard,
      // these requests really reach the server; DNS/TLS refusal cannot fake zero I/O.
      const wrong = new wire.PublicDelegatedUseClient({ ...config, origin: "https://127.0.0.1:" + address.port });
      const normal = await fixture.journal.openContinuationSession(bytes(original.command), bytes(original.descriptor),
        fixture.context, wrong, fixture.requestVerifier, fixture.verifier);
      const otherSession = await fixture.journal.openContinuationRecovery(original.command.command_id, fixture.context,
        wrong, fixture.requestVerifier, fixture.verifier);
      try {
        const count = requests.length, plaintext = applicationBytes, before = await original.row();
        await assert.rejects(normal.prepareFinalization());
        assertRecoveryOnly(otherSession);
        await assert.rejects(otherSession.recoverFinalization(), "changed-origin result recovery was accepted"); await assert.rejects(otherSession.recoverReceipt());
        assert.equal(requests.length, count); assert.equal(applicationBytes, plaintext); assert.deepEqual(await original.row(), before);
      } finally { normal.close(); otherSession.close(); wrong.close(); }
    });
    await check("server-managed-approval-runs-one-original-from-signer-through-signed-receipt", async () => {
      const previous = { original, ack, finalResponse, compactReceipt, proofCalls, finalCalls };
      original = await fixture.makeOriginal();
      ack = finalResponse = compactReceipt = undefined;
      proofCalls = finalCalls = 0;
      const scope = { resolve: (key: string) => key === shopCheckoutAuthority ?
        async () => ({ transport: client, verifier: fixture.requestVerifier, receiptVerifier: fixture.verifier }) : container.resolve(key) } as typeof container;
      const commandId = original.command.command_id;
      try {
        let signCalls = 0;
        const sign: Parameters<typeof runShopCheckoutApproval>[3] = async input => {
          signCalls++;
          assert.equal(input.commandId, commandId);
          assert.equal(Buffer.from(input.compactRequest).toString(), (await original.row()).request_bytes);
          return Buffer.from(proof);
        };
        const count = requests.length;
        await assert.rejects(runShopCheckoutApproval(scope, commandId, {
          ...fixture.context, actor: { ...fixture.context.actor, actor_id: "cus_unrelated" },
        }, sign));
        assert.equal(signCalls, 0);
        assert.equal(requests.length, count);
        assert.deepEqual(await runShopCheckoutApproval(scope, commandId, fixture.context, sign), {
          command_id: commandId, state: "approval_recorded",
        });
        assert.equal(signCalls, 1);
        assert.equal(proofCalls, 1);
        assert.equal(finalCalls, 1);
        const exchanged = requests.slice(count);
        assert.equal(exchanged.length, 4);
        assert.equal(codec.encodeDelegatedCommand(exchanged[0].raw).request.original_command_id, commandId);
        assert.ok(exchanged[1].path.endsWith("/submit"));
        assert.equal(codec.encodeDelegatedCommand(exchanged[2].raw).request.command, "FINALIZE_USE");
        assert.ok(exchanged[3].path.endsWith("/receipts/recover"));
        const retained = await original.row();
        assert.equal(retained.receipt_bytes, compactReceipt!.toString());
        assert.equal(retained.state, "awaiting_authority");
        await assert.rejects(runShopCheckoutApproval(scope, commandId, fixture.context, sign));
        assert.equal(signCalls, 1);
        assert.equal(requests.length, count + 4);
        assert.deepEqual(await original.row(), retained);

        original = await fixture.makeOriginal();
        ack = finalResponse = compactReceipt = undefined;
        proofCalls = finalCalls = 0;
        const interruptedId = original.command.command_id, interruptedCount = requests.length;
        let interruptedSignal: AbortSignal | undefined;
        dropFinalReply = true;
        try {
          await assert.rejects(runShopCheckoutApproval(scope, interruptedId, fixture.context, async (_input, signal) => {
            interruptedSignal = signal;
            return Buffer.from(proof);
          }));
        } finally { dropFinalReply = false; }
        assert.equal(interruptedSignal?.aborted, true);
        const interrupted = await original.row();
        assert.ok(interrupted.final_claimed_at);
        assert.equal(interrupted.final_response_bytes, null);
        assert.equal(requests.length, interruptedCount + 3);
        await assert.rejects(runShopCheckoutApproval(scope, interruptedId, fixture.context, sign));
        assert.equal(signCalls, 1);
        assert.equal(requests.length, interruptedCount + 3);
        assert.deepEqual(await shopResult(fixture.verifier), { status: 202,
          body: { command_id: interruptedId, state: "approval_recorded" } });
        assert.equal(proofCalls, 1);
        assert.equal(finalCalls, 1);
        assert.equal(requests.length, interruptedCount + 5);

        original = await fixture.makeOriginal();
        ack = finalResponse = compactReceipt = undefined;
        proofCalls = finalCalls = 0;
        const resumeId = original.command.command_id;
        const prior = await openShopCheckoutContinuation(scope, resumeId, fixture.context);
        try {
          const challenge = await prior.recover();
          const handle = await prior.prepareProof(Buffer.from(proof));
          const before = await original.row(), count = requests.length;
          assert.ok(before.proof_digest);
          assert.equal(before.proof_submission_bytes, null);
          await assert.rejects(runShopCheckoutApproval(scope, resumeId, fixture.context, sign));
          assert.equal(signCalls, 1);
          assert.equal(requests.length, count);
          assert.deepEqual(await original.row(), before);
          await prior.submitProof(handle, challenge);
        } finally { prior.close(); }
        const beforeResume = await original.row(), resumeCount = requests.length;
        assert.ok(beforeResume.proof_submission_bytes);
        assert.equal(beforeResume.final_command_uuid, null);
        const resume = () => runShopCheckoutApproval(scope, resumeId, fixture.context, sign);
        const results = await Promise.allSettled([resume(), resume()]);
        assert.deepEqual(results.filter(result => result.status === "fulfilled"), [{
          status: "fulfilled", value: { command_id: resumeId, state: "approval_recorded" },
        }]);
        assert.equal(signCalls, 1);
        assert.equal(proofCalls, 1);
        assert.equal(finalCalls, 1);
        assert.equal(requests.length, resumeCount + 2);
        const afterResume = await original.row();
        assert.equal(afterResume.proof_submission_bytes, beforeResume.proof_submission_bytes);
        assert.equal(afterResume.receipt_bytes, compactReceipt!.toString());
        assert.equal(afterResume.state, "awaiting_authority");
      } finally {
        ({ original, ack, finalResponse, compactReceipt, proofCalls, finalCalls } = previous);
      }
    });
    await check("shop-server-recovers-lost-proof-acknowledgement-with-exact-custodied-bytes", async () => {
      const previous = { original, ack, proofCalls, finalCalls };
      original = await fixture.makeOriginal();
      ack = undefined; proofCalls = finalCalls = 0;
      const scopeWith = (transport: unknown) => ({ resolve: (key: string) => key === shopCheckoutAuthority ?
        async () => ({ transport, verifier: fixture.requestVerifier }) : container.resolve(key) } as typeof container);
      const scope = scopeWith(client);
      const commandId = original.command.command_id;
      const wrong = new wire.PublicDelegatedUseClient({ ...config, origin: "https://127.0.0.1:" + address.port });
      let first: Awaited<ReturnType<typeof fixture.journal.openRetainedContinuation>> | undefined;
      try {
        first = await fixture.journal.openRetainedContinuation(commandId, fixture.context,
          client, fixture.requestVerifier, fixture.verifier);
        const challenge = await first.recover(), handle = await first.prepareProof(proof);
        const before = requests.length;
        await assert.rejects(recoverShopCheckoutProof(scope, commandId, fixture.context, proof));
        assert.equal(requests.length, before);
        dropProofReply = true;
        try { await assert.rejects(first.submitProof(handle, challenge)); } finally { dropProofReply = false; }
        first.close();
        const interrupted = await original.row(), count = requests.length;
        assert.ok(interrupted.proof_claimed_at);
        assert.equal(interrupted.proof_submission_bytes, null);
        assert.equal(proofCalls, 1);
        await assert.rejects(recoverShopCheckoutProof(scope, commandId, fixture.context, Buffer.from("a.b.c")));
        await assert.rejects(recoverShopCheckoutProof(scopeWith(wrong), commandId, fixture.context, proof));
        await assert.rejects(recoverShopCheckoutProof(scope, commandId, {
          ...fixture.context, actor: { ...fixture.context.actor, actor_id: "cus_unrelated" },
        }, proof));
        assert.equal(requests.length, count);
        assert.deepEqual(await original.row(), interrupted);
        const input = Buffer.from(proof);
        const recovered = recoverShopCheckoutProof(scope, commandId, fixture.context, input);
        input.fill(0);
        const observed = await recovered, retained = await original.row();
        assert.equal(observed.submission_id, ack.submission_id);
        assert.equal(observed.presentation_verified, false);
        assert.equal(observed.execution_authorized, false);
        assert.equal(requests.length, count + 2);
        assert.deepEqual(requests[count + 1].raw, requests[count - 1].raw);
        assert.equal(retained.proof_claimed_at.getTime(), interrupted.proof_claimed_at.getTime());
        assert.ok(retained.proof_submission_bytes);
        assert.equal(retained.final_command_uuid, null);
        assert.equal(finalCalls, 0);
        await assert.rejects(recoverShopCheckoutProof(scope, commandId, fixture.context, proof));
        assert.equal(requests.length, count + 2);
      } finally {
        first?.close(); wrong.close();
        ({ original, ack, proofCalls, finalCalls } = previous);
      }
    });
    await check("retired-C7-trust-does-not-invent-current-verification-for-identical-proof-recovery", async () => {
      fixture.requestVerifier.close(); session.close(); session = await reopen(); const challenge = await session.recover();
      const before = await original.row(); await session.recoverProof(proof, challenge); assert.equal(proofCalls, 3);
      assert.equal((await original.row()).proof_submission_bytes, before.proof_submission_bytes);
      await assert.rejects(session.recoverVerifiedRequest());
    });
    await check("closed-session-cannot-send-or-return-fresh-evidence", async () => {
      session.close(); const before = applicationBytes; await assert.rejects(session.recoverReceipt()); assert.equal(applicationBytes, before);
      assert.deepEqual(failures, []); assert.ok(requests.every(value => value.tls));
    });
    fixture.verifier.close(); fixture.requestVerifier.close();
    console.log("RIFARE_CONTINUATION_SESSION_RESULT=" + JSON.stringify({ result: "pass", checks: checks.length, requests: requests.length,
      scope: "native-postgresql-synthetic-mtls-and-signatures", compiled: __filename.endsWith(".js"), execution_authorized: false }));
  } finally { session?.close(); client?.close(); for (const socket of sockets) socket.destroy(); server.closeAllConnections(); await new Promise<void>(yes => server.close(() => yes())); }
}
