import { defineMiddlewares } from "@medusajs/framework/http";
import type { MiddlewareRoute } from "@medusajs/framework/http";
import { identityMiddlewares } from "./identity-middleware";
import { cartContextMiddlewares } from "./cart-context-middleware";
import { shopAccountAuth } from "../storefront/identity";

/** Cart preparation uses Medusa. An order UUID, login or public API key does
 * not replace the pending identity/approval bridge. No caller-controlled bypass.
 */
const held: MiddlewareRoute[] = [
  { matcher: "/store/carts/:id/complete", methods: ["POST"] },
  { matcher: "/store/carts/:id/customer", methods: ["POST"] },
  { matcher: "/store/payment-collections*", methods: ["POST", "PUT", "PATCH", "DELETE"] },
  { matcher: "/store/returns*" },
  { matcher: "/store/orders*" },
  { matcher: "/hooks/payment*" },
];

export default defineMiddlewares({
  routes: [...identityMiddlewares(), ...cartContextMiddlewares(), ...held.map((route) => ({
    ...route,
    middlewares: [(_req, res) => {
      res.status(503).json({
        type: "not_allowed", code: "RIFARE_COMMERCE_IDENTITY_NOT_CONNECTED",
        message: "This operation is unavailable while the identity and approval integration is being completed.",
      });
    }],
  })), ...["/admin/payments/:id/refund", "/admin/orders/:id/cancel"].map((matcher): MiddlewareRoute => ({
    matcher, methods: ["POST"],
    middlewares: [(_req, res) => {
      // The native workflow can dispatch a refund before order bookkeeping fails.
      res.status(503).json({
        type: "not_allowed", code: "RIFARE_REFUND_RECONCILIATION_UNQUALIFIED",
        message: "Refunds and order cancellations are unavailable while payment reconciliation is being qualified.",
      });
    }],
  })), { matcher: "/shop/account", methods: ["GET"], middlewares: [shopAccountAuth] },
  { matcher: "/shop/account/setup", methods: ["POST"], middlewares: [shopAccountAuth] },
  { matcher: "/shop/account/cart", methods: ["GET", "POST"], middlewares: [shopAccountAuth] },
  { matcher: "/shop/account/cart/review", methods: ["GET"], middlewares: [shopAccountAuth] },
  { matcher: "/shop/account/cart/delivery", methods: ["GET", "POST"], middlewares: [shopAccountAuth] },
  { matcher: "/shop/account/cart/shipping", methods: ["GET", "POST"], middlewares: [shopAccountAuth] },
  { matcher: "/shop/account/cart/claim", methods: ["POST"], middlewares: [shopAccountAuth] },
  { matcher: "/shop/account/cart/checkout-preview", methods: ["POST"], middlewares: [shopAccountAuth] },
  { matcher: "/shop/account/cart/approval", methods: ["POST"], middlewares: [shopAccountAuth] },
  { matcher: "/shop/account/cart/approval/recover", methods: ["POST"], middlewares: [shopAccountAuth] }],
});
