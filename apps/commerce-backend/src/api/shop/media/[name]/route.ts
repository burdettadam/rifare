import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";

const media = new Set(["rifare.webp", "alder.webp"]);

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { name } = req.params;
  if (!media.has(name)) return res.status(404).end();
  try {
    const image = await readFile(join(__dirname, "../../../../storefront/assets", name));
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.type("image/webp").send(image);
  } catch {
    return res.status(404).end();
  }
}
