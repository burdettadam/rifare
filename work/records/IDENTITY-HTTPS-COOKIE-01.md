# HTTPS OIDC browser binding

This dependent change prepares the external-customer callback cookie for a future
HTTPS Medusa deployment. The validated `RIFARE_WEB_ORIGIN` determines its `Secure`
attribute. The cookie remains host-only, `HttpOnly`, `SameSite=Lax`, and scoped to
`/auth/customer/external-oidc`. Disposable loopback HTTP keeps its existing
non-`Secure` behavior.

The focused browser-cookie test passed both HTTP and HTTPS cases. `npm run check`
passed TypeScript and 160 development tests with Git's OpenSSL on `PATH`. The
Medusa build passed with an explicit synthetic local profile and no live provider
or database connection. The first broad check used Strawberry OpenSSL and failed
while generating unrelated local TLS fixtures; the documented Git OpenSSL path
resolved that fixture setup failure.

This does not enable a production profile, register an OAuth client, qualify a
public HTTPS proxy, or deliver a storefront session. Those remain separate gates
before the existing commerce holds can change.

## Browser binding renewal

A valid sign-in start now sets a fresh 300-second cookie lifetime. An existing
valid binding retains its value so the same browser can complete both pending
flows. Each state keeps its own expiry and
can be consumed once.

TypeScript and all 163 development tests passed. The focused HTTPS test
verified renewal keeps the same value, lifetime and Secure host-only scope.
The native verifier passed 29 checks using Medusa HTTP, disposable
PostgreSQL and a synthetic provider. This included two overlapping starts
with an established binding, one-use callbacks, wrong-browser refusal,
and the unchanged commerce holds. The disposable database was retired.
Independent authority and regression reviews cleared the source change.
Hosted sign-in remains open.

## Shop sign-in

The opt-in shop callback uses the native Medusa credential and returns to
`/shop` with an HttpOnly cookie. A local Chromium run with the synthetic
provider passed sign-in, reload and sign-out. The page never received the
credential in page JavaScript or script-accessible storage. The HTTPS response check
verified the Secure host-prefixed cookie and refused a native MFA challenge
response without issuing a cookie.

The compiled native verifier passed 34 checks with disposable PostgreSQL.
It covered concurrent shop and API callbacks, failed shop login, expiry,
duplicate cookies, current association withdrawal, local sign-out and
the retained commerce holds. All rehearsal databases were retired.
Hosted consent and cart association in the shop remain open.

## Shop account setup

The compiled verifier passed 37 native identity checks. Concurrent setup
requests created one associated Medusa customer and left the same-email guest
record separate. A different provider subject using the registered email
received a generic refusal. Setup also refused stale verified email, missing
Origin, and caller-supplied values.

Chromium completed account setup with the success response withheld. Reload
showed the fresh sign-in requirement without replaying setup. The next OIDC
flow returned the associated customer session. Local sign-out and the
existing commerce holds still passed. The disposable database was retired.
