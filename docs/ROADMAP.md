# Remaining work

Medusa/PostgreSQL is the only application path. The owner authorized removing
the older diagnostic application before complete scenario equivalence (ADR-0093).

1. Finish native delegated checkout: original-outcome recovery, privacy and
   stale-worker controls; resolve actual findings with focused verifiers.
2. Qualify Rifare on the assigned Docker Desktop host at
   `https://rifare-staging.elevenidllc.com`. The database operator supplies the
   isolated PostgreSQL destination and separate migration and runtime logins.
   The Cloudflare operator supplies the Rifare tunnel and restricted Access policy.
   The Rifare deployment operator then runs the
   [hosted staging checks](DEVELOPMENT.md#https-staging-candidate), including
   interruption and restore, and confirms the exact callback with the identity
   provider owner. The [staging record](../work/records/MEDUSA-HTTPS-STAGING-01.md)
   covers the local Docker and TLS rehearsals.
3. Qualify connected delegated approval. The delegated-use provider operator
   supplies the deployed HTTPS endpoint, enrolled Rifare machine caller, trust
   and grants in private custody. The managed credential owner supplies the
   signer integration. Run the
   [native continuation](NATIVE-DELEGATED-CONTINUATION.md) from the signed-in
   shop through receipt recovery. Keep the payment and order holds in place
   for this run.
4. Qualify real commerce effects and commercial transfer. The release owner
   must resolve [dependency and Admin distribution rights](QUALIFICATION.md#standalone-runtime-dependency-review),
   verify production isolation and durability, and obtain receiving-operator and
   production acceptance. Before enabling effects, qualify the real payment
   provider and verify original-outcome recovery after an interrupted charge or
   order. The [post-purchase coverage](QUALIFICATION.md#native-post-purchase-coverage)
   records the native workflows exercised and the remaining refund, support and
   loyalty work.

Older milestone packets and architecture recovery documents preserve detailed
product requirements and history. Their retired SQLite implementations and
qualification harness are no longer development prerequisites. Missing features
must be implemented against Medusa, not revived in a parallel engine.
