# Remaining work

Medusa/PostgreSQL is the only application path. The owner authorized removing
the older diagnostic application before complete scenario equivalence (ADR-0093).

1. Finish native delegated checkout: original-outcome recovery, privacy and
   stale-worker controls; resolve actual findings with focused verifiers.
2. Obtain the real provider endpoint and enrolled Rifare caller from the provider
   worker, then qualify the connected identity/delegation path. Shared login alone
   does not authorize a purchase.
3. Connect [guest cart preparation and shop sign-in](DEVELOPMENT.md#customer-catalog)
   to account setup, cart association, and the qualified checkout flow.
   Map returns, exchanges, order changes,
   support and loyalty requirements to upstream capabilities.
4. Qualify deployment, durability, receiving-operator transfer, dependency/license
   obligations and production acceptance before enabling real commerce effects.

Older milestone packets and architecture recovery documents preserve detailed
product requirements and history. Their retired SQLite implementations and
qualification harness are no longer development prerequisites. Missing features
must be implemented against Medusa, not revived in a parallel engine.
