"use client"

import { useEffect, useId, useMemo, useRef, useState } from "react"
import { clx } from "@medusajs/ui"
import { AREAS, areaHint, areaName, type Area } from "@lib/data/areas"
import { useLanguage, useTranslations } from "@lib/i18n/use-translations"
import { whatsappLink } from "@lib/data/contact"
import { inQatar, type Destination } from "@lib/booking/destination"
import { loadPlaces, newSession, placesEnabled, resolvePlace, suggest, type PlaceSuggestion } from "@lib/booking/places"
import type { SearchZone } from "@lib/data/zones"
import { reportPlaceMiss, resolveMapLink, searchPlaces, type IndexedPlace } from "@lib/data/places"

/**
 * Destination entry: type to search, or open the list and pick.
 *
 * It replaces a plain <select> because a visitor who knows the name of where
 * they are going should be able to type it rather than hunt a 38-item list on
 * a phone — but it keeps the select's virtue, which is that every option is
 * browsable when you do not know the name. Empty input shows everything.
 *
 * Matching is deliberately generous: the English name, the Arabic name and the
 * hint are all searched in both languages, so "pearl", "لؤلؤة", "porto" and
 * "qanat" all find The Pearl. Someone arriving in Doha who half-remembers
 * their hotel's district should not be defeated by spelling.
 *
 * Four sources feed one list, in the order a person means them:
 *
 *  1. Areas the owner has drawn and priced — this business's own answer.
 *  2. Our index of Qatar's places, refreshed weekly from OpenStreetMap:
 *     districts, hotels, campuses, malls, compounds. This is what makes
 *     typing "UDST" work, and it costs nothing per keystroke.
 *  3. Google Places, when a key is configured — broader still, billed per
 *     session, and entirely optional.
 *  4. The curated district list, which is always there.
 *
 * Every layer above the fourth is additive and fails to an empty list, so a
 * blocked script, a cold backend or a missing key leaves the field working
 * exactly as it would with none of them.
 *
 * When nothing matches (owner, 29 Nov 2026 — a customer typed "premier inn
 * doha airport", which we did not have, and was shown a paint shop and the
 * wrong Premier Inn), the field says so and offers three ways on: keep what
 * was typed and mark it on the map, paste a Google Maps link, or WhatsApp.
 * Near misses are still listed, but under "Similar places", never as the
 * answer. The search is also reported to the owner's Missing places list.
 *
 * Either way the fare comes from coordinates resolved server-side; this field
 * never computes a price.
 *
 * The combobox follows the ARIA pattern rather than a div soup: real listbox
 * and option roles, aria-activedescendant for the virtual cursor, and a live
 * region announcing the number of matches. Booking funnels routinely fail
 * audits at exactly this control.
 */
export default function LocationPicker({
  value,
  onChange,
  label,
  id,
  invalid,
  zones = [],
  pendingName = null,
  onUseTyped,
}: {
  /** The current destination, or null when nothing is chosen yet. */
  value: Destination | null
  onChange: (destination: Destination | null) => void
  label: string
  id: string
  invalid?: boolean
  /**
   * Areas drawn in the admin. They search like curated areas and price like
   * themselves — the point inside each one resolves to its own fare.
   */
  zones?: SearchZone[]
  /**
   * A name the customer typed and chose to keep, while they have yet to mark
   * it on the map. Shown in the field so it does not look as if it was lost.
   */
  pendingName?: string | null
  /** "Use what I typed": the parent keeps the name and labels the next map pin with it. */
  onUseTyped?: (name: string) => void
}) {
  const t = useTranslations()
  const language = useLanguage()
  const uid = useId()
  const listId = `${uid}-list`

  const sorted = useMemo(() => [...AREAS].sort((a, b) => a.order - b.order), [])

  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [places, setPlaces] = useState<PlaceSuggestion[]>([])
  const [indexed, setIndexed] = useState<IndexedPlace[]>([])
  const [resolving, setResolving] = useState(false)
  /** Which query `indexed` answers, and whether it really found it. */
  const [searched, setSearched] = useState<{ q: string; exact: boolean } | null>(null)
  /** A pasted map link: being read, or why it could not be. */
  const [link, setLink] = useState<null | "reading" | "no_location" | "outside_qatar" | "failed">(null)
  /** What is in the "paste Google Maps link here" box under the search field. */
  const [pasted, setPasted] = useState("")
  /** Searches already reported this visit, so typing the same thing twice is one report. */
  const reportedRef = useRef(new Set<string>())
  /** The last thing searched for and not found: a map link pasted next is probably that place. */
  const lastMissRef = useRef<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  // One token per type-then-select cycle. Spent by resolvePlace, then replaced.
  const sessionRef = useRef<unknown>(undefined)

  const selectedLabel =
    value === null ? "" : value.kind === "area" ? areaName(value.area, language) : value.address

  // The input shows the chosen destination until the customer types again.
  const display = open ? query : selectedLabel || pendingName || ""

  /** A map link was pasted instead of a name: it is read, not searched for. */
  const isLink = looksLikeMapLink(query)
  /**
   * The link to read, from either box. The search field has always accepted
   * one; the box under it exists because nothing said so until a search had
   * already failed (owner, 29 Nov 2026).
   */
  const pastedIsLink = looksLikeMapLink(pasted)
  const linkText = isLink ? query : pastedIsLink ? pasted : null

  /**
   * The list appears only once something is typed (owner, 2 Nov 2026). Tapping
   * into the field used to drop the whole list of areas over the form, which
   * on a phone read as a menu to pick from rather than a box to search in.
   */
  const showList = open && query.trim() !== ""

  const areaMatches = useMemo(() => {
    const q = normalise(query)
    if (!q) return sorted
    if (isLink) return []
    return sorted.filter((area) => searchText(area).includes(q))
  }, [query, sorted, isLink])

  const zoneMatches = useMemo(() => {
    const q = normalise(query)
    if (isLink) return []
    const matching = q ? zones.filter((z) => normalise(`${z.name_en} ${z.name_ar} ${z.code.replace(/-/g, " ")}`).includes(q)) : zones
    // Two priced areas drawn with the same name read as a broken list; offer
    // the name once. Which one prices the trip is decided server-side from the
    // coordinates and the areas' ranks, not by which entry is tapped.
    const seen = new Set<string>()
    return matching.filter((z) => {
      const key = z.name_en.trim().toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [query, zones, isLink])

  /**
   * One flat list so the keyboard cursor, aria-activedescendant and the option
   * ids stay simple: Google's suggestions first (they are what the customer
   * typed towards), then the curated areas.
   */
  const options = useMemo(() => {
    // The owner's own areas lead: they are the places this business has
    // decided it serves and priced, so they beat any database's guess.
    const zoneNames = new Set(zoneMatches.map((z) => z.name_en.toLowerCase()))
    const areaNames = new Set(areaMatches.map((a) => a.name_en.toLowerCase()))
    // Near misses from the index are only worth showing when nothing else
    // matched; beside a real match they are just noise.
    const nearOnly = searched?.exact === false && (zoneMatches.length > 0 || areaMatches.length > 0)

    return [
      ...zoneMatches.map((z) => ({ kind: "zone" as const, zone: z })),
      // Drop an indexed place that repeats a name already shown: the same
      // district arriving from two sources reads as a broken list.
      ...(nearOnly ? [] : indexed)
        .filter((p) => !zoneNames.has(p.name_en.toLowerCase()) && !areaNames.has(p.name_en.toLowerCase()))
        .map((p) => ({ kind: "indexed" as const, indexed: p })),
      ...places.map((p) => ({ kind: "place" as const, place: p })),
      // A preset area with the same name as a priced area is the same place
      // twice ("The Pearl / The Pearl"); the priced area is the owner's and wins.
      ...areaMatches
        .filter((a) => !zoneNames.has(a.name_en.toLowerCase()))
        .map((a) => ({ kind: "area" as const, area: a })),
    ]
  }, [zoneMatches, indexed, places, areaMatches, searched])

  const typed = query.trim()
  /**
   * Nothing we have is what was typed. Only once the index has answered THIS
   * query: before that it would flash "couldn't find" at every keystroke.
   */
  const nothingFound =
    !isLink &&
    typed.length >= 3 &&
    searched?.q === typed &&
    !resolving &&
    places.length === 0 &&
    zoneMatches.length === 0 &&
    areaMatches.length === 0 &&
    (searched.exact === false || indexed.length === 0)

  useEffect(() => {
    setCursor(0)
  }, [query])

  /**
   * Adopt anything typed before React was listening.
   *
   * The field is server-rendered, so a customer on a slow connection can type
   * into it seconds before the bundle hydrates. Those keystrokes reach the DOM
   * — the text is visibly in the box — but no `onChange` ever fired, so the
   * search never ran and the list sat on the default areas. Which looks
   * exactly like "it doesn't find my place", because from the customer's side
   * it is indistinguishable from that.
   *
   * Runs once on mount, and only when nothing has been chosen yet, so it can
   * never overwrite a real selection.
   */
  useEffect(() => {
    const typed = inputRef.current?.value.trim()
    if (typed && !value) {
      setQuery(typed)
      setOpen(true)
    }
    // Mount only: a later render must not re-adopt the input's own display value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Load Maps on first focus, not on page load: most visits never reach this
  // field, and the script is not free.
  useEffect(() => {
    if (open && placesEnabled()) void loadPlaces()
  }, [open])

  // Our own index, debounced. This is the one that runs for everyone: no key,
  // no per-search cost, and it answers in a few milliseconds from Postgres.
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2 || looksLikeMapLink(q)) {
      setIndexed([])
      setSearched(null)
      return
    }
    let cancelled = false
    const timer = window.setTimeout(async () => {
      const found = await searchPlaces(q)
      if (cancelled) return
      setIndexed(found.places)
      setSearched({ q, exact: found.exact })
    }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query])

  /**
   * Tell the owner what was not found — once the customer has stopped typing,
   * and once per search, so the list is places and not keystrokes.
   */
  useEffect(() => {
    if (!nothingFound) return
    const q = query.trim()
    const timer = window.setTimeout(() => {
      lastMissRef.current = q
      const key = normalise(q)
      if (reportedRef.current.has(key)) return
      reportedRef.current.add(key)
      void reportPlaceMiss({ q })
    }, 2500)
    return () => window.clearTimeout(timer)
  }, [nothingFound, query])

  /**
   * A pasted Google Maps link is read by the backend, which follows it and
   * returns the point. The fare still comes from that point, server-side.
   */
  useEffect(() => {
    if (!linkText) {
      setLink(null)
      return
    }
    let cancelled = false
    setLink("reading")
    const timer = window.setTimeout(async () => {
      const r = await resolveMapLink(linkText)
      if (cancelled) return

      if (r.ok && inQatar(r.lat, r.lng)) {
        // The link's own name for the place, else what they had just searched for.
        const name = r.name ?? lastMissRef.current
        onChange({
          kind: "place",
          place_id: `link:${r.lat},${r.lng}`,
          // English: the driver reads this off the job sheet.
          address: name ?? "Location from a map link",
          lat: r.lat,
          lng: r.lng,
        })
        // If we did not have this place, the owner now has its name AND where it is.
        if (name) void reportPlaceMiss({ q: name, lat: r.lat, lng: r.lng, via: "link", link_name: r.name })
        setQuery("")
        setPasted("")
        setOpen(false)
        setLink(null)
        return
      }

      // The link named a place but not where it is: keep the name, ask for a pin.
      if (!r.ok && r.reason === "no_location" && r.name && onUseTyped) {
        onUseTyped(r.name)
        setQuery("")
        setPasted("")
        setOpen(false)
        setLink(null)
        return
      }

      setLink(r.ok ? "outside_qatar" : r.reason)
    }, 300)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
    // `onChange` / `onUseTyped` are the parent's setters; re-running on their
    // identity would read the same link twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkText])

  // Ask Google as the customer types, debounced. Failures leave `places`
  // empty, which is simply the curated list.
  useEffect(() => {
    if (!placesEnabled()) return
    const q = query.trim()
    if (q.length < 3) {
      setPlaces([])
      return
    }
    let cancelled = false
    const timer = window.setTimeout(async () => {
      const ready = await loadPlaces()
      if (!ready || cancelled) return
      if (!sessionRef.current) sessionRef.current = newSession()
      const found = await suggest(q, sessionRef.current)
      if (!cancelled) setPlaces(found)
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query])

  // Clicking away closes the list without changing the selection.
  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [open])

  // Keep the active option in view when arrowing through a long list.
  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLLIElement>(`#${CSS.escape(optionId(uid, cursor))}`)?.scrollIntoView({ block: "nearest" })
  }, [cursor, open, uid])

  function chooseArea(area: Area) {
    onChange({ kind: "area", area })
    setQuery("")
    setPlaces([])
    setOpen(false)
    inputRef.current?.focus()
  }

  /**
   * Ends the billing session: the Place Details call is what bundles every
   * keystroke in this session into one charge, and the token is discarded
   * afterwards so the next search starts a new one.
   */
  async function choosePlace(s: PlaceSuggestion) {
    setResolving(true)
    const resolved = await resolvePlace(s.id)
    sessionRef.current = undefined
    setResolving(false)

    // Outside Qatar, or Google gave us no coordinates: treat it as unfindable
    // rather than pricing a point we do not trust.
    if (!resolved || !inQatar(resolved.lat, resolved.lng)) {
      setPlaces([])
      setQuery(s.main)
      return
    }

    onChange({
      kind: "place",
      place_id: resolved.place_id,
      address: resolved.address || [s.main, s.secondary].filter(Boolean).join(", "),
      lat: resolved.lat,
      lng: resolved.lng,
    })
    setQuery("")
    setPlaces([])
    setOpen(false)
    inputRef.current?.focus()
  }

  /**
   * A drawn area behaves like a searched place: it carries a point inside its
   * own outline, and the server prices from that point — which lands back in
   * the same zone. The id records which one it was.
   */
  function chooseZone(z: SearchZone) {
    onChange({
      kind: "place",
      place_id: `zone:${z.code}`,
      address: z.name_en,
      lat: z.lat,
      lng: z.lng,
    })
    setQuery("")
    setPlaces([])
    setOpen(false)
    inputRef.current?.focus()
  }

  /** A place from our own index: it already carries its coordinates. */
  function chooseIndexed(p: IndexedPlace) {
    onChange({
      kind: "place",
      place_id: `osm:${p.id}`,
      // English: the driver reads this off the job sheet.
      address: p.name_en,
      lat: p.lat,
      lng: p.lng,
    })
    setQuery("")
    setPlaces([])
    setIndexed([])
    setOpen(false)
    inputRef.current?.focus()
  }

  /** "Use what I typed": the name is kept, and the map is where they say where it is. */
  function keepTyped() {
    const name = query.trim()
    if (!name || !onUseTyped) return
    lastMissRef.current = name
    onUseTyped(name)
    setQuery("")
    setOpen(false)
  }

  function chooseAt(index: number) {
    const opt = options[index]
    if (!opt) return
    if (opt.kind === "area") chooseArea(opt.area)
    else if (opt.kind === "zone") chooseZone(opt.zone)
    else if (opt.kind === "indexed") chooseIndexed(opt.indexed)
    else void choosePlace(opt.place)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      if (!open) {
        setOpen(true)
        return
      }
      if (!options.length) return
      setCursor((c) => (e.key === "ArrowDown" ? (c + 1) % options.length : (c - 1 + options.length) % options.length))
      return
    }
    if (e.key === "Enter") {
      if (showList && options[cursor]) {
        e.preventDefault()
        chooseAt(cursor)
      }
      return
    }
    if (e.key === "Escape") {
      if (open) {
        e.preventDefault()
        setQuery("")
        setOpen(false)
      }
      return
    }
    if (e.key === "Home" && showList) {
      e.preventDefault()
      setCursor(0)
    }
    if (e.key === "End" && showList) {
      e.preventDefault()
      setCursor(Math.max(0, options.length - 1))
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        // Off on purpose: iOS capitalises and corrects place names into
        // nonsense ("Msheireb" → "Mushier"), which breaks the search.
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-expanded={showList && options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && options[cursor] ? optionId(uid, cursor) : undefined}
        aria-invalid={invalid || undefined}
        aria-label={label}
        placeholder={t("search.destination.placeholder")}
        value={display}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          if (value) onChange(null)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={clx(
          "min-h-touch w-full rounded-dd border bg-dd-surface px-3 text-base text-dd-ink",
          "placeholder:text-dd-muted focus:outline-none focus:ring-2 focus:ring-dd-focus focus:ring-offset-1 focus:ring-offset-dd-focus-gap",
          invalid ? "border-dd-danger" : "border-dd-line-strong"
        )}
      />

      {/* Announced to screen readers on every keystroke, not rendered visually. */}
      <p className="sr-only" role="status" aria-live="polite">
        {!showList
          ? ""
          : link === "reading"
            ? t("search.destination.linkReading")
            : nothingFound
              ? t("search.destination.notFound", { place: typed })
              : t("search.destination.results", { count: options.length })}
      </p>

      {/* One floating panel: what could not be found and what to do about it,
          then the list. The notice sits OUTSIDE the listbox — it holds a
          button and links, which do not belong inside role="option". */}
      <div
        hidden={!(showList && (isLink || nothingFound || options.length > 0 || resolving))}
        className="absolute z-50 mt-1 w-full rounded-dd border border-dd-line-strong bg-dd-surface shadow-float"
      >
        {isLink && (
          <div className="px-3 py-3 text-sm text-dd-ink-soft">
            <p className="font-medium">
              {link === "no_location"
                ? t("search.destination.linkNoLocation")
                : link === "outside_qatar"
                  ? t("search.destination.linkOutside")
                  : link === "failed"
                    ? t("search.destination.linkFailed")
                    : `${t("search.destination.linkReading")}`}
            </p>
            {link !== null && link !== "reading" && (
              <a
                href={whatsappLink(t("search.destination.whatsappMessage", { place: typed }))}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex min-h-touch items-center font-semibold text-dd-accent-text underline underline-offset-4"
              >
                {t("search.destination.whatsappCta")}
              </a>
            )}
          </div>
        )}

        {nothingFound && (
          <div className="px-3 py-3 text-sm text-dd-ink-soft" data-testid="destination-not-found">
            <p className="font-medium text-dd-ink">{t("search.destination.notFound", { place: typed })}</p>
            {onUseTyped && (
              <button
                type="button"
                onClick={keepTyped}
                className="mt-2 inline-flex min-h-touch w-full items-center justify-center rounded-dd bg-dd-accent px-3 text-center text-base font-semibold text-white"
              >
                {t("search.destination.useTyped", { place: typed })}
              </button>
            )}
            <p className="mt-2">{t("search.destination.pasteLink")}</p>
            <a
              href={whatsappLink(t("search.destination.whatsappMessage", { place: typed }))}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-touch items-center font-semibold text-dd-accent-text underline underline-offset-4"
            >
              {t("search.destination.whatsappCta")}
            </a>
            {options.length > 0 && (
              <p className="mt-1 border-t border-dd-line pt-2 text-sm font-semibold text-dd-ink">{t("search.destination.similar")}</p>
            )}
          </div>
        )}

      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={label}
        hidden={!showList || (!options.length && !resolving)}
        className="max-h-72 overflow-y-auto py-1"
      >
        {options.map((opt, i) => {
          const primary =
            opt.kind === "area"
              ? areaName(opt.area, language)
              : opt.kind === "zone"
                ? language === "ar"
                  ? opt.zone.name_ar
                  : opt.zone.name_en
                : opt.kind === "indexed"
                  ? (language === "ar" && opt.indexed.name_ar) || opt.indexed.name_en
                  : opt.place.main
          const secondary =
            opt.kind === "area"
              ? areaHint(opt.area, language)
              : opt.kind === "zone"
                ? undefined
                : opt.kind === "indexed"
                  ? opt.indexed.context ?? t(`place.kind.${opt.indexed.kind}` as never, {})
                  : opt.place.secondary
          return (
            <li
              key={
                opt.kind === "area"
                  ? opt.area.id
                  : opt.kind === "zone"
                    ? `z:${opt.zone.code}`
                    : opt.kind === "indexed"
                      ? `i:${opt.indexed.id}`
                      : `p:${opt.place.id}`
              }
              id={optionId(uid, i)}
              role="option"
              aria-selected={i === cursor}
              // Pointer down, not click: click fires after blur closes the list.
              onMouseDown={(e) => {
                e.preventDefault()
                chooseAt(i)
              }}
              onMouseEnter={() => setCursor(i)}
              className={clx(
                "cursor-pointer px-3 py-2.5 text-start",
                i === cursor ? "bg-dd-accent-soft text-dd-ink" : "text-dd-ink-soft"
              )}
            >
              <span className="block text-base font-medium">{primary}</span>
              {secondary && <span className="block text-sm text-dd-muted">{secondary}</span>}
            </li>
          )
        })}

        {resolving && (
          <li role="option" aria-selected="false" aria-disabled="true" className="px-3 py-2.5 text-sm text-dd-muted">
            {t("common.loading")}…
          </li>
        )}
      </ul>
      </div>

      {/* The same thing the search field does with a link, said out loud. It
          comes after the floating panel in the DOM, so an open list covers it
          rather than pushing it down the form. */}
      <div className="mt-2 flex items-center gap-3 text-sm text-dd-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-dd-line" />
        {t("search.destination.or")}
        <span className="h-px flex-1 bg-dd-line" />
      </div>
      <input
        id={`${id}-link`}
        type="text"
        inputMode="url"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-label={t("search.destination.linkPlaceholder")}
        aria-describedby={`${id}-link-status`}
        placeholder={t("search.destination.linkPlaceholder")}
        value={pasted}
        onChange={(e) => setPasted(e.target.value)}
        onFocus={() => setOpen(false)}
        className={clx(
          "mt-2 min-h-touch w-full rounded-dd border border-dd-line-strong bg-dd-surface px-3 text-base text-dd-ink",
          "placeholder:text-dd-muted focus:outline-none focus:ring-2 focus:ring-dd-focus focus:ring-offset-1 focus:ring-offset-dd-focus-gap"
        )}
      />
      <p id={`${id}-link-status`} role="status" aria-live="polite" className={clx("text-sm text-dd-ink-soft", pasted.trim() && "mt-1")}>
        {!pasted.trim() || isLink
          ? ""
          : !pastedIsLink
            ? t("search.destination.linkNotLink")
            : link === "no_location"
              ? t("search.destination.linkNoLocation")
              : link === "outside_qatar"
                ? t("search.destination.linkOutside")
                : link === "failed"
                  ? t("search.destination.linkFailed")
                  : t("search.destination.linkReading")}
      </p>
    </div>
  )
}

/**
 * A Google Maps or Apple Maps link, as a share sheet pastes it — sometimes with
 * the place's name in front. The backend decides which hosts it will actually
 * follow; this only decides whether to ask it.
 */
function looksLikeMapLink(text: string): boolean {
  return /https?:\/\/\S*(?:google\.[a-z.]+\/maps|maps\.google\.|goo\.gl|g\.co\/|maps\.apple)/i.test(text)
}

const optionId = (uid: string, index: number) => `${uid}-opt-${index}`

/** Lowercase, strip Arabic diacritics and normalise alef/ya forms so search is forgiving. */
function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[ً-ْٰ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    // Explicit ranges rather than \p{L}: the storefront's tsconfig targets
    // es5, where the unicode flag is unavailable.
    .replace(/[^a-z0-9؀-ۿ]+/g, " ")
    .trim()
}

/** Everything a customer might type to mean this area, in either language. */
function searchText(area: Area): string {
  return normalise([area.name_en, area.name_ar, area.hint_en, area.hint_ar, area.id.replace(/-/g, " ")].filter(Boolean).join(" "))
}
