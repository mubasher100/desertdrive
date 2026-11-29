import { haversineKm } from "./geo"
import { normaliseSearch } from "./osm-places"

/**
 * The rules for the missing-places list, free of Medusa so they are unit-tested
 * on their own. The workflows in workflows/places apply them.
 */

/** The same generous box the storefront uses: a guard against nonsense, not a service area. */
const QATAR_BOUNDS = { minLat: 24.3, maxLat: 26.3, minLng: 50.5, maxLng: 51.8 }

export function inQatar(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= QATAR_BOUNDS.minLat &&
    lat <= QATAR_BOUNDS.maxLat &&
    lng >= QATAR_BOUNDS.minLng &&
    lng <= QATAR_BOUNDS.maxLng
  )
}

/**
 * What is worth writing down from a search that found nothing, or null.
 *
 * POST /store/place-misses is public, so this is also what keeps the owner's
 * list a list of PLACES: no links, no email addresses, no phone numbers, no
 * keyboard mashing, nothing long enough to be a message.
 */
export function cleanMissQuery(typed: unknown): { query: string; typed: string } | null {
  if (typeof typed !== "string") return null
  const text = typed.replace(/\s+/g, " ").trim()
  if (text.length < 4 || text.length > 80) return null
  if (/https?:|www\.|@/i.test(text)) return null
  // A phone number, a flight number or a booking reference is not a place.
  const digits = text.replace(/\D/g, "").length
  if (digits >= 7) return null
  const query = normaliseSearch(text)
  const letters = query.replace(/[^a-z؀-ۿ]/g, "").length
  if (letters < 3) return null
  // "aaaaaa", "asdasdasd": one or two distinct letters is not a name.
  if (new Set(query.replace(/[^a-z؀-ۿ]/g, "")).size < 3) return null
  return { query, typed: text }
}

/** The kinds the owner can add by hand, with the words the admin shows for each. */
export const MANUAL_KINDS = ["hotel", "compound", "building", "mall", "hospital", "landmark", "food", "office", "amenity"] as const
export type ManualKind = (typeof MANUAL_KINDS)[number]

/** A name the driver will read: trimmed, single-spaced, capped. Null if there is nothing left. */
export function cleanPlaceName(name: unknown): string | null {
  if (typeof name !== "string") return null
  const text = name.replace(/\s+/g, " ").trim()
  return text.length >= 2 && text.length <= 120 ? text : null
}

/**
 * The district a point sits in, for the subtitle under its name — the same
 * nearest-centre rule as scripts/annotate-places.ts, and only ever a subtitle.
 */
export function nearestDistrict(
  point: { lat: number; lng: number },
  areas: Array<{ name_en: string; lat: number; lng: number }>
): string | null {
  let best: { name: string; km: number } | null = null
  for (const a of areas) {
    const km = haversineKm(point, { lat: a.lat, lng: a.lng })
    if (!best || km < best.km) best = { name: a.name_en, km }
  }
  return best && best.km <= 12 ? best.name : null
}
