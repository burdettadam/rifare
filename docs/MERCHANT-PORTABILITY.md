# Merchant portability

For the current application, start with
[Medusa business transfer readiness](#medusa-business-transfer-readiness).
The SQLite material below records the retired diagnostic implementation.

## Historical SQLite export and paused import

M07-G07 adds a server-local, owner-authorized merchant transfer API in
`packages/commerce/merchant-portability.mts`. It exports one tenant/store from an
existing installation and imports into an otherwise empty installation with the
same tenant, store, and market. It requires no model or connected provider.

## Transfer API

```ts
import { exportMerchant, exportMerchantSuppression, importMerchant,
  merchantSnapshotDigest, bindImportedCredential }
  from './packages/commerce/merchant-portability.mts';

// sourceScope and destinationScope are authenticated owner scopes produced by
// their respective CommerceKernel instances. They cannot be plain objects.
const snapshot = exportMerchant(sourceKernel, sourceScope, {
  snapshot_id: 'merchant_checkpoint_1',
});

// Transport the snapshot as private JSON. Retain and verify the expected digest
// through the owner's trusted transfer channel before calling the importer.
const currentSuppression = exportMerchantSuppression(sourceKernel, sourceScope);
const receipt = importMerchant(destinationKernel, destinationScope,
  receivedSnapshot, independentlyRetainedDigest, {
    suppression: receivedCurrentSuppression,
    suppression_sha256: independentlyRetainedSuppressionDigest,
  });
```

The receiving store and its local owner must already exist. The API does not
create users, accept a source bearer token, remap tenants, merge a live database,
or start any worker. This first format supports the exact current schema and
migration history; a different or extended schema is rejected. A future format
migration needs its own explicit implementation and compatibility evidence.

`merchantSnapshotDigest(value)` provides bounded canonical JSON hashing. A digest
stored inside the package establishes consistency only. The importer also
requires the expected digest as a separate argument; the caller owns its trusted
delivery and verification. These APIs are local service primitives, not newly
published HTTP endpoints.

The suppression checkpoint is mandatory and comes from the source owner's
current erasure-retention channel after the transfer snapshot. Retain its digest
separately, using `merchantSnapshotDigest(currentSuppression)`. The caller must
quiesce the source during final transfer and obtain its latest checkpoint; a
checkpoint merely bundled with an old snapshot cannot prove later erasures.
The importer validates its identity, fields, digest, and timestamp, then replays
the existing erasure implementation before committing. Missing, tampered,
cross-merchant, future, or pre-snapshot checkpoints fail. This preserves the
existing restore boundary against resurrecting subsequently erased data.

## What is preserved

The version-one manifest accounts for all 170 current core tables. Each included
table names its exact columns, row count, and canonical SHA-256. The importer
rejects missing or extra table coverage, unknown columns, duplicate primary keys,
unsafe cell encodings, oversized packages, and tenant/store identifiers belonging
to another merchant, including those embedded in JSON records.

Business row bodies remain unchanged: profiles, policy versions, skill content
and pins, case configuration digests, consent and suppression history, evaluation
records, source mappings, native identities, receipts, and financial amounts.
Amounts stored as decimal strings remain strings; no floating-point conversion
is used. Binary cells use strict base64 objects and are decoded back to SQLite
bytes. The default limits are 64 MiB and 10,000 included rows per snapshot.

Import runs in one `CommerceKernel.transaction`. Foreign keys are deferred while
the snapshot is loaded, then checked before commit. Redacted resource rows are
inserted before their retained privacy tombstones; inconsistent suppression
records fail the transaction. Later erasures in the mandatory current checkpoint
take precedence over the snapshot's old content. An insertion or validation failure leaves the
destination business tables and import controls unchanged.

## Local authority and credentials

The manifest lists exclusions explicitly. Source memberships, permissions,
sessions, challenge/proof records, gift authentication, and worker grants remain
local. Historical actor and proof references remain inert business history.
The receiving owner retains their existing local identity.

Secret-vault envelopes and wrapping keys are absent. Credential metadata includes
only the opaque reference, provider, adapter, creation time, and revoked flag.
Every referenced credential must have a matching metadata entry. Known sensitive
structured fields and recognized credential strings are rejected in portable
rows; this is not a general detector for arbitrary secrets hidden in free text.
The export contains merchant data and must be handled as private information.

Imports return a `credential_map` with `requires_rebind` entries. A compatible
destination credential must be provisioned locally before import, while ordinary
credential management is available. An owner can then record an explicit mapping:

```ts
const binding = bindImportedCredential(destinationKernel, destinationScope, {
  snapshot_id: receipt.snapshot_id,
  expected_digest: receipt.digest,
  source_ref: sourceCredentialReference,
  destination_ref: independentlyProvisionedDestinationReference,
});
```

The destination reference must be active and match the original provider and
adapter. A conflicting mapping fails. Recording a mapping does not create a
vault alias, rewrite historical configuration pins, invoke the credential, or
enable execution. It records `bound_for_reconfiguration` for a future reviewed
configuration. New credentials cannot be provisioned by weakening quarantine;
prepare them before import or use a separately authorized deployment workflow.

## Pause and replay behavior

The importer installs the existing recovery quarantine and uses its unmodified
egress boundary. Action/readiness approvals, credential slots, webhook routes,
execution settings, relevant worker leases, and imported support documents are
revoked or disabled. Financial and content bodies retain their existing digests.
Sending operations become unknown; leased or sending work loses its lease and
requires reconciliation. Every imported generic operation is added to the
existing permanent restore replay-deny list.

The receipt records the precise transformations and original imported counts.
Its mode describes the import event. Repeating the identical snapshot and digest
returns that same receipt without reinserting business rows or replaying work.
A newer suppression checkpoint may apply further erasures; already applied
erasures do not add duplicate erasure events. The returned suppression digest
identifies the checkpoint just applied. Another
snapshot is rejected rather than replacing the first import. Local migration
bindings and merchant import/rebinding receipts are excluded from exports and
cannot be injected through an incoming package.

Existing diagnostic restore activation can permit local diagnostic work after
its reconciliation checks. It still denies secret/model egress and replay of old
operations. This transfer API offers no live activation operation. Migration
ownership and cutover controls are documented in the
[historical operator runbook](https://github.com/burdettadam/rifare/blob/9b2fbec0e2d831e0b5e26254d01df5c844327b69/docs/OPERATOR-RUNBOOKS.md).
Production qualification also requires on-host acceptance.

## Focused evidence and limits

`tests/development/merchant-portability.test.mts` covers the three M07-G07 cases,
PORT-020, and ten supporting cases. It checks real SQLite relationships and
rollback, preserved configuration and monetary values, no implicit credential
reuse, tenant/owner boundaries, tombstones, later erasures, repeated imports, and paused work.
The fuller fixture settles one synthetic Woo gateway refund and round-trips its
native identity, observations, consent withdrawal, and actual evaluation record.
Export/import does not add another source refund or gateway movement.

```sh
python3 tools/dev_tests.py --files tests/development/merchant-portability.test.mts
```

This is bounded local development evidence. Full regression, connected-provider
qualification, live merchant migration, and formal prerequisite acceptance remain
separate. No release or independent-machine observation is inferred.

## Medusa business transfer readiness

The transfer API above covers the SQLite diagnostic. The selected commerce
application uses Medusa and PostgreSQL. Its operation-journal recovery rehearsal
restored a database backup and applied separately retained erasures and refusal
identities for the same installation before serving traffic. A separate rehearsal
carried forward a verified installation uninstall into an older backup. Both
rehearsals retired the older operation and refused its original UUID and a new
original. Hold the restored database offline until the operator can reconcile the
current privacy facts, including whether the installation was uninstalled, from
records outside that backup. A destination operated by a buyer still needs a
transfer contract, a rehearsal, and an acceptance decision.

| Responsibility | Evidence required before transfer |
| --- | --- |
| Rifare application and business | Inventory the source, domains, deployments, merchant contracts, data, licenses and support assets. Have the receiving operator deploy the pinned application, receive alerts and recover it from a backup using the retained runbooks. |
| Medusa commerce and PostgreSQL journal | Rehearse a paused import with an exact source revision and the current privacy facts held outside the backup. Reconcile catalog, stock, carts, orders, payments and unresolved originals. Prove erasure, holds and refusal identities survive the transfer and recovered work cannot replay a financial or physical effect. |
| Supabase authentication | Record the buyer's operational custody and qualify the destination Rifare login, account recovery, client configuration and session revocation. Preserve the separate Rifare and ElevenID clients and actor bindings. |
| ElevenID trust and delegated authority | Disclose the continuing subscription and the provider responsibilities. Activate the destination's authorized trust and delegation bindings through ElevenID, then prove status and revocation before protected commerce resumes. |
| Connected commerce accounts | Inventory provider accounts and on-call contacts. Obtain the required account transfer or separately provision destination access. Reconcile the original provider outcomes before enabling destination execution. |

### Receiving-operator rehearsal

1. Agree on the destination host, operator, allowed ingress, and the source
   commit and dependency lock to rehearse. Bring up the compiled Medusa
   application on an isolated PostgreSQL database using the
   [HTTPS staging profile](DEVELOPMENT.md#https-staging-candidate).
2. Take a logical backup from the paused synthetic source and restore it to a
   fresh destination. Have the receiving operator run migrations, sign in to
   Admin over HTTPS, and verify anonymous access is refused. Keep application
   session secrets and the journal privacy key in approved custody.
3. Reconcile current erasures, holds and uninstall state from outside the
   backup. Apply the exported refusal identities through the journal's
   authorized privacy owner. Verify reconciliation and replay refusal before
   opening the destination to users or workers.
4. Record the source and destination application revisions, backup digest,
   migration results, reconciliation results and approvals. Rehearse switching
   traffic back to the paused source. Resolve unknown payment and fulfillment
   outcomes before any traffic cutover can enable those effects.

Acceptance requires an independently operated target rehearsal with a receiving
operator, authorized merchant and evaluator workflows, evidence of usage and
retention, and an exercised rollback and support handover. The current evidence
covers a synthetic local restore and operator sign-in through a loopback HTTPS
proxy before and after restore. A connected delegated purchase, deployed
rollback and independently operated buyer rehearsal remain open.

At development `1af53ea`, a separate disposable PostgreSQL rehearsal exercised
refusal transfer after a synthetic payment provider returned but before a payment
row was committed. The existing database reconciled the record without changing
its original attempt timestamp. A fresh restored receiver upgraded an older
refusal record and accepted repeated imports idempotently. An incomplete import
with the attempt field omitted was rejected and left no journal row. The transfer
left zero login-capable execution roles and granted no new execution permission.

See the [operation journal work record](../work/records/COMMERCE-OPERATION-01.md),
[identity application contract](IDENTITY-APPLICATION-CONTRACT.md) and
[operator runbooks](OPERATOR-RUNBOOKS.md).
