import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { removeManualPlaceWorkflow } from "../../../../../workflows/places"

/** DELETE /admin/missing-places/places/:id — take back a place added by hand. */
export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { result } = await removeManualPlaceWorkflow(req.scope).run({ input: { id: req.params.id } })
  res.json({ id: result.id, deleted: true })
}
