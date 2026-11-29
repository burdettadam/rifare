import { AsyncLocalStorage } from "node:async_hooks";
import type { MedusaRequest } from "@medusajs/framework/http";
import { StepResponse } from "@medusajs/framework/workflows-sdk";
import {
  addShippingMethodToCartWorkflow, updateCartPromotionsWorkflow, updateCartWorkflow, updateTaxLinesWorkflow,
} from "@medusajs/medusa/core-flows";
import { checkCartAccess, unavailable } from "./policy";

const storeCartRequest = new AsyncLocalStorage<{ req: MedusaRequest; id: string }>();

export function runWithStoreCartAccess<T>(req: MedusaRequest, id: string, run: () => T) {
  return storeCartRequest.run({ req, id }, run);
}

/** Recheck the native actor and current owner after the workflow takes its cart lock. */
export async function checkStoreCartWrite(id?: string) {
  const request = storeCartRequest.getStore();
  if (!request) return;
  if (id !== request.id) throw unavailable();
  await checkCartAccess(request.req, request.id);
}

updateCartWorkflow.hooks.validate(async ({ cart }) => checkStoreCartWrite(cart.id));
addShippingMethodToCartWorkflow.hooks.validate(async ({ input }) => checkStoreCartWrite(input.cart_id));
updateCartPromotionsWorkflow.hooks.validate(async ({ cart }) => checkStoreCartWrite(cart.id));
updateTaxLinesWorkflow.hooks.setTaxLineContext(async ({ cart }) => {
  await checkStoreCartWrite(cart.id);
  return new StepResponse();
});
