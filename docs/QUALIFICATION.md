# Qualification boundaries

`npm run check` supplies development feedback for the current Medusa/shared
code. Native backend verifiers supply scoped local database/HTTP observations.
Neither is connected-provider, settlement, physical durability, distribution,
commercial-transfer or production acceptance.

The owner retired the replaced SQLite code and its old qualification framework
under ADR-0093. Removed tests are retired, not passed. Historical test totals,
source/component inventories and artifacts do not qualify the simplified tree.
The original interrupted run remains recorded as failed and partial. Two
subsequent local runs at `7c3ad84` and `f82940d` passed all twelve named
recovery states using the same compiled application from `1af53ea`. The
intervening commits changed documentation only.

- Seven states before a payment attempt passed 35 verification phases and 21
  restores: claim commit, activation commit, order only, order-to-cart link
  only, order-to-payment link only, cart completed only, and pre-payment.
- Five later states passed 25 phases and 15 restores: provider admission,
  provider return, payment commit, completion with lost acknowledgement,
  and observed completion.

Each state exercised export, hold and erasure, restored recovery, erasure
reconciliation, and uninstall reconciliation. The verifier checked that
existing native effects stayed unchanged during these operations and that
payment-attempt markers remained present or absent as recorded at each
boundary. All 48 disposable databases were retired. No login-capable
execution roles remained. This evidence covers the named local states.

On the same compiled application, the local run at `a537325` also exercised
two deliberate privacy faults on fresh restores. PostgreSQL refused removal
of the original order fingerprint and of the recorded payment-attempt
timestamp. Unmodified restores from the same backups passed privacy erasure.
The 26 native claim checks passed, including the concurrent claim that
issued exactly one worker and restart recovery that refused a second
dispatch. A stale completion resumed after worker revocation and recovery,
then failed before any write to the 31 inspected commerce tables or any
payment-provider call. All eight databases from these checks were retired
and no execution role retained login.

Physical durability, broader C12 qualification, and connected
payment-provider acceptance remain open.

Before release, resolve actual native findings and qualify the real provider
endpoint/enrolled caller, customer journey, deployment isolation/durability,
privacy/restore, dependency/license obligations and receiving-operator transfer.
Preserve actual review/authorization gates; no routine edit requires rehashing
all installed vendor files or repeating every fault/restore campaign.

## Native post-purchase coverage

Use Medusa Admin and its native records for the ordinary merchant operations
covered below. The [compiled PostgreSQL rehearsal](../work/records/COMMERCE-ENGINE-03.md#current-medusa-post-purchase-coverage)
used the System payment provider and manual fulfillment. Public order and return
routes remain held.

| Requirement | Local native evidence | Work remaining |
| --- | --- | --- |
| Returns | Partial receipt restocked only the received unit. A separate partial refund was recorded on the original payment. | Qualify paid-unit allocation, mixed resolutions, and real carrier, warehouse and refund handling. |
| Exchanges | The draft left stock alone. Confirmation reserved one replacement on the original order. Receiving restocked only the returned unit. | Verify price differences, additional payment or credit, multi-step lineage and instant-exchange mandates. |
| Order changes | An equal-price edit replaced one unfulfilled item and moved its reservation. The order and payment IDs and order total stayed stable. A separate cancellation released its own reservation. | Verify price-changing edits, payment adjustments, and changes after fulfillment. |
| Claims and support | Native claims covered replacement reservation and release, receipt of a returned unit, and refusals for invalid items and quantities. Native order and fulfillment records give staff operational facts. | Restore verified case ownership, channel and message history, human handoff and governed outbound actions before enabling connected support. |
| Loyalty | Native promotions applied a price discount in the fixture. | Implement or integrate a qualified points ledger with accrual, reservation, redemption, reversal and original-outcome recovery. |

The refund verifier reproduced a provider success followed by a workflow error.
In the active-claim fixture, recovery under the original key after clearing the
claim recorded the missing bookkeeping once. In the canceled-order fixture,
repeating that key preserved one provider refund while bookkeeping remained
unresolved. Keep the original refund identity when investigating an uncertain
outcome and confirm the provider result before retrying. Live refunds require
original-outcome reconciliation with the selected payment provider, including
canceled orders.

Rifare returns `503 RIFARE_REFUND_RECONCILIATION_UNQUALIFIED` for Admin refund
and order cancellation requests. Operators can still read payments and orders.
The cancellation hold applies to all orders. In the captured-payment fixture,
native cancellation issued a refund before it failed on an active claim. After
the claim cleared, retry canceled the order and kept the original refund, with
the order credit still missing. Qualification must reconcile that original
refund and credit before enabling Admin cancellation with a real provider.

## Standalone runtime dependency review

At `12f2488`, the retained Windows standalone build from `1af53ea` had
943 entries in npm's installed-package inventory. Each installed manifest
existed and matched the version at its path in the committed lockfile.
`npm ls --omit=dev --all` exited with `ELSPROBLEMS` because
`@medusajs/ui` pulls `cva@1.0.0-beta.12`, whose optional TypeScript peer
requires 6.0 or later, while the runtime tree contains 5.9.3. The local
build and staging smoke passed with that dependency tree. Review support
for the selected dependency versions on the deployment platform.

At `ba1a864`, TypeScript 6.0.3 satisfied the peer requirement. The
application explicitly retained its existing strictness settings, including
strict null checks, and included Node ambient types. Windows typechecking
and all 164 development tests passed. The clean Linux x86-64 build used
Node 24.14.1 and npm 11.11.0 and produced a byte-identical standalone
lockfile. After installation in a separate runtime directory,
`npm ls --omit=dev --all` exited 0 with no peer problems. PostgreSQL
16.14 migrations and 30 Nginx HTTPS assertions passed, including
synthetic sign-in and account setup, authenticated Admin access, and the
checkout, payment, refund and cancellation holds. All three disposable
containers and their temporary build outputs were retired.

At `7a92d90`, the source install explicitly included the Medusa build
dependencies with `NODE_ENV=production` already set. The earlier
`c4983ef` attempt under that environment omitted `ts-node` and failed to
load the TypeScript config. With the revised install, the Linux amd64
build, relocated production install with `--omit=dev`, and production
dependency check passed. The standalone lock matched the source lock.
Independent regression review cleared the install command.

The pinned Protocol fixture matched its recorded Git blob and SHA-256.
All three upstream signature and tampering checks passed. Windows
typechecking and 164 development tests passed on `c4983ef`. A standalone
native run at that revision reached 15 continuation checks before
failing a request observation time check. The `7a92d90` run passed all
19 continuation checks with synthetic mTLS, including lost proof and
FINALIZE acknowledgement recovery. Its separate payment suite passed
five checks before a request currentness refusal. All disposable
databases, containers, and build mounts were retired. The pinned
Protocol fixture stayed in its existing local custody.

The Linux reruns exposed a separate signer deadline test that compared
a relative timer callback against the wall clock. The verifier now
checks elapsed time using a monotonic clock and requires at least one
second of signing time in the fixture. Runtime code is unchanged.
Independent regression review identified the minimum-window check.

The exact `6a42540` standalone build passed all 19 continuation checks
and 29 historical payment checks on Linux amd64 with PostgreSQL 16.14.
This covered lost proof and FINALIZE acknowledgements, concurrent payment
observation, deferred commit, fresh-process recovery, and privacy
refusals. A preceding rerun passed all 29 payment checks on `9fa7ef1`.
Other attempts stopped at different currentness guards. A subsequent
diagnostic run captured a backward PostgreSQL timestamp in the proof
guard on this Docker Desktop environment. The [staging work record](../work/records/MEDUSA-HTTPS-STAGING-01.md#clock-regression-during-native-qualification)
records the measured refusal and distinguishes the other intermittent
failures. All disposable containers and temporary mounts were retired.

At `dec6464`, `npm audit --omit=dev --json` for the standalone server
received HTTP 200 from the public npm advisories endpoint, exited 0,
and reported zero findings on November 29, 2026 UTC. This is a point-in-time
check of the locked npm graph. Recheck the selected release candidate and
deployment platform before release.

The exact `77aecd5` Linux amd64 build also passed on the documented
minimum Node version, 22.22.0, with bundled npm 10.9.4. The fixture matched
the downloaded binary archive to the published SHA-256. A clean source
install, all 165 development checks, the standalone build, and a
relocated production install passed. The production dependency tree
check exited 0. The public npm advisory check reported zero findings
on November 29, 2026 UTC.

The unprivileged runtime used the same Node version as the build.
PostgreSQL 16.14 migrations and 25 local Nginx HTTPS checks passed,
including Admin sign-in, catalog upload and restart, and the checkout,
payment, refund, and cancellation holds. All four disposable containers
and the memory-backed build, media, and toolchain volumes were retired.
Hosted qualification and distribution rights remain open.
[Node.js 22.22.0 release and checksums](https://nodejs.org/en/blog/release/v22.22.0)

Five installed manifests lacked a declared license field. One of those,
`connect-dynamodb`, included `LICENSE.txt`. The four Medusa Admin
packages with missing fields were `admin-bundler`, `admin-sdk`,
`admin-shared`, and `admin-vite-plugin`.

The Medusa 2.23.0 runtime also contained `@medusajs/rbac`,
`@medusajs/auth-oidc`, and the compiled
`@medusajs/medusa/dist/modules/rbac.js` and
`@medusajs/framework/dist/http/middlewares/authorize.js`. These paths
correspond to source listed in Medusa's version-pinned Enterprise
Materials notice, which expressly includes compiled and bundled copies.

The exact `abec6d5` Linux amd64 staging build retained both packages and
nine named compiled Medusa files from the notice. Those files included
the RBAC and OIDC module entries, framework authorization middleware
and helpers, RBAC migration scripts, and the Admin SDK role and policy
modules. The bundled Admin also contained eight emitted chunks with
rendered code from the dashboard's role and policy modules. An audit-only
bundle observer reported those inputs, and SHA-256 matched across all
444 Admin output files between the ordinary and observed builds. Both
builds used the disabled RBAC settings. The initial inventory expected
nine matching Admin chunks and stopped after finding eight. The rerun
retained the actual count. Both disposable builds were retired.

The four Admin manifests with missing license fields also lacked a
top-level license or notice file in this tested install. Exact paths and
digests are retained in local evidence for the release owner. The
[Medusa 2.23.0 root LICENSE](https://raw.githubusercontent.com/medusajs/medusa/v2.23.0/LICENSE)
and Enterprise notice describe the source and compiled material scope.

Before approving deployment or distribution, the release owner must
verify the applicable rights for the exact backend and Admin output, or
qualify a supported build whose included material is covered by its
license terms. The local inventory does not establish entitlement,
full bundle attribution, or vulnerability clearance.
[Medusa 2.23.0 Enterprise Materials notice](https://raw.githubusercontent.com/medusajs/medusa/v2.23.0/ENTERPRISE-LICENSE.md)

## Medusa 2.23.1

Medusa's revised Enterprise notice covers three packages. The exact
standalone runtime installed `@medusajs/auth-oidc`, `@medusajs/rbac`
and `@medusajs/audit` at 2.23.1. Each manifest points to its own
license file. The Medusa, framework and dashboard manifests declare
MIT. Medusa's maintainer says the standard distribution can be installed
and run normally as core without activating Enterprise options. The
release owner still needs to review the terms for redistribution of the
exact artifact, including the three packaged dependencies.
[Medusa maintainer clarification](https://github.com/medusajs/medusa/pull/17990)
[Medusa 2.23.1 Enterprise notice](https://raw.githubusercontent.com/medusajs/medusa/v2.23.1/ENTERPRISE-LICENSE.md)

The regenerated application lockfile changed 139 versions and added 17
and removed 13 package paths, including toolchain updates to Vite and
Rolldown. The patched Admin login and product inputs and the local
System payment fixture's upstream provider input matched the previous
release byte for byte. See the
[staging work record](../work/records/MEDUSA-HTTPS-STAGING-01.md#medusa-2231)
for exact-candidate qualification.

The relocated minimum-Node build from `27b31ec`
contained the three packages' individual `LICENSE` files. Each matched
the corresponding file in the upstream 2.23.1 source tag byte for byte.
Four Admin packages still omit both a manifest license and a top-level
notice in the install. Their version-tagged source manifests are under
`packages/admin`, outside the three Enterprise directories. The versioned
root license and Enterprise notice put the Admin integration code within
the MIT scope. These source and installed-file observations support the
release owner's attribution review. The exact distribution still needs
rights and notice review for all bundled material.
[Medusa 2.23.1 Admin source](https://github.com/medusajs/medusa/tree/v2.23.1/packages/admin)
[Medusa 2.23.1 root license](https://raw.githubusercontent.com/medusajs/medusa/v2.23.1/LICENSE)
