import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac } from "node:crypto";
import type { AuthenticatedMedusaRequest, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { UpdateAddressDTO } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules, remoteQueryObjectFromString } from "@medusajs/framework/utils";
import type { ModulesSdkUtils } from "@medusajs/framework/utils";
import { createStep, createWorkflow, StepResponse, transform, when, WorkflowResponse } from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep, addShippingMethodToCartWorkflow, addToCartWorkflow, createCartWorkflow,
  listShippingOptionsForCartWorkflow, releaseLockStep, transferCartCustomerWorkflow,
  updateCartWorkflow, updateLineItemInCartWorkflow,
} from "@medusajs/medusa/core-flows";
import { cartId, currentCustomer, unavailable } from "../cart-context/policy";
import { checkStoreCartWrite } from "../cart-context/store-access";
import { decimal, observeCart } from "../cart-context/observation";
import { cartContextConfig } from "../config/local-commerce";
import { issueGuestCartProof, verifiedGuestCart } from "./guest-cart-proof";
import { prepareShopCheckout, previewExpectation } from "./checkout-preview";

export function shopCartConfig() {
  const region = process.env.RIFARE_SHOP_CART_REGION_ID;
  const channel = process.env.RIFARE_SHOP_CART_SALES_CHANNEL_ID;
  return region && /^reg_[a-zA-Z0-9]{1,100}$/.test(region) &&
    channel && /^sc_[a-zA-Z0-9]{1,100}$/.test(channel) ? { region, channel } : undefined;
}

const cartFields = ["id", "region_id", "sales_channel_id", "completed_at", "currency_code", "subtotal", "item_subtotal",
  "items.id", "items.title", "items.variant_title", "items.quantity", "items.requires_shipping"];
const variantId = /^variant_[a-zA-Z0-9]{1,100}$/;
const lineId = /^cali_[a-zA-Z0-9]{1,100}$/;

async function storeCartScope(req: MedusaRequest) {
  const config = shopCartConfig();
  if (!config) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Shop cart unavailable");
  await req.scope.resolve(Modules.REGION).retrieveRegion(config.region, { select: ["id"] });
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const { data } = await query.graph({
    entity: "api_key",
    fields: ["type", "revoked_at", "sales_channels.id"],
    filters: { token: process.env.RIFARE_CATALOG_PUBLISHABLE_KEY },
  }, { cache: { enable: false } });
  if (data.length !== 1 || data[0].type !== "publishable" || data[0].revoked_at ||
      !data[0].sales_channels?.some((entry) => entry?.id === config.channel)) throw unavailable();
  return config;
}

export async function accountCartScope(req: AuthenticatedMedusaRequest) {
  if (!shopCartConfig()) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Shop cart unavailable");
  const customer = req.auth_context?.auth_provider === "external-oidc" && await currentCustomer(req);
  if (!customer) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Customer reauthentication required");
  return { ...await storeCartScope(req), customer };
}

type AccountScope = Awaited<ReturnType<typeof accountCartScope>>;

function scopeFilters(scope: AccountScope) {
  return { customer_id: scope.customer, region_id: scope.region, sales_channel_id: scope.channel };
}

function ownedCartFilters(scope: AccountScope, id: string) {
  return { ...scopeFilters(scope), id, completed_at: null };
}

async function accountCartView(req: AuthenticatedMedusaRequest, scope: AccountScope, id: string) {
  const remote = req.scope.resolve(ContainerRegistrationKeys.REMOTE_QUERY);
  const [cart] = await remote(remoteQueryObjectFromString({
    entryPoint: "cart", variables: { filters: ownedCartFilters(scope, id) }, fields: cartFields,
  }));
  if (!cart) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Shop cart unavailable");
  return { cart };
}

const accountWorkflow = new AsyncLocalStorage<{
  req: AuthenticatedMedusaRequest; scope: AccountScope; id?: string; variant?: string;
}>();
// An API caller can request this additional check, but cannot supply its request-local authority.
const accountWorkflowMarker = { rifare_shop_account_cart: true };

async function validateAccountCart(
  marker: unknown, cart: { id?: string; customer_id?: string | null; region_id?: string | null; sales_channel_id?: string | null },
  id?: string,
) {
  const expected = accountWorkflow.getStore();
  if (!expected && marker !== true) return;
  if (marker !== true || !expected || expected.id !== id || (id !== undefined && cart.id !== id)) throw unavailable();
  const scope = await accountCartScope(expected.req);
  if (scope.customer !== expected.scope.customer || scope.region !== expected.scope.region ||
      scope.channel !== expected.scope.channel) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Shop cart unavailable");
  }
  if (id) {
    const query = expected.req.scope.resolve(ContainerRegistrationKeys.QUERY);
    const [{ data: carts }, { data: orders }] = await Promise.all([
      query.graph({ entity: "cart", fields: ["id", "payment_collection.id"], filters: ownedCartFilters(scope, id) },
        { cache: { enable: false } }),
      query.graph({ entity: "order_cart", fields: ["order_id"], filters: { cart_id: id } },
        { cache: { enable: false } }),
    ]);
    if (carts.length !== 1) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Shop cart unavailable");
    if (carts[0].payment_collection?.id || orders.length) throw unavailable();
  } else if (cart.customer_id !== scope.customer || cart.region_id !== scope.region ||
      cart.sales_channel_id !== scope.channel) {
    throw unavailable();
  }
  if (expected.variant) await requireStoreVariant(expected.req, expected.variant, scope.channel);
}

// The native add/update hooks run after the native cart lock and fresh cart query.
addToCartWorkflow.hooks.validate(async ({ input, cart }) => {
  await checkStoreCartWrite(input.cart_id);
  await validateAccountCart(input.additional_data?.rifare_shop_account_cart, cart, input.cart_id);
});
updateLineItemInCartWorkflow.hooks.validate(async ({ input, cart }) => {
  await checkStoreCartWrite(input.cart_id);
  await validateAccountCart(input.additional_data?.rifare_shop_account_cart, cart, input.cart_id);
});
createCartWorkflow.hooks.setPricingContext(async ({ additional_data, customerData, region, salesChannel }) => {
  await validateAccountCart(additional_data?.rifare_shop_account_cart, {
    customer_id: customerData.customer?.id, region_id: region?.id, sales_channel_id: salesChannel?.id,
  });
  return new StepResponse();
});

async function requireStoreVariant(req: MedusaRequest, id: string, channel: string) {
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product_variant", fields: ["id", "product.status", "product.sales_channels.id"], filters: { id },
  }, { cache: { enable: false } });
  if (data.length !== 1 || data[0].product?.status !== "published" ||
      !data[0].product?.sales_channels?.some((entry) => entry?.id === channel)) throw unavailable();
}

export function cartFailure(res: MedusaResponse, error: unknown) {
  const type = MedusaError.isMedusaError(error) ? error.type : undefined;
  const status = type === MedusaError.Types.UNAUTHORIZED ? 401 :
    type === MedusaError.Types.NOT_FOUND ? 404 :
    type === MedusaError.Types.CONFLICT ? 409 :
    type === MedusaError.Types.FORBIDDEN || type === MedusaError.Types.INVALID_DATA ? 403 : 503;
  res.status(status).json({ state: "cart_unavailable" });
}

const guestNotFound = () => new MedusaError(MedusaError.Types.NOT_FOUND, "Guest cart unavailable");

export function requireShopOrigin(req: MedusaRequest) {
  const origin = new URL(process.env.RIFARE_WEB_ORIGIN ?? "http://127.0.0.1:9000").origin;
  if (req.headers.origin !== origin) throw unavailable();
}

async function guestCartView(req: MedusaRequest, scope: Awaited<ReturnType<typeof storeCartScope>>, id: string) {
  return req.scope.resolve(Modules.LOCKING).execute(id, async () => {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
    const { data: [cart] } = await query.graph({
      entity: "cart", fields: cartFields,
      filters: { id, customer_id: null, region_id: scope.region, sales_channel_id: scope.channel, completed_at: null },
    }, { cache: { enable: false } });
    if (!cart) throw guestNotFound();
    const current = await req.scope.resolve(Modules.CART).retrieveCart(id, {
      select: ["id", "customer_id", "completed_at", "region_id", "sales_channel_id"],
    });
    if (current.customer_id != null || current.completed_at || current.region_id !== scope.region ||
        current.sales_channel_id !== scope.channel) throw guestNotFound();
    return { cart };
  }, { timeout: 2 });
}

export async function getShopGuestCart(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    if (Object.keys(req.query ?? {}).length || Object.keys(req.body ?? {}).length) throw unavailable();
    const scope = await storeCartScope(req);
    const id = await verifiedGuestCart(req, scope);
    if (!id) throw guestNotFound();
    res.json(await guestCartView(req, scope, id));
  } catch (error) {
    cartFailure(res, error);
  }
}

export async function createShopGuestCart(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    requireShopOrigin(req);
    const data = req.body as Record<string, unknown> | undefined;
    if (Object.keys(req.query ?? {}).length || !data || typeof data !== "object" || Array.isArray(data) ||
        Object.keys(data).length !== 1 || typeof data.variant_id !== "string" || !variantId.test(data.variant_id)) throw unavailable();
    const scope = await storeCartScope(req);
    await requireStoreVariant(req, data.variant_id, scope.channel);
    const { result } = await createCartWorkflow(req.scope).run({ input: {
      region_id: scope.region, sales_channel_id: scope.channel, items: [{ variant_id: data.variant_id, quantity: 1 }],
    } });
    const view = await guestCartView(req, scope, result.id);
    await issueGuestCartProof(res, result.id, scope);
    res.status(201).json(view);
  } catch (error) {
    cartFailure(res, error);
  }
}

const validateGuestClaim = createStep("rifare-shop-validate-guest-claim", async (id: string) => {
  const expected = accountWorkflow.getStore();
  if (!expected || expected.id !== id) throw unavailable();
  const { req } = expected;
  const scope = await accountCartScope(req);
  if (scope.customer !== expected.scope.customer || scope.region !== expected.scope.region ||
      scope.channel !== expected.scope.channel || await verifiedGuestCart(req, scope) !== id) throw unavailable();
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const [{ data: [cart] }, { data: orders }] = await Promise.all([
    query.graph({ entity: "cart", fields: [
      "id", "customer_id", "email", "payment_collection.id", "shipping_methods.id", "billing_address.id",
      "shipping_address.*", "credit_lines.id",
    ], filters: { id, region_id: scope.region, sales_channel_id: scope.channel, completed_at: null } }, { cache: { enable: false } }),
    query.graph({ entity: "order_cart", fields: ["order_id"], filters: { cart_id: id } }, { cache: { enable: false } }),
  ]);
  if (!cart || (cart.customer_id != null && cart.customer_id !== scope.customer)) throw guestNotFound();
  // An earlier successful transfer is recovered by the same account without replaying it.
  if (cart.customer_id === scope.customer) return new StepResponse({ transfer: false, customer: scope.customer });
  if (cart.payment_collection?.id || orders.length || cart.email || cart.shipping_methods?.length ||
      cart.billing_address?.id || cart.credit_lines?.length || (cart.shipping_address &&
        Object.entries(cart.shipping_address).some(([field, value]) =>
          !["id", "country_code", "created_at", "updated_at", "deleted_at"].includes(field) && value != null && value !== ""))) throw unavailable();
  return new StepResponse({ transfer: true, customer: scope.customer });
});

const claimGuestCart = createWorkflow("rifare-shop-claim-guest-cart", ({ id }: { id: string }) => {
  acquireLockStep({ key: id, timeout: 2, ttl: 10 });
  const checked = validateGuestClaim(id);
  when("unclaimed-guest-cart", { checked }, ({ checked }) => checked.transfer).then(() => {
    const input = transform({ id, checked }, ({ id, checked }) => ({ id, customer_id: checked.customer }));
    transferCartCustomerWorkflow.runAsStep({ input });
  });
  releaseLockStep({ key: id });
});

export async function claimShopGuestCart(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    requireShopOrigin(req);
    const data = req.body as Record<string, unknown> | undefined;
    if (Object.keys(req.query ?? {}).length || !data || typeof data !== "object" || Array.isArray(data) ||
        Object.keys(data).length !== 1) throw unavailable();
    const id = cartId(data.cart_id);
    const scope = await accountCartScope(req);
    if (await verifiedGuestCart(req, scope) !== id) throw guestNotFound();
    await accountWorkflow.run({ req, scope, id }, () => claimGuestCart(req.scope).run({ input: { id } }));
    res.json(await accountCartView(req, await accountCartScope(req), id));
  } catch (error) {
    cartFailure(res, error);
  }
}

const deliveryFields = ["first_name", "last_name", "address_1", "address_2", "city", "province", "postal_code", "country_code"] as const;
type DeliveryAddress = Record<typeof deliveryFields[number], string>;
type DeliverySnapshot = {
  id: string;
  addressId: string | null;
  address: Record<typeof deliveryFields[number], string | null>;
  methods: string[];
};

function deliveryAddress(value: unknown): DeliveryAddress {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== deliveryFields.length) throw unavailable();
  const raw = value as Record<string, unknown>;
  const entries = deliveryFields.map((field) => {
    const text = raw[field];
    if (typeof text !== "string" || text.length > 200 || /[\x00-\x1F\x7F]/.test(text)) throw unavailable();
    return [field, text.trim()] as const;
  });
  const address = Object.fromEntries(entries) as DeliveryAddress;
  if (!address.first_name || !address.last_name || !address.address_1 || !address.city ||
      !/^[a-z]{2}$/.test(address.country_code)) throw unavailable();
  return address;
}

async function readDelivery(req: AuthenticatedMedusaRequest, scope: AccountScope, id: string) {
  const remote = req.scope.resolve(ContainerRegistrationKeys.REMOTE_QUERY);
  const [cart] = await remote(remoteQueryObjectFromString({
    entryPoint: "cart", variables: { filters: ownedCartFilters(scope, id) },
    fields: ["id", "items.requires_shipping", "shipping_methods.id", "shipping_address.id",
      ...deliveryFields.map((name) => `shipping_address.${name}`)],
  }));
  if (!cart || !cart.items?.some((item: { requires_shipping: boolean }) => item.requires_shipping)) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Shop delivery unavailable");
  }
  const region = await req.scope.resolve(Modules.REGION).retrieveRegion(scope.region, { relations: ["countries"] });
  const address = Object.fromEntries(deliveryFields.map((field) => [field, cart.shipping_address?.[field] ?? ""]));
  const countries = (region.countries ?? []).map(({ iso_2, display_name }) => ({ code: iso_2, name: display_name }));
  const snapshot: DeliverySnapshot = {
    id,
    addressId: cart.shipping_address?.id ?? null,
    address: Object.fromEntries(deliveryFields.map((field) => [field, cart.shipping_address?.[field] ?? null])) as DeliverySnapshot["address"],
    methods: (cart.shipping_methods ?? []).map((method: { id: string }) => method.id),
  };
  return { address, countries, snapshot };
}

const validateDeliveryStep = createStep("rifare-shop-validate-delivery", async (input: {
  id: string; address: DeliveryAddress;
}) => {
  await validateAccountCart(true, { id: input.id }, input.id);
  const expected = accountWorkflow.getStore()!;
  const scope = await accountCartScope(expected.req);
  const current = await readDelivery(expected.req, scope, input.id);
  if (!current.countries.some(({ code }) => code === input.address.country_code)) throw unavailable();
  return new StepResponse({
    changed: deliveryFields.some((field) => current.address[field] !== input.address[field]),
    snapshot: current.snapshot,
  });
});

type Postgres = ReturnType<typeof ModulesSdkUtils.createPgConnection>;

const prepareDelivery = createStep("rifare-shop-prepare-delivery",
  async ({ snapshot, country }: { snapshot: DeliverySnapshot; country: string }, { container }) => {
    const carts = container.resolve(Modules.CART);
    const postgres = container.resolve<Postgres>(ContainerRegistrationKeys.PG_CONNECTION);
    if (snapshot.addressId) {
      // Historical imports may share an address. Also check billing and soft-deleted carts.
      const otherReference = await postgres("cart").select("id").first()
        .where({ billing_address_id: snapshot.addressId })
        .orWhere((otherCart) => otherCart.where({ shipping_address_id: snapshot.addressId }).whereNot({ id: snapshot.id }));
      if (otherReference) throw unavailable();
    }
    let addressId = snapshot.addressId;
    if (!addressId) {
      // The native module attaches an inline address. Only the region's country is needed
      // to provision the row before the workflow writes any personal data.
      await carts.updateCarts(snapshot.id, { shipping_address: { country_code: country } });
      const cart = await carts.retrieveCart(snapshot.id, { relations: ["shipping_address"] });
      addressId = cart.shipping_address?.id ?? null;
      if (!addressId) throw new Error("Native delivery address was not attached");
    }
    if (snapshot.methods.length) {
      try {
        await carts.softDeleteShippingMethods(snapshot.methods);
      } catch (error) {
        if (!snapshot.addressId) await carts.deleteAddresses(addressId);
        throw error;
      }
    }
    return new StepResponse(addressId, { snapshot, addressId });
  },
  async (prepared, { container }) => {
    if (!prepared) return;
    const { snapshot, addressId } = prepared;
    const carts = container.resolve(Modules.CART);
    // Restore the previous address before restoring methods priced for it.
    if (snapshot.addressId) {
      // Medusa persists null address fields even though its update DTO declares optional strings.
      await carts.updateAddresses({ id: snapshot.addressId, ...snapshot.address } as UpdateAddressDTO);
    } else {
      // The native foreign key clears the cart reference when this workflow's new row is deleted.
      await carts.deleteAddresses(addressId);
    }
    if (snapshot.methods.length) await carts.restoreShippingMethods(snapshot.methods);
  },
);

// The native update runs as a sub-workflow under this cart lock. Its nested
// lock and release steps yield to their parent, as the native SDK defines.
const saveDelivery = createWorkflow("rifare-shop-save-delivery", (input: { id: string; address: DeliveryAddress }) => {
  acquireLockStep({ key: input.id, timeout: 2, ttl: 10 });
  const checked = validateDeliveryStep(input);
  when("delivery-address-changed", { checked }, ({ checked }) => checked.changed).then(() => {
    const addressId = prepareDelivery({ snapshot: checked.snapshot, country: input.address.country_code });
    const nativeInput = transform({ input, addressId }, ({ input, addressId }) => ({
      id: input.id, shipping_address: { id: addressId, ...input.address },
    }));
    updateCartWorkflow.runAsStep({ input: nativeInput });
  });
  releaseLockStep({ key: input.id });
});

const shippingOptionId = /^so_[a-zA-Z0-9]{1,100}$/;
type ShippingChoice = { option_id: string; quote: string };
type ShippingInput = { id: string; choice?: ShippingChoice };

type ShippingCart = {
  id: string;
  currency_code: string;
  shipping_address?: Partial<DeliveryAddress> & { id: string; updated_at?: string };
  items: { id: string; title: string; quantity: number; requires_shipping: boolean;
    variant?: { product?: { shipping_profile?: { id: string } } } }[];
  shipping_methods: { id: string; shipping_option_id: string; raw_amount: unknown;
    is_tax_inclusive: boolean }[];
};

const shippingCartFields = ["id", "currency_code", "items.id", "items.title", "items.quantity", "items.requires_shipping",
  "items.variant.product.shipping_profile.id", "shipping_address.id", "shipping_address.updated_at",
  ...deliveryFields.map((name) => `shipping_address.${name}`), "shipping_methods.id", "shipping_methods.shipping_option_id",
  "shipping_methods.raw_amount", "shipping_methods.is_tax_inclusive"];

async function shippingCart(req: AuthenticatedMedusaRequest, scope: AccountScope, id: string): Promise<ShippingCart> {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const { data: [cart] } = await query.graph({
    entity: "cart", fields: shippingCartFields, filters: ownedCartFilters(scope, id),
  }, { cache: { enable: false } });
  if (!cart || !cart.items?.some((item) => item?.requires_shipping)) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Shop shipping unavailable");
  }
  return cart as ShippingCart;
}

function shippingProfiles(cart: ShippingCart) {
  const profiles = new Map<string | undefined, Set<string>>();
  for (const line of cart.items.filter(({ requires_shipping }) => requires_shipping)) {
    const id = line.variant?.product?.shipping_profile?.id;
    const titles = profiles.get(id) ?? new Set<string>();
    titles.add(line.title);
    profiles.set(id, titles);
  }
  return profiles;
}

function shippingQuote(cart: ShippingCart, scope: AccountScope, option: {
  id: string; name: string; profile_id: string; amount: string; tax_inclusive: boolean;
}) {
  const secret = process.env.COOKIE_SECRET;
  if (!secret || secret.length < 32) throw new Error("Missing shop shipping quote key");
  const address = cart.shipping_address;
  const context = [
    cart.id, scope.customer, scope.region, scope.channel, cart.currency_code,
    address?.id, address?.updated_at, deliveryFields.map((field) => address?.[field]),
    cart.items.map(({ id, quantity, requires_shipping, variant }) =>
      [id, quantity, requires_shipping, variant?.product?.shipping_profile?.id]).sort(),
    cart.shipping_methods.map(({ id, shipping_option_id, raw_amount, is_tax_inclusive }) =>
      [id, shipping_option_id, decimal(raw_amount), is_tax_inclusive]).sort(),
    option.id, option.name, option.profile_id, option.amount, option.tax_inclusive,
  ];
  return createHmac("sha256", secret).update("rifare-shop-shipping-v1\n").update(JSON.stringify(context)).digest("base64url");
}

async function availableShipping(req: AuthenticatedMedusaRequest, scope: AccountScope, cart: ShippingCart) {
  const address = cart.shipping_address;
  const profiles = shippingProfiles(cart);
  const groups = [...profiles].map(([id, titles]) => ({ id: id ?? null, items: [...titles] }));
  if (!address?.first_name || !address.last_name || !address.address_1 || !address.city || !address.country_code) {
    return { state: "address_required", currency: cart.currency_code, groups, options: [] };
  }
  const { result } = await listShippingOptionsForCartWorkflow(req.scope).run({
    input: { cart_id: cart.id, is_return: false },
  });
  const options = result.flatMap((option) => {
    const { id, name, shipping_profile_id: profile_id } = option;
    if (option.price_type !== "flat" || option.provider_id !== "manual_manual" || !option.provider?.is_enabled ||
        option.service_zone?.fulfillment_set?.type !== "shipping" ||
        !shippingOptionId.test(id) || !profiles.has(profile_id) || option.insufficient_inventory ||
        !option.calculated_price?.raw_calculated_amount) return [];
    const amount = decimal(option.calculated_price.raw_calculated_amount);
    if (amount.startsWith("-")) return [];
    const rate = { id, name, profile_id, amount, tax_inclusive: Boolean(option.is_tax_inclusive) };
    const selected = cart.shipping_methods.some((method) => method.shipping_option_id === id &&
      decimal(method.raw_amount) === amount && method.is_tax_inclusive === rate.tax_inclusive);
    return [{ ...rate, selected, quote: shippingQuote(cart, scope, rate) }];
  });
  return { state: "available", currency: cart.currency_code, groups, options };
}

function staleShipping() {
  return new MedusaError(MedusaError.Types.CONFLICT, "Shipping options changed");
}

const checkShippingStep = createStep("rifare-shop-check-shipping", async ({ id, choice }: ShippingInput) => {
  await validateAccountCart(true, { id }, id);
  const { req, scope } = accountWorkflow.getStore()!;
  const cart = await shippingCart(req, scope, id);
  const rates = await availableShipping(req, scope, cart);
  const rate = rates.options.find((option) => option.id === choice?.option_id);
  if (choice && (!rate || choice.quote !== rate.quote)) throw staleShipping();
  return new StepResponse({ rates, rate, change: Boolean(choice && rate && !rate.selected) });
});

const confirmShippingStep = createStep("rifare-shop-confirm-shipping", async (input: {
  id: string; optionId: string; amount: string; taxInclusive: boolean;
}) => {
  const { req, scope } = accountWorkflow.getStore()!;
  const cart = await shippingCart(req, scope, input.id);
  const [method, duplicate] = cart.shipping_methods.filter(({ shipping_option_id }) => shipping_option_id === input.optionId);
  if (!method || duplicate || decimal(method.raw_amount) !== input.amount || method.is_tax_inclusive !== input.taxInclusive) {
    throw staleShipping();
  }
  return new StepResponse();
});

const accountShipping = createWorkflow("rifare-shop-account-shipping", (input: ShippingInput) => {
  acquireLockStep({ key: input.id, timeout: 2, ttl: 10 });
  const checked = checkShippingStep(input);
  when("shipping-option-changed", { checked }, ({ checked }) => checked.change).then(() => {
    const selection = transform({ input, checked }, ({ input, checked }) => ({
      cart_id: input.id, options: [{ id: checked.rate!.id }],
    }));
    const applied = addShippingMethodToCartWorkflow.runAsStep({ input: selection });
    const confirmation = transform({ input, checked, applied }, ({ input, checked }) => ({
      id: input.id, optionId: checked.rate!.id, amount: checked.rate!.amount, taxInclusive: checked.rate!.tax_inclusive,
    }));
    confirmShippingStep(confirmation);
  });
  releaseLockStep({ key: input.id });
  return new WorkflowResponse(checked.rates);
});

export async function getAccountShipping(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    if (Object.keys(req.query ?? {}).length !== 1 || Object.keys(req.body ?? {}).length) throw unavailable();
    const id = cartId(req.query.id);
    const scope = await accountCartScope(req);
    const { result } = await accountWorkflow.run({ req, scope, id }, () =>
      accountShipping(req.scope).run({ input: { id } }));
    res.json(result);
  } catch (error) {
    cartFailure(res, error);
  }
}

export async function saveAccountShipping(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    const origin = new URL(process.env.RIFARE_WEB_ORIGIN ?? "http://127.0.0.1:9000").origin;
    const data = req.body as Record<string, unknown> | undefined;
    if (req.headers.origin !== origin || Object.keys(req.query ?? {}).length ||
        !data || typeof data !== "object" || Array.isArray(data) || Object.keys(data).length !== 3 ||
        typeof data.option_id !== "string" || !shippingOptionId.test(data.option_id) ||
        typeof data.quote !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(data.quote)) throw unavailable();
    const id = cartId(data.cart_id);
    const choice = { option_id: data.option_id, quote: data.quote };
    const scope = await accountCartScope(req);
    await accountWorkflow.run({ req, scope, id }, () => accountShipping(req.scope).run({ input: { id, choice } }));
    res.status(204).end();
  } catch (error) {
    cartFailure(res, error);
  }
}

export async function getAccountDelivery(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    if (Object.keys(req.query ?? {}).length !== 1 || Object.keys(req.body ?? {}).length) throw unavailable();
    const { address, countries } = await readDelivery(req, await accountCartScope(req), cartId(req.query.id));
    res.json({ address, countries });
  } catch (error) {
    cartFailure(res, error);
  }
}

export async function saveAccountDelivery(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    const origin = new URL(process.env.RIFARE_WEB_ORIGIN ?? "http://127.0.0.1:9000").origin;
    if (req.headers.origin !== origin || Object.keys(req.query ?? {}).length) throw unavailable();
    const data = req.body as Record<string, unknown> | undefined;
    if (!data || typeof data !== "object" || Array.isArray(data) || Object.keys(data).length !== 2) throw unavailable();
    const id = cartId(data.cart_id);
    const address = deliveryAddress(data.address);
    const scope = await accountCartScope(req);
    await accountWorkflow.run({ req, scope, id }, () => saveDelivery(req.scope).run({ input: { id, address } }));
    res.status(204).end();
  } catch (error) {
    cartFailure(res, error);
  }
}

export async function readAccountCart(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query ?? {};
    const keys = Object.keys(query);
    const scope = await accountCartScope(req);
    if (keys.length === 1 && keys[0] === "id") {
      res.json(await accountCartView(req, scope, cartId(query.id)));
      return;
    }
    let page = 0;
    if (keys.length) {
      if (keys.length !== 1 || typeof query.page !== "string" || !/^\d{1,6}$/.test(query.page)) throw unavailable();
      page = Number(query.page);
    }
    const size = 10;
    const carts = await req.scope.resolve(Modules.CART).listCarts(
      { ...scopeFilters(scope), completed_at: { $eq: null } },
      { select: ["id", "created_at"], order: { created_at: "DESC", id: "DESC" }, skip: page * size, take: size + 1 },
    );
    res.json({ carts: carts.slice(0, size).map(({ id, created_at }) => ({ id, created_at })), has_more: carts.length > size });
  } catch (error) {
    cartFailure(res, error);
  }
}

export async function previewAccountCheckout(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    requireShopOrigin(req);
    const data = req.body as Record<string, unknown> | undefined;
    if (Object.keys(req.query ?? {}).length || !data || typeof data !== "object" || Array.isArray(data)) throw unavailable();
    const id = cartId(data.cart_id);
    const { preview } = await prepareShopCheckout(req, id, await accountCartScope(req), previewExpectation(data));
    res.json(preview);
  } catch (error) {
    cartFailure(res, error);
  }
}

export async function reviewAccountCart(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    if (!cartContextConfig(process.env)) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Cart review unavailable");
    const query = req.query ?? {};
    if (Object.keys(query).length !== 1 || Object.keys(req.body ?? {}).length) throw unavailable();
    const id = cartId(query.id);
    const { region, channel } = await accountCartScope(req);
    const observation = await observeCart(req, { id, region, channel });
    const { observed_at, facts } = observation;
    const { subtotal, item_subtotal, shipping_total, tax_total, discount_total, credit_line_total, total } = facts.totals;
    res.json({
      observed_at,
      currency: facts.currency_code,
      shipping_pending: "shipping_pending" in observation ? observation.shipping_pending : facts.items.some((item) => item.requires_shipping),
      totals: { subtotal, item_subtotal, shipping_total, tax_total, discount_total, credit_line_total, total },
    });
  } catch (error) {
    cartFailure(res, error);
  }
}

export async function changeAccountCart(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  try {
    const origin = new URL(process.env.RIFARE_WEB_ORIGIN ?? "http://127.0.0.1:9000").origin;
    const data = req.body as Record<string, unknown> | undefined;
    if (req.headers.origin !== origin || Object.keys(req.query ?? {}).length ||
        !data || typeof data !== "object" || Array.isArray(data)) throw unavailable();
    const scope = await accountCartScope(req);
    const id = data.cart_id === undefined ? undefined : cartId(data.cart_id);
    if (data.action === "add" && typeof data.variant_id === "string" && variantId.test(data.variant_id) &&
        Object.keys(data).length === (id ? 3 : 2)) {
      const items = [{ variant_id: data.variant_id, quantity: 1 }];
      if (id) {
        await accountWorkflow.run({ req, scope, id, variant: data.variant_id }, () =>
          addToCartWorkflow(req.scope).run({ input: { cart_id: id, items, additional_data: accountWorkflowMarker } }));
        res.json(await accountCartView(req, scope, id));
        return;
      }
      const { result } = await accountWorkflow.run({ req, scope, variant: data.variant_id }, () =>
        createCartWorkflow(req.scope).run({ input: {
          customer_id: scope.customer, region_id: scope.region, sales_channel_id: scope.channel, items,
          additional_data: accountWorkflowMarker,
        } }));
      res.json(await accountCartView(req, scope, result.id));
      return;
    }
    if (data.action === "remove" && id && typeof data.line_id === "string" && lineId.test(data.line_id) &&
        Object.keys(data).length === 3) {
      const itemId = data.line_id;
      await accountWorkflow.run({ req, scope, id }, () => updateLineItemInCartWorkflow(req.scope).run({
        input: { cart_id: id, item_id: itemId, update: { quantity: 0 }, additional_data: accountWorkflowMarker },
      }));
      res.json(await accountCartView(req, scope, id));
      return;
    }
    throw unavailable();
  } catch (error) {
    cartFailure(res, error);
  }
}
