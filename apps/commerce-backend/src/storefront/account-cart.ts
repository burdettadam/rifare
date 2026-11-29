import { AsyncLocalStorage } from "node:async_hooks";
import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { UpdateAddressDTO } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules, remoteQueryObjectFromString } from "@medusajs/framework/utils";
import type { ModulesSdkUtils } from "@medusajs/framework/utils";
import { createStep, createWorkflow, StepResponse, transform, when } from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep, addToCartWorkflow, createCartWorkflow, releaseLockStep,
  updateCartWorkflow, updateLineItemInCartWorkflow,
} from "@medusajs/medusa/core-flows";
import { cartId, currentCustomer, unavailable } from "../cart-context/policy";
import { observeCart } from "../cart-context/observation";
import { cartContextConfig } from "../config/local-commerce";

export function shopCartConfig() {
  const region = process.env.RIFARE_SHOP_CART_REGION_ID;
  const channel = process.env.RIFARE_SHOP_CART_SALES_CHANNEL_ID;
  return region && /^reg_[a-zA-Z0-9]{1,100}$/.test(region) &&
    channel && /^sc_[a-zA-Z0-9]{1,100}$/.test(channel) ? { region, channel } : undefined;
}

const cartFields = ["id", "region_id", "sales_channel_id", "completed_at", "currency_code", "subtotal",
  "items.id", "items.title", "items.variant_title", "items.quantity", "items.requires_shipping"];
const variantId = /^variant_[a-zA-Z0-9]{1,100}$/;
const lineId = /^cali_[a-zA-Z0-9]{1,100}$/;

async function accountCartScope(req: AuthenticatedMedusaRequest) {
  const config = shopCartConfig();
  if (!config) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Shop cart unavailable");
  const customer = req.auth_context?.auth_provider === "external-oidc" && await currentCustomer(req);
  if (!customer) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Customer reauthentication required");
  await req.scope.resolve(Modules.REGION).retrieveRegion(config.region, { select: ["id"] });
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const { data } = await query.graph({
    entity: "api_key",
    fields: ["type", "revoked_at", "sales_channels.id"],
    filters: { token: process.env.RIFARE_CATALOG_PUBLISHABLE_KEY },
  }, { cache: { enable: false } });
  if (data.length !== 1 || data[0].type !== "publishable" || data[0].revoked_at ||
      !data[0].sales_channels?.some((entry) => entry?.id === config.channel)) throw unavailable();
  return { ...config, customer };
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
addToCartWorkflow.hooks.validate(async ({ input, cart }) =>
  validateAccountCart(input.additional_data?.rifare_shop_account_cart, cart, input.cart_id));
updateLineItemInCartWorkflow.hooks.validate(async ({ input, cart }) =>
  validateAccountCart(input.additional_data?.rifare_shop_account_cart, cart, input.cart_id));
createCartWorkflow.hooks.setPricingContext(async ({ additional_data, customerData, region, salesChannel }) => {
  await validateAccountCart(additional_data?.rifare_shop_account_cart, {
    customer_id: customerData.customer?.id, region_id: region?.id, sales_channel_id: salesChannel?.id,
  });
  return new StepResponse();
});

async function requireStoreVariant(req: AuthenticatedMedusaRequest, id: string, channel: string) {
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product_variant", fields: ["id", "product.status", "product.sales_channels.id"], filters: { id },
  }, { cache: { enable: false } });
  if (data.length !== 1 || data[0].product?.status !== "published" ||
      !data[0].product?.sales_channels?.some((entry) => entry?.id === channel)) throw unavailable();
}

function cartFailure(res: MedusaResponse, error: unknown) {
  const type = MedusaError.isMedusaError(error) ? error.type : undefined;
  const status = type === MedusaError.Types.UNAUTHORIZED ? 401 :
    type === MedusaError.Types.NOT_FOUND ? 404 :
    type === MedusaError.Types.FORBIDDEN || type === MedusaError.Types.INVALID_DATA ? 403 : 503;
  res.status(status).json({ state: "cart_unavailable" });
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

export async function reviewAccountCart(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    if (!cartContextConfig(process.env)) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Cart review unavailable");
    const query = req.query ?? {};
    if (Object.keys(query).length !== 1 || Object.keys(req.body ?? {}).length) throw unavailable();
    const id = cartId(query.id);
    const { region, channel } = await accountCartScope(req);
    const { observed_at, facts } = await observeCart(req, { id, region, channel });
    const { subtotal, shipping_total, tax_total, discount_total, credit_line_total, total } = facts.totals;
    res.json({
      observed_at,
      currency: facts.currency_code,
      shipping_pending: facts.items.some(({ requires_shipping }) => requires_shipping) && !facts.shipping_methods.length,
      totals: { subtotal, shipping_total, tax_total, discount_total, credit_line_total, total },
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
