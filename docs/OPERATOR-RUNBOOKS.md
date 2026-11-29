# Rifare operator runbook

Use this guide for the compiled Medusa application and its PostgreSQL
database. Keep staging restricted to authorized operators and testers.
The deployment operator, identity provider owner and delegated-use operator
each own their respective configuration and credentials.
[HTTPS staging setup](DEVELOPMENT.md#https-staging-candidate)

## Application or database unavailable

1. Check `GET /health` and `GET /ready` at the configured HTTPS origin.
   If only readiness fails, verify the configured database, migration state
   and runtime role's read access to the product and operation tables.
   If both checks fail, inspect the reverse proxy and the loopback listener.
   Preserve the affected revision, observed times and HTTP statuses.
2. After recovery, verify anonymous Admin access returns 401. Sign in
   as the staging operator, read a known catalog record, and verify that
   checkout, payment, refund and cancellation still return their 503 holds
   using the staging fixtures.
3. If stopping the candidate is required, pause writes. Use the previous
   build with the current database and media only if that exact pairing
   passed rehearsal. If recovery needs an older backup, preserve the
   current data for reconciliation before changing traffic.
   [Restore and rollback procedure](DEVELOPMENT.md#restore-and-cutover)

## Customer sign-in or approval interrupted

- If customer sign-in fails, verify the exact configured HTTPS callback
  and issuer with the identity provider owner. Inspect status and timestamp
  evidence. Keep callback codes, tokens and secrets out of incident
  records. Operator sign-in is a separate Admin flow.
  [Hosted identity prerequisites](EXTERNAL-CUSTOMER-IDENTITY.md#hosted-provider-prerequisites)
- If a signed-in shopper loses an approval response, use **Check approval
  request** for the retained original. Preserve the original command ID
  and recorded status. Where the request or receipt is missing, recovery
  depends on the selected provider binding. Keep an uncertain original
  available for recovery without submitting a replacement request.
  [Storefront approval and recovery](NATIVE-DELEGATED-CONTINUATION.md#storefront-approval-entry)

## Payment or order outcome uncertain

Preserve the original operation, order and payment identifiers and the
observed outcome. Have the authorized commerce and payment operators
compare the native records with the provider's original outcome before
resuming execution. The current Admin refund and cancellation holds are
`RIFARE_REFUND_RECONCILIATION_UNQUALIFIED`. A workflow error can follow a
provider refund while native bookkeeping remains incomplete. Keep the
operation held when the provider outcome or bookkeeping is unresolved.
[Native refund and cancellation evidence](QUALIFICATION.md#native-post-purchase-coverage)

## Restore or receiving-operator cutover

1. Pause writes and retain the original database, catalog media and
   application revision. Restore PostgreSQL and the paired catalog media
   into a separate destination with restricted ingress. Give migration,
   runtime and backup access to the corresponding operator roles.
2. Before opening access, have the authorized privacy operator reconcile
   current erasures, holds, uninstall state and refusal identities from
   outside the backup. Verify original-operation replay is refused. Confirm
   that the receiving operator can sign in, retired accounts and prior
   sessions are refused, and a restored catalog image matches the source
   bytes. For a new origin, verify catalog media URLs after native Admin
   updates.
3. Exercise interruption and rollback on the assigned host. Record the source
   and destination revisions, backup digest, restore checks, commerce holds,
   outstanding provider outcomes and operator sign-off.
   [Restore and cutover](DEVELOPMENT.md#restore-and-cutover) ·
   [Receiving-operator acceptance](MERCHANT-PORTABILITY.md#receiving-operator-rehearsal)

### Restore a journal hold recorded after backup

Use the authorized privacy operator and current custody records outside the
snapshot to match the installation, customer and exact original operation.
While the destination remains offline, apply a verified active hold with
the restored row's revision, before reconciling erasure or uninstall.
Hold application needs the retained operation and its subject binding.
Keep the destination offline and escalate a missing row, missing evidence
or conflicting identity to the privacy owner.

Reconcile erasure through the journal service and verify the held operation
is retired, remains available to the privacy owner and refuses replay.
Keep held records out of a minimized refusal import. When a later release
is authorized, use the current row revision and verify that retained
personal fields are minimized and the original refusal survives.
[Local journal restore evidence](../work/records/COMMERCE-OPERATION-01.md#restore-of-a-current-privacy-hold)

The removed SQLite operator drills and migration coordinator are preserved
in the pre-simplification revision.
[Historical SQLite runbooks](https://github.com/burdettadam/rifare/blob/9b2fbec0e2d831e0b5e26254d01df5c844327b69/docs/OPERATOR-RUNBOOKS.md)
