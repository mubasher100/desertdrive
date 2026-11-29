import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { recordPlaceMissWorkflow } from "../../../workflows/places"
import { withinRateLimit } from "../../../lib/rate-limit"
import type { PlaceMissSchema } from "./middlewares"

/**
 * POST /store/place-misses — "a customer typed this and the search had
 * nothing", for the owner's Missing places list.
 *
 * Public and unauthenticated, so it is told nothing and trusted with little:
 * it always answers the same, the workflow re-runs the search itself before
 * recording anything, only place-like text is kept (lib/place-miss.ts), and
 * nothing about the caller is stored — the address is a rate-limit key for an
 * hour and no more.
 */
export async function POST(req: MedusaRequest<PlaceMissSchema>, res: MedusaResponse) {
  if (await withinRateLimit(req, "place-miss", 40, 3600)) {
    const body = req.validatedBody
    await recordPlaceMissWorkflow(req.scope)
      .run({ input: { typed: body.q, lat: body.lat, lng: body.lng, via: body.via, link_name: body.link_name } })
      .catch(() => undefined)
  }
  res.json({ ok: true })
}
