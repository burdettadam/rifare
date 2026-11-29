import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { rootCertificates } from "node:tls";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { localCommerceConfig } from "../../apps/commerce-backend/src/config/local-commerce.ts";

const valid = () => ({
  RIFARE_COMMERCE_PROFILE: "local-medusa", NODE_ENV: "test",
  DATABASE_URL: "postgresql://test:synthetic@127.0.0.1:15473/rifare_test",
  JWT_SECRET: "synthetic-test-jwt-secret-0000000000000000",
  COOKIE_SECRET: "synthetic-test-cookie-secret-11111111111111",
});

test("CASE-COMMERCE-ENGINE-01-01 explicit local configuration selects PostgreSQL without fallback", () => {
  const env = valid(); const config = localCommerceConfig(env);
  assert.equal(config.projectConfig.databaseUrl, env.DATABASE_URL);
  assert.equal(config.projectConfig.http.storeCors, "http://127.0.0.1:9000");
});
test("CASE-COMMERCE-ENGINE-01-02 unspecified and production profiles are rejected", () => {
  for (const env of [{ ...valid(), RIFARE_COMMERCE_PROFILE: undefined },
    { ...valid(), NODE_ENV: "production" }, { ...valid(), NODE_ENV: "staging" }]) {
    assert.throws(() => localCommerceConfig(env), /PROFILE_UNQUALIFIED/);
  }
});
test("CASE-COMMERCE-ENGINE-01-03 remote databases, URL overrides and missing credentials are rejected", () => {
  for (const url of ["postgresql://u:p@database.example/rifare", "file:synthetic.sqlite",
    "postgresql://u:p@localhost/rifare", "postgresql://u@127.0.0.1/rifare",
    "postgresql://u:p@127.0.0.1/rifare?host=remote.example", "postgresql://u:p@127.0.0.1/rifare#x"]) {
    assert.throws(() => localCommerceConfig({ ...valid(), DATABASE_URL: url }), /LOCAL_DATABASE_REQUIRED/);
  }
});
test("CASE-COMMERCE-ENGINE-01-04 default, missing and shared session secrets are refused", () => {
  for (const env of [{ ...valid(), JWT_SECRET: "supersecret" },
    { ...valid(), COOKIE_SECRET: undefined }, { ...valid(), COOKIE_SECRET: valid().JWT_SECRET }]) {
    assert.throws(() => localCommerceConfig(env), /SEPARATE_SESSION_SECRETS_REQUIRED/);
  }
});
test("CASE-COMMERCE-ENGINE-01-05 CORS remains a single explicit local origin", () => {
  for (const origin of ["https://store.example", "http://127.0.0.1:9000/path", "http://u:p@127.0.0.1",
    "http://127.0.0.1/?redirect=remote.example", "*"]) {
    assert.throws(() => localCommerceConfig({ ...valid(), RIFARE_WEB_ORIGIN: origin }));
  }
});
test("CASE-COMMERCE-ENGINE-01-06 enterprise features stay off and local operator login cannot become customer identity", () => {
  const config = localCommerceConfig({ ...valid(), MEDUSA_FF_RBAC: "true" });
  assert.equal(config.featureFlags.rbac, false);
  assert.equal(config.featureFlags.analytics, false);
  assert.deepEqual(config.projectConfig.http.authMethodsPerActor, { user: ["emailpass"], customer: [] });
  assert.deepEqual(config.projectConfig.http.requireActorAssociation, { emailpass: true });
  assert.equal(config.modules[0].options.providers[0].resolve, "@medusajs/medusa/auth-emailpass");
});
test("CASE-COMMERCE-ENGINE-01-07 ambient cloud endpoints cannot activate external integrations", () => {
  for (const input of [{ EXECUTION_CONTEXT: "medusa-cloud" }, { MEDUSA_CLOUD_EMAILS_API_KEY: "synthetic" },
    { MEDUSA_CLOUD_PAYMENTS_ENDPOINT: "https://payments.example" }]) {
    assert.throws(() => localCommerceConfig({ ...valid(), ...input }), /CLOUD_CONFIGURATION_UNSUPPORTED/);
  }
  const config = localCommerceConfig({ ...valid(), MEDUSA_BACKEND_URL: "https://untrusted.example" });
  assert.equal(config.admin.backendUrl, "/");
  assert.deepEqual(config.plugins, [{ resolve: "@medusajs/cloud", options: { disabled: true } }]);
});

const staging = () => ({ ...valid(), NODE_ENV: "production",
  RIFARE_COMMERCE_PROFILE: "staging-medusa", RIFARE_WEB_ORIGIN: "https://staging.rifare.example" });

test("HTTPS staging uses one configured origin and a loopback database", () => {
  const env = staging();
  const config = localCommerceConfig(env);
  assert.equal(config.projectConfig.databaseUrl, env.DATABASE_URL);
  assert.equal(config.projectConfig.http.adminCors, env.RIFARE_WEB_ORIGIN);
  assert.equal(config.projectConfig.http.storeCors, env.RIFARE_WEB_ORIGIN);
  assert.equal(config.projectConfig.http.authCors, env.RIFARE_WEB_ORIGIN);
  assert.equal(config.admin.backendUrl, "/");
});

test("hosted staging requires a CA file and uses certificate-verified TLS", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "rifare-db-ca-"));
  t.after(() => rmSync(directory, { recursive: true }));
  const caFile = join(directory, "database.pem");
  const env = { ...staging(), DATABASE_URL: "postgresql://u:p@database.example:5432/rifare",
    RIFARE_DATABASE_CA_FILE: caFile };
  assert.throws(() => localCommerceConfig(env), /DATABASE_CA_REQUIRED/);
  writeFileSync(caFile, "invalid CA file");
  assert.throws(() => localCommerceConfig(env), /DATABASE_CA_REQUIRED/);
  const ca = rootCertificates[0];
  writeFileSync(caFile, ca);
  const config = localCommerceConfig(env);
  assert.equal(config.projectConfig.databaseUrl, env.DATABASE_URL);
  assert.deepEqual(config.projectConfig.databaseDriverOptions, {
    connection: { ssl: { ca, rejectUnauthorized: true } },
  });

  for (const input of [
    { ...env, NODE_ENV: "test", RIFARE_COMMERCE_PROFILE: "local-medusa" },
    { ...env, DATABASE_URL: staging().DATABASE_URL },
    { ...env, DATABASE_URL: "postgresql://u:p@10.0.0.1/rifare" },
    { ...env, DATABASE_URL: "postgresql://u:p@db.localhost/rifare" },
    { ...env, DATABASE_URL: env.DATABASE_URL + "?sslmode=disable" },
  ]) {
    assert.throws(() => localCommerceConfig(input), /LOCAL_DATABASE_REQUIRED/);
  }
});

test("staging serves native file URLs on its HTTPS origin with separate private storage", () => {
  const env = staging();
  const config = localCommerceConfig({ ...env, RIFARE_WEB_ORIGIN: env.RIFARE_WEB_ORIGIN + "/" });
  const files = config.modules.find(module => module.resolve === "@medusajs/medusa/file");
  const options = files?.options?.providers[0].options;
  assert.equal(options?.backend_url, env.RIFARE_WEB_ORIGIN + "/static");
  assert.equal(options?.private_upload_dir, join(process.cwd(), "..", "private-uploads"));
  assert.ok(localCommerceConfig(valid()).modules.every(module => module.resolve !== "@medusajs/medusa/file"));
});

test("staging refuses ambiguous origins, remote databases and disposable execution", () => {
  for (const origin of [undefined, "http://staging.rifare.example", "https://127.0.0.1",
    "https://local.localhost", "https://[::1]", "https://staging.rifare.example/sub",
    "https://staging.rifare.example/?", "https://u@staging.rifare.example"]) {
    assert.throws(() => localCommerceConfig({ ...staging(), RIFARE_WEB_ORIGIN: origin }), /STAGING_HTTPS_ORIGIN_REQUIRED/);
  }
  assert.throws(() => localCommerceConfig({ ...staging(), NODE_ENV: "test" }), /PROFILE_UNQUALIFIED/);
  assert.throws(() => localCommerceConfig({ ...staging(), DATABASE_URL: "postgresql://u:p@remote.example/rifare" }), /LOCAL_DATABASE_REQUIRED/);
  assert.throws(() => localCommerceConfig({ ...staging(),
    RIFARE_COMMERCE_VERIFY: "disposable", RIFARE_TEST_NATIVE_EXECUTION: "fenced-system" }), /DISPOSABLE_NATIVE_EXECUTION_REQUIRED/);
});

test("launcher refuses develop before loading a staging profile from the selected environment file", () => {
  const launcher = fileURLToPath(new URL("../../apps/commerce-backend/run.mjs", import.meta.url));
  const env = { ...process.env, NODE_ENV: "production" };
  Reflect.deleteProperty(env, "RIFARE_COMMERCE_PROFILE");
  const result = spawnSync(process.execPath, [launcher, "develop"], { env, encoding: "utf8", timeout: 5000 });
  assert.equal(result.status, 1, result.error?.message ?? result.stderr);
  assert.match(result.stderr, /RIFARE_COMMERCE_STAGING_REQUIRES_BUILD_AND_START/);
});

test("shared checkout locking qualification is limited to a disposable test profile", () => {
  const selected = { ...valid(), RIFARE_COMMERCE_VERIFY: "disposable", RIFARE_TEST_CHECKOUT_LOCK: "postgres" };
  assert.equal(localCommerceConfig(valid()).modules.some(module => module.resolve === "@medusajs/medusa/locking"), false);
  assert.equal(localCommerceConfig(selected).modules.some(module => module.resolve === "@medusajs/medusa/locking"), true);
  for (const input of [{ ...selected, NODE_ENV: "development" }, { ...selected, RIFARE_COMMERCE_VERIFY: undefined },
    { ...selected, RIFARE_TEST_CHECKOUT_LOCK: "unknown" }]) {
    assert.throws(() => localCommerceConfig(input), /DISPOSABLE_CHECKOUT_LOCK_REQUIRED/);
  }
  const redis = { ...selected, RIFARE_TEST_CHECKOUT_LOCK: "redis" };
  const redisUrl = "redis://:synthetic@127.0.0.1:16379/0";
  const module = localCommerceConfig({ ...redis, RIFARE_TEST_LOCK_REDIS_URL: redisUrl }).modules
    .find(entry => entry.resolve === "@medusajs/medusa/locking");
  assert.deepEqual(module?.options?.providers, [{
    resolve: "@medusajs/medusa/locking-redis", id: "locking-redis", is_default: true,
    options: { redisUrl, namespace: "rifare_checkout_fixture:" },
  }]);
  for (const url of [undefined, "redis://:synthetic@redis.example:6379/0",
    "redis://127.0.0.1:16379/0", "redis://:synthetic@127.0.0.1:16379/1",
    "redis://:synthetic@127.0.0.1:16379/0?host=other"]) {
    assert.throws(() => localCommerceConfig({ ...redis, RIFARE_TEST_LOCK_REDIS_URL: url }),
      /DISPOSABLE_LOCK_REDIS_URL_REQUIRED/);
  }
});


test("native execution provider requires explicit disposable qualification and preserves ordinary configuration", () => {
  for (const profile of [undefined, "worker-identity"]) {
    const config = localCommerceConfig({ ...valid(), RIFARE_COMMERCE_VERIFY: "disposable", RIFARE_TEST_NATIVE_EXECUTION: profile });
    assert.equal(config.modules.some(module => module.resolve === "@medusajs/medusa/payment"), false);
  }
  const selected = { ...valid(), RIFARE_COMMERCE_VERIFY: "disposable", RIFARE_TEST_NATIVE_EXECUTION: "fenced-system" };
  const payment = localCommerceConfig(selected).modules.find(module => module.resolve === "@medusajs/medusa/payment");
  assert.deepEqual(payment?.options.providers, [{ resolve: "./src/modules/fenced-system-payment", id: "fixture" }]);
  for (const input of [{ ...selected, NODE_ENV: "development" }, { ...selected, RIFARE_COMMERCE_VERIFY: undefined },
    { ...selected, RIFARE_TEST_NATIVE_EXECUTION: "unknown" }]) {
    assert.throws(() => localCommerceConfig(input), /DISPOSABLE_NATIVE_EXECUTION_REQUIRED/);
  }
});
