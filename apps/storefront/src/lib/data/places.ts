"use server"

import { sdk } from "@lib/config"

export type IndexedPlace = {
  id: string
  name_en: string
  name_ar: string | null
  kind: string
  context: string | null
  lat: number
  lng: number
}

export type PlaceSearch = {
  places: IndexedPlace[]
  /**
   * False when nothing contained what was typed and `places` are only near
   * misses. An older backend omits it, which reads as "these are the results"
   * — exactly what that backend meant.
   */
  exact: boolean
}

/**
 * Search our own copy of Qatar's places: districts, hotels, campuses, malls,
 * hospitals, named compounds.
 *
 * This is the "it suggests places as you type" behaviour, served from our
 * database rather than a paid autocomplete — nothing is billed per keystroke,
 * and it answers when a third party would be rate limiting us. The index is
 * refreshed weekly from OpenStreetMap, and the owner adds what it lacks.
 *
 * `no-store`: a search is one person's half-typed query, and the route is
 * already cached at the edge by its own headers.
 *
 * A failure returns nothing. The curated areas and the map are both still
 * there, so the destination field never depends on this.
 */
export async function searchPlaces(query: string): Promise<PlaceSearch> {
  const q = query.trim()
  if (q.length < 2) return { places: [], exact: true }

  return sdk.client
    .fetch<{ places: IndexedPlace[]; exact?: boolean }>("/store/places", {
      method: "GET",
      query: { q },
      cache: "no-store",
    })
    .then(({ places, exact }) => ({ places: places ?? [], exact: exact !== false }))
    .catch(() => ({ places: [], exact: true }))
}

/**
 * Tells the owner a customer searched for a place we do not have — and, when
 * the customer went on to mark it, where they said it is. It feeds the
 * admin's Missing places list and nothing else.
 *
 * Only the words and the point are sent: no cart, no contact details. It never
 * throws and nothing waits on it; a backend that predates the route answers
 * 404 and that is simply ignored.
 */
export async function reportPlaceMiss(input: {
  q: string
  lat?: number
  lng?: number
  via?: "pin" | "link"
  link_name?: string | null
}): Promise<void> {
  const q = input.q.trim().slice(0, 120)
  if (q.length < 4) return
  await sdk.client
    .fetch("/store/place-misses", { method: "POST", body: { ...input, q }, cache: "no-store" })
    .catch(() => undefined)
}

export type MapLinkAnswer =
  | { ok: true; lat: number; lng: number; name: string | null }
  | { ok: false; reason: "no_location" | "outside_qatar" | "failed"; name: string | null }

/**
 * Where a pasted Google Maps (or Apple Maps) link points. The backend follows
 * the link — only map hosts, see its lib/map-link.ts — and returns a point,
 * never a price.
 */
export async function resolveMapLink(url: string): Promise<MapLinkAnswer> {
  type Raw = { location?: { lat: number; lng: number; name: string | null }; error?: string; name?: string | null }
  const raw = await sdk.client
    .fetch<Raw>("/store/map-links", { method: "POST", body: { url: url.trim().slice(0, 2000) }, cache: "no-store" })
    .catch(() => null)

  if (raw?.location && Number.isFinite(raw.location.lat) && Number.isFinite(raw.location.lng)) {
    return { ok: true, lat: raw.location.lat, lng: raw.location.lng, name: raw.location.name ?? null }
  }
  const reason = raw?.error === "no_location" || raw?.error === "outside_qatar" ? raw.error : "failed"
  return { ok: false, reason, name: raw?.name ?? null }
}
