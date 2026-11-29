import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError, remoteQueryObjectFromString } from "@medusajs/framework/utils";
import { updateLineItemInCartWorkflow } from "@medusajs/medusa/core-flows";

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id, line_id } = req.params;
  // The zero-quantity update takes the native lock, runs the ownership and
  // membership checks, then calls Medusa's normal deletion sub-workflow.
  await updateLineItemInCartWorkflow(req.scope).run({
    input: { cart_id: id, item_id: line_id, update: { quantity: 0 } },
  });
  const query = req.scope.resolve(ContainerRegistrationKeys.REMOTE_QUERY);
  const [parent] = await query(remoteQueryObjectFromString({
    entryPoint: "cart", variables: { filters: { id } }, fields: req.queryConfig.fields,
  }));
  if (!parent) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Cart unavailable");
  res.status(200).json({ id: line_id, object: "line-item", deleted: true, parent });
}
