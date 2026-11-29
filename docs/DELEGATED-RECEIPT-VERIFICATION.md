# Delegated receipt verification

Rifare verifies signed delegated receipts in the Medusa operation journal.
`createAuthorityReceiptVerifier` builds a verifier from server-owned trust.
`verifyAuthorityReceipt` checks the receipt for the current original, then
retains the first verified evidence in PostgreSQL. `recoverVerifiedAuthorityReceipt`
rechecks the retained bytes against the current native context.

The verifier pins the issuer, purpose, key and algorithm, organization,
managed machine, represented subject, KEY thumbprint, policy, status issuer
and spending ceiling. The journal derives the grant and operation from the
retained START and the nonce from the verified authorization request. The
receipt must match the original cart, current ownership and time bounds.
When the journal has a retained finalization, it also checks the receipt
identity, digest and expiry against the retained result.

The JOSE adapter verifies the original compact bytes for ES256/P-256 and
EdDSA/Ed25519 using pinned public JWKs. Strict parsing rejects duplicate
members, malformed encoding and noncanonical numeric values. Receipt
verification records evidence only. Current authority consumption and
commerce execution have their own gates.

[Native receipt admission](decisions/0086-native-delegated-receipt-admission.md)
describes the claim profile, recovery and privacy checks.
[Native continuation](NATIVE-DELEGATED-CONTINUATION.md) covers the proof and
finalization flow. [ADR-0068](decisions/0068-native-receipt-verification.md)
preserves the original checkout-binder design.

## Local checks

Install the locked dependencies using the [development guide](DEVELOPMENT.md).
Run `npm run check` for the retained synthetic signature and native configuration
checks.

Obtain the pinned Protocol example separately through authorized source access.
Place the exact bytes at the ignored `local_fixture` path in
[provider-source.v1.json](../tests/fixtures/delegated-receipts/provider-source.v1.json).
`npm run test:provider-vectors` checks the pinned SHA-256 and runs three cases
covering original ES256 and EdDSA signatures and changed payload and signature
bytes. The upstream vector is a synthetic example with fixed historical
timestamps and stays in local custody.

The [qualification record](../work/records/RCG-4B-C8.md#upstream-signature-example)
tracks source and compiled results for this example. The real provider endpoint,
caller enrollment, current grant state and commerce effects still require
connected qualification.
