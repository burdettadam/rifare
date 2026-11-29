# Merchant portability

Rifare transfers the Medusa application and its PostgreSQL and catalog data
to a receiving operator. The operator needs a transfer agreement, control
of the destination and its access, and a rehearsal before accepting custody.
Keep the original installation available during the rehearsal.

| Responsibility | Evidence required before transfer |
| --- | --- |
| Rifare application and business | Inventory source, domains, deployments, merchant contracts, data, licenses and support assets. The receiving operator deploys the pinned application, receives alerts and restores from a backup. |
| Medusa commerce and PostgreSQL journal | Reconcile catalog, stock, carts, orders, payments and unresolved originals on the destination. Verify current erasure, holds and durable refusal identities before admitting work. |
| Supabase authentication | Confirm destination custody and the registered Rifare client. Qualify customer login, account recovery and session revocation. Preserve separate Rifare and ElevenID clients and their actor bindings. |
| ElevenID trust and delegation | Disclose the continuing subscription and provider responsibilities. Qualify the destination's authorized managed caller, trust, approval recovery and revocation. |
| Payment and fulfillment providers | Verify the account transfer or destination enrollment and on-call ownership. Reconcile original provider outcomes before enabling effects. |

## Receiving-operator rehearsal

1. Agree on the destination host, operator, restricted ingress and exact
   HTTPS origin. Record the source revision and dependency lock. Deploy
   the compiled application against isolated PostgreSQL.
   [HTTPS staging setup](DEVELOPMENT.md#https-staging-candidate)
2. Pause writes on the synthetic source. Take its logical backup and
   catalog media together, then restore them into a fresh destination.
   Run the applicable migrations, rotate session secrets and verify Admin
   access through the receiving operator's account. Confirm that previous
   sessions and accounts retired for cutover are refused. Verify the
   restored catalog image and update absolute media URLs if the receiving
   origin changes.
   [Restore and cutover](DEVELOPMENT.md#restore-and-cutover)
3. Keep receiving traffic and worker admission paused. Have the privacy
   owner match current records from outside the backup to the destination.
   Apply verified active holds before reconciling later erasures or
   uninstall. Apply the current minimized refusal records through the
   authorized journal service and verify replay refusal. Keep the
   application's session secrets and journal privacy key in approved
   custody.
   [Journal hold restore procedure](OPERATOR-RUNBOOKS.md#restore-a-journal-hold-recorded-after-backup)
4. Rehearse interruption and rollback. Preserve the current database if
   the candidate accepted writes and reconcile those writes and current
   refusal records before switching to an older database. Record the exact
   source and destination revisions, backup and media digests, observed
   checks, unresolved provider outcomes and operator sign-off.
   [Operator recovery procedures](OPERATOR-RUNBOOKS.md)
5. Obtain receiving and release acceptance for the exact deployment,
   including distribution terms, support handover, authorized merchant
   and evaluator workflows, and evidence of usage and retention.
   [Release qualification](QUALIFICATION.md)

## Verified evidence

Local rehearsals exercised PostgreSQL restore, catalog media at the same and
a different origin, and receiving-admin access and session rotation. A
Medusa 2.23.0 rollback booted against the upgraded 2.23.1 database and read
the draft created after the upgrade.
[Staging evidence](../work/records/MEDUSA-HTTPS-STAGING-01.md#receiving-operator-database-restore)

The native journal tests also restored current erasure and uninstall
refusals. A hold recorded after backup preserved held data during erasure
on the restored database. An authorized later release removed personal
fields and kept replay refusal. A separate synthetic payment trial preserved
the original attempt timestamp through restore and rejected an incomplete
refusal.
[Journal evidence](../work/records/COMMERCE-OPERATION-01.md)

Independent receiving-operator acceptance, hosted rollback, connected
identity and delegated approval, and live payment and fulfillment
reconciliation remain open.

[Historical SQLite merchant portability](https://github.com/burdettadam/rifare/blob/9b2fbec0e2d831e0b5e26254d01df5c844327b69/docs/MERCHANT-PORTABILITY.md)
