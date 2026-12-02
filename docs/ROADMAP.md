# Remaining work

Medusa/PostgreSQL is the only application path. The owner authorized removing
the older diagnostic application before complete scenario equivalence (ADR-0093).

## Consolidated baseline

The December 1, 2026 audit found all 121 other remote branch heads integrated
into `development` at `22db6320703c0a7f1b6508a8640f3b79fbc13578`.
All 109 pull requests present at the start of the audit were merged. Retained
branch names and ahead counts do not represent an outstanding integration
queue: 54 heads are ancestors and 67 have the exact tree of their merged PR.
See the [consolidation record](../work/records/RIFARE-CONSOLIDATION-2026-12-01.md)
for the verification method and scope.

The active application is Medusa 2.23.1. The latest
[hosted staging record](../work/records/MEDUSA-HTTPS-STAGING-01.md#hosted-rifare-staging)
reports restricted Cloudflare ingress, hosted PostgreSQL with verified TLS,
branded shopper sign-in, cart preparation, checkout preview and the themed
storefront. These are recorded staging observations, not a fresh live check
or production acceptance.

No real payment provider is configured in the audited application. Stripe is
not enabled by the [runtime configuration](../apps/commerce-backend/src/config/local-commerce.ts).
Local payment evidence uses Medusa's System provider and disposable fixtures.
The [middleware holds](../apps/commerce-backend/src/api/middlewares.ts) still
block public checkout/payment effects and Admin refunds/cancellations.
Connected approval and real payment qualification remain separate gates.

## Next qualification work

1. Finish qualifying Rifare at `https://rifare-staging.elevenidllc.com`.
   Docker Desktop, the restricted Cloudflare route and the dedicated Supabase
   database have recorded operational evidence. The deployment operator verified
   the catalog, guest cart, branded shopper sign-in and a local restore of the
   hosted database. Verify the running revision and complete native Admin
   sign-in, then rehearse interruption
   and rollback during an agreed staging window.
   [Hosted staging evidence](../work/records/MEDUSA-HTTPS-STAGING-01.md#hosted-rifare-staging)
2. Qualify connected delegated approval. The delegated-use provider operator
   supplies the deployed HTTPS endpoint, enrolled Rifare machine caller, trust
   and grants in private custody. The managed credential owner supplies the
   signer integration. Run the
   [native continuation](NATIVE-DELEGATED-CONTINUATION.md) from the signed-in
   shop through receipt recovery. Keep the payment and order holds in place
   for this run.
3. Finish native delegated execution qualification: original-outcome recovery,
   privacy and stale-worker controls. Preserve the
   [scoped local results](QUALIFICATION.md) and resolve actual findings with
   focused verifiers. Configure and qualify the selected real payment provider,
   including original-outcome recovery after an interrupted charge or order
   and refund/cancellation reconciliation, before enabling effects.
   Keep production and unqualified public effects held until the applicable
   authority, provider, deployment and release gates are satisfied.
4. Qualify commercial transfer and production. The release owner
   must resolve [dependency and Admin distribution rights](QUALIFICATION.md#standalone-runtime-dependency-review),
   verify production isolation and durability, and obtain receiving-operator and
   production acceptance. The [post-purchase coverage](QUALIFICATION.md#native-post-purchase-coverage)
   records the native workflows exercised and the remaining refund, support and
   loyalty work.

Older milestone packets and architecture recovery documents preserve detailed
product requirements and history. Their retired SQLite implementations and
qualification harness are no longer development prerequisites. Missing features
must be implemented against Medusa, not revived in a parallel engine.
