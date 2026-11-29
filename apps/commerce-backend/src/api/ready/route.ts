import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import type { ModulesSdkUtils } from "@medusajs/framework/utils";

type Postgres = ReturnType<typeof ModulesSdkUtils.createPgConnection>;

let inFlight: Promise<boolean> | undefined;

function databaseReady(postgres: Postgres) {
  if (!inFlight) {
    inFlight = new Promise<boolean>((resolve) => {
      const deadline = setTimeout(() => resolve(false), 1_000);
      // Knex's query timeout starts after connection acquisition. Keep at most
      // one probe active even if waiting for the pool outlasts the HTTP deadline.
      void Promise.resolve()
        .then(() => postgres.raw(
          "SELECT product.id, journal.original_command_uuid " +
          "FROM public.product AS product CROSS JOIN public.rifare_operation AS journal LIMIT 0",
        ).timeout(2_000))
        .then(() => resolve(true), () => resolve(false))
        .finally(() => {
          clearTimeout(deadline);
          inFlight = undefined;
        });
    });
  }
  return inFlight;
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store");
  const postgres = req.scope.resolve<Postgres>(ContainerRegistrationKeys.PG_CONNECTION);
  const ready = await databaseReady(postgres);
  res.status(ready ? 200 : 503).json({ ready });
}
