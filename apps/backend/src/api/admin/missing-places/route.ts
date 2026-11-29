import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/**
 * GET /admin/missing-places — what customers searched for and did not find,
 * newest first, and the places the owner has added by hand.
 */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const [{ data: misses }, { data: added }] = await Promise.all([
    query.graph({
      entity: "place_miss",
      fields: ["id", "typed", "count", "last_seen_at", "lat", "lng", "via", "link_name"],
      filters: { status: "open" },
      pagination: { take: 100, order: { last_seen_at: "DESC" } },
    }),
    query.graph({
      entity: "place",
      fields: ["id", "name_en", "name_ar", "kind", "context", "lat", "lng", "created_at"],
      filters: { osm_type: "manual" },
      pagination: { take: 200, order: { created_at: "DESC" } },
    }),
  ])
  res.json({ misses, added })
}
