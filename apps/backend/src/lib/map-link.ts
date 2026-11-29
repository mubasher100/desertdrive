/**
 * Reads a location out of a map link a person pasted — Google Maps, mostly,
 * and Apple Maps because half the customers hold an iPhone.
 *
 * This is the free answer to "the place I typed is not in your list" (owner,
 * 29 Nov 2026): the customer finds it in the maps app they already use, taps
 * Share, and pastes the link. No Google key, no per-search bill.
 *
 * ⚠️ The server fetches a URL a stranger supplied. Everything here is shaped by
 * that:
 *  - https only, and only the map hosts below — at EVERY redirect hop, not
 *    just the first, or a short link becomes a way to make this server call
 *    anything on the internet or inside Railway's network
 *  - redirects are followed by hand, a few at most
 *  - no response body is ever read
 *
 * It depends on the shape of Google's links, which Google can change. When it
 * cannot find coordinates it says so, and the customer is sent to the map pin.
 */

export type MapLinkResult = { lat: number; lng: number; name: string | null }

const MAX_HOPS = 5
const TIMEOUT_MS = 8_000
// A phone browser: Google answers a bare client with a page that has no map data.
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"

/** Google's country sites (google.com, google.com.qa, google.co.uk…), with or without www/maps. */
const GOOGLE_HOST = /^(?:www\.|maps\.)?google\.(?:com|[a-z]{2}|com?\.[a-z]{2})$/

export function isAllowedMapHost(host: string): boolean {
  const h = host.toLowerCase()
  return (
    h === "maps.app.goo.gl" ||
    h === "goo.gl" ||
    h === "g.co" ||
    h === "maps.apple.com" ||
    h === "maps.apple" ||
    GOOGLE_HOST.test(h)
  )
}

/** The first link in what was pasted. Share sheets add the place's name around it. */
export function extractUrl(pasted: string): URL | null {
  const m = String(pasted ?? "").match(/https?:\/\/[^\s<>"']+/i)
  if (!m) return null
  try {
    const url = new URL(m[0].replace(/[).,]+$/, ""))
    if (url.protocol !== "https:" && url.protocol !== "http:") return null
    // Old shared links are http; they are upgraded, never fetched in the clear.
    url.protocol = "https:"
    return isAllowedMapHost(url.hostname) ? url : null
  } catch {
    return null
  }
}

const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)"

function pair(lat: string, lng: string): { lat: number; lng: number } | null {
  const a = Number(lat)
  const b = Number(lng)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  if (Math.abs(a) > 90 || Math.abs(b) > 180) return null
  return { lat: a, lng: b }
}

/**
 * Coordinates written into a link or a page, best source first.
 *
 *  !3d…!4d…   the place itself. Always preferred: it is the door, not the view.
 *  q= / ll= / query= / destination= / center=   an explicit point
 *  /place/25.28,51.55   a dropped pin
 *  @25.28,51.55,17z     the middle of the screen when the link was made —
 *                       close to the place, but only a fallback
 */
export function coordsFromText(text: string): { lat: number; lng: number } | null {
  const t = text.replace(/%2C/gi, ",").replace(/%40/g, "@")

  const data = t.match(new RegExp(`!3d${NUM}!4d${NUM}`))
  if (data) {
    const p = pair(data[1], data[2])
    if (p) return p
  }
  const param = t.match(new RegExp(`[?&](?:q|ll|sll|query|destination|daddr|center|coordinate)=(?:loc:)?${NUM},\\s*${NUM}`))
  if (param) {
    const p = pair(param[1], param[2])
    if (p) return p
  }
  const dropped = t.match(new RegExp(`/(?:place|search|dir)/${NUM},\\s*\\+?${NUM}`))
  if (dropped) {
    const p = pair(dropped[1], dropped[2])
    if (p) return p
  }
  const view = t.match(new RegExp(`@${NUM},${NUM}`))
  if (view) {
    const p = pair(view[1], view[2])
    if (p) return p
  }
  return null
}

/** "Premier Inn Doha Airport" from /maps/place/Premier+Inn+Doha+Airport/…, or Apple's q=. */
export function nameFromUrl(url: URL): string | null {
  const place = url.pathname.match(/\/place\/([^/@]+)/)
  let raw = place?.[1] ?? null
  if (!raw && url.hostname.includes("apple")) raw = url.searchParams.get("q") ?? url.searchParams.get("name")
  if (!raw) return null
  let name: string
  try {
    name = decodeURIComponent(raw.replace(/\+/g, " "))
  } catch {
    name = raw.replace(/\+/g, " ")
  }
  name = name.replace(/\s+/g, " ").trim()
  // A dropped pin's "name" is its own coordinates, in decimal or in degrees.
  if (!name || /^[-\d.,\s°'"NSEW+]+$/i.test(name)) return null
  return name.slice(0, 120)
}

export type MapLinkFailure = "not_a_map_link" | "unreachable" | "no_location"

export type MapLinkOutcome =
  | { ok: true; result: MapLinkResult }
  /** `name` is what the link called the place, when it said — see below. */
  | { ok: false; reason: MapLinkFailure; name: string | null }

/**
 * Follows the link and returns where it points. `fetchImpl` is injectable so
 * the redirect and host rules are unit-tested without the network.
 *
 * ⚠️ **Only coordinates written in an address are believed** — the link's, or
 * one it redirects to. The PAGE is never read for them. Checked against
 * Google, 29 Nov 2026: a link that carries only a place id
 * (`…/place/Name/data=!4m2!3m1!1s0x…`, which the Android app shares) returns a
 * page whose only coordinates are a default view of wherever the request came
 * from — for this server, a point in the desert south of Doha. Trusting it
 * would price the wrong place and send the driver there, silently. Such a
 * link comes back as `no_location` with its `name`, and the caller looks the
 * name up in our own index or asks for a pin.
 */
export async function resolveMapLink(pasted: string, fetchImpl: typeof fetch = fetch): Promise<MapLinkOutcome> {
  let url = extractUrl(pasted)
  if (!url) return { ok: false, reason: "not_a_map_link", name: null }

  let name: string | null = null

  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    name = nameFromUrl(url) ?? name
    const inUrl = coordsFromText(url.pathname + url.search)
    if (inUrl) return { ok: true, result: { ...inUrl, name } }

    let res: Response
    try {
      res = await fetchImpl(url.toString(), {
        redirect: "manual",
        headers: { "User-Agent": UA, "Accept-Language": "en" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      return { ok: false, reason: "unreachable", name }
    }
    // The body is never used: free the connection.
    void res.body?.cancel().catch(() => undefined)

    const location = res.headers.get("location")
    if (!(res.status >= 300 && res.status < 400 && location)) {
      return { ok: false, reason: res.ok ? "no_location" : "unreachable", name }
    }

    let next: URL
    try {
      next = new URL(location, url)
      // Google's cookie-consent page carries the real address in `continue`.
      if (/^consent\.google\./.test(next.hostname)) next = new URL(next.searchParams.get("continue") ?? "")
    } catch {
      return { ok: false, reason: "no_location", name }
    }
    if (next.protocol !== "https:" || !isAllowedMapHost(next.hostname)) return { ok: false, reason: "no_location", name }
    url = next
  }

  return { ok: false, reason: "no_location", name }
}
