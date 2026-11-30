# Medusa HTTPS staging candidate

## Compiled sign-in candidate

The exact post-renewal source at `6a8e73e` built the standalone backend,
Admin, and all nine shared authority modules. The runtime builder verified
103 Admin entry assets. The compiled lockfile matched the source lockfile
byte for byte, so the existing offline-installed dependencies were reused.
Selected output fingerprints are retained with the local build evidence.

The compiled identity verifier passed all 29 checks against a disposable
PostgreSQL database and a synthetic provider. A separate loopback run with
the staging profile migrated a fresh database and returned 200 for health
and Admin. Checkout completion with a disposable Store key returned the
503 identity hold. Both databases and their test processes were retired.
Hosted HTTPS and connected-provider checks remain open.

## Optional customer catalog

The compiled `/shop` route returned 404 with no publishable key configured.
With a disposable channel key, the native Store API supplied 25 published
products across two pages. Browser checks verified unique products, draft
and other-channel exclusion, keyboard pagination, retry after a failed
page request, title rendering as text, and a 375 px layout. All catalog
requests in the browser rehearsal were same-origin GETs. The fixture
database and process were retired.

The catalog setup uses Medusa's native channel filtering. The
[development guide](../../docs/DEVELOPMENT.md#customer-catalog) records
the single-channel behavior. Hosted storefront and purchase checks remain open.

The product detail increment passed the compiled browser rehearsal. A product
opened from page two showed its description as text and its Medusa variant
name. Back to shop returned to page two. Direct links to a draft and a
different-channel product received 404 from the native detail endpoint.
An invalid product ID showed the unavailable state without making a Store API
request. The browser and disposable databases were retired.

With the optional region and channel configured, the compiled guest cart
rehearsal added a variant, retained its native quantity and subtotal on
reload, and removed the line. A withheld add response produced an
uncertain-result message and no automatic replay. The next read showed the
committed quantity. Synthetic completed or out-of-context responses were
discarded, and denied session-storage access stopped the write.
Native checkout and payment routes returned the existing 503 hold.
PostgreSQL contained zero orders, payment collections, or reservations.
The disposable database and process were retired. This covers local cart
preparation and leaves hosted sign-in, cart association, and purchase open.

The signed-in shop also supports a separate account-owned cart. It uses
native Medusa create and line workflows. The existing-cart operations
check current scope in the native write-lock path. A single scoped query
returns the cart without exposing contact or payment data. The public
guest-transfer route remains held because the installed transfer workflow
reads the cart before acquiring its write lock.

The compiled verifier passed 38 native checks, including cross-account and
guest-cart refusal, foreign-line refusal, channel selection, native pricing,
and the public transfer and completion holds. Chromium exercised separate
guest and account carts, reload, removal, and inspection after an uncertain
add response. The native database and fixture processes were retired.
The account recovery list now exposes open carts in the current customer,
region, and channel scope. The 39-check native run verified two pages,
minimal fields, and exclusion of completed, guest, and out-of-scope carts.
Chromium withheld a successful initial creation response, selected the exact
committed cart, then reopened it from a fresh tab. Recovery sent no write.
The disposable database and fixture processes were retired.

The signed-in cart totals review passed the 40-check compiled verifier.
The shop's exact decimal totals matched the native bearer observation.
The route refused guest, other-customer, wrong-region, wrong-channel, and
completed carts. Review left the native cart timestamp unchanged.
Chromium displayed pending shipping and 12.34 USD for the shippable
fixture. The old totals disappeared when removal started, and stayed
hidden after the successful mutation response was withheld. The first
fixture omitted a shipping profile. Both disposable databases were retired.

The delivery-address increment uses Medusa's locked account-cart workflow.
The first native fault probe found that an inline address without an ID
created a replacement row and left its reference in place on failure.
A separate attempt to attach a precreated row by ID received a duplicate
address error from Medusa. The revised path provisions a first cart address
through Medusa's inline update using only the country, then updates that
exact row. Later changes reuse the address after checking that no other
cart or billing field references it. Compensation restores the previous
address or deletes the exact first-address row before restoring methods.

The standalone build and all 163 development checks passed at `2d98d62`.
The compiled verifier passed 42 checks on local PostgreSQL. It observed
the native write before injecting a failure, verified that an existing
address and method were restored, and checked that a failed first save left
no new address row or cart reference. Shared address updates were refused
and later successful edits reused the same row. Chromium at 375 px
reopened a committed address after its response was withheld, without
replaying the write. The disposable database and fixture processes were
retired. Crashes and privileged concurrent imports were outside this run.

The account shop now lists and selects eligible native flat rates. A
disposable Medusa fixture used a sales-channel stock location, a US service
zone and the manual fulfillment provider. The standalone build, 163
development checks and 45 compiled checks passed. Native checks refused
foreign carts and stale quotes, verified that partial selection remains
pending, and preserved one profile's method while replacing another's.
The price fault changed the native rate after the quote check. Medusa
wrote the new rate, the shop rejected it, and compensation restored the
original method and exact totals. Chrome at 375 px reopened a selected
rate and reviewed the updated total after the success response was withheld.
The first browser harness run used a misencoded selector; the same action
passed with the correct character. Disposable databases and fixture processes
were retired. Calculated carrier and checkout payment qualification remain
open.

The shop's **Keep guest cart** action transfers the browser's proof-bound
guest cart under the native lock after sign-in. The 47-check compiled run
used disposable PostgreSQL and a synthetic OIDC peer. It preserved the
native cart and line IDs, resolved two competing accounts to one owner,
and verified that queued guest reads and edits refused after transfer.
Chromium rejected a stale handoff after a second tab changed the guest
cookie, then reopened a claimed cart through account recovery when the
success response was withheld. The temporary database and test runtime
were retired. Hosted acceptance remains open.

The account shop now has **Review checkout**. It builds the canonical
preparation command and compares it with the journal's serializable cart
read. The 48-check compiled run refused incomplete or whitespace-only
delivery details, partial shipping coverage, expired or modified proofs,
and a native quantity change between the two reads. An unchanged preview
kept its original command ID. Chrome displayed the exact total, then
obtained a new preview after shipping changed. The standalone build and
163 development checks passed. The preview left the journal unchanged and
the native completion hold returned 503. The disposable database and test
runtime were retired. Connected approval, live inventory checks and payment
remain separate release qualification.

## Staging profile and prior rehearsals

The Rifare staging profile entered development in PR #15 at `1af53ea`. It runs
the compiled backend and Admin on loopback with a loopback PostgreSQL
database. The configured HTTPS origin is shared by Admin, Store and auth.
A same-host proxy provides restricted ingress. The profile refuses the
development launcher and the disposable payment execution fixture.

Local checks passed TypeScript and 163 tests. Both independent reviews
cleared the configuration change after the launcher was corrected to
reject development mode before Medusa reads its environment-specific file.
The compiled build bundled Admin and nine shared authority modules.
An offline install reproduced the runtime from the retained lock.

A fresh disposable PostgreSQL database migrated successfully. The compiled
server returned 200 for health and the Admin shell. A checkout completion
request using a disposable Store key returned Rifare's 503 identity hold.
The fixture process and database were retired.

A separate local rehearsal on the same compiled build used a loopback HTTPS
proxy and a pinned disposable certificate. Anonymous and incorrect-password
requests returned 401. Operator sign-in returned 200 and set a Secure session
cookie on the original database and after a logical restore into a fresh
database. Both disposable databases, their application processes, and the
proxy were retired.

At `dec6464`, a local rollback rehearsal used the same compiled application
and a single pinned HTTPS origin. After cutting over to a fresh logical restore,
an operator created only in the restored database could sign in. Stopping the
restored target produced 502 through the proxy. Returning to the original
database restored health and the original operator's Secure Admin session
flow. The restored-only operator then received 401, confirming that requests
were reaching the original database. The rehearsal had no commerce writes.
Both databases and their processes were retired. On-host and post-write
rollback qualify separately.

The shipping-selection merge `3768b12` passed the same local HTTPS
backup, restore and rollback rehearsal. Health and the Admin shell returned
200 on the original database and after cutover. The operator's Secure
session worked in both states. An interrupted restored target returned
502. Returning to the original restored health and operator access, and
refused the account seeded only on the restored target. The two disposable
databases and the local test runtime were retired.

Rifare owns the staging application, ingress and database rehearsal.
The host and HTTPS hostname are pending selection by the deployment owner.
Once assigned, Rifare can verify restricted ingress, the certificate,
operator sign-in, backup and rollback on that host. The identity provider
worker owns customer callback registration and must identify the delegated-use
HTTPS endpoint and enrolled Rifare caller for connected qualification.
Live payment-provider acceptance and independently operated merchant transfer
remain release gates.

PR #73 resolved the installed TypeScript peer mismatch. The standalone
inventory also found files covered by Medusa's Enterprise Materials notice.
The release owner must resolve the applicable rights for the chosen build
before deploying or distributing it.
[Standalone runtime review](../../docs/QUALIFICATION.md#standalone-runtime-dependency-review)

## Storefront approval submission and recovery

The approval routes bind the shopper's reviewed checkout to one native
original. A matching server-owned grant and authority selection is required.
Only the original ID and status are returned. The first send observes the
signed preview deadline through admission and up to the transport write.
Original-ID recovery remains available after the preview window.

The standalone build, TypeScript and all 164 development tests passed.
The compiled backend passed 49 HTTP identity and storefront checks with
synthetic OIDC and disposable PostgreSQL, including anonymous refusal and
the default 503 with no authority registration. Separately, 13 native
request-retention groups passed with disposable PostgreSQL and a synthetic
mTLS peer. They covered lost START response, duplicate submission, foreign
recovery, signed recovery, slow INSERT rollback and no first send after
a late COMMIT. The disposable databases were retired.

Independent authority review found the expiry gap during native admission
and the interval before the transport write. The revised change passed
review of both boundaries. Independent regression review found no
outstanding source issue. The work used the Rifare primary checkout with
no linked worktrees. The runtime build reused the compatible installed
dependency cache. Logs are retained in ignored local evidence.

The provider owner still needs to supply the delegated-use HTTPS endpoint,
enrolled Rifare caller and supported grant mapping. With those inputs,
Rifare can register the resolver and qualify the connected approval flow
on the assigned staging host. Customer approval completion, protected
commerce effects and release acceptance remain open.

### Shopper controls

The account cart shows approval controls when the server registers an authority
resolver. An uncertain submission can be retried with the same reviewed command
while that preview is still in the page. A reload retains only the original ID
and offers recovery for that cart. If the first request never reached admission,
reload leaves recovery unavailable. The browser keeps the preview proof in memory.

The standalone build, 164 development tests and 49 compiled HTTP checks passed.
The 375-pixel Chrome run used compiled Medusa and disposable PostgreSQL for the
cart and review. It confirmed the disabled default and exercised an enabled UI
with simulated approval replies. It covered an initial 409, lost response,
same-ID retry, reload, temporary recovery failure and recovery after a cart
change. The original browser fixture waited for the pre-shipping subtotal after
reload and timed out. Waiting for the actual cart line resolved the fixture
failure. The disposable database and browser were retired.

Independent authority and regression review cleared the scoped controls.
The primary Rifare checkout served as the sole writer with no linked worktrees.
The existing compatible runtime dependency cache was reused.

### Local recovery of a catalog write

Tested merged application `9cb6415` on Windows with the compiled Medusa
runtime, disposable PostgreSQL databases and a loopback HTTPS proxy. The
original database, backup restore, and pre-write rollback target all served
health, the Admin shell and Secure operator sessions. The restored-only
operator passed on the restore and received 401 on the original after
rollback. The interrupted target returned 502.

A separate phase accepted a synthetic catalog tag through Admin on the
restored target. After interruption, a fresh backup of that target was
restored into a third database. Admin returned the same tag ID and value
without replaying creation. Checkout and payment mutation routes returned
the established 503 hold on each serving target. The shop served with the
approval controls disabled. All three databases, the local proxy and the
backend processes were retired. The local record retains the scoped compiled
file hashes and backup digests.

This exercises one accepted catalog write in a same-version recovery. A
hosted rehearsal still needs the assigned host and its backup and ingress
configuration. Recovery of accepted orders, payments and current privacy
refusals must be qualified for the deployed target before enabling those effects.

#### Retry with the same checkout review

At `1b36c32`, Chromium exercised the compiled shop with synthetic approval
responses. The first submission and recovery check both returned 503.
While the original review was current, an explicit retry sent the same
cart ID, command ID, expiry and proof. Recovery after expiry or a page
reload sent only the retained command ID and kept submission unavailable.
The browser made no automatic submissions. The Linux standalone build and
165 development checks passed. Independent source reviews found no scoped
blocker, and all four disposable containers were retired. Connected
provider recovery remains a separate rehearsal.

### Approval status during a provider outage

If the journal already holds the signed request, the storefront re-verifies it
under the configured binding, current owner, cart and time checks. A missing
signed request still uses remote recovery. A failed local recheck stays
unavailable.

The standalone build, 164 development tests, 49 compiled HTTP checks and 14
compiled native request-retention groups passed. After closing the synthetic
mTLS peer, the original owner recovered status from the unchanged journal row.
A foreign customer and a changed cart were refused. Both independent reviews
cleared the scoped implementation. The two disposable databases were retired.
The primary checkout was the sole writer, with zero linked worktrees.

### Standalone install and operator bootstrap

The compiled `4479d44` runtime was copied into a disposable Windows directory
outside the checkout, without installed packages. Using Node 24.14.1 and npm
11.11.0, `npm ci --offline --omit=dev --ignore-scripts --no-audit --no-fund`
reproduced the production install from the local npm cache. The lock stayed
byte-identical. All 943 installed manifests found at locked paths matched
their versions, and Medusa resolved from the new installation.

The installed runtime migrated a fresh PostgreSQL database and bootstrapped
a disposable operator. Through the loopback HTTPS proxy, health, the Admin
shell and its compiled entry asset, the Secure Admin session and the shop
returned successfully. Anonymous Admin and incorrect credentials received
401. The unconfigured approval controls stayed hidden, and checkout and
payment returned the documented 503 hold.

The task-owned copy and dependency tree were allocated to test a fresh
install and retired afterward. The smoke passed but the runner reported
an error during Windows temporary-directory cleanup. After the processes
exited, an extended-path cleanup removed the verified generated tree.
The disposable database was dropped and Windows C: free space increased
by about 433 MB during cleanup. The primary checkout remained the sole
checkout. Installation and HTTP evidence are retained locally.

This was a single-operator local rehearsal with a populated cache. Receiving
operator acceptance, on-host installation and rights for the chosen release
remain open.

#### First Admin invitation

At `ea7798a`, the standalone Linux amd64 build passed all 165 development
checks. A disposable PostgreSQL 16.14 database started without operators.
The native Medusa CLI used the separate runtime database role to generate
an invitation. Chromium accepted it through Nginx HTTPS, and a fresh
browser context signed in as the first operator. Anonymous catalog access
returned 401, the authenticated Admin catalog read returned 200, and the
session cookie was Secure and HttpOnly.

The CLI printed the synthetic token to the private rehearsal runner. The
application's info-level logs and Nginx's path-only access logs contained
no fixture invitation token or password. The first browser attempt used a
separate HTTP client that could not resolve the fixture hostname. Using
Chromium for the requests resolved it. All four disposable containers and
temporary outputs were retired. Hosted ingress and certificate acceptance
remain open.

### Storefront items subtotal

The basket now uses Medusa's native items subtotal in both guest and account
views. Review shows items separately from shipping. The API still returns
the existing native subtotal for callers that use the combined amount.

The compiled HTTP check distinguished 12.34 USD in items, 4.50 USD in shipping
and 16.84 USD in combined subtotal. Chrome at 375 pixels kept the items figure
at 12.34 USD after reloading each cart and displayed shipping of 8.25 USD
separately from the 20.59 USD checkout review. The standalone build, 164
development tests and 50 compiled HTTP checks passed. Both independent reviews
cleared the display change. The browser and disposable database were retired.
The Rifare primary checkout was the sole writer with no linked worktrees.

### Recorded shopper approval decisions

Checking an original with a retained final result now shows a decline or
receipt verification status. Showing a recorded approval requires the
configured native verifier to recheck the signed receipt. The response
contains the original ID and status. Checkout remains pending.

The standalone build and 164 development tests passed. The compiled session
suite passed 13 groups with synthetic mTLS and signed receipts. The compiled
retention suite passed 19 groups, including the native decline read and refusal
under a different origin. The session checks covered pending PERMIT, absent
and invalid receipt verifier, and a verified receipt. Status reads made no
additional provider requests and left the journal unchanged. Chrome exercised
all three messages with simulated replies, and 50 compiled HTTP checks passed.

The first build found that the fixture cart's type guaranteed only its ID.
Reading the region from Medusa in the fixture resolved the compile error.
Both independent reviews cleared the scoped change. The three disposable
databases and browser were retired. The primary checkout was the sole writer,
with zero linked worktrees.

### Fresh checkout review after a decline

A decline for the matching original clears the tab's pending selection. The
shopper can then review the current cart and confirm a new request. The
decline remains in the native journal.

Chrome verified that pending, recorded and mismatched responses preserve
recovery. A matching simulated decline cleared the old selection. Review
issued a fresh ID, and the approval request was sent only on a separate
explicit click. The standalone build, 164 development tests and 50 compiled
HTTP checks passed. Both independent reviews cleared this browser change.
The disposable browser and database were retired. The Rifare primary checkout
was the sole writer, with zero linked worktrees.

### Shopper order status after a lost acknowledgement

The account cart keeps the original request available after reload when
the corresponding cart has closed. An unresolved claim shows that the
outcome is uncertain. The local fenced checkout path reports a recorded
order only after matching the original completed cart, order and payment
authorization against native records.

The compiled native completion fixture lost its checkout acknowledgement.
The status route returned the original recorded order state, refused
substituted order links and left the journal and native rows unchanged.
The fixture resolver refused any provider call. Chrome exercised the
closed-cart reload and both status messages using simulated responses.
The standalone build, 164 development tests and 50 compiled HTTP checks
passed.

Authority review identified wording that implied an unresolved worker was
running. The revised response describes uncertainty, and both independent
reviews cleared the change. Both disposable databases and test processes
were retired with zero login-capable fixture worker roles remaining.
The primary Rifare checkout was the sole writer with zero linked worktrees.

### Mounted approval authority

The standalone storefront can load an operator-mounted binding through
`RIFARE_SHOP_AUTHORITY_FILE`. The file pins one transport and signer context
to the installation and maps customer identity/channel combinations to
their grants. The request verifier and transport must agree on provider
origin and correlation. Recovery uses the correlation stored with the
original. The existing server resolver registration takes precedence.

The standalone build, 164 development tests, 50 compiled HTTP checks and 15
native request-retention groups passed. In the mounted case, the compiled
handlers used a synthetic mTLS peer for one START, original recovery, and
signed request retrieval. Wrong merchant, duplicate mappings, unmapped
customer/identity/channel, and wrong recovery correlation were refused.
The HTTP suite confirmed the default hold when the binding is absent.
Both independent reviews cleared the change.

The synthetic mount, both disposable databases and test processes were
retired. The primary Rifare checkout was the sole writer, with zero linked
worktrees. A hosted test still needs the provider's enrolled caller,
endpoint, trust and grants in the operator's existing custody.

### Staging rehearsal after the managed signer handoff

The local production-mode rehearsal used the compiled server at `dc44a21`.
The build and merged commits had identical Git trees. The runtime lockfile
and launcher matched the source files. Loopback HTTPS verified health,
authenticated Admin, a Secure session cookie, and the checkout and payment
holds on the original, restored, rolled-back and post-write recovered databases.
After target interruption, the original database rejected the test account
created on the restored target. A second interruption after a successful
catalog edit recovered the same tag ID and value from the newer backup.

The initial harness pointed its signer check at the wrong compiled module.
A subsequent probe expected 401 on the approval routes. With customer sign-in
disabled, the configured default is 404. Both approval routes returned 404
throughout the completed rehearsal. The local TypeScript check and all 164
development tests passed. The standalone npm audit reported zero findings for
the locked production dependency graph. The rehearsal databases and processes
were retired, including the first probe's database. One primary checkout and
zero linked worktrees were registered.

Hosted qualification still needs an assigned staging host and operator,
the exact HTTPS origin, isolated PostgreSQL and the registered customer callback.
Connected approval also needs the provider's enrolled caller and the managed
signer in their operators' custody. The release owner still has to resolve
the [runtime distribution review](../../docs/QUALIFICATION.md#standalone-runtime-dependency-review).

### Linux standalone rehearsal

The exact `8b2aa48` revision installed dependencies and built from clean
source on Linux amd64 with Node 24.14.1 and npm 11.11.0. The build verified
103 Admin entry assets and compiled all nine authority adapters. A relocated
standalone directory installed production dependencies from the byte-identical
lockfile and resolved its framework from its own installation.

The standalone launcher migrated PostgreSQL 16.14 and bootstrapped a disposable
operator. The loopback HTTPS checks verified health, Admin assets and sign-in,
a Secure session cookie, anonymous Admin refusal, and the expected 503 holds
for checkout, payment, refund and order cancellation. The unconfigured shop
returned 404. The two local containers published no ports. Their temporary
filesystem mounts and containers were retired. The primary Rifare checkout
was the sole writer with zero linked worktrees.

The initial harness wrote its shell script with Windows line endings. It
stopped before the dependency install. Writing LF endings resolved that issue.
The rerun verified both containers had been removed. Windows free space was
42.14 GB before and 42.06 GB after the run. The rehearsal makes no host space
reclamation claim. Hosted TLS, the registered customer callback, the managed
signer, connected provider qualification and production durability remain open.

### Separate PostgreSQL migration and runtime roles

The exact `ec3f65a` revision built and installed on Linux amd64 with Node
24.14.1, npm 11.11.0 and PostgreSQL 16.14. A dedicated database owner ran
the standalone migrations. PostgreSQL confirmed that the owner and the separate
runtime role had no superuser, database creation, role creation, replication or
row-security bypass privileges. The journal table was owned by the migrator.

The runtime login received connection and schema usage, ordinary DML on the
migrator-owned application tables and application sequence usage. The migration
ledgers and their sequences were excluded. PostgreSQL returned insufficient
privilege for schema creation, journal alteration, assuming the migration role
and writing migration history. The app process received only the runtime
database credentials. It bootstrapped a disposable operator, then passed the
14 loopback HTTPS checks, including Admin sign-in, native API key creation and
the four commerce holds.

Both disposable containers and their temporary mounts were retired. Host free
space measured 42.06 GB before and 42.06 GB after the run. No ports were published.
The Rifare primary checkout was the sole writer with zero linked worktrees.
On-host grants, connected identity and delegated approval, and the separate
effect-worker role still require their own qualification.

### Receiving-operator database restore

The standalone build from `2bca4db` ran on Linux amd64 against a source and an
independent receiving PostgreSQL 16.14 cluster. The source operator created a
catalog tag through HTTPS. The database owner was refused a complete backup
because `cart_promotion` enforces row-level security even for its owner. The
disposable database administrator made the full archive with policies enabled.
The receiving database owner restored it in a single transaction with grants and
revocations included. Earlier harness attempts corrected missing session settings,
the expected function attributes, and database-client credential passage.

Five runtime permission refusals passed before and after restore. The restored
runtime could neither alter the schema or journal, assume the owner role, change
migration history, nor run the owner-only maintenance function. The function
owners and the execution restriction were also verified directly. Both clusters
used SCRAM. The receiving database refused the source runtime password.

The receiving app bootstrapped a separate Admin account and used new session
secrets. Its 16 HTTPS checks passed, including refusal of the original session
cookie, retrieval of the same catalog tag ID and value, and all four commerce
holds. The three containers, temporary mounts and in-memory archive were retired.
Rifare had one primary checkout and zero linked worktrees. Hosted ingress,
operational review of restored accounts, connected provider qualification and
commercial acceptance remain open.

#### Separate backup login

At `26210a2`, a dedicated non-superuser login backed up a disposable
Rifare PostgreSQL 16.14 database. PostgreSQL first refused the full dump
under forced row-level security. With `BYPASSRLS` and only schema usage
and read grants on application tables and sequences, the backup completed.
The role had no memberships or sequence write privileges. It could not
delete an application row, create a table, assume the migration owner,
or run owner-only maintenance. A first assertion expecting zero callable
security-definer functions was too broad. The corrected check found only
the three intended read policy helpers.

The receiving database owner restored that archive into a distinct
cluster. It preserved a synthetic row protected by forced row-level
security and preserved the policy flags. The receiving cluster used a
non-login placeholder for source backup ACLs and separate runtime
credentials. The original runtime password was refused. The two
HTTPS rehearsals passed 15 source and 16 receiving checks. The standalone
build and all 165 local development checks passed. The two clusters,
archive and temporary build outputs were
retired. Hosted backup custody and grants still require review on the
assigned cluster.
[PostgreSQL role attributes](https://www.postgresql.org/docs/16/role-attributes.html)

### Receiving Admin access cutover

The exact `f7cc32b` standalone application built on Linux amd64 and ran against
two disposable PostgreSQL 16.14 clusters. The receiving Admin signed in with a
new account and confirmed their native user ID differed from the source
operator's. The restored installation still contained the source operator
record. The receiving Admin removed that exact user through Medusa's native
Admin API. After removal, the user lookup returned 404 and its original
email/password login returned 401. The receiving Admin remained authorized.

Restarting the receiving app with new JWT and cookie secrets refused both the
source and pre-rotation receiving sessions and bearer tokens. The receiving
operator could sign in again. Both receiving phases passed 23 HTTPS checks,
including the same catalog tag ID and value and all four commerce holds.
The five database permission refusals matched before and after restore. The
three containers, temporary mounts and synthetic credentials were retired.
One primary checkout and zero linked worktrees were registered. Receiving
operator acceptance and review of the real account inventory remain open.

### Nginx HTTPS ingress rehearsal

The documented Nginx example passed its syntax test and proxied the standalone
`ea1acf9` application on Linux amd64 with PostgreSQL 16.14. The proxy refused a
mismatched host and replaced client-supplied forwarding headers. It removed
`Forwarded`. The test used the guide example with loopback fixture ports and a
disposable certificate. All 18 HTTPS checks passed, including Admin sign-in,
the Secure session cookie and the four commerce holds.

The runtime loaded synthetic OIDC settings from `.env.production`. A callback
without a browser binding returned 403. After the app stopped, the same route
returned 502. The proxy recorded both statuses and the path. The synthetic query
values were absent from the Nginx and application logs. The example uses a
path-only access format and discards detailed virtual-host errors so they cannot
retain the callback query. Both independent reviews cleared the example.

All three fixture containers and temporary mounts were retired. The primary
checkout was the sole writer with zero linked worktrees. The synthetic callback
test exercised local rejection. The assigned ingress, public certificate, valid
OIDC callback and surrounding logs still require hosted qualification.

### HTTPS customer sign-in rehearsal

The standalone `b235b25` candidate passed 30 checks on Linux amd64 with
Nginx, PostgreSQL 16.14 and a local HTTPS OIDC issuer. The application ran with
`NODE_ENV=production` and `staging-medusa`. The scripted client followed the
authorization and callback redirects and handled cookies using the fixture
certificate. The issuer verified the exact callback, confidential-client
exchange and PKCE. The app used its discovery and signing keys to verify the
returned ID token.

The first shop sign-in yielded a Secure host-only shop cookie and the
`setup_required` state. The native account setup returned `reauthenticate`.
Signing in again reached `signed_in` using the same provider identity. The
customer credential was refused by Admin and Store checkout returned the 503
hold. The codes and states from both successful callbacks were absent from
both proxy and application logs.

The three containers, temporary mounts and TLS issuer were retired. One primary
checkout and zero linked worktrees were registered. The assigned HTTPS origin,
real provider consent and callback registration, and connected delegated-use
approval remain open.

#### Provider token minimization

The `05373d3` Linux standalone build exercised fresh account setup
and reauthentication through Nginx HTTPS and a synthetic OIDC peer.
The peer returned separate access, refresh and ID tokens on both
completed exchanges. The logical PostgreSQL export included the native
identity rows and the fixture customer. None of the six exact token
values appeared in that export, the application log or the proxy access
log. The external identity stored the issuer, subject and verified email
fields. The supplied tokens and the database export were inspected in
temporary fixture storage. The Linux standalone build, all 165 development
checks and 30 HTTPS smoke checks passed. All disposable containers and
temporary outputs were retired. The hosted provider and ingress still
require their own qualification.
[Medusa 2.23.1 auth callback hook](https://github.com/medusajs/medusa/releases/tag/v2.23.1)

#### Leaving the account cart after sign-out

The exact `bf32576` Linux build passed all 165 development checks.
Chromium opened the compiled shop through Nginx HTTPS with synthetic
account and cart responses. An injected sign-out failure kept the
current cart visible for retry. The actual sign-out endpoint then returned
204, cleared the shop cookie and sent the shopper to the public catalog
at the same offset. The private cart item was absent from the new page.
The local cart and approval references remained available for later
account-scoped recovery. Successful sign-out from the guest cart stayed
on the guest cart page. Independent source reviews found no scoped
blocker. All four disposable containers and their build outputs were
retired. Hosted identity and sign-out remain to be exercised on the
assigned origin.

### PostgreSQL readiness rehearsal

The standalone application from `8b074e6` built and installed on Linux
amd64 with Node 24.14.1 and ran behind Nginx. The readiness probe returned
200 with a healthy PostgreSQL 16.14 instance. While the database process
was paused, 12 concurrent HTTPS readiness requests returned uncached 503
responses in 1.011 seconds total. Medusa's liveness route still returned
200. Resuming PostgreSQL restored readiness without restarting Medusa.
The Admin sign-in, synthetic OIDC account setup, and four commerce holds
also passed. All 164 development tests passed, and independent regression
review found no source blocker.

The three disposable containers and temporary build mounts were retired.
Rifare had one primary checkout and zero linked worktrees. This exercise
covered readiness during a stalled local database and recovery after
resumption. Hosted cutover and physical durability remain open.

At `cc5a2bc`, the compiled readiness route checked read access to the native
product and Rifare operation tables with the serving role. A healthy empty
journal returned 200. In the disposable PostgreSQL 16.14 and Nginx fixture,
a missing product column, a missing operation table, and removal of the
runtime role's journal read privilege each returned an uncached 503.
Liveness stayed at 200. Restoring each schema element or privilege recovered
readiness without cycling Medusa. Six concurrent probes returned uncached
503 while PostgreSQL was paused. Readiness returned 200 after it resumed.

The first attempt stopped in the reused smoke fixture while it waited for
an unrelated browser signal. The rerun removed that wait. All 165
development checks and 30 HTTPS smoke checks passed. Independent authority
and regression source reviews cleared the bounded read probe. All
disposable containers and temporary build outputs were retired.

### PostgreSQL write-ahead log recovery

The exact `7f082f7` standalone build ran on Linux amd64 behind Nginx with
a disposable PostgreSQL 16.14 cluster. The runtime role observed `fsync`,
`synchronous_commit`, and `full_page_writes` enabled. An authenticated
Admin HTTPS request created a catalog tag and received 200. A separate
runtime-role transaction changed that tag and remained open with an
assigned transaction ID. PostgreSQL disconnected the transaction during
an immediate shutdown. The rehearsal restarted the database against
the same data directory and recorded automatic write-ahead log replay.
[PostgreSQL immediate shutdown behavior](https://www.postgresql.org/docs/16/app-pg-ctl.html)

During the outage, Nginx returned 503 for readiness and 200 for Medusa
liveness. Readiness recovered without restarting Medusa. Admin retrieved
the original tag ID and acknowledged value. The uncommitted value was
absent. Admin session creation, synthetic OIDC account setup, and the
checkout, payment, refund, and cancellation holds also passed.

All three fixture containers and temporary mounts were retired. Rifare
had one primary checkout and zero linked worktrees. The database used
temporary memory-backed storage. Host power loss and durability of the
selected deployment storage remain open.

#### Replacement on disk-backed storage

At `3e1d4da`, the Linux standalone build ran behind Nginx against PostgreSQL
16.14 on a Docker-managed disk volume. The runtime observed all three
PostgreSQL durability settings enabled. After Admin acknowledged a catalog
tag, a second transaction updated the tag but remained uncommitted. The
fixture abruptly stopped the database container. Readiness returned 503
and Medusa liveness stayed at 200.

A replacement PostgreSQL container attached the same volume and reported
the same cluster identifier and automatic write-ahead log replay. Medusa
recovered readiness without a process restart. The authenticated catalog
read returned the original tag ID and acknowledged value. The uncommitted
update was absent. The standalone build, all 165 development checks, and
36 local HTTPS observations passed, including the four commerce holds.
The isolated fixture retired four containers, its build outputs and the
disk volume. Host power-loss and selected hosted storage qualification
remain open.

### Connected provider checkpoint

On November 29, 2026 UTC, the provider's serving executable and role-pool
configuration were merged, as was the separate optional migration command.
The provider owner-role qualification remained an open draft covering a
different schema group. The provider repository's recent deployment records
were for its stack release. Rifare had zero GitHub environments or
deployments, and this review found no assigned Rifare staging origin or
enrolled caller. The release operator still needs to identify that pairing.
[Serving executable](https://github.com/ElevenID/marty-ui/pull/2063)
[Migration command](https://github.com/ElevenID/marty-ui/pull/2077)
[Owner-role qualification](https://github.com/ElevenID/marty-ui/pull/2038)

The pinned provider contract and Rifare's transport agree on the four managed
caller routes, the original challenge request link, the selected
`direct_post` form, and the original-result receipt route. At `d273652`,
all 68 local command and synthetic mTLS wire checks and all three pinned
Protocol receipt tests passed. Connected certificate enrollment, managed
signer custody, and live recovery remain open. The
[connected qualification inputs](../../docs/NATIVE-DELEGATED-CONTINUATION.md#inputs-for-connected-qualification)
identify what is needed from each operator.

### Clock regression during native qualification

A disposable diagnostic build from development `09a6ccf` logged numerical
clock differences at existing refusal boundaries. The compiled proof guard
refused one request when the current PostgreSQL timestamp was 807 ms earlier
than its verification timestamp. The digest and nonce still matched and the
request had 116.386 seconds remaining. This identifies the guard's reason
for that refusal. A separate continuation attempt also stopped on the
retained-request time floor before that boundary had a diagnostic.

In the Docker Desktop WSL2 container, the Node wall clock recorded ten
backward steps of 635 to 834 ms while its monotonic clock advanced.
The concurrent Windows sample observed no backward step in 4,832 samples.
The Linux clock samplers ended when the fixture was retired. These
observations do not identify which clock adjustment mechanism caused
the steps.

All three diagnostic payment runs completed 29 observations each. The
future-payment timestamp was deliberately refused by the privacy and
currentness suite on every run. Earlier intermittent payment failures
remain recorded. The separate unmodified build qualification is in the
[standalone runtime review](../../docs/QUALIFICATION.md#standalone-runtime-dependency-review).
The diagnostic code was private and the disposable containers, databases,
and build mounts were retired. Rifare had one primary checkout and zero
linked worktrees. Verify time behavior again on the assigned staging host.

### Unprivileged read-only runtime

The exact `83ed027` standalone build ran behind Nginx on Linux amd64 with
PostgreSQL 16.14. The serving container used UID and GID 1000, no effective
Linux capabilities, and no privilege escalation. Its root filesystem and
compiled application volume were read-only. A write to the application
volume was refused. The runtime could write temporary files and received
neither the source build inputs, proxy private key, nor migration
credentials.

The initial run failed because Medusa's CLI tried to initialize its package
manager configuration under the read-only home directory. Setting
`XDG_CONFIG_HOME` to a private mode-0700 directory on the writable temporary
mount resolved startup. The successful run passed 18 HTTPS checks covering
readiness, Admin sign-in and session, a catalog tag write and read, and the
checkout, payment, refund, and cancellation holds. The separate runtime
database role was refused schema creation, journal alteration, assuming the
migration role, and editing migration history.

Both runs retired all four containers, the memory-backed artifact volume,
and temporary mounts. The primary Rifare checkout was the sole writer with
zero linked worktrees. This verifies the local isolation configuration.
The deployment operator still needs to apply and check it on the assigned
host.

### Catalog image storage and restart

At `e9ea3e0`, Medusa's native Admin upload returned the staging HTTPS URL
for an authenticated PNG upload. The unprivileged app wrote to a separate
mounted `static` directory. Nginx returned the original bytes with the PNG
media type and `nosniff`. After restarting the application, the same URL
returned identical bytes. Anonymous upload returned 401. A native text
upload and a fixture in the separate private directory both returned 404
when requested through the staging static route. The ingress selects
raster extensions. Private upload and download workflows require their
own qualification.

The initial fixture placed a restricted private directory inside the
compiled tree. Medusa encountered it during directory traversal and
failed to start. The final staging configuration places private uploads
beside the compiled tree. Both independent configuration reviews cleared
this scope. The final build passed 165 development checks and 25 HTTPS
checks, including database readiness and the four commerce holds. All
fixture containers, databases, and both memory-backed volumes were retired.
Hosted media backup, restore, and production storage qualification remain
open.

### Catalog media restore and receiving access

The `d02a025` standalone build ran on Linux amd64 with PostgreSQL 16.14
and a local HTTPS proxy. A source operator uploaded a PNG and used that
URL for a native draft product's image and thumbnail. An initial fixture
omitted the options required by native product creation. The successful
fixture supplied a product option and shipping profile.

After the source app stopped, a database administrator captured a custom
PostgreSQL archive and the fixture archived the `static` directory in
memory. The receiving database owner restored into an independent cluster
with distinct credentials. Media was extracted into an empty directory
with a different inode from the retained source. The receiving UI origin
was unchanged across the two runs.

The receiving operator retrieved the same product ID, image and thumbnail
URLs, and exact PNG SHA-256 after restore and after rotating session
secrets. The receiving database refused the source runtime password. The
receiving app refused source sessions, and the retired source operator's
login failed after removal. Earlier receiving sessions were refused after
rotation. The five database permission checks and all four commerce
holds passed. Both attempts retired all owned containers, databases,
temporary mounts, and in-memory data. One primary checkout and zero
linked worktrees were registered. Hosted backup storage, origin migration,
private media and independent receiving-operator acceptance remain open.

### Catalog media at a different origin

The exact `7789bd5` standalone build restored a synthetic catalog into an
independent PostgreSQL 16.14 cluster and a fresh media directory. The
receiving runtime used a different HTTPS origin and credentials. The
restored product still referenced the source origin in its local image and
thumbnail URL. The same media path on the receiving origin served the
original PNG bytes. The receiving proxy refused the source hostname.

With receiving ingress kept private, the receiving operator updated the
product through native Admin using its complete image list with IDs. The
local image and thumbnail moved to the receiving HTTPS origin. The product,
variant, and both image IDs remained stable. The unrelated external image
URL remained unchanged. A database read before and after the update confirmed
that the original variant-to-image association was retained. The new image
URL and checksum also matched after restarting the app and rotating session
secrets. Prior credentials were refused and the four commerce holds passed.

The test covered one local PNG and one external URL. A receiving operator
still needs to reconcile all live catalog references and verify the actual
origin, storage, and provider access. All three fixture containers,
temporary mounts and in-memory archives were retired. Rifare had one
primary checkout and zero linked worktrees.

## Medusa 2.23.1

Source `b1449e595a5a00e93497d14ffa95c6e093332948` built from a
Git archive on Linux amd64 with Node 24.14.1 and npm 11.11.0.
All 165 development checks passed. The relocated standalone build
retained the source lockfile byte for byte, the production dependency
tree check exited zero, and npm's public advisory response reported
zero findings on November 29, 2026 UTC. Independent source review
covered dependency, patch and fixture boundaries and called for the
fresh runtime verification.

PostgreSQL 16.14 and the local Nginx HTTPS fixture passed 30 checks,
including synthetic OIDC account setup and sign-in, Admin authentication,
and the checkout, payment, refund and cancellation holds. Separate native
PostgreSQL runs passed 50 commerce, 29 payment outcome, six fenced System
provider and 19 continuation session checks. The application role
could neither create schema objects nor write migration ledgers. The
four verifier databases and all three fixture containers and temporary
build outputs were retired. Hosted staging and connected acceptance
remain open.

A second disposable rehearsal upgraded a PostgreSQL database populated by
Medusa 2.23.0 at dc17101. The migration preserved the original catalog tag
ID and value. Chromium through the Nginx HTTPS fixture refused an incorrect
password, signed in as the existing Admin account, displayed the Products
screen, retrieved the original tag, and created and opened a native draft
product. There were no uncaught browser errors. The browser, three fixture
containers and their temporary storage were retired. This rehearsal used
synthetic data and a local TLS endpoint.

The Windows development suite initially picked Strawberry Perl's OpenSSL.
Its certificate generation failed in 49 TLS fixture checks. With Git for
Windows OpenSSL 3.5.5 first on the test process PATH, typechecking and all
165 checks passed. The same dependency install was reused.

### Application rollback after a catalog write

The local Linux amd64 rehearsal built Medusa 2.23.0 from `dc17101` and
2.23.1 from `19bcb68`. It populated PostgreSQL 16.14 with the previous build,
ran the current build's migrations, then used Chromium through Nginx to
create a native Admin draft product on 2.23.1. The rollback stopped 2.23.1
and left PostgreSQL serving the current data. Nginx returned 502 during the
interruption. The exact 2.23.0 build then returned 200 for readiness and
authenticated Admin reads. It read the original catalog tag and the exact
draft ID, title and status written by 2.23.1. Anonymous Admin access returned
401. Admin refund and order cancellation still returned the 503 hold.

This covers a local application rollback for this release pair and the
synthetic catalog records exercised. The fixture used one PostgreSQL
database and temporary memory-backed storage. The browser, database, proxy
and application containers were retired. Rifare's deployment operator still
needs the assigned host and HTTPS origin to rehearse there. The on-host
rehearsal also needs to verify persistent media and independent backup and
restore. One primary Rifare checkout and zero linked worktrees were active
for this rehearsal.

### Minimum Node runtime on Medusa 2.23.1

The exact development application at `27b31ec` built on Linux amd64 using
Node 22.22.0 and bundled npm 10.9.4. The archive matched the published
Node checksum. All 165 development checks, standalone build, relocated
production install and production dependency tree check passed. npm's
public advisory response reported zero findings for the locked production
graph on November 29, 2026 UTC.

PostgreSQL 16.14 and Nginx passed 25 local HTTPS checks, including Admin
sessions, the catalog image surviving a runtime restart, and the four
commerce holds. The runtime ran as UID and GID 1000 with no effective
capabilities and no added privileges. The root and application mounts
were read-only, with a separate writable catalog volume. The build source,
proxy key and migration credentials were absent from the runtime. All four
temporary containers and their artifact, media and toolchain volumes were
retired. The hosted runtime and storage still require qualification.
[Node.js 22.22.0 release and checksums](https://nodejs.org/en/blog/release/v22.22.0)

### Docker staging image

The Docker Desktop build from `8fc0fbc` produced a standalone Medusa image.
The runtime ran as UID 1000. A disposable PostgreSQL instance shared the
application network namespace, with separate migration and runtime
logins. Health, readiness and the Admin shell returned 200, and anonymous
Admin catalog access returned 401. The runtime did not contain the source
directory or local environment files. All 165 development checks passed.

The first fixture attempt observed the passing HTTP checks but checked
container removal too early. The rerun waited for removal and confirmed
both temporary containers were retired. The local image is retained for
the staging deployment and can be retired when its replacement is
qualified. Hosted database and Cloudflare ingress verification are pending.

### Docker Cloudflare origin

The Docker Desktop rehearsal used the retained Rifare image, Nginx
`sha256:5616878291a2eed594aee8db4dade5878cf7edcb475e59193904b198d9b830de`,
and disposable PostgreSQL with separate migration and runtime roles. Nginx
listened on loopback port 8080, with no host port published. An echo upstream
verified host and HTTPS forwarding, replacement of client-supplied forwarding
headers, and passage of an allowed raster path. Against Medusa, readiness
and the Admin shell returned 200, anonymous Admin catalog access returned
401, and a non-raster static path returned 404 at Nginx. An unexpected host
returned 421. The synthetic query value was absent from the proxy logs.
All temporary containers were retired.

Independent regression review checked the loopback, forwarding, media
and logging boundaries. Staging is assigned to Docker Desktop with
`rifare-staging.elevenidllc.com` as the intended hostname. Hosted database
selection and verification through the restricted Cloudflare route are pending.

### Hosted PostgreSQL TLS rehearsal

Rifare staging now accepts a remote DNS endpoint when the operator supplies
its PostgreSQL CA file. The local and staging loopback modes continue to
use the existing configuration. Independent review traced the TLS options
through the native Medusa connection and migration loaders and checked
the boundaries around local mode and commerce authority.

All 166 development checks passed. Docker Desktop built and qualified
`rifare-hosted-postgres:local` at
`sha256:7e59a51bf4fdaf9fc857a1ad0cde8b1da0f42f291e5a35ec1d6bac5fa9bdf3f0`.
Against disposable PostgreSQL on a separate Docker network with TLS
required for TCP, the migration login applied the schema and the
lower-privilege runtime returned 200 for health, readiness and the Admin
shell. Anonymous Admin catalog access returned 401. PostgreSQL reported
TLS on every observed runtime session. The client refused a mismatched
DNS hostname and an untrusted certificate. The fixture containers, network
and certificate files were retired. The staging candidate image stays on
Docker Desktop until replaced or retired by the deployment operator.

The connected Supabase accounts showed no dedicated Rifare project. The
ElevenID deployment remains with its assigned operator. Verification
against the selected Rifare database and through Cloudflare Access remains
open.

### Docker Compose staging rehearsal

The Docker Desktop Compose project applied migrations to disposable TLS
PostgreSQL with the dedicated migration role. The runtime opened TLS
sessions under its own role. Medusa and Nginx became healthy with no
published host ports. Nginx answered health, readiness and the Admin shell,
and anonymous Admin catalog access returned 401. Recreating both containers
moved the proxy into the new application's network namespace. Catalog and
private upload markers persisted in their separate mounts.

Independent review covered startup dependencies, namespace and mount
isolation, and access to the tunnel token file. The optional tunnel profile
passed Compose configuration validation and stayed inactive throughout the
rehearsal. The pinned connector recognizes the token file option. The
disposable project, network, temporary database and files were retired.
The deployment operator still needs the assigned staging database and
Cloudflare Access route to run hosted acceptance.

### Cloudflare connector readiness

Docker normally binds Cloudflare connector metrics to all container
interfaces. Rifare binds metrics and readiness to loopback in its private
application network namespace. Compose waits for the connector readiness
check before reporting successful tunnel startup.

The pinned cloudflared image accepted the flags from the rendered Compose
configuration. Its readiness command returned failure, success and failure
as an isolated loopback fixture switched from HTTP 503 to 200 and back.
The fixture did not contact Cloudflare and was retired. Independent source
review confirmed the loopback binding and the external Access verification
requirement. The actual edge connection and restricted hostname remain
pending.

### Hosted Rifare staging

Docker Desktop runs Medusa, Nginx and the Rifare Cloudflare Tunnel at
`https://rifare-staging.elevenidllc.com`. All three services reported
healthy and published no local ports. HTTP redirected to HTTPS. HTTPS
redirected an anonymous client to Cloudflare Access. After operator sign-in,
readiness and the Medusa Admin shell returned 200. The Admin catalog API
returned 401 without a native Medusa session. Cloudflare reported the
responses as dynamic. The native operator invitation was issued privately.

Native Medusa migrations applied to the dedicated Supabase database over
verified TLS. The runtime had its own login. It could read catalog data
and write journal rows. Schema creation, migration role membership and
migration-ledger writes were denied. Supabase API roles could not use the
Rifare schema.

An isolated test sales channel exposed one staged product. A guest cart
retained one open line for that product. Rifare's separate OAuth client
started a live ElevenID sign-in with the exact staging callback. Completed
customer callback, account association and authenticated native Admin access
are pending. The connected delegation test still requires the provider
endpoint, caller enrollment, grant and signer. No payment or order was
created during staging setup.

The staging application schema was backed up over TLS and restored to
disposable PostgreSQL 17. The migration login encountered forced row-level
security and Supabase refused creation of a separate full-row backup login.
The one-off archive used the project maintenance login with read-only
transactions. The restore used `pg_trgm` 1.6, `unaccent` 1.1 and placeholder
roles without login access for source grants. The restored product, store,
channel and region IDs matched, the journal existed, and runtime and API
schema privileges matched. The temporary restore database was retired.
Hosted interruption and rollback still need a staging window.

### Hosted branded shopper sign-in

The Rifare-only Supabase issuer serves the staging shopper flow. The
browser stayed on the Rifare staging host between initiating shop sign-in
and the verified return from the branded page. The browser rejected a
tampered sign-in binding, created a synthetic shopper account and signed in
again using the existing consent. All 166 local development checks passed.

The tester claimed the existing guest cart, saved a synthetic delivery
address, selected the staging shipping rate and reached the approval-required
checkout preview. The hosted database had zero orders and payments. A
checkout client certificate request and the exact native customer binding
are in private custody. The connected test still needs a provider-signed
certificate, a live endpoint, a test grant and the managed proof signer.

### Rifare shopper theme

The Rifare wordmark, evergreen and lime palette, and shared layout are live
on restricted staging across the shop, branded sign-in, account cart, and
vehicle negotiation demo. The container build packaged both WebP assets,
all 168 local checks passed, and the app, origin, and tunnel reported
healthy. Browser checks at 1280 and 390 px covered catalog and product
rendering, branded tester sign-in, the account cart, and three negotiation
rounds. The demo agreed at $29,500.00 and refused at $29,499.99.
