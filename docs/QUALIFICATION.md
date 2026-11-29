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
Physical durability, the broader C12 fault qualification, and connected
payment-provider acceptance remain open.

Before release, resolve actual native findings and qualify the real provider
endpoint/enrolled caller, customer journey, deployment isolation/durability,
privacy/restore, dependency/license obligations and receiving-operator transfer.
Preserve actual review/authorization gates; no routine edit requires rehashing
all installed vendor files or repeating every fault/restore campaign.
