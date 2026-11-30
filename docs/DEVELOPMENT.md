# Development

Use the Medusa application in `apps/commerce-backend`. Node 24, npm, a dedicated
local PostgreSQL database and OpenSSL on PATH are the development prerequisites.
The existing supported Node 22 minimum is 22.22.0.

```sh
npm run install:dependencies
cp apps/commerce-backend/config.example.env apps/commerce-backend/.env
```

Configure the explicit `local-medusa` profile, a loopback database URL and two
independently generated session secrets. Keep `.env` private. The development
launcher accepts only the local profile. The application rejects remote
databases and ambient Cloud settings.

```sh
npm run db:migrate
npm run dev
npm run check
npm run build
```

`npm run check` runs TypeScript checking and the retained unit/integration tests
for native configuration, Admin packaging, checkout value binding, JOSE, command
encoding, real local mTLS and compiled adapter relocation. It neither launches a
real provider nor accepts a release. Tests generate private disposable certificate
files and retire them. It does not run the removed SQLite suite.

On Windows, an existing Git installation may supply OpenSSL under its `usr/bin`
directory; add the actual executable directory to PATH for the test invocation.
Do not download a second toolchain just for this.

The separate `npm run test:provider-vectors` qualification retains the three original upstream signature/tampering cases and requires the authorized Protocol receipt vector. The default `npm run check` uses local synthetic signing and needs no private input.
`tests/fixtures/delegated-receipts/provider-source.v1.json` pins its expected
source and ignored local custody path. Preserve that private file if already
present. A fresh clone must obtain it from its authorized source before the
complete JOSE qualification file passes. No fixture is silently skipped or
redistributed. Other whole test files can run independently while that input is
unavailable.

For an affected test, run Node against that whole file, for example:

```sh
node --experimental-strip-types --test tests/development/commerce-backend-config.test.mts
```

For native changes, use the applicable existing backend verifier against an owned
disposable database. `npm run test:commerce`, `npm run test:identity` and
`npm run test:cart-context` expose the common ones. Native test scripts under
`apps/commerce-backend/src/scripts` retain their assertions and explicit opt-ins.
Do not run every privacy/fault/restore campaign for unrelated edits.

The former 254-file SQLite runtime gate, helper verifier, frozen catalog and
bespoke release-tooling gate are retired with that implementation/framework.
Their old failures remain historical failures, not passing results. There is no
new claim of equivalent coverage. Release/dependency/license and live-provider
qualification still require their own evidence.

GitHub Actions remain unavailable due to cost restrictions. Run checks locally;
do not dispatch CI. Protected merge/review requirements still apply.

## Customer catalog

For the optional catalog at `/shop`, create a Medusa publishable API key in
Admin, link the intended sales channel, and set
`RIFARE_CATALOG_PUBLISHABLE_KEY` before starting Medusa. The browser receives
this public key and requests products directly from the native Store API.
Use the same origin for the page and Store API. Leave the variable unset when
the catalog should be unavailable.

The catalog shows published product titles and thumbnails. Product links
open a shareable detail page with the description and variant names.
Back to shop returns to the originating catalog page. Both views
use Medusa's native filtering. The list applies Medusa's channel filter
when there is more than one channel. Keep products outside the public
catalog unpublished on single-channel installations. Before enabling the
catalog on staging, verify its visible products using the selected key.

To enable guest cart preparation in the shop, set
`RIFARE_SHOP_CART_REGION_ID` and `RIFARE_SHOP_CART_SALES_CHANNEL_ID` to
the Medusa region and the channel associated with the catalog key. Leave
either value unset to keep the shop read-only. Shoppers can add variants,
view the native items subtotal, and remove lines. The browser keeps the guest
cart ID in session storage for the configured region and channel. When a
write response is uncertain, the shop tells the shopper to check the
cart before retrying. Checkout and payment remain held.

Set `RIFARE_SHOP_CUSTOMER_SIGN_IN=true` to show the shop sign-in controls
when a catalog key and the external OIDC client are already configured.
The [identity guide](EXTERNAL-CUSTOMER-IDENTITY.md) covers the callback,
short-lived cookie, and provider prerequisites.

Signed-in shoppers can open **Account cart** and use **Back to shop** to
add products to their account-owned cart. The original **Cart** link opens the
guest cart. The two views keep separate native cart identifiers. Product
availability and prices come from Medusa in the configured region and channel.
Use **Find an account cart** to select an open cart after a lost creation
response or from a fresh tab. Selection reads the existing cart, and account
cart writes require a current sign-in.

After signing in, choose **Keep guest cart** to move the current browser's
guest cart into the account. The move keeps the Medusa cart and its line
quantities, recalculates customer pricing, and leaves any other account
carts available. If the move response is lost, open **Account cart** and
find the cart there. This action is available for carts created by the shop
with the browser proof cookie. Older guest carts can still be edited in their
original tab. Checkout remains held.

When `RIFARE_MERCHANT_NAMESPACE` and `RIFARE_NATIVE_STORE_ID` are configured,
**Review totals** shows a timestamped observation of the account cart's
native items subtotal, shipping, tax, discounts, credits, and total. Amounts use
exact decimals. The view flags any shipping profile without a selection
and clears the displayed totals when removal starts.

For account carts with shippable items, **Delivery address** saves an inline
address in Medusa. A change clears the prior shipping selection and hides
the displayed totals until the shopper requests them again. After an
unconfirmed save, reopen the address to read the current cart state.

**Shipping options** shows native flat rates for an eligible delivery
address. Configure a shipping fulfillment set and service zone, connect its
stock location to the cart's sales channel and Medusa's manual fulfillment
provider, and enable flat rates for the shippable items' profiles. The shop
groups choices by profile. If a rate or cart changes, review the current
options before selecting again. After an unconfirmed save, reopen **Shipping
options** to read the current selections. Calculated carrier rates require
separate provider qualification.

**Review checkout** uses the same native cart facts as the original-operation
journal. It requires a nonempty account cart, a positive payable amount, and
complete delivery details and selections for shipped items. The checkout review
expires after five minutes. A changed cart requires a fresh review. Preview
proof stays in the page and checkout still requires connected approval.

When the server has a checkout authority resolver, **Request approval** submits
the reviewed cart. After an uncertain response, **Check approval request** resumes
the original. The tab retains the command ID for the selected cart across a
reload. A first request that never reached native admission cannot be resumed
from the ID alone. If a recovery check fails and the same review is still
current in the page, **Request approval** can retry the same original.
Review details and proof remain in the page.
After a confirmed decline, the shopper can review checkout again and submit
a fresh request.

## HTTPS staging candidate

The `staging-medusa` profile runs Medusa on loopback with an isolated
PostgreSQL database on loopback or a hosted PostgreSQL endpoint with
certificate verification. Restrict HTTPS ingress to authorized operators
and testers before starting the service. Use synthetic data and staging
credentials.

Set `RIFARE_COMMERCE_PROFILE=staging-medusa`, `NODE_ENV=production` for the
Medusa runtime, and `RIFARE_WEB_ORIGIN` to the exact HTTPS origin. Supply the
staging PostgreSQL URL and the two independent session secrets. After building,
run `npm ci --omit=dev --ignore-scripts` in the compiled server directory
(`apps/commerce-backend/.medusa/server`). Run `npm run db:migrate` there against
the isolated staging database, then `npm start`. Admin and API share one
origin. The profile rejects the dev server and the disposable checkout
execution fixtures. Build and install on the target OS and architecture so
npm selects its native dependencies. The [Linux rehearsal](../work/records/MEDUSA-HTTPS-STAGING-01.md#linux-standalone-rehearsal)
verified a clean build and standalone install on Linux amd64.

Use separate PostgreSQL credentials for migrations and the running service.
In the [database role rehearsal](../work/records/MEDUSA-HTTPS-STAGING-01.md#separate-postgresql-migration-and-runtime-roles),
the non-superuser database owner ran migrations. The runtime login had
connection, schema usage and application data privileges. It could neither
assume the owner role nor change the schema or migration history.

For hosted PostgreSQL, set `RIFARE_DATABASE_CA_FILE` to the path of a readable
PEM CA file inside the runtime and migration environment. Mount the provider's
CA file read-only in Docker and use the database's DNS hostname in
`DATABASE_URL`. The runtime validates the certificate chain and hostname.
Use a URL without query parameters. Leave the CA option unset for the existing
loopback PostgreSQL configuration.

For Supabase, have the database operator identify the isolated Rifare database,
provide the CA file, and provision separate migration and runtime logins. Use
a direct connection or verify the session pooler path from the Docker host if
a direct connection is unavailable. Verify encryption, migration privileges,
runtime privileges and isolation from Supabase's Data API against the selected
database before staging is opened.
[Connecting to Supabase PostgreSQL](https://supabase.com/docs/guides/database/connecting-to-postgres)
[Supabase server root certificate](https://supabase.com/docs/guides/database/psql#connecting-with-ssl)

Run the compiled service under a dedicated unprivileged OS identity. Keep
write access to the compiled application with the build or deployment identity.
If the runtime home is read-only, set `XDG_CONFIG_HOME` in the service
environment to a private writable directory before launching Medusa. A
temporary directory owned by the runtime user with mode 0700 worked in the
[read-only runtime rehearsal](../work/records/MEDUSA-HTTPS-STAGING-01.md#unprivileged-read-only-runtime).
Keep the proxy private key and migration credentials out of the runtime.

For the first staging Admin or a new receiving operator, use the native
invitation command from the compiled server directory with the staging
runtime environment after migrations.

```sh
npm run user -- --email receiving-operator@example.invalid --invite
```

Run it in a private operator session because the CLI prints an invitation
token. Give the operator the invitation through the approved credential
channel. They open it at the assigned HTTPS origin under
`/app/invite?token=<invite_token>` and set their own password in Admin.
Use `LOG_LEVEL=info` on the serving process and keep the staging proxy
access log path-only. Verify the token stays out of the application and
ingress logs. Confirm the new operator can sign in and read the catalog.
[Medusa user command](https://docs.medusajs.com/resources/medusa-cli/commands/user)

For staging catalog images, mount a writable data directory at `static`
inside the compiled server directory. Medusa stores public files there and
returns URLs under the staging HTTPS origin. Keep this directory with the
staging data when backing up, restoring, or switching application versions.
The Nginx example serves common raster image formats on this prefix. Keep
`private-uploads` beside the compiled server directory, outside all public routes. Mount it
separately only when qualifying a workflow that needs private storage.

At the selected host, verify the listener is private, the proxy serves the
configured origin with a valid certificate, and secrets and authentication
callback parameters stay out of proxy logs. Verify authenticated Admin, the
protected commerce responses, backup/restore, and rollback before accepting
staging. Register and test the exact customer callback with the identity
provider owner.

Use `GET /health` for process liveness and `GET /ready` for PostgreSQL
readiness. Readiness returns 200 with `{"ready":true}` when the application
can prepare a read against the native product and Rifare operation tables
with its runtime role. It reads no rows. A missing table, inaccessible
column, database failure or timeout yields 503 with `{"ready":false}`.
Responses are uncached. Verify the selected database and migration
checkpoint separately, alongside authenticated Admin and commerce hold
checks at cutover and after rollback.

Verify that the application host and PostgreSQL clocks stay aligned with
their configured time source throughout the hosted checkout rehearsal.
If a request is refused after a backward clock step, keep its original
operation and inspect the clock and retained timestamps before retrying.
[Local clock regression evidence](../work/records/MEDUSA-HTTPS-STAGING-01.md#clock-regression-during-native-qualification)

### Docker staging on the assigned host

Build the standalone image from a clean Rifare checkout.

```sh
docker build -t rifare-staging:local .
```

Use [the staging Compose file](../deploy/compose.staging.yaml) for Medusa
and Nginx. It also defines the Rifare Cloudflare connector. Keep its
`tunnel` profile inactive until the restricted Cloudflare route is ready.
Set `RIFARE_STAGING_ENV_FILE` to the absolute path of the private runtime
environment file. It supplies the runtime `DATABASE_URL`, `JWT_SECRET`,
`COOKIE_SECRET` and, for hosted PostgreSQL, `RIFARE_DATABASE_CA_FILE`.
Set `RIFARE_STAGING_DATA_DIR` to the persistent staging directory outside
the checkout. Create `catalog`, `private` and `ca` under it. The Node user
(UID 1000) needs write access to `catalog` and `private` and read access
to the database CA file. A certificate named `database.pem` in `ca`
is available at `/run/rifare/ca/database.pem`.

Run the migration with a separate environment file that sets the migration
role's `DATABASE_URL`. The override applies to the one-off container.
Prepare the runtime grants after migrations, then start the services.

```sh
docker compose -f deploy/compose.staging.yaml run --rm --no-deps --env-from-file /path/to/migration.env app node run.mjs db:migrate
docker compose -f deploy/compose.staging.yaml up -d --wait
```

### Vehicle negotiation demo

In restricted staging, set `RIFARE_DEMO_VEHICLE_PRODUCT_ID` to the published
Medusa product for the fictional 2022 Alder Touring. The shop then links to
`/shop/vehicle-demo`. The deterministic negotiation uses three buyer offers
and dealer responses. Try $29,500 to reach agreement and $29,499.99 to see
the agent walk away. The demo total consists of $26,700 for the vehicle,
$450 documentation, $1,600 estimated tax and title, and $750 delivery.

The staging fixture uses a $28,750 native vehicle line and a separate $750
shipping rate. Sign in as the staging tester, open **Account cart**, and use
**Find an account cart** to select the prepared vehicle cart. **Review checkout**
shows the native total and the approval requirement. This fixture includes
no applied payment or completed order. Provider enrollment and signed
approval are required for the connected test.

### Cloudflare Tunnel origin

Set the tunnel's service URL to `http://127.0.0.1:8080` and its HTTP Host
Header to `rifare-staging.elevenidllc.com`. Compose gives the origin and
connector the application's network namespace. The ingress, Medusa and
database ports stay unpublished.

Before publishing this route, restrict the hostname with a Cloudflare Access
application for the assigned testers. Enable Protect with Access on the
tunnel route using that application's audience. Redirect or reject HTTP at
the edge and bypass Cloudflare caching for the staging hostname. Nginx
forwards a fixed HTTPS scheme and port 443 because the tunnel terminates
public HTTPS at Cloudflare. Verify anonymous access is blocked at the edge,
the authorized Admin session works, and responses through the route are
uncached. Check that edge and origin logs omit callback parameters.
[Cloudflare Tunnel origin parameters](https://developers.cloudflare.com/tunnel/reference/origin-parameters/)

After the Access policy is in place, put the Rifare tunnel token in
`tunnel-token` under the staging data directory. The connector reads this
file as UID 65532. Keep file access restricted to the deployment operator
and connector. Start the connector using the profile.

```sh
docker compose -f deploy/compose.staging.yaml --profile tunnel up -d --wait --wait-timeout 120
```

Compose waits for the connector to report an active Cloudflare connection
through its loopback readiness port. Verify the hostname and Access policy
separately from an external client.
[Cloudflare tunnel metrics](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/monitor-tunnels/metrics/)

When deploying a replacement application container, recreate the origin
and connector with it so both join the new network namespace. Use
`--force-recreate` on the profile's `up` command during the scheduled
interruption. Without the tunnel active, recreate the app and origin
using the plain `up` command.

### Nginx staging example

For a dedicated Nginx HTTPS listener, put this example in the `http` context.
Set the assigned hostname, certificate files and loopback backend port. Keep
the staging ingress restriction in place before starting the listener.

```nginx
log_format rifare_staging '$request_method $uri $status $upstream_status $request_time';

map $uri $rifare_reject_static {
    default 0;
    ~*^/static/.+\.(avif|gif|jpe?g|png|webp)$ 0;
    ~*^/static/ 1;
}

server {
    listen 443 ssl;
    server_name staging.rifare.example;
    ssl_certificate /etc/nginx/rifare/fullchain.pem;
    ssl_certificate_key /etc/nginx/rifare/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    access_log /var/log/nginx/rifare-staging-access.log rifare_staging;
    error_log /dev/null;

    if ($http_host != staging.rifare.example) { return 421; }
    if ($rifare_reject_static) { return 404; }

    location / {
        proxy_pass http://127.0.0.1:9000;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Port $server_port;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header Forwarded "";
        proxy_cache off;
    }
}
```

The access record keeps the path, status and latency. The example discards
this virtual host's detailed error log because it can contain the original
request line. Diagnose upstream failure through the access status and
application health. Check all surrounding ingress logs for callback parameters.
[Local Nginx rehearsal](../work/records/MEDUSA-HTTPS-STAGING-01.md#nginx-https-ingress-rehearsal)
[Nginx access logging](https://nginx.org/en/docs/http/ngx_http_log_module.html)
[Nginx proxy headers](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)

### Restore and cutover

Rehearse a restore cutover with writes paused. Keep the known-good application
revision and original database available throughout. Restore into a distinct
database, apply current privacy facts from outside the backup when applicable,
and check health, the operator session, and the commerce holds through HTTPS.
While writes are paused, take the PostgreSQL backup and the catalog
`static` archive together. Restore them into a fresh database and media
directory before opening the receiving installation. Check that a restored
product still references the same image URL and that the downloaded bytes
match the source. The database stores absolute media URLs. If the receiving
origin changes, confirm the media is available under the new origin before
updating restored product records through native Admin. Update the thumbnail
and the affected URLs from the old origin's `/static/` inventory. Preserve
the complete image list with its existing IDs and keep unrelated URLs as
recorded. Re-read the product and its variant image links after the update.
[Same-origin restore](../work/records/MEDUSA-HTTPS-STAGING-01.md#catalog-media-restore-and-receiving-access)
[Different-origin restore](../work/records/MEDUSA-HTTPS-STAGING-01.md#catalog-media-at-a-different-origin)

For a full logical backup of an isolated Rifare PostgreSQL cluster, use a
dedicated, non-superuser backup login. Give it database connection, schema
usage and `SELECT` on the tables and sequences included in the archive.
`pg_dump` normally requires reading every row. Tables with forced row-level
security need a backup identity with `BYPASSRLS`. This attribute applies
across the cluster wherever the role can connect and has read privileges.
Keep the login outside the application runtime. Verify effective privileges
from role memberships and `PUBLIC` grants. Confirm PostgreSQL refuses role
assumption, sequence updates and owner-only application function calls.
Keep `pg_dump`'s default full-row behavior and refresh read grants for new
objects after migrations.
[PostgreSQL pg_dump](https://www.postgresql.org/docs/16/app-pgdump.html)

For a receiving installation, provision the restore roles and new credentials
before restoring through the receiving database owner. Preserve archive
grants and revocations. A source backup ACL can be restored using a `NOLOGIN`
role of the same name. Keep the source backup credential in its original
custody. Verify that the receiving runtime cannot alter the journal, change
migration history, or invoke its owner-only maintenance functions.
[Receiving-operator rehearsal](../work/records/MEDUSA-HTTPS-STAGING-01.md#receiving-operator-database-restore)

Keep receiving ingress private while establishing Admin access. Use the
native invitation above when the receiving operator needs a new account.
Verify a fresh sign-in. Use Medusa user management to
retire restored accounts approved for removal. Rotate the application's session
secrets before opening ingress. Check that retired logins and prior sessions
are refused, and that the receiving operator can still sign in and read the
restored catalog.
[Admin access cutover rehearsal](../work/records/MEDUSA-HTTPS-STAGING-01.md#receiving-admin-access-cutover)
records removal and session rotation on the restored installation.

Interrupt the restored target, route back to the original application and
database, and repeat the checks before reopening ingress. Once the candidate
has accepted writes, reconcile them and current refusal records before routing
traffic back to an older database.

An application-only rollback can preserve accepted writes by keeping the
current database and media. Rehearse the exact previous build against the
migrated database before relying on this path. Pause writes, stop the
candidate, and verify readiness, authenticated reads of a record written by
the candidate, and the commerce holds on the previous build. If that build
cannot use the current database, keep the upgraded data available for
recovery and reconcile accepted writes and current privacy refusals before
switching to an older database.
[Medusa 2.23.1 rollback rehearsal](../work/records/MEDUSA-HTTPS-STAGING-01.md#application-rollback-after-a-catalog-write)
