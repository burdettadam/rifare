# Rifare consolidation - December 1, 2026

## Scope and baseline

The owner authorized auditing and consolidating completed Rifare work. The
audit used the complete remote branch inventory and GitHub pull-request
collection, with `development` at
`22db6320703c0a7f1b6508a8640f3b79fbc13578` (merged PR #109).
This is the starting snapshot, before the documentation PR for this record.
The date is America/Denver; the audit ran on December 2 UTC.

## Integration result

| Check | Result |
| --- | --- |
| Remote branches, excluding symbolic `origin/HEAD` | 122, including `development` |
| Other heads directly reachable from `development` | 54 |
| Other heads matching their merged PR's complete Git tree | 67 |
| Unaccounted branch heads | 0 |
| Existing pull requests | 109, all merged into `development` |
| Open or closed-unmerged pull requests | 0 |

For each direct ancestor, `git merge-base --is-ancestor` succeeded against
the recorded baseline. For every other head, the audit matched both the
PR's branch name and exact head SHA, checked its merged state and target,
compared the complete Git trees at the branch head and recorded merge commit,
and verified that merge commit was an ancestor of the baseline. Every PR
merge commit was reachable from the baseline. A second independent review
confirmed the classification.

The full-tree comparison accounts for squash merges, including multi-commit
branches for which individual patch equivalence or ahead counts are
insufficient. No audited remote feature branch is missing from development's
integration history. Existing branch refs remain available; no history or
branch deletion is needed.

Representative integrated changes:

| Work | Merged pull request |
| --- | --- |
| Medusa 2.23.1 | [#86](https://github.com/burdettadam/rifare/pull/86) |
| Docker staging image | [#99](https://github.com/burdettadam/rifare/pull/99) |
| Private Cloudflare origin | [#100](https://github.com/burdettadam/rifare/pull/100) |
| Verified hosted PostgreSQL TLS | [#101](https://github.com/burdettadam/rifare/pull/101) |
| Hosted staging observations | [#106](https://github.com/burdettadam/rifare/pull/106) |
| Branded shopper sign-in | [#107](https://github.com/burdettadam/rifare/pull/107) |
| Vehicle negotiation demo | [#108](https://github.com/burdettadam/rifare/pull/108) |
| Storefront theme | [#109](https://github.com/burdettadam/rifare/pull/109) |

Earlier commerce, RCG, identity, operation-journal, payment-binding and
execution-fence branches are already ancestors, as are the older publication,
portfolio, `main` and drop-off-handoff refs. Their historical implementations
do not supersede the Medusa-only retirement decision in ADR-0093.

## Readiness reconciliation

Current source and the latest hosted staging observations supersede older
pending-state paragraphs for the same scoped work. Historical results stay
bound to their recorded candidates; this audit did not rerun hosted flows.

| Area | Evidence and remaining boundary |
| --- | --- |
| Runtime | Medusa 2.23.1 and PostgreSQL are the only active application path. |
| Hosted staging | The [latest staging record](MEDUSA-HTTPS-STAGING-01.md#hosted-rifare-staging) reports restricted Cloudflare access, hosted database migrations over verified TLS, role separation and a local restore of a hosted schema archive. |
| Shopper experience | Later sections of that record report branded sign-in, guest-cart claim, address and shipping selection, checkout preview and responsive theme checks. The hosted checkout observation recorded zero orders and payments. |
| Merchant access | Admin shell availability and a private invitation are recorded. Authenticated native Admin sign-in at the hosted target remains open. |
| Delegated approval | Native continuation/recovery has scoped local evidence. The connected run still needs the provider-signed caller certificate, endpoint, enrollment/trust, test grant and managed proof signer. |
| Payments | The [active configuration](../../apps/commerce-backend/src/config/local-commerce.ts) does not enable Stripe or another real payment provider. Existing local payment evidence uses the System provider and disposable fixtures. |
| Protected effects | [Middleware](../../apps/commerce-backend/src/api/middlewares.ts) retains checkout, payment-hook, public order/return, and Admin refund/cancellation holds. Authenticated sign-in does not supply purchase authority. |

The [roadmap](../../docs/ROADMAP.md) now starts with hosted Admin acceptance
and interruption/rollback, followed by connected delegated approval, native
execution and real payment-provider qualification, and production/transfer
acceptance. Other workers retain ownership of Supabase and ElevenID provider
deployments. No payment, deployment or infrastructure change was made in this
consolidation pass.

## Verification in this pass

The complete branch/PR reconciliation passed. Dependency installation used
the committed locks with lifecycle scripts disabled. On Node 24.22.3 and
npm 11.19.1, `npm run check` passed TypeScript checking and all 168 retained
development tests, with zero failures, cancellations or skips.
`git diff --check` passed. The reviewed changes are documentation only;
builds, native database verifiers, private provider vectors and hosted flows
were outside this pass. No hosted Actions run was dispatched.

The readiness documentation received an independent source/evidence review.
Historical Python/Rust/frontend totals and the retired SQLite suite do not
qualify the current application. These local results establish development
feedback for the audited source, without upgrading connected-provider,
payment, release or production acceptance.
