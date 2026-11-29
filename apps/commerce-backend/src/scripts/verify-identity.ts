import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, createHmac, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules, ProductStatus } from "@medusajs/framework/utils";
import {
  createApiKeysWorkflow, createProductsWorkflow, createRegionsWorkflow,
  createSalesChannelsWorkflow, createShippingOptionsWorkflow, createShippingProfilesWorkflow, createStockLocationsWorkflow,
  linkSalesChannelsToApiKeyWorkflow, linkSalesChannelsToStockLocationWorkflow,
  listShippingOptionsForCartWithPricingWorkflow, refreshCartItemsWorkflow, transferCartCustomerWorkflow, updateCartWorkflow,
  updateLineItemInCartWorkflow, updateShippingOptionsWorkflow,
} from "@medusajs/medusa/core-flows";
import { checkCartAccess } from "../cart-context/policy";
import { runWithStoreCartAccess } from "../cart-context/store-access";
import { claimShopGuestCart, getShopGuestCart, previewAccountCheckout, saveAccountDelivery, saveAccountShipping } from "../storefront/account-cart";

const origin = "http://127.0.0.1:19037";
const issuer = "http://127.0.0.1:19036/auth/v1";
const callback = `${origin}/auth/customer/external-oidc/callback`;
const clientId = "0ec47ca0-0a91-43e8-a14b-2144156a9ed0"; // Synthetic UUID, not a registered client.
const clientSecret = "synthetic-rifare-secret-not-for-production-with+colon:";
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = (token: string) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());

/** Independent synthetic peer uses Node crypto, not the adapter's OIDC library.
 * Actual PostgreSQL persistence and native Medusa HTTP routes are under test.
 */
export default async function verifyIdentity({ container }: ExecArgs) {
  if (process.env.NODE_ENV !== "test" || process.env.RIFARE_COMMERCE_VERIFY !== "disposable") {
    throw new Error("RIFARE_DISPOSABLE_IDENTITY_TEST_REQUIRED");
  }
  const checks: string[] = [];
  const check = (name: string, assertions: () => void) => {
    assertions(); checks.push(name); console.log(`IDENTITY_CHECK ${name}`);
  };
  const suffix = randomUUID();
  const subject = `synthetic-subject-${suffix}`;
  const email = `synthetic-${suffix}@example.invalid`;
  const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const wrongRsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const rsaJwk = { ...rsa.publicKey.export({ format: "jwk" }), kid: "synthetic-rsa", alg: "RS256", use: "sig" };
  const ecJwk = { ...ec.publicKey.export({ format: "jwk" }), kid: "synthetic-ec", alg: "ES256", use: "sig" };
  type Scenario = { claims?: Record<string, unknown>; wrongSignature?: boolean; wrongAlgorithm?: boolean; missingIdToken?: boolean };
  let scenario: Scenario = {};
  let exchanges = 0;
  let discoveryCount = 0;
  let jwksCount = 0;
  const codes = new Map<string, { parameters: URLSearchParams; scenario: Scenario }>();
  const peer = createServer(async (req, res) => {
    const url = new URL(req.url!, issuer);
    res.setHeader("content-type", "application/json");
    try {
      if (url.pathname === "/auth/v1/.well-known/openid-configuration") {
        discoveryCount++;
        res.end(JSON.stringify({ issuer, authorization_endpoint: `${issuer}/oauth/authorize`,
          token_endpoint: `${issuer}/oauth/token`, jwks_uri: `${issuer}/.well-known/jwks.json`,
          response_types_supported: ["code"], subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["RS256", "ES256", "HS256"],
          token_endpoint_auth_methods_supported: ["client_secret_post"],
          code_challenge_methods_supported: ["S256", "plain"], authorization_response_iss_parameter_supported: true,
        }));
      } else if (url.pathname === "/auth/v1/.well-known/jwks.json") {
        jwksCount++; res.end(JSON.stringify({ keys: [rsaJwk, ecJwk] }));
      } else if (url.pathname === "/auth/v1/oauth/authorize") {
        assert.equal(url.searchParams.get("client_id"), clientId);
        assert.equal(url.searchParams.get("redirect_uri"), callback);
        assert.equal(url.searchParams.get("response_type"), "code");
        assert.equal(url.searchParams.get("scope"), "openid email");
        assert.equal(url.searchParams.get("code_challenge_method"), "S256");
        for (const name of ["state", "nonce", "code_challenge"]) assert.match(url.searchParams.get(name)!, /^[A-Za-z0-9_-]{43}$/);
        const code = randomBytes(32).toString("base64url");
        codes.set(code, { parameters: url.searchParams, scenario });
        const destination = new URL(callback);
        destination.search = new URLSearchParams({ code, state: url.searchParams.get("state")!, iss: issuer }).toString();
        res.writeHead(302, { location: destination.href }); res.end();
      } else if (url.pathname === "/auth/v1/oauth/token" && req.method === "POST") {
        exchanges++;
        assert.equal(req.headers.authorization, undefined);
        let body = ""; for await (const chunk of req) body += chunk;
        const parameters = new URLSearchParams(body);
        assert.equal(parameters.get("client_id"), clientId);
        assert.equal(parameters.get("client_secret"), clientSecret);
        const code = parameters.get("code")!;
        const pending = codes.get(code); codes.delete(code);
        assert.ok(pending, "unknown or replayed peer code");
        assert.equal(parameters.get("grant_type"), "authorization_code");
        assert.equal(parameters.get("redirect_uri"), callback);
        const challenge = createHash("sha256").update(parameters.get("code_verifier")!).digest("base64url");
        assert.equal(challenge, pending.parameters.get("code_challenge"));
        const now = Math.floor(Date.now() / 1000);
        const claims = { iss: issuer, sub: subject, aud: clientId, iat: now, exp: now + 600,
          nonce: pending.parameters.get("nonce"), email, email_verified: true,
          role: "admin", app_metadata: { user_id: "user_attacker", merchant_id: "merchant_attacker" },
          user_metadata: { role: "admin", email: "untrusted@example.invalid" }, ...pending.scenario.claims };
        const useEc = pending.scenario.wrongAlgorithm;
        const header = { alg: useEc ? "ES256" : "RS256", kid: useEc ? "synthetic-ec" : "synthetic-rsa" };
        const signingInput = `${encode(header)}.${encode(claims)}`;
        const key = useEc ? { key: ec.privateKey, dsaEncoding: "ieee-p1363" as const } :
          pending.scenario.wrongSignature ? wrongRsa.privateKey : rsa.privateKey;
        const idToken = `${signingInput}.${sign("sha256", Buffer.from(signingInput), key).toString("base64url")}`;
        res.end(JSON.stringify({ access_token: "synthetic-access-token-must-not-persist", token_type: "Bearer", expires_in: 600,
          refresh_token: "synthetic-refresh-token-must-not-persist", scope: "openid email",
          ...(pending.scenario.missingIdToken ? {} : { id_token: idToken }) }));
      } else { res.statusCode = 404; res.end("{}"); }
    } catch { res.statusCode = 400; res.end(JSON.stringify({ error: "invalid_request" })); }
  });
  await new Promise<void>((resolve, reject) => { peer.once("error", reject); peer.listen(19036, "127.0.0.1", resolve); });
  const auth = container.resolve(Modules.AUTH);
  const users = container.resolve(Modules.USER);
  const operatorEmail = `operator-${suffix}@example.invalid`;
  const password = randomBytes(32).toString("base64url");
  const operator = await users.createUsers({ email: operatorEmail });
  const registration = await auth.register("emailpass", { body: { email: operatorEmail, password } });
  assert.ok(registration.authIdentity);
  await auth.updateAuthIdentities({ id: registration.authIdentity.id, app_metadata: { user_id: operator.id } });
  const { result: keys } = await createApiKeysWorkflow(container).run({ input: { api_keys: [{
    title: `Synthetic identity ${suffix}`, type: "publishable", created_by: "rifare-local-verification",
  }] } });
  const { result: [shopChannel, otherChannel] } = await createSalesChannelsWorkflow(container).run({
    input: { salesChannelsData: [{ name: "Identity shop" }, { name: "Other shop" }] },
  });
  const { result: [shopRegion] } = await createRegionsWorkflow(container).run({
    input: { regions: [{ name: "Identity shop US", currency_code: "usd", countries: ["us"], automatic_taxes: false }] },
  });
  const [shopStore] = await container.resolve(Modules.STORE).listStores();
  const fulfillment = container.resolve(Modules.FULFILLMENT);
  let [shippingProfile] = await fulfillment.listShippingProfiles({ type: "default" });
  if (!shippingProfile) {
    const { result } = await createShippingProfilesWorkflow(container).run({
      input: { data: [{ name: "Identity shop default", type: "default" }] },
    });
    shippingProfile = result[0];
  }
  await linkSalesChannelsToApiKeyWorkflow(container).run({ input: { id: keys[0].id, add: [shopChannel.id] } });
  const { result: [location] } = await createStockLocationsWorkflow(container).run({ input: { locations: [{
    name: "Synthetic dispatch", address: { country_code: "us", city: "Denver", address_1: "1 Synthetic Dispatch" },
  }] } });
  await linkSalesChannelsToStockLocationWorkflow(container).run({ input: { id: location.id, add: [shopChannel.id] } });
  const shippingSet = await fulfillment.createFulfillmentSets({
    name: "Identity fixture deliveries", type: "shipping",
    service_zones: [{ name: "US deliveries", geo_zones: [{ country_code: "us", type: "country" }] }],
  });
  const link = container.resolve(ContainerRegistrationKeys.LINK);
  await link.create([
    { [Modules.STOCK_LOCATION]: { stock_location_id: location.id }, [Modules.FULFILLMENT]: { fulfillment_set_id: shippingSet.id } },
    { [Modules.STOCK_LOCATION]: { stock_location_id: location.id }, [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" } },
  ]);
  const { result: [standardRate, expressRate] } = await createShippingOptionsWorkflow(container).run({ input:
    [{ name: "Fixture Standard", amount: 4.5, returns: false },
      { name: "Fixture Express", amount: 8.25, returns: false },
      { name: "Fixture Return", amount: 1, returns: true }].map(({ name, amount, returns }, index) => ({
      name, price_type: "flat" as const, provider_id: "manual_manual", service_zone_id: shippingSet.service_zones[0].id,
      shipping_profile_id: shippingProfile.id, type: { label: name, description: "Synthetic local rate", code: `fixture-${index}` },
      prices: [{ currency_code: "usd", amount }],
      rules: [{ attribute: "enabled_in_store", operator: "eq" as const, value: "true" },
        { attribute: "is_return", operator: "eq" as const, value: String(returns) }],
    })),
  });
  const { result: [shopProduct, hiddenProduct] } = await createProductsWorkflow(container).run({
    input: { products: [shopChannel, otherChannel].map((channel, index) => ({
      title: `Shop product ${suffix} ${index}`, status: ProductStatus.PUBLISHED, sales_channels: [{ id: channel.id }],
      shipping_profile_id: shippingProfile.id,
      options: [{ title: "Size", values: ["One"] }],
      variants: [{ title: "One", manage_inventory: false, options: { Size: "One" }, prices: [{ currency_code: "usd", amount: 12.34 }] }],
    })) },
  });
  const server = spawn(process.execPath, ["run.mjs", "start", "--port", "19037"], {
    cwd: process.cwd(), env: { ...process.env, NODE_ENV: "test", DISABLE_MEDUSA_ADMIN: "true", RIFARE_WEB_ORIGIN: origin,
      RIFARE_IDENTITY_PROVIDER: "synthetic-oidc", RIFARE_OIDC_ISSUER: issuer, RIFARE_OIDC_CLIENT_ID: clientId,
      RIFARE_SHOP_CUSTOMER_SIGN_IN: "true", RIFARE_CATALOG_PUBLISHABLE_KEY: keys[0].token,
      RIFARE_SHOP_CART_REGION_ID: shopRegion.id, RIFARE_SHOP_CART_SALES_CHANNEL_ID: shopChannel.id,
      RIFARE_MERCHANT_NAMESPACE: "identity-fixture", RIFARE_NATIVE_STORE_ID: shopStore.id,
      RIFARE_OIDC_CLIENT_SECRET: clientSecret, RIFARE_OIDC_CALLBACK_URL: callback, RIFARE_OIDC_SIGNING_ALG: "RS256" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let serverLog = "";
  for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => { serverLog = (serverLog + chunk).slice(-16000); });
  const serverExit = new Promise<void>((resolve) => server.once("exit", () => resolve()));
  const request = async (path: string, options: {
    method?: string; body?: unknown; cookie?: string; token?: string; origin?: string; shop?: boolean; redirect?: RequestRedirect;
  } = {}) => {
    const response = await fetch(path.startsWith(origin) ? path : origin + path, {
      method: options.method ?? "GET", redirect: options.redirect ?? "error", signal: AbortSignal.timeout(15000),
      headers: { "content-type": "application/json", "x-publishable-api-key": keys[0].token,
        ...(options.origin === "omit" ? {} : { origin: options.origin ?? origin }),
        ...(options.shop ? { "x-rifare-shop-sign-in": "1" } : {}),
        ...(options.cookie ? { cookie: options.cookie } : {}), ...(options.token ? { authorization: `Bearer ${options.token}` } : {}) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await response.text();
    let value: any; try { value = JSON.parse(text); } catch { value = { message: text.slice(0, 300) }; }
    return { status: response.status, value, headers: response.headers };
  };
  const begin = async (nextScenario: Scenario = {}, cookie?: string, shop = false) => {
    scenario = nextScenario;
    const start = await request("/auth/customer/external-oidc", { method: "POST", body: {}, cookie, shop });
    assert.equal(start.status, 200, `begin: ${JSON.stringify(start.value)}; ${serverLog}`);
    assert.ok(start.value.location);
    const responseCookie = start.headers.get("set-cookie");
    assert.ok(responseCookie);
    const browser = responseCookie.split(";", 1)[0];
    assert.match(responseCookie, /HttpOnly/); assert.match(responseCookie, /SameSite=Lax/);
    assert.match(responseCookie, /Max-Age=300/); assert.doesNotMatch(responseCookie, /Domain=/);
    const authorized = await fetch(start.value.location, { redirect: "manual", signal: AbortSignal.timeout(10000) });
    assert.equal(authorized.status, 302);
    return { cookie: browser, url: authorized.headers.get("location")!, location: start.value.location };
  };
  const login = async (input: Scenario = {}, cookie?: string) => {
    const flow = await begin(input, cookie);
    return { ...await request(flow.url, { cookie: flow.cookie }), flow };
  };
  try {
    const deadline = Date.now() + 45000;
    let healthy = false;
    while (Date.now() < deadline && server.exitCode === null) {
      try { healthy = (await fetch(origin + "/health", { signal: AbortSignal.timeout(1000) })).ok; } catch { /* startup */ }
      if (healthy) break; await delay(100);
    }
    assert.ok(healthy, `Local Medusa HTTP startup failed: ${serverLog}`);
    for (const options of [{ method: "GET" }, { method: "POST", body: {}, origin: "omit" },
      { method: "POST", body: {}, origin: "https://attacker.invalid" },
      { method: "POST", body: { callback_url: "https://attacker.invalid" } }]) {
      assert.equal((await request("/auth/customer/external-oidc", options)).status, 403);
    }
    checks.push("login-requires-post-origin-and-fixed-callback");

    const pending = await begin();
    const renewed = await begin({}, pending.cookie);
    assert.equal(renewed.cookie, pending.cookie);
    const beforeWrongBrowser = exchanges;
    const wrongBrowser = `rifare_oidc_browser=${randomBytes(32).toString("base64url")}`;
    const wrong = await request(pending.url, { cookie: wrongBrowser });
    check("wrong-browser-cannot-consume-or-complete-login", () => {
      assert.equal(wrong.status, 401); assert.equal(exchanges, beforeWrongBrowser);
    });
    assert.equal((await request(pending.url)).status, 403);
    const duplicate = new URL(pending.url); duplicate.searchParams.append("state", duplicate.searchParams.get("state")!);
    assert.equal((await request(duplicate.href, { cookie: pending.cookie })).status, 403);
    assert.equal((await request(pending.url, { method: "POST", body: { state: new URL(pending.url).searchParams.get("state") }, cookie: pending.cookie })).status, 403);
    for (const actor of ["user", "admin", "unknown"]) {
      assert.equal((await request(pending.url.replace("/customer/", `/${actor}/`), { cookie: pending.cookie })).status, 403);
    }
    for (const operation of ["register", "update", "reset-password"]) {
      assert.equal((await request(`/auth/customer/external-oidc/${operation}`, { method: "POST", body: {}, cookie: pending.cookie })).status, 403);
    }
    checks.push("ambiguous-input-and-actor-substitution-refused");
    const first = await request(pending.url, { cookie: pending.cookie });
    assert.equal(first.status, 200, `${JSON.stringify(first.value)}; ${serverLog}`);
    const firstClaims = decode(first.value.token);
    check("signed-code-flow-uses-discovery-jwks-and-limited-customer-token", () => {
      assert.ok(discoveryCount > 0); assert.ok(jwksCount > 0);
      assert.equal(firstClaims.actor_type, "customer"); assert.equal(firstClaims.actor_id, "");
      assert.equal(firstClaims.exp - firstClaims.iat, 300);
      assert.deepEqual(firstClaims.user_metadata, { email, email_verified: true });
      assert.equal(firstClaims.app_metadata.user_id, undefined); assert.equal(firstClaims.app_metadata.merchant_id, undefined);
    });
    const stored = await auth.retrieveAuthIdentity(firstClaims.auth_identity_id, { relations: ["provider_identities"] });
    const identity = stored.provider_identities!.find((item) => item.provider === "external-oidc")!;
    check("native-postgres-identity-retains-only-verified-subject-and-email", () => {
      assert.match(identity.entity_id, /^oidc:[a-f0-9]{64}$/);
      assert.deepEqual(identity.provider_metadata, { issuer, subject });
      assert.deepEqual(identity.user_metadata, { email, email_verified: true });
    });
    assert.equal((await request(pending.url, { cookie: pending.cookie })).status, 401);
    checks.push("completed-state-is-single-use");
    assert.equal((await request(renewed.url, { cookie: renewed.cookie })).status, 200);
    checks.push("same-browser-renewal-keeps-both-pending-flows-valid");

    const concurrent = await begin();
    const beforeConcurrent = exchanges;
    const raced = await Promise.all([request(concurrent.url, { cookie: concurrent.cookie }), request(concurrent.url, { cookie: concurrent.cookie })]);
    check("concurrent-callbacks-exchange-only-once", () => {
      assert.deepEqual(raced.map((result) => result.status).sort(), [200, 401]); assert.equal(exchanges - beforeConcurrent, 1);
    });
    for (const [name, mutation] of [
      ["bad-signature", { wrongSignature: true }], ["bad-algorithm", { wrongAlgorithm: true }],
      ["bad-issuer", { claims: { iss: "https://attacker.invalid/auth/v1" } }],
      ["bad-audience", { claims: { aud: "another-client" } }], ["bad-nonce", { claims: { nonce: "wrong" } }],
      ["expired-id-token", { claims: { exp: Math.floor(Date.now() / 1000) - 120 } }],
      ["missing-id-token", { missingIdToken: true }], ["unverified-email", { claims: { email_verified: false } }],
      ["string-email-verification", { claims: { email_verified: "true" } }],
      ["missing-email", { claims: { email: null } }], ["missing-subject", { claims: { sub: "" } }],
    ] as const) {
      const result = await login(mutation);
      assert.equal(result.status, 401, name); assert.equal(result.value.token, undefined, name);
      checks.push(name);
    }
    const wrongState = await begin();
    const wrongStateUrl = new URL(wrongState.url); wrongStateUrl.searchParams.set("state", randomBytes(32).toString("base64url"));
    const beforeWrongState = exchanges;
    assert.equal((await request(wrongStateUrl.href, { cookie: wrongState.cookie })).status, 401);
    assert.equal(exchanges, beforeWrongState);
    assert.equal((await request(wrongState.url, { cookie: wrongState.cookie })).status, 200);
    checks.push("unknown-state-does-not-consume-pending-login");

    const shopCredential = async (flow: Awaited<ReturnType<typeof begin>>) => {
      const completed = await request(flow.url, { cookie: flow.cookie, redirect: "manual" });
      assert.equal(completed.status, 303);
      assert.equal(completed.headers.get("location"), "/shop");
      assert.equal(completed.value.token, undefined);
      const scoped = completed.headers.getSetCookie().find((value) => value.startsWith("rifare_shop="));
      assert.ok(scoped);
      assert.match(scoped, /Path=\/shop(?:;|$)/);
      assert.match(scoped, /HttpOnly/);
      assert.match(scoped, /SameSite=Lax/);
      assert.match(scoped, /Max-Age=300/);
      assert.doesNotMatch(scoped, /Domain=/);
      return scoped.split(";", 1)[0];
    };
    const unassociatedShop = await shopCredential(await begin({}, pending.cookie, true));
    assert.deepEqual((await request("/shop/account", { cookie: unassociatedShop })).value, { state: "setup_required" });
    checks.push("shop-credential-does-not-create-a-customer");
    const refusedShop = await begin({ wrongSignature: true }, pending.cookie, true);
    const refuseCallback = await request(refusedShop.url, { cookie: refusedShop.cookie, redirect: "manual" });
    assert.equal(refuseCallback.status, 303);
    assert.equal(refuseCallback.headers.get("location"), "/shop?sign-in=failed");
    assert.equal(refuseCallback.headers.get("set-cookie"), null);
    assert.equal(refuseCallback.value.token, undefined);
    checks.push("failed-shop-callback-redirects-without-credential");

    const setupUrl = "/shop/account/setup";
    const setupClaims = { sub: `setup-${subject}`, email: `setup-${email}` };
    const customers = container.resolve(Modules.CUSTOMER);
    const guest = await customers.createCustomers({ email: setupClaims.email, has_account: false });
    const setupCookie = await shopCredential(await begin({ claims: setupClaims }, undefined, true));
    const setup = (cookie?: string, options: { origin?: string; body?: unknown } = {}) =>
      request(setupUrl, { method: "POST", cookie, ...options });
    assert.equal((await setup()).status, 401);
    assert.equal((await setup(setupCookie, { origin: "omit" })).status, 403);
    assert.equal((await setup(setupCookie, { body: { email: "different@example.invalid" } })).status, 403);
    assert.equal((await request(setupUrl + "?email=different", { method: "POST", cookie: setupCookie })).status, 403);
    const staleClaims = { sub: `stale-${subject}`, email: `stale-${email}` };
    const staleCookie = await shopCredential(await begin({ claims: staleClaims }, undefined, true));
    await shopCredential(await begin({ claims: { ...staleClaims, email: `changed-${staleClaims.email}` } }, undefined, true));
    assert.equal((await setup(staleCookie)).status, 401);
    checks.push("shop-account-setup-requires-current-verified-email-and-origin");

    const setupResults = await Promise.all([setup(setupCookie), setup(setupCookie)]);
    for (const result of setupResults) {
      assert.equal(result.status, 200);
      assert.deepEqual(result.value, { state: "reauthenticate" });
      assert.equal(result.headers.get("set-cookie"), null);
    }
    const created = await customers.listCustomers({ email: setupClaims.email, has_account: true });
    assert.equal(created.length, 1);
    assert.notEqual(created[0].id, guest.id);
    assert.equal((await customers.retrieveCustomer(guest.id)).has_account, false);
    assert.deepEqual((await request("/shop/account", { cookie: setupCookie })).value, { state: "reauthenticate" });
    const freshSetup = await shopCredential(await begin({ claims: setupClaims }, undefined, true));
    assert.deepEqual((await request("/shop/account", { cookie: freshSetup })).value, { state: "signed_in" });
    assert.equal((await setup(freshSetup)).status, 401);
    checks.push("concurrent-shop-setup-creates-one-native-customer-and-requires-sign-in-again");

    const collidingSetup = await shopCredential(await begin({
      claims: { sub: `collision-${setupClaims.sub}`, email: setupClaims.email },
    }, undefined, true));
    const deniedSetup = await setup(collidingSetup);
    assert.equal(deniedSetup.status, 409);
    assert.deepEqual(deniedSetup.value, { state: "setup_unavailable" });
    assert.equal((await customers.listCustomers({ email: setupClaims.email, has_account: true })).length, 1);
    assert.deepEqual((await request("/shop/account", { cookie: collidingSetup })).value, { state: "setup_required" });
    checks.push("shop-account-setup-refuses-matching-email-with-different-subject");

    const mismatchedEmail = await request("/store/customers", { method: "POST", token: first.value.token, body: { email: "other@example.invalid" } });
    assert.equal(mismatchedEmail.status, 401);
    const account = await request("/store/customers", { method: "POST", token: first.value.token, body: { email, first_name: "Synthetic" } });
    assert.equal(account.status, 200, JSON.stringify(account.value));
    const customer = account.value.customer;
    const repeated = await login({}, pending.cookie);
    assert.equal(repeated.status, 200);
    const customerClaims = decode(repeated.value.token);
    check("native-customer-creation-and-repeat-login-retain-stable-binding", () => {
      assert.equal(customerClaims.auth_identity_id, firstClaims.auth_identity_id);
      assert.equal(customerClaims.actor_id, customer.id); assert.equal(customer.has_account, true);
    });
    const me = await request("/store/customers/me", { token: repeated.value.token });
    assert.equal(me.status, 200); assert.equal(me.value.customer.id, customer.id);

    const shopFlow = await begin({}, pending.cookie, true);
    const apiFlow = await begin({}, pending.cookie);
    const [shopCookie, apiCallback] = await Promise.all([
      shopCredential(shopFlow),
      request(apiFlow.url, { cookie: apiFlow.cookie }),
    ]);
    assert.equal(apiCallback.status, 200);
    assert.ok(apiCallback.value.token);
    assert.equal(apiCallback.headers.get("set-cookie"), null);
    assert.deepEqual((await request("/shop/account", { cookie: shopCookie })).value, { state: "signed_in" });
    assert.deepEqual((await request("/shop/account", { token: apiCallback.value.token })).value, { state: "signed_out" });
    assert.deepEqual((await request("/shop/account", { cookie: shopCookie + "; " + shopCookie })).value, { state: "signed_out" });
    assert.equal((await request(shopFlow.url, { cookie: shopFlow.cookie })).status, 401);
    assert.equal((await request("/store/customers/me", { cookie: shopCookie })).status, 401);
    assert.equal((await request("/admin/users/me", { cookie: shopCookie })).status, 401);
    checks.push("concurrent-shop-and-api-callbacks-keep-separate-response-surfaces");
    const shopCartPath = "/shop/account/cart";
    const addShopItem = { action: "add", variant_id: shopProduct.variants[0].id };
    const changeShopCart = (body: unknown, cookie?: string, requestOrigin?: string) =>
      request(shopCartPath, { method: "POST", body, cookie, origin: requestOrigin });
    assert.equal((await changeShopCart(addShopItem)).status, 401);
    assert.equal((await changeShopCart(addShopItem, shopCookie, "omit")).status, 403);
    assert.equal((await changeShopCart({ ...addShopItem, unit_price: 1 }, shopCookie)).status, 403);
    assert.equal((await changeShopCart({ ...addShopItem, variant_id: hiddenProduct.variants[0].id }, shopCookie)).status, 403);
    const accountCartResult = await changeShopCart(addShopItem, shopCookie);
    assert.equal(accountCartResult.status, 200);
    const accountCart = accountCartResult.value.cart;
    const accountCartRead = shopCartPath + "?id=" + accountCart.id;
    const nativeCartService = container.resolve(Modules.CART);
    const owned = await nativeCartService.retrieveCart(accountCart.id);
    assert.equal(owned.customer_id, customer.id);
    assert.equal(accountCart.region_id, shopRegion.id);
    assert.equal(accountCart.sales_channel_id, shopChannel.id);
    assert.equal(Number(accountCart.subtotal), 12.34);
    assert.equal(accountCart.items.length, 1);
    assert.equal(accountCart.email, undefined);
    assert.equal((await request(accountCartRead, { cookie: freshSetup })).status, 404);
    assert.equal((await request(accountCartRead, { token: repeated.value.token })).status, 401);
    const reviewUrl = shopCartPath + "/review?id=" + accountCart.id;
    assert.equal((await request(reviewUrl)).status, 401);
    assert.equal((await request(reviewUrl, { cookie: freshSetup })).status, 403);
    assert.equal((await request(reviewUrl + "&total=0", { cookie: shopCookie })).status, 403);
    const review = await request(reviewUrl, { cookie: shopCookie });
    assert.equal(review.status, 200);
    assert.equal(review.headers.get("cache-control"), "no-store");
    assert.deepEqual(Object.keys(review.value).sort(), ["currency", "observed_at", "shipping_pending", "totals"]);
    assert.ok(Number.isFinite(Date.parse(review.value.observed_at)));
    assert.equal(review.value.currency, "usd");
    assert.equal(review.value.shipping_pending, true);
    assert.equal(review.value.totals.total, "12.34");
    const nativeObservation = await request(`/store/rifare/cart-observations/${accountCart.id}`, { token: repeated.value.token });
    assert.equal(nativeObservation.status, 200);
    assert.equal(nativeObservation.value.observation.semantics, "OBSERVATION_ONLY");
    for (const [field, total] of Object.entries(review.value.totals)) {
      assert.equal(total, nativeObservation.value.observation.facts.totals[field]);
      assert.equal(typeof total, "string");
    }
    const afterReview = await nativeCartService.retrieveCart(accountCart.id);
    assert.deepEqual(afterReview.updated_at, owned.updated_at);
    checks.push("shop-review-reuses-native-exact-totals-without-cart-writes");
    const deliveryPath = shopCartPath + "/delivery";
    const deliveryRead = deliveryPath + "?id=" + accountCart.id;
    const shippingPath = shopCartPath + "/shipping";
    const shippingRead = shippingPath + "?id=" + accountCart.id;
    const checkoutPreview = (input: object = {}, cookie = shopCookie, requestOrigin?: string) =>
      request(shopCartPath + "/checkout-preview", {
        method: "POST", cookie, origin: requestOrigin, body: { cart_id: accountCart.id, ...input },
      });
    assert.equal((await checkoutPreview()).status, 409);
    const chooseRate = (rate: { id: string; quote: string }, cookie = shopCookie, requestOrigin?: string) =>
      request(shippingPath, { method: "POST", body: { cart_id: accountCart.id, option_id: rate.id, quote: rate.quote },
        cookie, origin: requestOrigin });
    assert.equal((await request(shippingRead)).status, 401);
    assert.equal((await request(shippingRead, { cookie: freshSetup })).status, 404);
    assert.equal((await request(shippingRead, { cookie: shopCookie })).value.state, "address_required");
    const address = { first_name: "Synthetic", last_name: "Buyer", address_1: "1 Fixture Street",
      address_2: "", city: "Denver", province: "co", postal_code: "80201", country_code: "us" };
    const writeDelivery = (input: unknown, cookie = shopCookie, requestOrigin?: string) =>
      request(deliveryPath, { method: "POST", body: { cart_id: accountCart.id, address: input }, cookie, origin: requestOrigin });
    assert.equal((await request(deliveryRead)).status, 401);
    assert.equal((await request(deliveryRead, { cookie: freshSetup })).status, 404);
    assert.equal((await writeDelivery(address, freshSetup)).status, 404);
    assert.equal((await writeDelivery(address, shopCookie, "omit")).status, 403);
    assert.equal((await writeDelivery({ ...address, id: "ca_no_reference" })).status, 403);
    const postgres = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
    await postgres("cart").where({ id: accountCart.id }).update({ shipping_address_id: null });
    assert.equal((await writeDelivery(address)).status, 204);
    const savedAddress = await request(deliveryRead, { cookie: shopCookie });
    assert.equal(savedAddress.status, 200);
    assert.equal(savedAddress.headers.get("cache-control"), "no-store");
    assert.deepEqual(savedAddress.value.address, address);
    assert.deepEqual(savedAddress.value.countries.map(({ code }: { code: string }) => code), ["us"]);
    await nativeCartService.addShippingMethods({
      cart_id: accountCart.id, name: "Synthetic previous delivery", amount: 4,
    });
    const oldMethods = await nativeCartService.listShippingMethods({ cart_id: accountCart.id });
    assert.equal(oldMethods.length, 1);
    const [oldMethod] = oldMethods;
    assert.equal((await writeDelivery({ ...address, country_code: "zz" })).status, 403);
    assert.equal((await writeDelivery(address)).status, 204);
    assert.deepEqual((await nativeCartService.listShippingMethods({ cart_id: accountCart.id })).map(({ id }) => id), [oldMethod.id]);
    const faultAddress = { ...address, city: "Synthetic rollback fixture", address_2: "After write" };
    const beforeFault = await nativeCartService.retrieveCart(accountCart.id, { relations: ["shipping_address"] });
    const [addressRow] = await postgres("cart_address").select("id").where({ address_1: address.address_1 });
    assert.equal(addressRow.id, beforeFault.shipping_address?.id);
    const guestCart = await nativeCartService.createCarts({
      region_id: shopRegion.id, sales_channel_id: shopChannel.id, currency_code: "usd",
    });
    await postgres("cart").where({ id: guestCart.id }).update({ billing_address_id: addressRow.id });
    try {
      assert.equal((await writeDelivery(faultAddress)).status, 403, "A shared address must not be overwritten");
      assert.deepEqual((await request(deliveryRead, { cookie: shopCookie })).value.address, address);
      assert.deepEqual((await nativeCartService.listShippingMethods({ cart_id: accountCart.id })).map(({ id }) => id), [oldMethod.id]);
    } finally {
      await postgres("cart").where({ id: guestCart.id }).update({ billing_address_id: null });
    }
    let writtenAddressId: string | undefined;
    // This hook is local to the verifier process. The compiled HTTP child keeps its production hooks.
    updateCartWorkflow.hooks.cartUpdated(async () => {
      const written = await nativeCartService.retrieveCart(accountCart.id, { relations: ["shipping_address"] });
      assert.equal(written.shipping_address?.city, faultAddress.city);
      assert.deepEqual(await nativeCartService.listShippingMethods({ cart_id: accountCart.id }), []);
      writtenAddressId = written.shipping_address?.id;
      throw new Error("SHOP_DELIVERY_VERIFY_AFTER_WRITE");
    });
    const faultConfig = {
      RIFARE_WEB_ORIGIN: origin, RIFARE_CATALOG_PUBLISHABLE_KEY: keys[0].token,
      RIFARE_SHOP_CART_REGION_ID: shopRegion.id, RIFARE_SHOP_CART_SALES_CHANNEL_ID: shopChannel.id,
      RIFARE_MERCHANT_NAMESPACE: "identity-fixture", RIFARE_NATIVE_STORE_ID: shopStore.id,
    };
    const callAccountRoute = async (handler: typeof saveAccountDelivery, body: object, cookie = shopCookie, scope: unknown = container) => {
      const previousConfig = Object.entries(faultConfig).map(([name, value]) => {
        const previous = process.env[name];
        process.env[name] = value;
        return [name, previous] as const;
      });
      let faultStatus = 200;
      try {
        await handler({
          scope, auth_context: decode(shopCookie.slice("rifare_shop=".length)),
          headers: { origin, cookie }, query: {}, body: { cart_id: accountCart.id, ...body },
        } as unknown as AuthenticatedMedusaRequest, {
          setHeader() { return this; },
          status(code: number) { faultStatus = code; return this; },
          end() { return this; },
          json() { return this; },
        } as unknown as MedusaResponse);
        return faultStatus;
      } finally {
        for (const [name, previous] of previousConfig) {
          if (previous === undefined) delete process.env[name];
          else process.env[name] = previous;
        }
      }
    };
    const expectAddressWriteFailure = async () => {
      writtenAddressId = undefined;
      const faultStatus = await callAccountRoute(saveAccountDelivery, { address: faultAddress });
      assert.ok(writtenAddressId, "Fault hook must observe the persisted change");
      assert.equal(faultStatus, 503);
      assert.deepEqual(await postgres("cart_address").select("id").where({ city: faultAddress.city }), []);
      assert.deepEqual((await nativeCartService.listShippingMethods({ cart_id: accountCart.id })).map(({ id }) => id), [oldMethod.id]);
      return writtenAddressId;
    };
    assert.equal(await expectAddressWriteFailure(), addressRow.id);
    assert.deepEqual((await request(deliveryRead, { cookie: shopCookie })).value.address, address);
    await postgres("cart").where({ id: accountCart.id }).update({ shipping_address_id: null });
    try {
      const createdAddressId = await expectAddressWriteFailure();
      assert.notEqual(createdAddressId, addressRow.id);
      assert.deepEqual(await postgres("cart_address").select("id").where({ id: createdAddressId }), []);
      const cartAfterFailure = await postgres("cart").select("shipping_address_id").where({ id: accountCart.id }).first();
      assert.equal(cartAfterFailure.shipping_address_id, null);
    } finally {
      await postgres("cart").where({ id: accountCart.id }).update({ shipping_address_id: addressRow.id });
    }
    checks.push("shop-delivery-restores-prior-address-and-method-after-native-write-failure");
    const movedAddress = { ...address, address_2: "Unit 2" };
    assert.equal((await writeDelivery(movedAddress)).status, 204);
    assert.deepEqual((await request(deliveryRead, { cookie: shopCookie })).value.address, movedAddress);
    assert.deepEqual(await nativeCartService.listShippingMethods({ cart_id: accountCart.id }), []);
    assert.deepEqual(await postgres("cart_address").select("id").where({ address_1: address.address_1 }), [{ id: addressRow.id }]);
    checks.push("shop-delivery-address-is-owned-and-clears-stale-methods-only-on-change");
    const listRates = async () => {
      const result = await request(shippingRead, { cookie: shopCookie });
      assert.equal(result.status, 200);
      assert.equal(result.headers.get("cache-control"), "no-store");
      assert.equal(result.value.currency, "usd");
      assert.deepEqual(Object.keys(result.value).sort(), ["currency", "groups", "options", "state"]);
      assert.deepEqual(result.value.options.map(({ id, amount }: { id: string; amount: string }) =>
        [id, amount]).sort(), [[standardRate.id, "4.5"], [expressRate.id, "8.25"]].sort());
      return result.value.options as { id: string; quote: string; selected: boolean }[];
    };
    const beforeShippingQuote = await nativeCartService.retrieveCart(accountCart.id);
    const [quotedStandard, quotedExpress] = await listRates().then((options) =>
      [options.find((option) => option.id === standardRate.id)!, options.find((option) => option.id === expressRate.id)!]);
    assert.deepEqual((await nativeCartService.retrieveCart(accountCart.id)).updated_at, beforeShippingQuote.updated_at);
    assert.equal((await chooseRate(quotedStandard, freshSetup)).status, 404);
    assert.equal((await chooseRate(quotedStandard, shopCookie, "omit")).status, 403);
    assert.equal((await request(shippingPath, { method: "POST", cookie: shopCookie, body: {
      cart_id: accountCart.id, option_id: quotedStandard.id, quote: quotedStandard.quote, amount: "0",
    } })).status, 403);
    assert.deepEqual(await nativeCartService.listShippingMethods({ cart_id: accountCart.id }), []);
    assert.equal((await chooseRate(quotedStandard)).status, 204);
    const [selectedStandard] = await nativeCartService.listShippingMethods({ cart_id: accountCart.id });
    assert.equal(selectedStandard.shipping_option_id, standardRate.id);
    assert.equal(String(selectedStandard.amount), "4.5");
    const delivered = await request(reviewUrl, { cookie: shopCookie });
    assert.equal(delivered.status, 200);
    assert.equal(delivered.value.shipping_pending, false);
    assert.equal(delivered.value.totals.shipping_total, "4.5");
    assert.equal(delivered.value.totals.item_subtotal, "12.34");
    assert.equal(delivered.value.totals.subtotal, "16.84");
    const deliveredCart = await request(accountCartRead, { cookie: shopCookie });
    assert.equal(deliveredCart.status, 200);
    assert.equal(Number(deliveredCart.value.cart.item_subtotal), 12.34);
    assert.equal(Number(deliveredCart.value.cart.subtotal), 16.84);
    checks.push("shop-accounts-show-items-subtotal-separately-from-shipping");
    await nativeCartService.updateAddresses({ id: addressRow.id, city: "   " });
    try {
      assert.equal((await checkoutPreview()).status, 409);
    } finally {
      await nativeCartService.updateAddresses({ id: addressRow.id, city: movedAddress.city });
    }
    const beforePreviewOperations = await postgres("rifare_operation").count("id");
    const preview = await checkoutPreview();
    assert.equal(preview.status, 200, JSON.stringify(preview.value));
    assert.equal(preview.headers.get("cache-control"), "no-store");
    assert.deepEqual(Object.keys(preview.value).sort(), ["amount", "command_id", "currency", "expires_at", "preview_proof", "state"]);
    assert.equal(preview.value.state, "approval_required");
    assert.equal(preview.value.amount, delivered.value.totals.total);
    assert.equal(preview.value.currency, "usd");
    const { command_id, expires_at, preview_proof } = preview.value;
    const reviewed = { command_id, expires_at, preview_proof };
    const approvalPath = shopCartPath + "/approval";
    const approval = await request(approvalPath, { method: "POST", cookie: shopCookie,
      body: { cart_id: accountCart.id, ...reviewed } });
    assert.equal(approval.status, 503);
    assert.equal(approval.headers.get("cache-control"), "no-store");
    assert.deepEqual(approval.value, { state: "cart_unavailable" });
    assert.equal((await request(approvalPath, { method: "POST", body: { cart_id: accountCart.id, ...reviewed } })).status, 401);
    assert.equal((await request(approvalPath + "/recover", { method: "POST", cookie: shopCookie, body: { command_id } })).status, 503);
    checks.push("shop-approval-requires-a-server-owned-authority-binding");
    assert.deepEqual((await checkoutPreview(reviewed)).value, preview.value);
    assert.equal((await checkoutPreview(reviewed, freshSetup)).status, 403);
    assert.equal((await checkoutPreview(reviewed, shopCookie, "omit")).status, 403);
    assert.equal((await checkoutPreview({ ...reviewed, command_id: randomUUID() })).status, 409);
    assert.equal((await checkoutPreview({ ...reviewed, expires_at: Date.now() - 1 })).status, 409);
    assert.equal((await checkoutPreview({ ...reviewed, amount: "0" })).status, 403);
    const [previewLine] = await nativeCartService.listLineItems({ cart_id: accountCart.id });
    let changedBeforeSql = false;
    const previewScope = {
      resolve(key: string) {
        if (key !== ContainerRegistrationKeys.PG_CONNECTION) return container.resolve(key);
        return { transaction: async (...args: Parameters<typeof postgres.transaction>) => {
          await nativeCartService.updateLineItems(previewLine.id, { quantity: Number(previewLine.quantity) + 1 });
          changedBeforeSql = true;
          return postgres.transaction(...args);
        } };
      },
    };
    try {
      assert.equal(await callAccountRoute(previewAccountCheckout, {}, shopCookie, previewScope), 409);
      assert.equal(changedBeforeSql, true);
    } finally {
      await nativeCartService.updateLineItems(previewLine.id, { quantity: previewLine.quantity });
    }
    assert.deepEqual(await postgres("rifare_operation").count("id"), beforePreviewOperations);
    assert.equal((await chooseRate(quotedExpress)).status, 409);
    const currentRates = await listRates();
    const selectedQuote = currentRates.find((option) => option.id === standardRate.id)!;
    assert.equal(selectedQuote.selected, true);
    assert.equal((await chooseRate(selectedQuote)).status, 204);
    assert.deepEqual((await nativeCartService.listShippingMethods({ cart_id: accountCart.id })).map(({ id }) => id), [selectedStandard.id]);
    const express = currentRates.find((option) => option.id === expressRate.id)!;
    const updateExpressPrice = (amount: number) => updateShippingOptionsWorkflow(container).run({
      input: [{ id: expressRate.id, prices: [{ currency_code: "usd", amount }] }],
    });
    let pricingFaultActive = true;
    let newRateWasWritten = false;
    // The local verifier changes the price between the quote check and the nested native cart write.
    listShippingOptionsForCartWithPricingWorkflow.hooks.setShippingOptionsContext(async ({ cart }) => {
      if (pricingFaultActive && cart.id === accountCart.id) {
        await updateExpressPrice(9.75);
      }
    });
    refreshCartItemsWorkflow.hooks.beforeRefreshingPaymentCollection(async ({ input }) => {
      if (pricingFaultActive && input.cart_id === accountCart.id) {
        const methods = await nativeCartService.listShippingMethods({ cart_id: accountCart.id });
        newRateWasWritten = methods.some(({ shipping_option_id, amount }) => shipping_option_id === expressRate.id && String(amount) === "9.75");
      }
    });
    try {
      const stalePrice = await callAccountRoute(saveAccountShipping, { option_id: express.id, quote: express.quote });
      assert.equal(newRateWasWritten, true, "Fault hook must observe the changed rate applied by Medusa");
      assert.equal(stalePrice, 409);
      const [restoredMethod, unexpected] = await nativeCartService.listShippingMethods({ cart_id: accountCart.id });
      assert.equal(unexpected, undefined);
      assert.equal(restoredMethod.id, selectedStandard.id);
      assert.deepEqual((await request(reviewUrl, { cookie: shopCookie })).value.totals, delivered.value.totals);
    } finally {
      pricingFaultActive = false;
      await updateExpressPrice(8.25);
    }
    checks.push("shop-native-shipping-rejects-and-restores-after-intervening-price-change");
    assert.equal((await chooseRate(express)).status, 204);
    const applied = await nativeCartService.listShippingMethods({ cart_id: accountCart.id });
    assert.deepEqual(applied.map(({ shipping_option_id, amount }) => [shipping_option_id, String(amount)]), [[expressRate.id, "8.25"]]);
    assert.equal((await checkoutPreview(reviewed)).status, 409);
    const newPreview = await checkoutPreview();
    assert.equal(newPreview.status, 200);
    assert.notEqual(newPreview.value.command_id, command_id);
    assert.notEqual(newPreview.value.amount, preview.value.amount);
    assert.deepEqual(await postgres("rifare_operation").count("id"), beforePreviewOperations);
    assert.equal((await request(`/store/carts/${accountCart.id}/complete`, { method: "POST", token: repeated.value.token, body: {} })).status, 503);
    checks.push("shop-checkout-preview-binds-the-exact-current-original-without-admission");
    const [beforeAddressChange] = await listRates();
    assert.equal((await writeDelivery(address)).status, 204);
    assert.equal((await chooseRate(beforeAddressChange)).status, 409);
    assert.deepEqual(await nativeCartService.listShippingMethods({ cart_id: accountCart.id }), []);
    checks.push("shop-native-shipping-rates-are-owned-and-bound-to-current-cart");

    const { result: [secondProfile] } = await createShippingProfilesWorkflow(container).run({
      input: { data: [{ name: "Fixture second profile", type: "custom" }] },
    });
    const { result: [secondRate] } = await createShippingOptionsWorkflow(container).run({ input: [{
      name: "Fixture Second Profile", price_type: "flat", provider_id: "manual_manual",
      service_zone_id: shippingSet.service_zones[0].id, shipping_profile_id: secondProfile.id,
      type: { label: "Fixture Second Profile", description: "Synthetic second profile", code: "fixture-second-profile" },
      prices: [{ currency_code: "usd", amount: 3.25 }],
      rules: [{ attribute: "enabled_in_store", operator: "eq", value: "true" },
        { attribute: "is_return", operator: "eq", value: "false" }],
    }] });
    const { result: [secondProduct] } = await createProductsWorkflow(container).run({ input: { products: [{
      title: "Fixture second-profile item", status: ProductStatus.PUBLISHED,
      sales_channels: [{ id: shopChannel.id }], shipping_profile_id: secondProfile.id,
      options: [{ title: "Size", values: ["One"] }],
      variants: [{ title: "One", manage_inventory: false, options: { Size: "One" }, prices: [{ currency_code: "usd", amount: 3 }] }],
    }] } });
    const mixed = await changeShopCart({ ...addShopItem, cart_id: accountCart.id, variant_id: secondProduct.variants[0].id }, shopCookie);
    assert.equal(mixed.status, 200);
    const selectCurrent = async (optionId: string) => {
      const available = await request(shippingRead, { cookie: shopCookie });
      assert.equal(available.status, 200);
      assert.equal(available.value.groups.length, 2);
      const rate = available.value.options.find(({ id }: { id: string }) => id === optionId);
      assert.ok(rate);
      assert.equal((await chooseRate(rate)).status, 204);
    };
    await selectCurrent(standardRate.id);
    const partialReview = await request(reviewUrl, { cookie: shopCookie });
    assert.equal(partialReview.status, 200);
    assert.equal(partialReview.value.shipping_pending, true);
    assert.equal(partialReview.value.totals.shipping_total, "4.5");
    assert.equal((await checkoutPreview()).status, 409);
    await selectCurrent(secondRate.id);
    const completeReview = await request(reviewUrl, { cookie: shopCookie });
    assert.equal(completeReview.status, 200);
    assert.equal(completeReview.value.shipping_pending, false);
    assert.equal(completeReview.value.totals.shipping_total, "7.75");
    const methodsForBoth = await nativeCartService.listShippingMethods({ cart_id: accountCart.id });
    const secondMethod = methodsForBoth.find(({ shipping_option_id }) => shipping_option_id === secondRate.id);
    assert.ok(secondMethod);
    await selectCurrent(expressRate.id);
    const replacedMethods = await nativeCartService.listShippingMethods({ cart_id: accountCart.id });
    assert.deepEqual(replacedMethods.map(({ shipping_option_id }) => shipping_option_id).sort(), [expressRate.id, secondRate.id].sort());
    assert.ok(replacedMethods.some(({ id }) => id === secondMethod.id));
    assert.equal((await writeDelivery(movedAddress)).status, 204);
    const secondItem = mixed.value.cart.items.find(({ title }: { title: string }) => title === secondProduct.title);
    assert.ok(secondItem);
    assert.equal((await changeShopCart({ action: "remove", cart_id: accountCart.id, line_id: secondItem.id }, shopCookie)).status, 200);
    checks.push("shop-shipping-profile-coverage-and-totals-share-the-native-snapshot");
    assert.equal((await request(shopCartPath + "?id=" + guestCart.id, { cookie: shopCookie })).status, 404);
    assert.equal((await changeShopCart({ ...addShopItem, cart_id: guestCart.id }, shopCookie)).status, 404);
    const appended = await changeShopCart({ ...addShopItem, cart_id: accountCart.id }, shopCookie);
    assert.equal(appended.status, 200);
    assert.equal(appended.value.cart.items[0].quantity, 2);
    assert.equal(Number(appended.value.cart.subtotal), 24.68);
    const otherCart = (await changeShopCart(addShopItem, shopCookie)).value.cart;
    const remove = { action: "remove", cart_id: accountCart.id, line_id: otherCart.items[0].id };
    assert.equal((await changeShopCart(remove, shopCookie)).status, 404);
    const removed = await changeShopCart({ ...remove, line_id: accountCart.items[0].id }, shopCookie);
    assert.equal(removed.status, 200);
    assert.equal(removed.value.cart.items.length, 0);
    for (const operation of ["customer", "complete"]) {
      assert.equal((await request(`/store/carts/${accountCart.id}/${operation}`, {
        method: "POST", token: repeated.value.token, body: {},
      })).status, 503);
    }
    checks.push("shop-account-cart-uses-native-owner-channel-prices-and-preserves-holds");
    const cartScope = { customer_id: customer.id, region_id: shopRegion.id, sales_channel_id: shopChannel.id, currency_code: "usd" };
    const eligible = await nativeCartService.createCarts(Array.from({ length: 11 }, () => ({ ...cartScope })));
    const [closed, differentChannel, differentRegion, anotherCustomer] = await nativeCartService.createCarts([
      cartScope,
      { ...cartScope, sales_channel_id: otherChannel.id },
      { ...cartScope, region_id: "reg_DIFFERENT" },
      { ...cartScope, customer_id: created[0].id },
    ]);
    await nativeCartService.updateCarts(closed.id, { completed_at: new Date() });
    for (const excluded of [closed, differentChannel, differentRegion, guestCart]) {
      assert.equal((await request(shopCartPath + "/review?id=" + excluded.id, { cookie: shopCookie })).status, 403);
    }
    assert.equal((await request(shopCartPath)).status, 401);
    assert.equal((await request(shopCartPath, { token: repeated.value.token })).status, 401);
    assert.equal((await request(shopCartPath + "?page=0&page=1", { cookie: shopCookie })).status, 403);
    assert.equal((await request(accountCartRead + "&page=0", { cookie: shopCookie })).status, 403);
    const firstPage = await request(shopCartPath, { cookie: shopCookie });
    const secondPage = await request(shopCartPath + "?page=1", { cookie: shopCookie });
    assert.equal(firstPage.status, 200);
    assert.equal(secondPage.status, 200);
    assert.equal(firstPage.value.has_more, true);
    assert.equal(secondPage.value.has_more, false);
    assert.equal(firstPage.value.carts.length, 10);
    const listed = [...firstPage.value.carts, ...secondPage.value.carts];
    assert.equal(listed.length, 13);
    assert.deepEqual(new Set(listed.map((entry) => entry.id)),
      new Set([accountCart.id, otherCart.id, ...eligible.map(({ id }) => id)]));
    for (const entry of listed) {
      assert.deepEqual(Object.keys(entry).sort(), ["created_at", "id"]);
      assert.ok(Number.isFinite(Date.parse(entry.created_at)));
    }
    const excluded = [guestCart, closed, differentChannel, differentRegion, anotherCustomer];
    for (const cart of excluded) {
      assert.equal((await request(shopCartPath + "?id=" + cart.id, { cookie: shopCookie })).status, 404);
    }
    const ownList = await request(shopCartPath, { cookie: freshSetup });
    assert.deepEqual(ownList.value.carts.map(({ id }: { id: string }) => id), [anotherCustomer.id]);
    checks.push("shop-account-cart-recovery-lists-only-open-owned-carts");

    const guestShopPath = "/shop/guest/cart";
    const claimPath = shopCartPath + "/claim";
    const startGuest = (variant_id = shopProduct.variants[0].id, requestOrigin?: string) =>
      request(guestShopPath, { method: "POST", body: { variant_id }, origin: requestOrigin });
    assert.equal((await startGuest(undefined, "omit")).status, 403);
    assert.equal((await startGuest(hiddenProduct.variants[0].id)).status, 403);
    assert.equal((await request(guestShopPath)).status, 404);
    const boundGuest = await startGuest();
    assert.equal(boundGuest.status, 201, JSON.stringify(boundGuest.value));
    const guestProofHeader = boundGuest.headers.getSetCookie().find((header) => header.startsWith("rifare_guest_cart="));
    assert.ok(guestProofHeader);
    assert.match(guestProofHeader, /HttpOnly/i);
    assert.match(guestProofHeader, /SameSite=Lax/i);
    const guestProof = guestProofHeader.split(";", 1)[0];
    const boundId = boundGuest.value.cart.id;
    assert.equal((await nativeCartService.retrieveCart(boundId)).customer_id, null);
    const recoveredGuest = await request(guestShopPath, { cookie: guestProof });
    assert.equal(recoveredGuest.status, 200);
    assert.equal(recoveredGuest.value.cart.id, boundId);
    assert.equal(Number(recoveredGuest.value.cart.item_subtotal), 12.34);
    const claim = (cookie: string, requestOrigin?: string, body: unknown = { cart_id: boundId }) =>
      request(claimPath, { method: "POST", cookie, origin: requestOrigin, body });
    const accountWithProof = shopCookie + "; " + guestProof;
    assert.equal((await claim(guestProof)).status, 401);
    assert.equal((await claim(shopCookie)).status, 404);
    assert.equal((await claim(accountWithProof, "omit")).status, 403);
    assert.equal((await claim(accountWithProof, undefined, { cart_id: guestCart.id })).status, 404);
    assert.equal((await claim(accountWithProof, undefined, { cart_id: boundId, customer_id: customer.id })).status, 403);
    assert.equal((await claim(shopCookie + "; " + guestProof.replace(boundId, guestCart.id))).status, 404);
    assert.equal((await claim(accountWithProof + "; " + guestProof)).status, 404);
    const firstClaimsForCart = await Promise.all([claim(accountWithProof), claim(accountWithProof)]);
    for (const claimed of firstClaimsForCart) {
      assert.equal(claimed.status, 200, JSON.stringify(claimed.value));
      assert.equal(claimed.value.cart.id, boundId);
      assert.deepEqual(claimed.value.cart.items.map(({ id, quantity }: { id: string; quantity: number }) => [id, quantity]),
        boundGuest.value.cart.items.map(({ id, quantity }: { id: string; quantity: number }) => [id, quantity]));
    }
    assert.equal((await nativeCartService.retrieveCart(boundId)).customer_id, customer.id);
    assert.equal((await claim(freshSetup + "; " + guestProof)).status, 404);
    assert.equal((await request(guestShopPath, { cookie: guestProof })).status, 404);
    assert.equal((await request(`/store/carts/${boundId}`)).status, 403);
    assert.equal((await request(shopCartPath + "?id=" + boundId, { cookie: shopCookie })).status, 200);
    assert.equal((await request(shopCartPath + "?id=" + otherCart.id, { cookie: shopCookie })).status, 200);
    const competingGuest = await startGuest();
    assert.equal(competingGuest.status, 201);
    const competingProof = competingGuest.headers.getSetCookie().find((header) => header.startsWith("rifare_guest_cart="))!.split(";", 1)[0];
    const compete = { cart_id: competingGuest.value.cart.id };
    const contenders = await Promise.all([claim(shopCookie + "; " + competingProof, undefined, compete),
      claim(freshSetup + "; " + competingProof, undefined, compete)]);
    assert.deepEqual(contenders.map(({ status }) => status).sort(), [200, 404]);
    assert.equal((await nativeCartService.retrieveCart(competingGuest.value.cart.id)).customer_id,
      contenders[0].status === 200 ? customer.id : created[0].id);
    checks.push("browser-bound-guest-cart-claim-preserves-native-cart-and-replays-only-for-owner");

    const queuedGuest = await startGuest();
    assert.equal(queuedGuest.status, 201);
    const queuedId = queuedGuest.value.cart.id;
    const queuedItem = queuedGuest.value.cart.items[0];
    const queuedProof = queuedGuest.headers.getSetCookie().find((header) => header.startsWith("rifare_guest_cart="))!.split(";", 1)[0];
    let markTransferEntered!: () => void;
    let allowTransfer!: () => void;
    const transferEntered = new Promise<void>((resolve) => { markTransferEntered = resolve; });
    const transferCanProceed = new Promise<void>((resolve) => { allowTransfer = resolve; });
    transferCartCustomerWorkflow.hooks.validate(async ({ input }) => {
      if (input.id === queuedId) {
        markTransferEntered();
        await transferCanProceed;
      }
    });
    const pendingTransfer = callAccountRoute(claimShopGuestCart, { cart_id: queuedId }, shopCookie + "; " + queuedProof);
    const guestRequest = { scope: container } as AuthenticatedMedusaRequest;
    let pendingGuestWrite;
    let pendingGuestRead;
    try {
      const entered = await Promise.race([transferEntered.then(() => true), pendingTransfer.then(() => false)]);
      assert.equal(entered, true);
      await checkCartAccess(guestRequest, queuedId);
      let editSettled = false;
      pendingGuestWrite = runWithStoreCartAccess(guestRequest, queuedId, () => updateLineItemInCartWorkflow(container).run({
        input: { cart_id: queuedId, item_id: queuedItem.id, update: { quantity: 0 } }, throwOnError: false,
      })).then(({ errors }) => { editSettled = true; return errors[0]?.error?.message; });
      let readSettled = false;
      let guestStatus = 200;
      pendingGuestRead = getShopGuestCart({
        scope: container, headers: { cookie: queuedProof }, query: {},
      } as unknown as AuthenticatedMedusaRequest, {
        setHeader() { return this; },
        status(code: number) { guestStatus = code; return this; },
        json() { return this; },
      } as unknown as MedusaResponse).then(() => { readSettled = true; return guestStatus; });
      await delay(100);
      assert.equal(editSettled, false);
      assert.equal(readSettled, false);
    } finally {
      allowTransfer();
    }
    assert.equal(await pendingTransfer, 200);
    assert.equal(await pendingGuestWrite, "Cart context unavailable");
    assert.equal(await pendingGuestRead, 404);
    const [keptLine] = await nativeCartService.listLineItems({ cart_id: queuedId });
    assert.equal(keptLine.id, queuedItem.id);
    assert.equal(keptLine.quantity, queuedItem.quantity);
    checks.push("guest-handoff-refuses-native-guest-edits-and-reads-queued-behind-transfer");

    const priorAccountMetadata = (await auth.retrieveAuthIdentity(customerClaims.auth_identity_id)).app_metadata;
    try {
      await auth.updateAuthIdentities({ id: customerClaims.auth_identity_id, app_metadata: { customer_id: null } });
      assert.deepEqual((await request("/shop/account", { cookie: shopCookie })).value, { state: "signed_out" });
      assert.equal((await request(accountCartRead, { cookie: shopCookie })).status, 401);
    } finally {
      await auth.updateAuthIdentities({ id: customerClaims.auth_identity_id, app_metadata: priorAccountMetadata });
    }
    checks.push("shop-account-rechecks-the-current-native-association");
    assert.equal((await request("/shop/account", { method: "POST", cookie: shopCookie, origin: "omit" })).status, 403);
    const logout = await request("/shop/account", { method: "POST", cookie: shopCookie });
    assert.equal(logout.status, 204);
    assert.match(logout.headers.get("set-cookie") ?? "", /^rifare_shop=;.*Max-Age=0/);
    checks.push("shop-logout-clears-only-the-local-credential");
    const collision = await login({ claims: { sub: `different-${subject}` } });
    assert.equal(collision.status, 200);
    assert.notEqual(decode(collision.value.token).auth_identity_id, firstClaims.auth_identity_id);
    assert.equal(decode(collision.value.token).actor_id, "");
    const collisionAccount = await request("/store/customers", { method: "POST", token: collision.value.token, body: { email } });
    assert.equal(collisionAccount.status, 422); // Native DUPLICATE_ERROR HTTP mapping.
    assert.equal(collisionAccount.value.type, "duplicate_error");
    const collisionIdentity = await auth.retrieveAuthIdentity(decode(collision.value.token).auth_identity_id);
    assert.equal(collisionIdentity.app_metadata?.customer_id, undefined);
    checks.push("same-email-different-subject-cannot-take-over-customer");
    const changedEmail = await login({ claims: { email: `changed-${email}` } });
    assert.equal(changedEmail.status, 200); assert.equal(decode(changedEmail.value.token).actor_id, customer.id);
    const unchangedCustomer = await request("/store/customers/me", { token: changedEmail.value.token });
    assert.equal(unchangedCustomer.value.customer.email, email);
    checks.push("provider-email-change-never-reassigns-or-rewrites-customer");
    assert.equal((await request("/admin/users/me", { token: repeated.value.token })).status, 401);
    for (const path of ["/auth/session", "/auth/token/refresh"]) {
      const response = await request(path, { method: "POST", token: repeated.value.token, body: {} });
      assert.equal(response.status, 403); assert.equal(response.value.code, "RIFARE_CUSTOMER_REAUTHENTICATION_REQUIRED");
    }
    assert.equal((await request("/auth/mfa/factors", { token: repeated.value.token })).status, 401);
    assert.equal((await request("/auth/mfa/challenges/synthetic/verify", { method: "POST", token: repeated.value.token, body: { code: "000000" } })).status, 401);
    checks.push("customer-cannot-become-operator-or-extend-login-via-session-refresh-mfa");
    // Sign an already-expired synthetic application token with this disposable
    // environment's own secret; this checks native expiry without a five-minute sleep.
    const expiredInput = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ ...customerClaims, exp: Math.floor(Date.now() / 1000) - 60 })}`;
    const expired = `${expiredInput}.${createHmac("sha256", process.env.JWT_SECRET!).update(expiredInput).digest("base64url")}`;
    assert.equal((await request("/store/customers/me", { token: expired })).status, 401);
    assert.deepEqual((await request("/shop/account", { cookie: `rifare_shop=${expired}` })).value, { state: "signed_out" });
    checks.push("native-store-api-rejects-expired-application-credential");

    const operatorLogin = await request("/auth/user/emailpass", { method: "POST", body: { email: operatorEmail, password } });
    assert.equal(operatorLogin.status, 200);
    assert.equal((await request("/admin/users/me", { token: operatorLogin.value.token })).status, 200);
    assert.equal((await request("/auth/token/refresh", { method: "POST", token: operatorLogin.value.token, body: {} })).status, 200);
    const session = await request("/auth/session", { method: "POST", token: operatorLogin.value.token, body: {} });
    assert.equal(session.status, 200); assert.ok(session.headers.get("set-cookie"));
    const operatorCookie = session.headers.getSetCookie().map((value) => value.split(";", 1)[0]).join("; ");
    assert.equal((await request("/admin/users/me", { cookie: operatorCookie })).status, 200);
    assert.equal((await request("/auth/token/refresh", { method: "POST", cookie: operatorCookie, body: {} })).status, 200);
    assert.equal((await request("/auth/session", { method: "DELETE", cookie: operatorCookie })).status, 200);
    assert.equal((await request("/admin/users/me", { cookie: operatorCookie })).status, 401);
    checks.push("native-operator-login-bearer-refresh-session-use-and-logout-preserved");
    const unassociatedUser = await request("/auth/user/emailpass/register", { method: "POST", body: {
      email: `unassociated-${suffix}@example.invalid`, password,
    } });
    assert.equal(unassociatedUser.status, 200);
    assert.equal(decode(unassociatedUser.value.token).actor_id, "");
    for (const path of ["/auth/session", "/auth/token/refresh"]) {
      assert.equal((await request(path, { method: "POST", token: unassociatedUser.value.token, body: {} })).status, 403);
    }
    checks.push("unassociated-user-registration-cannot-pass-operator-renewal-guards");
    for (const [path, method] of [["/store/carts/cart_synthetic/complete", "POST"], ["/store/payment-collections", "POST"],
      ["/store/returns", "POST"], ["/store/orders/order_synthetic", "GET"], ["/hooks/payment/system_default", "POST"]]) {
      const result = await request(path, { method, token: repeated.value.token, body: method === "POST" ? {} : undefined });
      assert.equal(result.status, 503, path); assert.equal(result.value.code, "RIFARE_COMMERCE_IDENTITY_NOT_CONNECTED");
    }
    checks.push("authenticated-customer-still-cannot-cross-commerce-holds");
  } finally {
    server.kill("SIGTERM");
    await Promise.race([serverExit, delay(10000)]);
    if (server.exitCode === null) { server.kill("SIGKILL"); await serverExit; }
    peer.closeAllConnections(); await new Promise<void>((resolve) => peer.close(() => resolve()));
  }
  await verifyDevelopmentLogging();
  checks.push("development-logs-omit-callback-code-state-and-description");
  console.log(JSON.stringify({ status: "passed", checks, count: checks.length,
    scope: "synthetic-oidc-peer-real-postgres-and-medusa-http", hosted_provider_qualified: false }));
}

/** Exercise the development logger, which is skipped by upstream in NODE_ENV=test.
 * Unknown flow state must be rejected before any request to the configured issuer.
 */
async function verifyDevelopmentLogging() {
  const devOrigin = "http://127.0.0.1:19038";
  const server = spawn(process.execPath, ["run.mjs", "start", "--port", "19038"], {
    cwd: process.cwd(), env: { ...process.env, NODE_ENV: "development", DISABLE_MEDUSA_ADMIN: "true",
      LOG_LEVEL: "http", RIFARE_WEB_ORIGIN: devOrigin, RIFARE_IDENTITY_PROVIDER: "supabase",
      RIFARE_OIDC_ISSUER: "https://synthetic-provider.example.invalid/auth/v1", RIFARE_OIDC_CLIENT_ID: clientId,
      RIFARE_OIDC_CLIENT_SECRET: clientSecret, RIFARE_OIDC_SIGNING_ALG: "RS256",
      RIFARE_OIDC_CALLBACK_URL: `${devOrigin}/auth/customer/external-oidc/callback` },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => { log += chunk; });
  const exited = new Promise<void>((resolve) => server.once("exit", () => resolve()));
  const state = randomBytes(32).toString("base64url");
  const code = `synthetic-code-log-marker-${randomUUID()}`;
  const description = `synthetic-private-description-${randomUUID()}`;
  try {
    const deadline = Date.now() + 45000;
    let healthy = false;
    while (Date.now() < deadline && server.exitCode === null) {
      try { healthy = (await fetch(`${devOrigin}/health`, { signal: AbortSignal.timeout(1000) })).ok; } catch { /* startup */ }
      if (healthy) break; await delay(100);
    }
    assert.ok(healthy, `Development logging server failed: ${log.slice(-12000)}`);
    const params = new URLSearchParams({ code, state, error_description: description });
    const response = await fetch(`${devOrigin}/auth/customer/external-oidc/callback?${params}`, {
      headers: { cookie: `rifare_oidc_browser=${randomBytes(32).toString("base64url")}` },
      signal: AbortSignal.timeout(10000),
    });
    await response.text(); assert.equal(response.status, 401);
  } finally {
    server.kill("SIGTERM"); await Promise.race([exited, delay(10000)]);
    if (server.exitCode === null) { server.kill("SIGKILL"); await exited; }
  }
  assert.match(log, /Server is ready/); // Logging was active in an actual development server.
  for (const secret of [code, state, description, clientSecret]) assert.equal(log.includes(secret), false);
  console.log("IDENTITY_CHECK development-logs-omit-callback-code-state-and-description");
}
