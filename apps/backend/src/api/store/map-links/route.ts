import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { lookUpMapLink } from "../../../lib/map-link-lookup"
import { withinRateLimit } from "../../../lib/rate-limit"
import type { MapLinkSchema } from "../place-misses/middlewares"

/**
 * POST /store/map-links — a Google Maps (or Apple Maps) link the customer
 * pasted, turned into a point in Qatar.
 *
 * A read, despite the verb: the link goes in the body because it is long and
 * is not ours to put in a cached URL. It returns coordinates and never a
 * price — the fare is resolved from them server-side like any other pin.
 * The server-side fetch is fenced in lib/map-link.ts.
 */
export async function POST(req: MedusaRequest<MapLinkSchema>, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store")
  if (!(await withinRateLimit(req, "map-link", 30, 3600))) {
    res.json({ error: "unreachable", name: null })
    return
  }
  res.json(await lookUpMapLink(req.scope, req.validatedBody.url))
}
