import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { PLACE_INDEX_MODULE } from "../../../modules/place-index"
import { searchPlaceIndex } from "../../../lib/place-search"

/**
 * GET /store/places?q=udst
 *
 * Autocomplete over our own copy of Qatar's places: districts, hotels,
 * campuses, malls, hospitals, named compounds. No third-party call, nothing
 * billed per keystroke, and it answers when a paid service would be rate
 * limiting us.
 *
 * It returns coordinates and never a price. The priced area containing the
 * point — or the distance band — decides the fare, server-side, exactly as
 * for every other destination.
 *
 * `exact: false` means nothing contained what was typed and `places` are near
 * misses (lib/place-search.ts). The storefront says so instead of presenting
 * them as the answer.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const raw = String(req.query.q ?? "").trim()
  const result = await searchPlaceIndex(req.scope.resolve(PLACE_INDEX_MODULE), raw)

  // A miss is not cached at all: the owner adds the place from the admin and
  // the very next search must find it.
  res.setHeader(
    "Cache-Control",
    result.exact ? "public, max-age=0, s-maxage=300, stale-while-revalidate=3600" : "no-store"
  )
  res.json(result)
}
