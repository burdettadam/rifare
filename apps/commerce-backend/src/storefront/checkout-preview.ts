import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http";
import type { ModulesSdkUtils } from "@medusajs/framework/utils";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { observeCart } from "../cart-context/observation";
import { unavailable } from "../cart-context/policy";
import { cartContextConfig } from "../config/local-commerce";
import { readLockedCartFacts } from "../modules/operation-journal/cart-facts";
import { parseOriginalCommand, requireCommandCartMatch } from "../modules/operation-journal/command";

const validityMs = 5 * 60 * 1000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
type Postgres = ReturnType<typeof ModulesSdkUtils.createPgConnection>;
type Preview = { command_id: string; expires_at: number; preview_proof: string };
type CartScope = { region: string; channel: string; customer: string };

export function previewExpectation(data: Record<string, unknown>): Preview | undefined {
  if (Object.keys(data).length === 1) return;
  const { command_id, expires_at, preview_proof } = data;
  if (Object.keys(data).length !== 4 || typeof command_id !== "string" || !uuid.test(command_id) ||
      typeof expires_at !== "number" || !Number.isSafeInteger(expires_at) ||
      typeof preview_proof !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(preview_proof)) throw unavailable();
  return { command_id, expires_at, preview_proof };
}

function changed() {
  return new MedusaError(MedusaError.Types.CONFLICT, "Checkout preview changed or expired");
}

/** Keep the exact native original ready for later admission. This function performs no admission or I/O to an authority. */
export async function prepareShopCheckout(req: AuthenticatedMedusaRequest, id: string, scope: CartScope, expected?: Preview) {
  const merchant = cartContextConfig(process.env);
  if (!merchant) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Checkout preview unavailable");
  const actor = req.auth_context;
  if (actor.actor_type !== "customer" || actor.actor_id !== scope.customer || !actor.auth_identity_id) throw unavailable();
  const observation = await observeCart(req, { id, region: scope.region, channel: scope.channel, checkout: true });
  if (!("checkout_ready" in observation) || !observation.checkout_ready) throw changed();
  const clock = Date.now();
  const command_id = expected?.command_id ?? randomUUID();
  if (expected && (expected.expires_at <= clock || expected.expires_at > clock + validityMs)) throw changed();

  const { facts, facts_digest: cart_facts_digest } = observation;
  const original = parseOriginalCommand(Buffer.from(JSON.stringify({
    cart_facts_digest, cart_id: id, command_id, currency: facts.currency_code, currency_exponent: facts.currency_exponent,
    kind: "prepare_purchase", payable_minor_units: facts.payable_total_minor, profile: "urn:rifare:medusa-original-operation:v1",
  })));
  const postgres = req.scope.resolve<Postgres>(ContainerRegistrationKeys.PG_CONNECTION);
  await postgres.transaction(async (tx) => {
    const current = await readLockedCartFacts(tx, id, merchant, { actor, salesChannelIds: [scope.channel] });
    requireCommandCartMatch(original, current);
    const paymentLink = await tx("cart_payment_collection").where({ cart_id: id }).whereNull("deleted_at").first("id");
    if (paymentLink) throw changed();
  }, { isolationLevel: "serializable" });

  const checkedAt = Date.now();
  const expires_at = expected?.expires_at ?? checkedAt + validityMs;
  if (expires_at <= checkedAt) throw changed();
  const secret = process.env.COOKIE_SECRET;
  if (!secret || secret.length < 32) throw new Error("Missing checkout preview signing key");
  const signature = createHmac("sha256", secret).update(JSON.stringify([
    "rifare-shop-checkout-v1", expires_at, merchant, scope.region, scope.channel,
    scope.customer, actor.auth_identity_id, original.commandDigest,
  ])).digest();
  const preview_proof = signature.toString("base64url");
  if (expected && !timingSafeEqual(Buffer.from(expected.preview_proof), Buffer.from(preview_proof))) throw changed();
  return {
    original,
    preview: {
      state: "approval_required", command_id, expires_at, preview_proof,
      amount: facts.totals.total, currency: facts.currency_code,
    },
  };
}
