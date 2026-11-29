import { authenticate } from "@medusajs/framework/http";
import type { AuthenticatedMedusaRequest, MedusaRequestHandler, MiddlewareRoute } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { cartId, checkCartAccess, currentCustomer, unavailable } from "../cart-context/policy";
import { runWithStoreCartAccess } from "../cart-context/store-access";

const bearerOnly: MedusaRequestHandler = (req, _res, next) => {
  // The native global Store middleware also accepts sessions. This customer
  // profile deliberately consumes only short-lived bearer credentials.
  delete (req as Partial<AuthenticatedMedusaRequest>).auth_context;
  next();
};

const cartInputs: MedusaRequestHandler = async (req, _res, next) => {
  await currentCustomer(req);
  const ids = [req.query?.cart_id, (req.body as Record<string, unknown>)?.cart_id].filter((id) => id !== undefined);
  if (ids.length > 1 && ids[0] !== ids[1]) throw unavailable();
  for (const id of ids) await checkCartAccess(req, cartId(id));
  next();
};

const inlineAddresses: MedusaRequestHandler = (req, _res, next) => {
  for (const key of ["shipping_address", "billing_address"]) {
    const address = req.body?.[key];
    if (address !== undefined && address !== null &&
        (typeof address !== "object" || Array.isArray(address) || "id" in address || "customer_id" in address)) {
      throw unavailable();
    }
  }
  next();
};

const storeCartAccess: MedusaRequestHandler = async (req, res, next) => {
  // These routes have independent holds, including for missing carts.
  if (/^\/(complete|customer)(\/|$)/i.test(req.path)) return next();
  const id = cartId(req.params.id);
  const admitted = await checkCartAccess(req, id);
  const send = res.json.bind(res);
  res.setHeader("Cache-Control", "no-store");
  res.json = (body) => {
    if (res.statusCode < 200 || res.statusCode >= 300) return send(body);
    // Native route handlers compose the cart body before this second check.
    // Its current owner must still authorize sending that body.
    res.json = send;
    void checkCartAccess(req, id).then((current) => {
      if (current.customer_id !== admitted.customer_id || current.sales_channel_id !== admitted.sales_channel_id) throw unavailable();
      if (!res.destroyed && !res.headersSent) send(body);
    }).catch(next);
    return res;
  };
  runWithStoreCartAccess(req, id, next);
};

export function cartContextMiddlewares(): MiddlewareRoute[] {
  return [
    { matcher: "/store/*", middlewares: [bearerOnly,
      authenticate("customer", ["bearer"], { allowUnauthenticated: true, requireMfa: true })] },
    // Native products, variants and shipping routes also consume cart_id. Read
    // the original parsed inputs before native validators remove context fields.
    ...["/store/products*", "/store/product-variants*", "/store/shipping-options*", "/store/carts"].map(
      (matcher): MiddlewareRoute => ({ matcher, middlewares: [cartInputs] })),
    { matcher: "/store/carts", methods: ["POST"], middlewares: [inlineAddresses] },
    { matcher: "/store/carts/:id", middlewares: [storeCartAccess] },
    { matcher: "/store/carts/:id", methods: ["POST"], middlewares: [inlineAddresses] },
    { matcher: "/store/carts/:id/line-items/:line_id", middlewares: [async (req, _res, next) => {
      const items = await req.scope.resolve(Modules.CART).listLineItems({ id: req.params.line_id, cart_id: req.params.id });
      if (items.length !== 1) throw unavailable();
      next();
    }] },
    { matcher: "/store/rifare/cart-observations/:id", middlewares: [authenticate("customer", ["bearer"])] },
  ];
}
