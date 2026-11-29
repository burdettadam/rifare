import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { shopAccountState, shopSignOut } from "../../../storefront/identity";

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.json(await shopAccountState(req));
}

export const POST = shopSignOut;
