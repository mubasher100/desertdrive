import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { setPlaceMissStatusWorkflow } from "../../../../../workflows/places"

/** POST /admin/missing-places/:id/dismiss — not a place, or not one we serve. It leaves the list. */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { result } = await setPlaceMissStatusWorkflow(req.scope).run({ input: { id: req.params.id, status: "dismissed" } })
  res.json(result)
}
