import { dedupePlaces, normaliseSearch, rankPlaces, searchTokens, tokenScore } from "./osm-places"

/**
 * The search over our copy of Qatar's places, and the judgement of whether it
 * actually found what was typed.
 *
 * Shared by GET /store/places (the dropdown) and by the missing-places record
 * (workflows/places), which asks the same question before believing a browser
 * that says "nothing matched".
 */

export type PlaceRow = {
  id: string
  name_en: string
  name_ar: string | null
  kind: string
  context: string | null
  lat: number
  lng: number
  search: string
}

type PlaceLister = { listPlaces: (filters: object, config?: object) => Promise<PlaceRow[]> }

/**
 * Words that say nothing about WHICH place. "ritz carlton qatar" names the
 * Ritz whether or not its row contains "qatar", so these are not required to
 * match — unless they are all the customer typed.
 */
const FILLER = new Set(["doha", "qatar", "hotel", "hotels", "the", "in", "at", "near"])

/** The words a row must contain for it to be what the customer asked for. */
export function coreTokens(query: string): string[] {
  const tokens = searchTokens(query)
  const core = tokens.filter((t) => !FILLER.has(t))
  return core.length ? core : tokens
}

/**
 * Splits what the database returned into "found it" and "near misses".
 *
 * The search widens on purpose (see searchPlaceIndex): for "premier inn doha
 * airport" it ends up matching on "premier" alone. Offered as plain results,
 * that put Premier Paint and a car showroom under a hotel search, and — worse
 * — "Premier Inn Hotel Education City" at the top, one tap from the wrong
 * hotel, the wrong fare and a driver at the wrong door (a customer's
 * screenshot, 29 Nov 2026).
 *
 * So: `exact` only if some row contains every word that matters. Otherwise
 * only rows matching at least half of those words survive, and the caller is
 * told they are near misses, to be shown as such.
 */
export function judgeMatches<T extends { search: string }>(rows: T[], query: string): { rows: T[]; exact: boolean } {
  const core = coreTokens(query)
  if (!core.length) return { rows, exact: rows.length > 0 }

  const full = rows.filter((r) => tokenScore(r.search, core) === core.length)
  if (full.length) {
    // Keep the near misses behind the real answers only for a short query;
    // for a specific one they are noise next to the thing that was asked for.
    return { rows: core.length > 1 ? full : rows, exact: true }
  }

  const need = Math.ceil(core.length / 2)
  return { rows: rows.filter((r) => tokenScore(r.search, core) >= need), exact: false }
}

const SELECT = ["id", "name_en", "name_ar", "kind", "context", "lat", "lng", "search"]

export async function searchPlaceIndex(
  service: PlaceLister,
  raw: string
): Promise<{ places: Array<Omit<PlaceRow, "search">>; exact: boolean }> {
  const q = normaliseSearch(raw)
  // Two characters is where the result set stops being the whole country.
  if (q.length < 2) return { places: [], exact: true }

  const empty: PlaceRow[] = []
  const tokens = searchTokens(raw)
  const longest = [...coreTokens(raw)].sort((a, b) => b.length - a.length)[0] ?? q

  /**
   * Three passes, widening.
   *
   * People type a name and a place together — "al meera wakra south" — and one
   * `LIKE '%whole phrase%'` finds nothing, because no row contains that string:
   * the name is in one column and the district in another.
   *
   *   prefix  what was typed, from the start of a name. The common case. With
   *           thousands of rows "contains, take 80, rank" is not enough: "al"
   *           matches most of Qatar and ranking can only sort an arbitrary 80.
   *   every   every word present. Precise, and what "al meera wakra" wants.
   *   loose   the longest word alone, so an over-specific query degrades to
   *           near misses instead of nothing. judgeMatches says which it was.
   */
  const [prefix, every, loose] = await Promise.all([
    service.listPlaces({ search: { $like: `${q}%` } }, { take: 40, select: SELECT }).catch(() => empty),
    tokens.length > 1
      ? service
          .listPlaces({ $and: coreTokens(raw).map((t) => ({ search: { $like: `%${t}%` } })) }, { take: 60, select: SELECT })
          .catch(() => empty)
      : Promise.resolve(empty),
    service.listPlaces({ search: { $like: `%${longest}%` } }, { take: 60, select: SELECT }).catch(() => empty),
  ])

  const seen = new Set<string>()
  const matches = [...prefix, ...every, ...loose].filter((p) => {
    if (seen.has(p.id)) return false
    seen.add(p.id)
    return true
  })

  const judged = judgeMatches(matches, raw)

  // Rank first, then drop repeats, so the copy that survives is the best one.
  const places = dedupePlaces(rankPlaces(judged.rows, raw))
    .slice(0, judged.exact ? 8 : 4)
    .map((p) => ({
      id: p.id,
      name_en: p.name_en,
      name_ar: p.name_ar,
      kind: p.kind,
      context: p.context,
      lat: p.lat,
      lng: p.lng,
    }))

  return { places, exact: judged.exact }
}
