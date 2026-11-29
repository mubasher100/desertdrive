import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { lookUpMapLink } from "../../../../lib/map-link-lookup"
import type { MapLinkSchema } from "../../../store/place-misses/middlewares"

/** POST /admin/missing-places/resolve-link — where a pasted map link points, for the "add a place" form. */
export async function POST(req: AuthenticatedMedusaRequest<MapLinkSchema>, res: MedusaResponse) {
  res.json(await lookUpMapLink(req.scope, req.validatedBody.url))
}
