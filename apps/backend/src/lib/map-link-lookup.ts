import type { MedusaContainer } from "@medusajs/framework/types"
import { PLACE_INDEX_MODULE } from "../modules/place-index"
import { resolveMapLink } from "./map-link"
import { inQatar } from "./place-miss"
import { searchPlaceIndex } from "./place-search"

export type MapLinkAnswer =
  | { location: { lat: number; lng: number; name: string | null } }
  /** `name` is what the link called the place, to carry onto a map pin. */
  | { error: "not_a_map_link" | "unreachable" | "no_location" | "outside_qatar"; name: string | null }

/**
 * Where a pasted map link points — from the link itself, or, when the link
 * names a place without saying where it is, from our own index under that
 * name. Shared by the customer's field and the owner's "add a place" form.
 */
export async function lookUpMapLink(container: MedusaContainer, pasted: string): Promise<MapLinkAnswer> {
  const outcome = await resolveMapLink(pasted)

  if (outcome.ok) {
    const { lat, lng, name } = outcome.result
    return inQatar(lat, lng) ? { location: { lat, lng, name } } : { error: "outside_qatar", name }
  }

  if (outcome.reason === "no_location" && outcome.name) {
    const found = await searchPlaceIndex(container.resolve(PLACE_INDEX_MODULE), outcome.name)
    const top = found.exact ? found.places[0] : null
    if (top) return { location: { lat: top.lat, lng: top.lng, name: top.name_en } }
  }

  return { error: outcome.reason, name: outcome.name }
}
