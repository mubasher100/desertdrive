import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { addPlaceWorkflow } from "../../../../workflows/places"
import type { AddPlaceSchema } from "../../../store/place-misses/middlewares"

/**
 * POST /admin/missing-places/places — add a place to the customer search, from
 * a missing-places row or from nothing. Searchable the moment this returns.
 */
export async function POST(req: AuthenticatedMedusaRequest<AddPlaceSchema>, res: MedusaResponse) {
  const { result } = await addPlaceWorkflow(req.scope).run({ input: req.validatedBody })
  res.json({ place: result })
}
