# Native delegated continuation

[ADR-0087](decisions/0087-native-proof-and-finalization.md) assigns the internal
proof/FINALIZE continuation. [The C9 work record](../work/records/RCG-4B-C9.md)
records exact qualification and review status. Connected managed-machine custody,
enrolled endpoint/caller and commerce execution remain separate gates.

## Internal server composition

`openContinuationSession(originalBytes, descriptorBytes, verifiedContext, transport,
requestVerifier, receiptVerifier)` composes the concrete native journal, explicit
mTLS transport and concrete C7/C8 verifiers. Trust/configuration belongs to the
server. Customer request flags cannot stand in for verification or select an origin.
No public route, wallet, signer or credential-custody service is introduced.

The existing `start`/`recover`/request-verification methods retain C6/C7 semantics.
For a new original, the sender checks canonical START bytes and configured
caller correlation before committing the original and complete START together.
Recovery uses the retained START. A new descriptor cannot replace those bytes
or reopen the original's dispatch opportunity.
The internal `openAuthorityRecovery(commandId, context, transport)` and
`openVerifiedAuthorityRecovery(commandId, context, transport, verifier)`
resume the retained result by original command ID and current native account
context. The recovery sessions expose recovery and request retrieval. The
verified variant uses the pinned verifier and keeps verification handles private
to that session. Currentness checks for presentation and execution still apply.

A server-owned consumer with verified native customer context can use
`openShopCheckoutContinuation(scope, commandId, context)` to select the enrolled
binding and join an existing verified request. The journal's
`openRetainedContinuation` opens that exact original and rechecks its request
under current trust. The session begins at proof preparation and uses the
existing one-use proof and finalization claims. The managed credential owner
supplies the exact presentation bytes.

A server consumer can use `prepareManagedProof(sign)` to hand the managed signer
the re-verified compact authorization request for this original. The signer
receives the original ID, request digest, expiry in epoch milliseconds and
an abort signal. The callback transfers ownership of its returned proof buffer.
Rifare clears the handed-off request buffer and returned proof buffer, and
rechecks native currentness before preparing the proof. Signing is serialized
within each session. Separate sessions can reach the signer before native proof
preparation commits. The native journal selects one proof for dispatch.

The signer handoff ends when the verified request expires or the session
closes. Rifare aborts the callback signal, releases the waiting caller and
clears the handed-off request buffer. If the signer returns proof bytes later,
Rifare clears those bytes before they can reach native preparation. The signer
owns cancellation of its underlying work and any private copies it made.

The credential-owning service can call `runShopCheckoutApproval(scope,
commandId, context, sign)` once an original request is verified. It obtains the
original-bound challenge, uses the supplied signer and the native proof and
FINALIZE claims, then verifies the signed receipt for a PERMIT. It returns the
original ID and recorded approval or decline status. If the provider's proof
acknowledgement was retained before interruption and FINALIZE was never prepared,
the credential owner can call the same entry point to resume. It re-verifies the
current request and continues at FINALIZE without signing or sending proof again.
An unobserved proof or a retained FINALIZE makes a repeat refuse before provider
I/O. Use the original's recovery path for an uncertain dispatch. The credential
owner supplies the signer and initiates the call on the server.

`openContinuationRecovery(commandId, context, transport, requestVerifier,
receiptVerifier)` adds access to retained proof, final-decision and receipt
recovery. It does not make first-dispatch actions available. Recovering a
proof requires the exact bytes for its previously claimed attempt and may
retransmit those bytes. Final and receipt recovery use the retained final
command. Current account, cart, origin and verification checks still apply.
`prepareProof(exactCompactVPBytes)` captures input before awaiting and returns a
session-private handle. It requires a current concrete C7 verification and persists
the selected original/challenge/query/request context and compact-proof digest.
It does not persist the VP or nested MachineCredential. `submitProof(handle,
originalBoundChallenge)` consumes its transient ticket once. After authenticated
TLS, native currentness/ownership/privacy/cart and verifier/time checks commit the
first-dispatch claim before the client may emit the captured form.

`recoverProof(exactOriginalCompactVPBytes, originalBoundChallenge)` is explicit.
It requires matching independently custodied bytes, original context, a previously
committed dispatch claim, current native ownership/privacy/cart and current provider
transport access. It does not mint a currently valid C7 verification for historical
context. A prepared-only original with a lost transient ticket remains pending.
Missing original bytes, an unclaimed intent or an absent provider result cannot
mint a new proof identity, signer, command or automatic retry.

For a lost proof acknowledgement, the credential owner can call
`recoverShopCheckoutProof(scope, commandId, context, exactProof)` on the server.
It uses the configured binding and validates the committed dispatch claim and
exact digest before retrieving the original challenge. It sends only the exact
retained proof form and records the correlated acknowledgement. The caller
retains custody of its proof bytes. After acknowledgement is recorded, use the
regular server continuation if the original request still verifies.

The first closed acknowledgement retains original submission ID, challenge, compact
proof digest and provider receive time atomically. Per-transport `recovered` does
not enter that semantic identity. Changed historical identity/time is refused.

`prepareFinalization()` returns another private handle after retaining a distinct
server-generated FINALIZE UUID and exact C1 canonical bytes/digest. `finalize(handle)`
uses its one-use native post-TLS claim. `recoverFinalization()` and `recoverReceipt()`
use the exact original FINALIZE/recovery intent. Every continuation operation checks
that the immutable configured transport origin matches the retained C7 submission
origin, including after TLS. No redirect or response-selected origin is followed.

## Inert results and signed receipts

FINAL_USE binds original FINALIZE UUID/digest, challenge, PERMIT/DENY, selected
receipt reference/digest, original ordered times and EVIDENCE_ONLY. First outcome
and receive history remain immutable; DENY cannot create another finalization.
Native commerce state remains awaiting authority: protocol evidence never approves
or dispatches payment, inventory or order workflows.

Receipt recovery binds outer/inner result and exact compact bytes. C8 admission
then verifies the genuine signature and selected trust, original nonce, principals,
grant, KEY, operation, policy and status evidence. Before persistence, it also
matches final receipt ID/digest/decision and expiry; signed issue time must be no
later than provider recorded time, which cannot exceed native observation time.
Provider recorded time follows proof receive time; expiry remains within the Flow.
Signed historical ACTIVE status is not a live revocation lookup or execution permit.

## Storefront approval entry

The signed-in storefront can submit the exact reviewed cart to
`POST /shop/account/cart/approval` with `cart_id`, `command_id`, `expires_at`
and `preview_proof`. Rifare checks the current account and cart and binds the
original before first dispatch. A preview that expires during admission or TLS
cannot send START. An original with an uncertain response can be resumed by
`POST /shop/account/cart/approval/recover` using only its `command_id`.
Rifare checks the current owner and recovers the retained provider correlation.
If the signed request is already stored, Rifare rechecks it under the pinned
verifier and current cart without contacting the provider. An original that has
no stored signed request still requires provider recovery.

After a FINALIZE dispatch has been claimed, the shopper's explicit check can
recover a lost acknowledgement using the original FINALIZE identity. It can
show a recorded decline or a decision awaiting receipt verification. With the
server-selected receipt verifier, the check retrieves and verifies a missing
signed approval receipt. Later checks re-verify retained receipts locally.
Each status stays bound to the current cart and the retained provider origin.
The route returns the status and original ID only. Checkout stays pending until
native commerce execution has its own authorization.

For a claimed execution with an uncertain outcome, the shop keeps the
original request available after reload, including when the cart has
closed. The local fenced checkout path can report a recorded order after
matching the original completed cart, order and native payment authorization.
The check reads the journal and native records without calling a provider.

Both routes require a server-owned `rifareShopCheckoutAuthority` resolver.
The initial submission returns `awaiting_approval` or `recovery_required`.
The signed request remains server-held.

### Mounted checkout authority binding

For standalone deployments, set `RIFARE_SHOP_AUTHORITY_FILE` to the absolute
path of a private, operator-mounted JSON file. A registered server resolver
takes precedence. An absent or invalid file leaves mounted approval unavailable.
Rifare loads the file once per process. Restart after replacing the mounted
credentials or trust.

The file contains `merchant_namespace` and `store_id` matching Rifare's
configured installation, `transport` in the existing public mTLS client
configuration format, and `request_trust` in the pinned authorization request
trust format. If supplied, `receipt_trust` uses the native receipt trust format.
Those inputs must agree on provider, organization and managed machine.
The transport and request verifier must also agree on HTTPS origin.

The `customers` array contains one entry for each enrolled customer identity and
sales channel combination. Each entry has `customer_id`, `auth_identity_id`,
`channel_id`, and the provider-supplied `grant` object with `id`, `revision`
and `terms_digest`. Rifare selects the entry using the authenticated native
customer and the configured channel. Recovery checks the retained provider
correlation. Keep the transport key and file in the deployment operator's
existing private custody. Hosted enablement depends on provider enrollment and
connected qualification.

For Docker staging, set `RIFARE_STAGING_AUTHORITY_FILE` to the absolute
host path of the completed private binding and add the
[delegation overlay](../deploy/compose.staging-delegation.yaml) to the
[staging Compose configuration](../deploy/compose.staging.yaml). Compose
sets the container path and mounts the file read-only for Medusa. Use
the same staging environment and recreate the app, origin and tunnel
together. Verify staging sign-in and account ownership before submitting
an approval.

```sh
docker compose -f deploy/compose.staging.yaml -f deploy/compose.staging-delegation.yaml --profile tunnel up -d --wait --wait-timeout 120 --force-recreate
```

### Inputs for connected qualification

The delegated-use operator confirms the selected build, the enabled managed
caller listener, its canonical HTTPS origin, and the CA chain. Confirm
enrollment for the exact Rifare workload URI and client certificate fingerprint,
with command, request retrieval, proof submission, and original-result recovery
rights for the selected organization. Supply the request and receipt signing
trust and the grant ID, revision, and terms digest through the existing
operator custody channels.

The Rifare operator matches the enrollment to the hosted merchant, store,
sales channel, native customer, and auth identity. The mounted transport
expects a PEM client key under the operator's custody. The credential owner
separately supplies the managed proof signer and keeps the original proof
available for explicit acknowledgement recovery. Confirm the chosen transport
key custody model before enabling the mounted binding.

Exercise one signed-in original through START, verified request retrieval,
proof, FINALIZE, and receipt verification. Recover the same result and receipt
from retained IDs and digests after a lost response. Confirm the checkout,
payment, refund, and cancellation holds through the same staging ingress.
The [Marty managed caller contract](https://github.com/ElevenID/marty-ui/blob/c8345137df6e5bad4bf4bc1e0ee7c50874d249b2/rust/services/delegated-use/README.md#optional-managed-machine-caller-surface)
defines the four routes and authenticated transport profile.

## Persistence and privacy

Generated migration `20261123121939` adds sixteen nullable continuation columns.
`20261123124010` additionally requires a committed proof claim for a submission
observation. Fifteen personal fields participate in export, hold and minimization.
The unique FINALIZE UUID survives erasure as a refusal identity alongside original,
challenge and receipt identities. Current five-field refusal records preserve it;
legacy records cannot discard a retained UUID. Reconcile current erasure/uninstall
state after restoring a database and before admitting work.

Currentness is a native transaction-point observation, not a global physical-send
or business-effect fence. Compiled local PostgreSQL/mTLS tests are diagnostic
qualification; they cannot close connected provider custody, live grant status,
final-effect fencing, payment equality, original-outcome reconciliation or release
acceptance. See the work record for the exact tested candidate and remaining gates.
