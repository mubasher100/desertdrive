# Desert Drive — Airport Transfer Booking Platform

**Desert Drive Rent a Car** · desertdrive.qa · Doha, Qatar
*Explore with ease* — car rentals, chauffeur service, airport pickups, day tours.

A booking platform for airport transfers in Qatar. Built on Medusa v2, deployed across Railway (backend), Supabase (database) and Cloudflare Workers (storefront), with SkipCash as the payment gateway.

The customer flow is: pick a destination → see a fixed fare per vehicle class → enter flight and contact details → pay by card or choose cash to the driver → get a confirmed booking. **No account, no login, ever.**

> ## ⛔ Hard constraint: no Medusa Cloud
>
> This project is **fully self-hosted**. Do not use, suggest, install, or configure **Medusa Cloud** in any form — no `cloud.medusajs.com`, no `mcloud-*` tooling, no Cloud-only modules or env vars. Do not install the Medusa Cloud agent skills.
>
> Everything runs on Railway, Supabase and Cloudflare. If a Medusa doc page recommends Cloud, use the self-hosted path instead.

> ## 📱 Hard constraint: mobile-first
>
> **Every page must be mobile friendly.** The primary user is standing in an airport, or sitting in a hotel abroad the night before a flight, booking on a phone over roaming or hotel wifi. This is more phone-dominated than a normal ecommerce site, not less.
>
> Design and build at the small breakpoint first, then scale up — never desktop-down.
>
> **A grid child defaults to `min-width: auto`,** so a control with a wide intrinsic size pushes its column past its track and out of the card. iOS does exactly this to `input[type="time"]`, which is how the time field came to hang off the edge of the search widget on a phone (22 Sept 2026). `min-w-0` on the wrapper plus `appearance-none` on the input fixes it, and the OS picker still opens. Chromium does not reproduce it — this one needs a real device.
>
> Non-negotiables: no horizontal body scroll at any width, touch targets ≥44px, the entire booking form completable one-thumbed, a sticky primary action on the results and details steps, images sized for mobile bandwidth. **Check every change at 375px before calling it done.**

> ## 🎨 Branding
>
> The logo is supplied (`apps/storefront/public/brand/`) and is **monochrome**: ink `#111518`, a cool grey `#727c7e`, white. Text and surfaces come from it. The **one accent** is the owner's call (Sept 2026): **blue, `#0a4fb3`**, in the register of the reference but deliberately not Blacklane's `#0f63bd`. White text on it clears 7.55:1, so primary buttons are white-on-blue. Navy `#0b1f3a` is the dark hero surface. Keep the accent to primary actions, selected states and small highlights.
>
> Every colour, font and spacing token lives in **one file** — `apps/storefront/src/styles/brand.css` — with Tailwind reading them as CSS variables (`dd-*` classes), so a rebrand touches one file. Never hard-code a hex value in a component. Contrast ratios are computed and recorded in that file: the logo grey is **4.29:1 on white and fails AA for body text** — use `--dd-text-muted` for running text, `--dd-grey` for icons, large text and borders only. Ink, accent and navy are declared as `rgb(var(--x-rgb) / <alpha-value>)` so Tailwind opacity modifiers (`bg-dd-navy/70`) work — against a plain hex variable they silently do nothing.
>
> Fonts (owner's choice): **Geist** for body, **Google Sans Flex** for headings — the latter self-hosted from `src/fonts/` via `next/font/local` because it is newer than `next/font/google`'s list. **IBM Plex Sans Arabic** for both roles in Arabic; switched by `:lang(ar)`.
>
> Hero photo: daytime West Bay skyline from Wikimedia Commons, CC BY 4.0, credited in the footer and `public/images/CREDITS.md`. Replace with the owner's own photography when supplied; keep the credit line only as long as the CC image is used.

> ## ⚖️ Blacklane is a reference, not a target
>
> The design reference is [Blacklane's Doha airport transfer page](https://www.blacklane.com/en/countries/qatar/doha/airport-transfer/) (owner's choice, Sept 2026 — it replaced Booking.com). Take the **structure**: booking widget in the hero, USP strip, vehicle-class cards with seats and bags, service copy, how-it-works, footer. And take the register: black/white, restrained, professional.
>
> Two deliberate departures: their "By the hour" tab is out (hourly is v2) and replaced by the **From / To airport** toggle; and we show the **fixed price** once a destination is chosen, which they don't — that is our pitch.
>
> Do **not** take their logotype, name, copy, or photography. Cloned output is a scaffold for measurement, not a site to ship. The cloner template's own README prohibits impersonation, and so does this project.

---

## Stack & hosting topology

| Concern | Technology | Hosted on | Why |
|---|---|---|---|
| Booking engine + Admin | Medusa v2.18 (Node 20+) | Railway | Long-running Node process; Railway handles build, health checks, rollback |
| Database | PostgreSQL | Supabase (Singapore, `ap-southeast-1`) | Managed Postgres with a dashboard and backups |
| Cache / events / workflows / locks | Redis | Railway | Private-network Redis beside the backend; no public egress |
| Storefront | **Next.js 16** (App Router) | Cloudflare Workers via `@opennextjs/cloudflare` | Edge delivery, cheap, global |
| Destination lookup | Google Maps Platform — Places Autocomplete (New) | — | Address entry only. **Never** used to calculate a fare |
| Payments | SkipCash | — | Qatar Central Bank licensed; required for QAR card payments |
| Email | Resend **HTTPS API**, via Medusa's notification module | — | Booking confirmations and the signed lookup link. Never SMTP from Railway — see below |

**Request path:** Browser → Cloudflare Worker (storefront) → Railway (Medusa Store API) → Supabase (Postgres) + Railway Redis.

**Regions.** Railway has no Middle East region. Singapore (`asia-southeast1-eqsg3a`) is its closest Asia-Pacific option, and the Supabase project must sit in the matching region so the backend is not crossing an ocean to reach its own database. This pairing is proven — it is what the sibling Flowershop project runs on after a latency migration.

**This project shares nothing with Flowershop.** Its own GitHub repo, its own Railway project, its own Supabase project, its own Cloudflare Worker and R2 bucket. Different business, different data, independently handover-able.

---

## Repo layout

Turborepo monorepo with npm workspaces (`apps/**`).

```
desertdrive/
├── apps/
│   ├── backend/          @dd/backend  — Medusa API + Admin dashboard  → Railway
│   │   ├── src/
│   │   │   ├── api/          File-based HTTP routes (admin/, store/)
│   │   │   ├── modules/      Custom modules (data models + CRUD)
│   │   │   ├── workflows/    Business logic; all mutations go here
│   │   │   ├── links/        Cross-module links
│   │   │   ├── subscribers/  Event handlers
│   │   │   ├── jobs/         Scheduled jobs
│   │   │   ├── scripts/      seed-qatar.ts, seed-fleet.ts
│   │   │   └── admin/        Admin dashboard widgets & UI routes
│   │   └── medusa-config.ts
│   └── storefront/       @dd/storefront — Next.js (Medusa starter)  → Cloudflare
├── .agents/skills/       Medusa official agent skills (no Cloud skills)
├── .claude/skills/       Symlinks into .agents/skills
├── .github/workflows/    CI + storefront deploy
├── .mcp.json             Medusa docs MCP server
├── railway.json          MUST live at the repo root — see Deploys
└── turbo.json
```

---

## Commands

Run from the repo root unless noted.

```bash
npm install                     # install all workspaces
npm run dev                     # backend :9000, admin :9000/app, storefront :8000
npm run build                   # build both apps
npm run lint
npm run test

npm run backend:dev             # backend only
npm run storefront:dev          # storefront only
```

Backend-specific (from `apps/backend/`):

```bash
npx medusa db:migrate                        # run migrations
npx medusa db:generate <ModuleName>          # generate migration after a data-model change
npx medusa user -e <email> -p <password>     # create an admin user
npm run test:unit
npm run test:integration:http

npx medusa exec ./src/scripts/seed-qatar.ts  # region, currency, tax, shipping option
npx medusa exec ./src/scripts/seed-fleet.ts  # fare bands, vehicle products, add-ons
```

**Always run `npm run build` after backend changes** — it is the fastest way to catch type errors and bad workflow composition.

---

## Medusa v2 architecture rules

These are the rules that get violated most often. The full guidance lives in `.agents/skills/building-with-medusa/` — **load that skill before writing any backend code**, and load the matching `reference/*.md` for what you're building.

**Never bypass a layer:**

```
Module (data models + CRUD only)
  ↓
Workflow (business logic, validation, rollback)
  ↓
API Route (HTTP + Zod validation, no logic)
  ↓
Frontend (via Medusa JS SDK only)
```

- **All mutations go through workflows.** Never call a module service directly from an API route.
- **Only GET, POST, DELETE.** Medusa does not use PUT or PATCH.
- **Module names are camelCase.** Dashes cause runtime errors. (This is why the fare-band module is `fareBand`, not `fare-band`.)
- **No foreign keys across modules.** Use module links in `src/links/`, then run `db:migrate`.
- **Prices are stored as-is.** A 40 QAR fare is stored as `40`, not `4000`. Never multiply or divide by 100.
- **Workflow bodies are sync, non-arrow, and branch-free.** No `async`, no `await`, no arrow functions, no conditionals — use `when()` for branching and `transform()` for any data manipulation.
- **Query with `query.graph()`** for cross-module retrieval; use `query.index()` when you need to *filter* by a linked module's fields. Never filter linked data with JavaScript `.filter()`.
- **Frontends must use the Medusa JS SDK,** never bare `fetch()` — the SDK attaches the publishable key and auth headers that the API requires.

---

## The booking domain model

This is the part with no ecommerce equivalent. Read it before touching the backend.

### Vehicle classes are products; distance bands are variants

Three products, each with a single product option named **`Distance band`**:

The real fleet (owner's WhatsApp Business catalogue, Sept 2026). Capacities are sensible defaults **to be confirmed by the owner**:

| Product | Passengers | Bags | Band A |
|---|---|---|---|
| Toyota Rush | 4 | 3 | 100 |
| Family MPV *(model tbc)* | 6 | 4 | 120 |
| Hyundai H1 | 7 | 6 | 200 |
| Toyota Hiace | 12 | 12 | 180 |
| Tesla Model 3 | 3 | 2 | 300 |

Each product has one **variant per band**. Four bands × five vehicles = 20 variants, each carrying a real QAR price. Photos live in `apps/storefront/public/fleet/<handle>.jpg`, mapped in `src/lib/data/fleet-images.ts`.

**This is the whole point of the design.** The owner changes a fare in the Medusa admin and it is live within the cache window — no code, no deploy, no migration. Do not replace this with hard-coded prices, a config file, or a custom pricing engine.

Passenger and luggage capacity live on **product metadata** and drive the results page (a booking for 5 passengers hides the Sedan).

### The price list (owner's, 29 Sept 2026) — `src/data/price-book.ts`

Prices are **whole US dollars**, stored as the exact riyal equivalent: the owner priced in QAR, each figure was converted at the 3.64 peg and rounded **up** to the next dollar ($17 is charged as 61.88 QAR). The storefront prints whole dollars without cents and riyals to the fils.

| Area | Sedan | SUV | Large van | S-Class | V-Class |
|---|---|---|---|---|---|
| Downtown Doha (Msheireb, Souq Waqif, Al Sadd, Old Airport) | $17 | $22 | $42 | $179 | $207 |
| West Bay (to Katara and the Lagoon) · band A | $22 | $28 | $50 | $207 | $234 |
| The Pearl · Lusail Marina · Aspire Zone | $28 | $42 | $61 | $234 | $261 |
| North Lusail · band B | $42 | $61 | $77 | $261 | $289 |
| Education City | $42 | $61 | $77 | $289 | $316 |
| band C (40–75 km, e.g. Al Khor) — midpoint, not the owner's | $69 | $99 | $142 | $289 | $316 |
| Hilton Salwa · Al Ruwais · Sealine · band D | $97 | $138 | $207 | $316 | $344 |

Named areas are the owner's; Lusail Marina, Aspire and the four bands take "the nearest location's pricing", per the owner. Every outline is pinned by a unit test naming the hotels it must price.

> **⚠️ The book is applied ONCE, then the admin owns the prices.** `jobs/apply-price-book.ts` runs every five minutes, applies the book if the store's `metadata.price_book` differs from `PRICE_BOOK_VERSION`, and records it. After that every run is one read. Re-applying on every deploy would silently undo the owner's admin edits. **To publish a new list, edit the file AND bump the version.** By hand: `npx medusa exec ./src/scripts/apply-price-book.ts`.

### Distance bands are data, in a `fareBand` module

A small custom module — `fareBand` — with one model:

```
FareBand {
  code       // "A" | "B" | "C" | "D" — matches the variant's `Distance band` option value
  name_en    // "Doha & central"
  name_ar    // "الدوحة والمناطق المركزية"
  max_km     // upper bound, straight-line, from Hamad International
  rank       // evaluation order
}
```

Because `code` maps 1:1 onto the option value, resolving km → band → variant is an ordinary product query. No bespoke pricing code, no custom line-item prices.

**Starting values. Prices marked `tbc` are not yet supplied by the owner — ask before seeding.**

| Band | Straight-line km from DOH | Prices |
|---|---|---|
| A | ≤ 18.5 | the catalogue prices above |
| B | ≤ 40 | tbc |
| C | ≤ 75 | tbc |
| D | > 75 | tbc |

> The original brief's band A (Sedan 40 · SUV 65 · Minivan 80) is superseded by the catalogue. **Open question for the owner:** is the catalogue price flat regardless of destination? If so, set B–D equal to A in `seed-fleet.ts` and the band machinery simply never changes the price.

> **Band A is 18.5 km, not 20.** At 20 km, Lusail Marina (19.3 straight-line) fell
> inside band A while northern Lusail fell outside it, so two addresses a customer
> would both call "Lusail" priced differently. The owner's call was to price all of
> Lusail as band B. 18.5 rather than 18 or 19 because Education City (17.8) and
> Lusail Marina (19.3) are only 1.5 km apart — any boundary between them is tight,
> and 18.5 leaves the most room either side. Pinned in `geo.unit.spec.ts`.

> **⚠️ Haversine is straight-line distance and runs roughly 20–30% short of road distance.**
>
> The band boundaries above are expressed in **straight-line** km precisely because of this — a 25 km road trip is about 20 km as the crow flies. Before launch, calibrate every boundary against real routes: Lusail, Al Wakrah, Education City, Al Khor, Mesaieed, Dukhan, Al Zubarah. Get this wrong in the optimistic direction and every long fare is undercharged, permanently and silently.

### Searching for a place

The destination field suggests real places as you type — **everything OpenStreetMap names in Qatar**: districts and towns, hotels, restaurants, cafes, shops, offices, schools, universities, hospitals, clinics, mosques, parks, gyms, stadiums, metro stations, museums, named towers and compounds — from **our own copy of the data**, not a paid autocomplete.

This is the answer to "can customers search for any place, like on Google Maps". Google Places has no key-less tier: it is an API key plus per-session billing, permanently, and it would be the only recurring cost on the site. A copy of the country is a single weekly request that costs nothing to search, cannot be rate limited mid-booking, and keeps working when a third party does not. OSM's coverage of Qatari malls, hotels, landmarks and districts is good; small independent businesses are patchier — and for those, tapping the map works anywhere, which is the same answer Google would give for a villa on an unnamed street.

- `placeIndex` module, `GET /store/places?q=`, ranked so a name that *starts* with the query beats one that contains it, a district beats a hotel of the same name, and a short name beats a long one.
- **The route queries twice, a prefix pass and a contains pass.** With a few hundred rows "find anything containing the query, take 80, rank" was fine. At thousands it is not: "al" matches most of Qatar, the database returns an arbitrary 80, and ranking can only sort the arbitrary 80 — what the customer wanted may never be in the list at all.
- `annotate-places` names the district under each result, offline, from the districts in the index. Qatar has upwards of thirty branches of the same coffee chain; "Starbucks / Starbucks / Starbucks" asks the customer to guess, and a wrong guess is the wrong pickup point and the wrong fare. It is nearest-district-centre, not point-in-polygon, because OSM gives most Qatari districts as a labelled point with no outline — and it is only ever a subtitle. **The fare comes from the place's own exact coordinates, never from its context.**
- `export-places` writes the database back out as the committed snapshot. The database is what is actually correct — it has had every successful weekly refresh applied; the file has not.
- `ensure-place-index` runs hourly and enforces one invariant: **whatever is in the snapshot is in the database.** A deploy carries the file into the image but nothing writes it — the import is a weekly job and a manual command — so without this, raising the snapshot from 835 places to 8,341 left production answering from 835 until Sunday. It only ADDS rows missing by OSM identity, so it cannot undo a refresh, overwrite a correction or duplicate anything, and it also covers a restored backup or a fresh environment. Almost every run is one read that finds nothing to do.

> **⚠️ Streets are deliberately not indexed.** Qatari residential streets are numbered, and "Street 940" exists in a dozen districts as dozens of separate OSM ways. In a dropdown that means a customer picking the wrong one and being quoted the wrong district's fare, silently — and de-duplicating by name would make that certain rather than likely. A street address is what the map pin is for.
- **A committed snapshot (`src/data/qatar-places.ts`) is the floor**, written to the database *before* any network call. Without it a fresh deploy has an empty search box until the weekly job happens to succeed. It is a **TypeScript module, not JSON, because `medusa build` compiles TypeScript and does not copy data files** — checked, not assumed.
- `refresh-place-index` re-imports weekly and layers live results on top. A failed run changes nothing. `PLACES_SNAPSHOT_ONLY=1` loads the snapshot and skips Overpass — what a fresh database wants, and what pushing a corrected snapshot wants.
- Results are **de-duplicated after ranking**. OSM maps Nuaija three times and Al Bidda twice, as a point and as areas; the index is right to hold all of them, the dropdown should offer the name once.

> **`place=city` is not in `place~town|village|suburb`, and almost every large Qatari destination is a city.** Doha, Al Rayyan, Al Wakrah, Lusail, Dukhan, Mesaieed and Al-Shahaniya were absent from the index entirely until the selector admitted `city` — typing "Al Wakrah" found nothing and "Lusail" found three hotels. `city` and `island` are now kinds of their own, ranked above a district. If a place a customer would obviously type is missing, check its `place=*` value in OSM before assuming it is unmapped.

> **Overpass is a free, shared, frequently overloaded service.** It answers `count` queries and refuses `geometry` ones; it returns **200 with an HTML error page**, so check the content type and not just the status; it 429s if you ask more than a few times a minute; and `overpass.private.coffee` answers `curl` while timing out from Node's fetch. Hence: one union query per box (8 for the whole country, not 64), a pause between them, retries across mirrors, and a 60-second back-off on 429.

### When the search does not have the place (owner, 29 Nov 2026)

A customer typed "premier inn doha airport". We did not have it, and the dropdown offered Premier Paint, a car showroom and, at the top, **Premier Inn Hotel Education City**: one tap from the wrong hotel, the wrong fare and a driver at the wrong door. Four things came out of that.

- **The import skipped every place named only in English.** The selectors asked for `["name"]`; that hotel carries `name:en` and no `name`. About 1,000 places in Qatar are tagged that way, 77 of them hotels. `ENGLISH_ONLY_SELECTORS` asks for them too. If a place a customer would obviously type is missing, check its tags in OSM before assuming it is unmapped.
- **A near miss is never shown as the answer.** `lib/place-search.ts` judges every search: `exact` only if some row contains every word that matters (filler like "doha", "qatar" and "hotel" is not required). Otherwise only rows matching at least half the words survive, and `GET /store/places` returns `exact: false`. The storefront then says **"We couldn't find “X”"** and lists them under *Similar places*. A miss is served `no-store`, so a place the owner adds is found by the very next search.
- **Three ways on, all free** (the owner ruled out a Google key the same day):
  1. **Use “X” and mark it on the map.** The typed name is kept (`pendingName` in the search widget) and labels the next map pin. The pin prices the trip; the name is what the driver reads. A name alone cannot be priced, so there is still no destination until the pin is placed.
  2. **Paste a Google Maps link** into the same field (Apple Maps links work too). `POST /store/map-links` follows it and returns a point, never a price. Under the field there is also an "or" and a **Paste Google Maps link here** box, always visible (owner, 29 Nov 2026): the field accepting a link was only ever mentioned after a search had failed, so nobody with a link in hand knew.
  3. WhatsApp, as before.
- **Missing places** (admin, `/app/missing-places`): every search that found nothing, counted, newest first, with the point the customer marked if they marked one. The owner is told by feed and push the first time each one is searched. **Add to search** creates the place (`osm_type: "manual"`, so the weekly refresh can never touch or duplicate it) and it is searchable at once. *Add a place* does the same from nothing, which is how hotels are added by hand; *Remove* takes a manual place back.

> **⚠️ A customer's pin is a suggestion, never an automatic addition.** Put straight into the public search, one careless tap would quote the next customer the wrong fare under a real hotel's name. Adding is the owner's act, after checking the point on a map.

> **⚠️ Only coordinates written in a link's address are believed; the page is never read.** Checked against Google on 29 Nov 2026: a link that carries only a place id (`…/place/Name/data=!4m2!3m1!1s0x…`, which the Android app shares) returns a page whose only coordinates are a default view of wherever the request came from. For this server that is a point in the desert south of Doha. Such a link comes back as `no_location` with its name; the name is tried against our own index, and failing that the customer is asked for a pin with the name kept.
>
> The server is fetching a URL a stranger supplied, so `lib/map-link.ts` allows https and the map hosts only, **at every redirect hop**, follows a handful of hops by hand and reads no response body. Pinned by unit tests, including a redirect to `redis.railway.internal` that must not be followed.

`POST /store/place-misses` is the second public unauthenticated write on the site. It always answers the same, the workflow re-runs the search itself before recording (which is also why a place stops being reported once it is added), only place-like text is kept (`cleanMissQuery`: no links, emails, phone numbers or key mashing), and nothing about the caller is stored. `/privacy` says all of this in a paragraph of its own; `TERMS_VERSION` is `2026-11-29`.

### Priced areas beat distance bands

Bands price a ring around the airport, which answers "how far is it" and not "where is it". The Pearl is one place with one fare, but Porto Arabia and Viva Bahriya sit at different radii — so a customer picking their own villa can land in a different band from their neighbour on the next island. That is the problem zones solve (owner's ask, Sept 2026).

A `fareZone` row is a labelled polygon plus a `code`. The code is a pricing key exactly like a band code: it matches a `Distance band` product option value, so a zone is priced by ordinary variants the owner edits in the admin, with no new pricing machinery.

Resolution order in `resolve-quote`: **zone first, band behind it, per vehicle.** `listBandVehiclesStep` takes `codes: [zoneCode, bandCode]` and takes the first each vehicle actually has a priced variant for. So a zone can be drawn today and priced next week without taking anywhere off sale, and a zone can be priced for the cars that need it while the rest fall back to their band.

Overlaps are legal and useful — a compound inside a district prices differently from the district — so the **more specific zone must carry the lower `rank`**. Point-in-polygon is ray casting in `lib/geo.ts`, plate carrée: fine for a zone a few km across at Qatar's latitude, wrong for anything country-sized.

Drawn areas are also **searchable destinations**: `GET /store/zones` returns each one with a point guaranteed to sit inside its own outline (`representativePoint` — the area centroid, tested, because a centroid falls outside a concave outline and would then price by the surrounding band). So drawing "Viva Bahriya" makes it findable in the search box within the cache window, with no external place database and no per-search cost.

Drawn in the admin at **Priced areas**, on OpenStreetMap tiles through Leaflet — no API key, no per-view billing, and it keeps working if a Google key is ever revoked. The attribution line is a condition of the tiles; leave it.

> **⚠️ A free tile provider can start watermarking, and it will not look like an error.** The English map used CARTO for Latin labels, because OSM labels Qatar in Arabic. On 23 Sept 2026 CARTO began stamping **"API KEY REQUIRED"** across every tile of every style — still HTTP 200, so nothing threw, nothing logged, and no monitor would have caught it. It was reported by a person looking at a phone. Their free key does not fix it either: **CARTO's free tier is non-commercial only** and this is a booking site.
>
> The replacement is **OpenFreeMap** — the same OSM data, free for commercial use, no key, no request limits, and its Liberty style labels in `name:latin`. It serves vector tiles, so the two languages now take two paths on purpose: **Arabic keeps raster OSM through Leaflet**, where local-language labels are correct and cost a phone nothing extra, and **English loads MapLibre** (a deferred ~220 KB gzipped chunk; first-load JS is unchanged at 103 kB) and overrides every symbol layer's `text-field` to `name:latin`, because Liberty's default prints both scripts and that is twice the labels on a 375px screen. A failure anywhere in the vector path falls through to raster OSM — the pin, the tap and the drag are what book a trip and they work over any background.
>
> **maplibre-gl 6 needs its worker served by us** (security upgrade from 4.7, 29 Nov 2026). Version 6 is ESM-only and looks for `maplibre-gl-worker.mjs` beside its own file. Once bundled, that file is a hashed chunk with nothing beside it, so the map died with "Worker failed to load" and fell back to raster tiles without any visible error. `scripts/copy-map-worker.mjs` copies the worker into `public/vendor/` before every build and dev start, and `map-picker` points the library at it with `setWorkerUrl()`. The post-deploy check fetches that file. Also new in 6: there is no default export, and the Leaflet plugin (0.1) adds the style's own attribution unless it is given ours as `attributionControl.customAttribution`. **To check the vector map is really in use, look for a `.maplibregl-canvas` element and requests to `tiles.openfreemap.org`. A map on the screen proves nothing; the fallback is also a map.**
>
> `NEXT_PUBLIC_MAP_TILE_URL` / `_ATTRIBUTION` / `_SUBDOMAINS` still override English with a **raster** provider and skip MapLibre entirely, which is lighter on a phone and the path to take if a key for one is ever held.

> ## 🛰️ Satellite view, and the free-tier trap
>
> A **Satellite view** toggle sits under the map, for the case no place database can solve: a villa on an unnamed street, or Al Wakrah, where OpenStreetMap has **two shops mapped in the whole area**. Imagery is added OVER the street map, never instead of it, so a provider failing leaves the customer with a map rather than nothing. It is **hidden** unless `NEXT_PUBLIC_MAP_SATELLITE_URL` and `_ATTRIBUTION` are set — a dead control is worse than no control — so it ships invisible.
>
> **"Free" is not the question. "Free for commercial use" is.** This project has now been caught twice by a free tier that excludes commercial use — CARTO, then MapTiler — so check the licence, not the price, and record the answer here:
>
> | provider | free allowance | commercial on the free tier | verified |
> |---|---|---|---|
> | Esri World Imagery | — | **no** — key required *and* commercial excluded | 24 Sept 2026 |
> | MapTiler | 100k requests | **no** — personal/evaluation only | 24 Sept 2026 |
> | CARTO basemaps | — | **no** — non-commercial only; unkeyed tiles are watermarked | 23 Sept 2026 |
> | **Mapbox** | 50k map loads/month | **yes** — card required from day one | 24 Sept 2026 |
> | Sentinel-2 / NASA GIBS | unlimited | yes — but 10 m/pixel, where a villa is 1–2 pixels | 24 Sept 2026 |
>
> So there is no commercially-usable satellite layer without an account and a card. Owner's call; the toggle stays hidden until one is configured.
>
> The lesson generalises: **a third-party tile URL is a dependency with terms that change under you.** Check what a tile actually looks like, not just that it returned 200.

### Availability: one car, one moment

A vehicle is not stock on a shelf — the same Rush is sellable at 06:00 and again at 14:00, but not twice at 06:00 — so Medusa's inventory module is the wrong shape. The `bookingSlot` module holds one row per vehicle per pickup, written **during checkout** (before the cart completes, and before the customer leaves for SkipCash), under a Redis lock keyed per vehicle so two simultaneous payments cannot both take the last car.

- `units` on a vehicle's product metadata says how many of that car exist. Seeded at **1**; the owner edits it in the admin.
- `BOOKING_SLOT_MINUTES` (default **120**) is how long one transfer ties a car up, either side of the pickup. `BOOKING_HOLD_MINUTES` (default **30**) is how long an unpaid hold survives.
- A hold carries `expires_at` and stops counting the moment it lapses, so an abandoned checkout frees the car immediately; `order.placed` stamps `order_id` and clears the expiry (the slot id rides on `cart.metadata.booking_slot_id`, which Medusa copies onto the order — an order has no `cart_id` column). `order.canceled` deletes the row, which is what puts the car back on sale.
- `POST /store/quotes` takes an optional `pickup_at` and returns `available` per vehicle. Unavailable cars are shown greyed out rather than hidden — a card that vanishes reads as a bug, "booked at this time" reads as a fact.

> **Both numbers above are assumptions, not the owner's stated rules.** Confirm the slot length and the real unit count per vehicle before launch.

### Booking notice (owner's rules, 12 Nov 2026 — were 12 h / 24 h from 30 Sept)

**Standard cars: 0 — any time from now. S-Class and V-Class: 36 hours.** The backend reads the standard minimum from **`STANDARD_MIN_LEAD_MINUTES`** (default 0), a new name on purpose: the old `MIN_LEAD_MINUTES` may still sit on Railway at 720 and would silently have kept 12 hours — it is no longer read, delete it. `LUXURY_36H_FROM` holds luxury carts created before the change to the 24 hours they were quoted under, so none is refused after being charged.

The paragraph below describes the 30 Sept rules; the mechanism is unchanged, only the numbers.

**(30 Sept) Standard cars: 12 hours. S-Class and V-Class: 24 hours.** Inside that, a pickup cannot be booked online and the customer is sent to WhatsApp. The standard minimum is checked in the widget and on results ("Minimum booking time is 12 hours before pickup"); the luxury minimum is **per vehicle**: `/store/quotes` returns each car's `min_lead_minutes` and `lead_ok`, and a luxury card inside 24 hours is greyed with "Luxury vehicles must be booked at least 24 hours in advance" while the standard cars stay bookable. `CLASS_MIN_LEAD_HOURS` in `lib/fare-units.ts` sets the 24; a product's `min_lead_hours` metadata overrides it from the admin, never below the standard. Both are enforced at cart completion; `NOTICE_RULES_FROM` holds carts from before the change to the old 6 hours.

**The 2× short-notice fare below is OFF** (`SURGE_MULTIPLIER` defaults to 1). It applied 6–12 hours out, and a 12-hour minimum leaves nothing in that window, so the owner dropped it. The machinery and its tests are kept; set `SURGE_MULTIPLIER=2` and a `SURGE_WINDOW_MINUTES` above the minimum to bring it back.

### Short-notice fare (owner's rule, 28 Sept 2026 — switched off 30 Sept)

Under **6 hours'** notice a pickup cannot be booked online. Under **12 hours** it costs **2× the fare**. Priced **per leg by that leg's own notice**: tonight's pickup with a return next week is 2 + 1 = 3 fares, not 4.

It is expressed as **fare units** — the vehicle line's quantity — exactly as a return always doubled the fare. So the variant price the owner edits stays the one price, and the multiplier never becomes a second price to keep in step. `lib/fare-units.ts` holds the rule; `POST /store/quotes` returns `fare_units`, and each vehicle's `amount` is ONE fare. The results page explains it above the prices, each card shows "2 × $28.85", and the summary, email and job sheet carry `short_notice`.

> **⚠️ There is a cliff at 12 hours** — 11h59m costs twice 12h01m. The owner chose it knowingly; a taper is a change to `unitsForLeg` only. Pinned by a unit test so it is not "fixed" by accident.

**Enforced at cart completion**, alongside card-only: the 6-hour minimum (which previously lived only in the storefront, so the raw Store API took a booking twenty minutes out) and the fare units on the vehicle line. Judged against the cart's **creation** time with ten minutes' grace, never "now" — on the card path completion runs after SkipCash has charged, and a customer who crossed the 12-hour line on the payment page has already paid the price they were shown. `SHORT_NOTICE_ENFORCED_FROM` skips the fare check for carts from before both halves of the deploy were live; it is inert after 28 Sept 2026 22:00 UTC and can be deleted.

Backend env: `STANDARD_MIN_LEAD_MINUTES` (0), `SURGE_WINDOW_MINUTES` (720), `SURGE_MULTIPLIER` (1 — off). The storefront's `NEXT_PUBLIC_MIN_LEAD_MINUTES` (0) must match the first.

### Add-ons

Separate single-variant products flagged `add_on: true` on metadata, added to the same cart: child seat, extra waiting hour, meet & greet sign, extra luggage. Chosen on the **details** step, with a stepper rather than a checkbox — "two child seats" is a different car preparation from one, and the driver finds out from that number.

`GET /store/add-ons` returns the priced ones. **An add-on with no price is not returned**, which is also how one is taken off sale: clear the price in the admin and it stops being offered, with no code change and no deploy. It is why an unpriced add-on falls through silently rather than appearing at zero.

The browser posts variant ids and quantities and nothing else. `priceAddOns` discards ids the server does not sell and clamps every quantity to that add-on's own `max_quantity`, so a hand-written request body buys exactly what the owner put on sale.

They ride on the cart **twice, on purpose**: as real line items, which is what charges the money, and flattened onto `cart.metadata.add_ons`, which is what the job sheet, the confirmation email and the booking summary read. A driver needs "2 × Child seat" beside the flight number, not reconstructed by walking the order's lines and working out which of them were vehicles.

**Not multiplied by legs.** A child seat is fitted for the trip; the customer is not buying a second one for the way home. A per-leg extra would be a flag on the add-on, not a rule in the cart.

**One add-on collects input.** `meet-and-greet` carries `collects: "sign"` on its metadata, so the storefront renders a checkbox plus the words for the board, instead of a stepper. **It is free** (owner, 2 Nov 2026) — priced at 0, not unpriced, because an unpriced add-on is off sale; the picker prints "Free". `priceAddOns` **drops a sign with nothing written on it rather than charging for it** — a blank board helps nobody, and the form is not the thing that enforces it.

> **The sign picture was removed from the storefront on 2 Nov 2026** (owner). The form, its strings and the storefront's `/api/sign-image` relay are gone; the backend's `POST /store/sign-image` below is still deployed and still guarded, but nothing calls it. Remove it too unless the picture is coming back.

The picture went through `POST /store/sign-image` — **the only public, unauthenticated write on the site**, and everything about it follows from that:

- **the bytes decide the type**, never the client's `Content-Type` or filename (`sniffImage`)
- three raster formats, and **never SVG** — it is XML that can carry `<script>`, and these URLs are opened by the owner while logged into the admin. Pinned by a unit test that must keep failing for SVG
- the stored name is generated server-side; the client's filename is discarded rather than sanitised
- 5 MB, plus a per-IP hourly cap so the bucket cannot be used as free storage
- the storefront then keeps **only a URL our own endpoint produced** — origin equality, parsed, not `startsWith` — because that URL ends up on the order and in an email the owner clicks

> **⚠️ Multer's `parts: 1` rejects a single well-formed upload** with `LIMIT_PART_COUNT`, so the endpoint returned 500 for *every* request and none of the validation below it ever ran. It is `parts: 2`; `files: 1` and `fields: 0` are what actually constrain it. And **Medusa does not support Express's 4-argument error handler** — it wraps every middleware and calls it `(req, res, next)`, so an `(err, req, res, next)` function gets the request as its `err` and dies with "next is not a function". Multer is therefore invoked by hand and its error handled in its own callback.

> **Uploads are configured or refused, never degraded.** The file module is registered only when `UPLOADS_S3_*` is set, and the route refuses otherwise. Medusa's default writes to disk, and **Railway's filesystem is ephemeral** — the picture would survive until the next deploy and then vanish, leaving a booking that was paid for with a sign the driver cannot print. The storefront hides the picture control when `NEXT_PUBLIC_UPLOADS_PUBLIC_URL` is unset; the sign's text works either way.

> **Only the child seat ($5, 18.20 QAR) and the meet & greet sign (free, 0) are on sale.** The other two are `null` in `seed-fleet.ts` and therefore invisible.
>
> **A one-off change to production data goes in `scripts/data-patches.ts`,** applied once by `jobs/apply-data-patches.ts` and recorded in the store's `metadata.data_patches`. That is how the sign became free in production. Not by bumping `PRICE_BOOK_VERSION`: that re-applies the WHOLE book and silently undoes every fare the owner has edited on the Prices page. **`seed-fleet.ts` must be run against production for the child-seat product to exist there** — deploys run migrations, not seeds.

### Booking details ride on metadata

There is no `Booking` table in v1. A booking **is** a Medusa order, with the trip on `cart.metadata` (carried onto the order) and anything per-vehicle on line-item metadata.

Fix these key names now, because the storefront, the confirmation email and the admin Bookings screen all have to agree:

```
cart.metadata = {
  direction,             // "arrival" | "departure"
  pickup_at,             // ISO 8601, with an explicit +03:00 offset — Qatar does not observe DST
  return_at,             // ISO 8601 on a return booking, null on a one-way
  legs,                  // 1 or 2. Also the line-item quantity, which is what doubles the fare
  flight_number,         // required on arrivals, optional on departures
  passengers,
  luggage,
  place_id,              // Google Places id for the non-airport end of the trip
  address,               // formatted address as shown to the customer
  lat, lng,
  band_code,             // resolved SERVER-SIDE
  distance_km,           // resolved SERVER-SIDE
  contact_name,
  contact_phone,         // E.164
  contact_email,
  notes
}
```

### Two rules in bold

**A searched address carries coordinates from the browser; a curated area does not.** `Destination` is two shapes for that reason — `{kind:"area"}` coordinates were reviewed by this project, `{kind:"place"}` coordinates arrived through the customer's browser. Both are priced the same way, server-side from lat/lng, but a browser-supplied point is first checked against a box around Qatar (`inQatar`) so a tampered URL cannot price a trip to Paris against a Doha band.

**The fare is resolved server-side, always.** A `POST /store/quotes` route takes `{ lat, lng, passengers, luggage }` and returns the resolved band plus the priced variants. The client never tells the backend which band applies, which variant to use, or what it costs — that is a price field in devtools. The client sends coordinates; the server decides everything else and re-validates on add-to-cart.

```ts
// Haversine, in the backend. R = 6371 km.
// Hamad International ≈ 25.273 N, 51.608 E — VERIFY before committing;
// every fare in the system keys off this single point.
const R = 6371
const toRad = (d: number) => (d * Math.PI) / 180
const a =
  Math.sin(toRad(lat2 - lat1) / 2) ** 2 +
  Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lng2 - lng1) / 2) ** 2
const km = 2 * R * Math.asin(Math.sqrt(a))
```

**Medusa's checkout expects a shipping method.** Nothing is being shipped, but `completeCart` will not proceed without one. Create a **zero-cost `No delivery` shipping option** on a Qatar service zone in `seed-qatar.ts` and select it silently during checkout. This is deliberate, it is load-bearing, and it must not be "cleaned up" by a later refactor. (If the vehicle products end up configured as non-shippable, verify whether it is still required before removing it — do not assume.)

---

## Store configuration

Seeded by two **idempotent** scripts in `apps/backend/src/scripts/`. Both are safe to re-run.

`seed-qatar.ts`:
- **Region:** Qatar · country code `qa` · currency **QAR** (store default)
- **Delete the starter's Europe/EUR region** — `qa` must be the only region
- **Tax region:** `qa` at 0%. Qatar has no VAT on most goods, but the region must exist or checkout cannot calculate totals
- **Fulfillment:** a Qatar service zone with the zero-cost `No delivery` shipping option
- **Sales channel + publishable API key**, linked

`seed-fleet.ts`:
- Fare bands, the three vehicle products with their band variants and prices, the add-on products

> **⛔ Never create a `src/migration-scripts/` seed.**
>
> The Medusa starter ships `initial-data-seed.ts`, which builds a European store. **Delete it.** Medusa records executed migration scripts **by filename**, and local dev runs the `.ts` while a production build runs the compiled `.js` — different names, so it re-runs on every single deploy and keeps resurrecting the Europe region. Everything goes in `src/scripts/`, invoked explicitly with `medusa exec`.

---

## The booking funnel

Five steps. Build them in this order.

**1 · Home** — the search widget is *in* the hero, not below it:
- Direction toggle: **From the airport** / **To the airport**
- The non-airport end: a **type-to-search combobox**. **The list appears only once something is typed** (owner, 2 Nov 2026) — tapping in used to drop every area over the form, which read as a menu rather than a search box. With `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` set, Google Places suggestions (Qatar only, addresses in English for the driver) are merged **above** the curated areas, so a guest can type their hotel or street rather than finding the nearest district. With no key — or a blocked, slow or failing Maps script — the curated list is exactly what it was. Free text neither source knows offers WhatsApp with what they typed rather than an error.
- An optional **return leg**: same vehicle, same address, opposite direction, as one booking with two legs. The fare is the one-way fare twice — there is no return discount unless the owner sets one. Both legs are held together by the availability guard, and a vehicle busy on *either* leg cannot take the booking.
- **A map under the field, always visible, working both ways.** Searching moves the pin so the customer sees what they picked; tapping or dragging the pin sets the destination, which is the only way to express a villa on an unnamed street. Leaflet on OpenStreetMap tiles: no API key, nothing billed per view. It loads *after first paint* (`requestIdleCallback`, timeout fallback for Safari) with its height reserved, so it costs neither LCP nor layout shift — measured at 612 ms LCP, 0 CLS. The pin's coordinates price the trip and ride onto the booking, so the admin card and the confirmation email both carry a maps link the driver can navigate to. The marker is an inline SVG `divIcon`: Leaflet's default points at image files a bundler does not serve and renders broken.
- Date, time, passengers — bounded by the **lead time**: a pickup must be at least `NEXT_PUBLIC_MIN_LEAD_MINUTES` (default **720** — the owner's twelve hours, 30 Sept 2026; 24 for the luxury classes, per vehicle) away. Checked in the widget, again on the results page (a page can sit open for an hour), and finally server-side before a cart is created. A time in the past and a time inside the window get different words: one is a mistake, the other is a booking we would still like by phone.
- Trust strip (licensed drivers, flight tracking, free waiting, fixed price)
- Service cards, how-it-works, fleet, FAQ

**Loading screen and start-from-a-car (owner, 9 Nov 2026).** Every step has a `loading.tsx` rendering `BookingLoader` (logo, spinner, "Finding your prices…"), and the two server-action buttons — *Continue to payment* and *Pay* — cover the page with its `overlay` form while they run, so nothing is tapped twice. Home's car cards have **Choose this car**: a client event (not a URL parameter — home is prerendered and must stay cacheable) tells the search widget, which shows "Car: SUV · Change car" and sends `car=<handle>` to results, where that car is preselected if it is bookable. The map jumps to a picked place **without animation**: a Leaflet zoom animation finishes on a 250 ms timer that outlives the map once the loading screen unmounts it, and throws `reading '_leaflet_pos'`.

> **Creating the booking is ONE create-cart call** carrying the metadata, the vehicle, the extras and both addresses, then the shipping-option lookup and the `No delivery` method — 3 round trips to Singapore, down from 6 + one per extra (9 Nov 2026). Do not split it back into per-item calls.

**2 · Results** — the three vehicle classes valid for the resolved band and passenger count. Price, capacity, bags, what's included. Cheapest first. The fare shown here is the fare charged — say so explicitly on the page.

**3 · Details** — flight number (required on arrivals, optional on departures), contact name / phone / email, pickup notes, add-ons.

**Currency.** Prices are browsed in **US dollars** everywhere — home fleet, results, details, add-ons — and riyals appear only at **checkout** (the payment step's "Charged as X QAR") and on the receipt, because QAR is what the card is actually charged. The catalogue stays in QAR; USD is `qar / 3.64`, the Qatar Central Bank peg, in `lib/util/money.ts` and mirrored in the email template.

**4 · Payment** — **card only**, via SkipCash. The owner removed cash to the driver on 27 Sept 2026, and it was deleted rather than hidden: a server action that still exists is one that can still be invoked.

> **⚠️ Card-only is enforced at cart completion, not just in the UI.** Removing the cash button left the manual provider on the region, and Medusa's public Store API would complete a cart with it — a confirmed booking of any vehicle with **no money taken**, one curl command away. Likewise the 1 QAR test vehicle is a *published* product, and `/store/quotes` hiding it is advice, not a gate: the raw API would cart it and complete it. Both were verified exploitable against a local backend. `workflows/hooks/complete-cart.ts` hooks `completeCartWorkflow.hooks.validate` — the one step every path to an order passes — and refuses any non-SkipCash payment session, and any cart holding the test vehicle without `metadata.test_proof` (a SHA-256 of `TEST_BOOKING_KEY`, never the key itself). Logic in `lib/completion-rules.ts`, unit-tested. **Any rule that matters must live here, not in the storefront.**

What stayed is the admin's *Mark cash collected*. Bookings taken before the change, and any the owner takes by phone, still settle in cash and still need it.

The card confirms **instantly** — there is no ops-accept step; the owner manages capacity by hand and commits to every booking taken. With no second way to pay, the provider being unavailable is a dead end rather than a degraded path, so the page says so and offers WhatsApp, where a person can take the booking.

**5 · Confirmed** — full booking summary, reference `DD-{display_id}`, add-to-calendar, WhatsApp contact.

### The owner's admin (21 Oct 2026)

The admin is cut down to **Bookings and Prices** (`admin/lib/simplify.ts` hides the other menu links with a stylesheet and lands `/app` and `/app/orders` on `/app/bookings`; Medusa has no setting for either). Hidden, not removed: "Full order details" still opens Medusa's order page. Mobile-first: cards, not tables, with 44px buttons.

- **Every booking emails the office** (`OWNER_NOTIFY_EMAIL`, default `desertdrivetransportation@gmail.com` — Yuvraj's call, 26 Oct 2026) with an *Open booking* link to `/app/bookings/:id`, a *Message on WhatsApp* button (no call button — the owner prefers WhatsApp), and reply-to set to the customer. The customer email and the office email are sent independently, so one failing does not stop the other.
- **A paid booking is confirmed — there is no confirm step** (owner, 26 Oct 2026). The office email is the cue to allocate a driver, by hand. The badge reads *Confirmed* once the card is captured, *Not paid* before.
- **Cancel / Record refund** are buttons on the booking page and write `booking_status`, `cancelled_*`, `refunds[]` and `refunded_total` onto order metadata (`lib/booking-status.ts`, `workflows/bookings/update-booking.ts`). Cancel also deletes the booking slot, which puts the car back on sale. **This is not Medusa's order cancel on purpose**: that would ask the SkipCash provider to refund, and the provider refuses refunds through the API. A refund is sent from the SkipCash portal and *recorded* here, capped at what was paid.
- **Prices** (`/admin/price-table`) is every area and band × every car in whole US dollars, converted ×3.64 to the stored riyals server-side. It writes the same variant prices the price book does.
- There is **no login lockout** — the owner's explicit call.
- **Download WhatsApp offers list** (Bookings page) — a CSV of everyone who ticked *Send me offers on WhatsApp* under the phone number on the details step (owner, 2 Nov 2026): one row per number, latest opt-in wins, cells made formula-safe (`lib/whatsapp-optins.ts`). The tick is optional and unticked by default, and is stored as `whatsapp_offers` + `whatsapp_offers_at` on the booking; `/privacy` describes it and how to opt out.

### Email and the owner's notifications (18 Nov 2026)

> **⚠️ Railway blocks outbound SMTP (25/465/587) below its Pro plan.** Email went to `smtp.resend.com:587` and timed out, so **every customer confirmation and every office alert failed** — found when DD-13 (17 Nov) arrived with no email to anyone. The booking itself completed and looked fine, because a failed email never touches an order, and the admin's *Send test email* showed only "An unknown error occurred." (Medusa replaces every 500's message). Email now goes over **Resend's HTTPS API** (`modules/smtp-notification`), picked automatically when the SMTP settings point at Resend, so production needed no new variable. Do not move it back to SMTP while the backend is on Railway Hobby.

- **The office alert also goes to info@desertdriverental.com** (owner, 18 Nov 2026), as do the "paid but not booked" alarms. It is a BCC on the same send to `OWNER_NOTIFY_EMAIL`, so both inboxes get it at the same moment and any retry carries it again. Set `OFFICE_ALERT_COPY_TO` to another address, or to `none` to stop it. Customer confirmations are **not** copied: the owner asked for that and corrected it the same day.
- **Every email is recorded against its booking** (`resource_id` = order id) by `lib/booking-emails.ts`, shared by `order.placed` and **Resend emails** on the booking page, which shows *Sent / Not sent / No record* per email with the reason. Bookings before 18 Nov have no record.
- **The admin has a Notifications panel** at the top of Bookings, fed by Medusa's `feed` channel (`notification-local` provider, always registered): *New booking DD-n* for every order, and *… did not send* with the reason for every failed email. Polled every 30 s, with a chime while open. The same rows appear under Medusa's own bell. This exists because email is not a reliable alert, and with no minimum notice a pickup can be minutes away.
- **Push notifications, with the admin closed** (owner, 18 Nov 2026). **Turn on notifications** subscribes the device to web push; every feed entry is also pushed (`lib/push.ts`, `web-push`), and tapping it opens the booking. The admin is an installable app (*DD Bookings*): `admin/lib/pwa.ts` injects the manifest (`GET /push/manifest`) and registers the service worker (`GET /push/sw`, served with `Service-Worker-Allowed: /app/` so it controls the admin from outside `/app`). **iPhone only allows web push for a site added to the Home Screen and opened from there (iOS 16.4+)**, and the panel says so on an iPhone in Safari; Android Chrome works anywhere. The VAPID key pair is generated on first use and kept in the `webPush` module (`VAPID_PUBLIC_KEY` / `_PRIVATE_KEY` override it) — **changing it silently drops every device**, so do not rotate it casually. Push services are HTTPS, so Railway does not block them. Dead subscriptions (404/410) are deleted on the next send.
- **Emails are retried until they go** (owner: "the emails must come through, no matter what", 18 Nov 2026). `jobs/booking-safety-net.ts` runs every 5 minutes. Any booking from the last 3 days whose customer confirmation or office email **failed**, got **stuck at pending** (10 min), or was **never attempted** (order.placed lost to a restart: then it is also announced as a new booking) is sent again. Only the missing email is resent. It backs off from 5 minutes to 8 hours, 10 tries over about a day. It stops an hour after the pickup and never touches bookings from before email was recorded (`EMAIL_RECORDS_FROM`, so DD-13 and earlier are not mailed late). The owner hears about a failure once, when it first happens ("…will be tried again automatically"), and again only if every try fails. Rules and tests are in `lib/booking-safety-net.ts`.
- **Paid but not booked.** The same job asks SkipCash about every unfinished cart with a SkipCash payment from the last 15 min to 6 hours. A customer can pay and never become a booking: the tab closed before the return page, the webhook was lost, or completion threw. If SkipCash says paid, the job **completes the cart itself**, through the same rules as the return page. That is idempotent: a cart that already has an order returns that order, and no duplicate is made (verified). If completion fails, the office gets a feed entry, a push and a **"Action needed: … paid … but has no booking"** email, once per cart. ⚠️ A failed completion makes Medusa replace the paid payment session with a fresh one, so the alert carries the SkipCash payment id. Do not rely on finding it on the cart afterwards.
- Errors are put into words in `lib/email-failure.ts`; *Send test email* answers 502 with that sentence instead of throwing.

### Booking lookup without an account

The confirmation email carries a **signed link** back to the confirmation page: an HMAC of the order id using `BOOKING_TOKEN_SECRET`. Unguessable, no password, no account.

This matters more than it looks. A booking holds a phone number, a flight number and a home address. A short reference like `DD-4821` plus a phone number would be brute-forceable; a signed token is not.

### Pages that are launch blockers, not filler

**Terms & Conditions · Cancellation & Refund policy · Privacy policy · Contact.**

SkipCash merchant onboarding and the card schemes expect a publicly visible refund policy. Treat these as part of shipping, not as content to add later.

---

## Google Maps integration

Places Autocomplete (New) on the destination field, restricted to `country: 'qa'`. Address entry only — **it never calculates a fare**.

**Session tokens are a billing mechanism, not an optimisation.** One token per autocomplete-then-select cycle:

- Autocomplete requests within a session that ends in a Place Details call are billed as one session rather than per keystroke.
- **Reusing a token across multiple Place Details calls invalidates the session** and reverts every autocomplete request in it to per-request billing.
- Ending a session with a **Place Details Essentials (IDs only)** call has the same effect — because that request isn't charged, all the autocompletes fall back to per-request pricing. Request the fields you actually need (`location`, `formattedAddress`, `id`).

See [Autocomplete and session pricing](https://developers.google.com/maps/documentation/places/web-service/session-pricing).

**Restrict the key.** The browser key is public by necessity. Restrict it by **HTTP referrer** and to the **Places API only**. If server-side Google calls are ever added, issue a separate IP-restricted key — never reuse the browser one.

**The funnel must survive Google failing to load.** A blocked, throttled or slow Maps script must not take down the only revenue path on the site. Fall back to a curated `<select>` of Qatar areas, each pre-tagged with a band code, and keep it in the codebase as a first-class path — not a stub. Test it by blocking `maps.googleapis.com` in devtools.

---

## Localization (English + Arabic)

**Locale lives in the URL,** as the first path segment carrying language *and* country: `/en-qa/...`, `/ar-qa/...`. Not a cookie — prerendered pages cannot read one during static generation, so every cached page would ship the default language. In the URL each locale gets its own prerendered variant and the cache still works. A bare country (`/qa/...`) redirects to the default locale rather than 404ing.

Put parsing in one module (`src/lib/util/locale.ts`): `parseSegment`, `buildSegment`, `countryOf`, `localeOf`, `isRtl`, `segmentsFor`, `alternatesFor`. **Anything talking to the Store API wants `countryOf(segment)`, never the raw segment.**

**Strings** live in `src/lib/i18n/dictionary.ts`, keyed by a flat dot-namespaced string. Server components call `getTranslations(segment)` with the segment passed down from the locale layout; client components call `useTranslations()`, which reads the segment from `useParams`. No provider, no context — the segment is already in the URL that rendered the page. Missing keys fall back to English rather than rendering a raw key.

**Translate the catalogue too.** Three vehicle names, four band names and a handful of area names is a short fixed list — translate it properly, in `name_ar` fields on the models. Interface copy and content copy are both in scope.

Exception: **form values the driver reads off the booking stay English** — area names on the printed job sheet, time windows. The driver reads them aloud at 4am.

### Four things that will bite

- **`lang` and `dir` must be set twice, on purpose.** An inline script in the root layout sets them before first paint (the root layout gets no route params, and an effect would flash the wrong direction). A `DirectionSync` component in the locale layout then keeps them in step on client-side navigation — the inline script runs once per document load, so without it a language switch re-renders in Arabic while the page stays `dir="ltr"`. Browser back/forward hits the same path, so a hard-navigating switcher would not cover it either.
- **Tailwind's logical properties (`ps/pe`, `ms/me`, `start/end`) mirror off `dir` automatically. Its transform utilities do not.** `-translate-x-full` is physical — a side menu will sit correctly on the right in Arabic and still fly in from the left until you flip the sign explicitly.
- **Arabic wording should follow conventional Gulf usage**, not literal translation of the English. Look at how [Floward](https://floward.com/ar-qa) and local transport sites phrase things.
- **Arabic numerals:** use Western digits (`40 ر.ق`) for prices and times. Eastern Arabic numerals are correct but unconventional in Qatari e-commerce and read as unfamiliar.

> Any Arabic copy written without a native reviewer must be checked before launch. Say so, don't quietly ship it.

---

## Caching & performance

Three layers, all configured in `apps/storefront/open-next.config.ts`:

| Layer | What it does |
|---|---|
| R2 incremental cache | Persistent store for prerendered pages and fetch results. Without it every Worker isolate re-renders from scratch |
| `withRegionalCache` | Cloudflare Cache API in front of R2, per datacentre. R2 is a network round trip |
| `enableCacheInterception` | Serves a prerendered page without booting the full Next.js server. Safe only because the site does not use PPR |
| `doShardedTagCache` | Sharded Durable Objects, SQLite-backed. **This is what makes `revalidateTag` do anything** |

Baseline configuration:

```ts
incrementalCache: withRegionalCache(r2IncrementalCache, {
  mode: "long-lived",
  bypassTagCacheOnCacheHit: false,   // Next 16 — see below
}),
tagCache: doShardedTagCache({
  baseShardSize: 4,
  regionalCache: true,
  regionalCacheTtlSec: 30,
}),
enableCacheInterception: true,
```

**The tag cache is not optional and it is not free.** OpenNext's `tagCache` defaults to `"dummy"`, which silently discards every tag — you can post to a revalidation endpoint forever and invalidate nothing. But adding a real one puts a Durable Object round trip on every request.

On Next 15 the resolution was `bypassTagCacheOnCacheHit: true`: serve a regional hit without asking the tag cache. **On Next 16 it is `false`** (see below), and the cost is absorbed instead by the 30-second regional tag cache. The guarantee is **"an admin fare change is live within the cache window"** — `PUBLIC_REVALIDATE_SECONDS`, five minutes, in `lib/data/cookies.ts`, because nothing calls `revalidateTag` yet — not "on the next request". Cloudflare's tag-based purge would give both, but it needs a zone on an Enterprise plan.

Two settings that look harmless and are not:
- `regionalCacheTtlSec` on the tag cache defaults to **5s**. At this site's traffic most requests arrive further apart than that, so the lookup expires before it is ever reused and every request pays the round trip anyway. 30s is the trade.
- **`bypassTagCacheOnCacheHit` must stay `false` on Next 16+,** where `revalidateTag` is stale-while-revalidate by default: a regional hit that skips the tag cache can serve a page the tag cache already knows is stale.

> **The storefront moved to Next 16 on 1 Nov 2026 because it had to.** OpenNext refuses to build a Next major more than two years after its release (`checkNextVersionSupport` in `@opennextjs/aws`): for 15 that date was **21 Oct 2026**, after which every storefront deploy failed with *"Next.js version 15.5.24 is not supported by the Next.js team"* while the code was unchanged. Merged work sat undeployed until the upgrade. Next 16's date is **21 Oct 2027** — plan the move to 17 before then. (`--dangerouslyUseUnsupportedNextVersion` skips the check, at the price of running a framework with no security fixes.)
>
> **`src/middleware.ts` is deliberately not `proxy.ts`.** Next 16 renamed middleware to proxy and runs it on Node.js, and OpenNext's build warns that Node middleware on Cloudflare is *"experimental … not officially maintained"*. Every page request goes through this file, so it stays on the Edge runtime; the build prints a deprecation notice for it, which is expected.
>
> **Next 16 removed `next lint`.** Lint is plain ESLint 9 with `eslint.config.mjs` (flat config from `eslint-config-next`). Its new `react-hooks/set-state-in-effect` rule is a warning, not an error, on purpose — see the config.
>
> **Testing the built Worker locally cannot reach a local backend.** `global_fetch_strictly_public` in `wrangler.jsonc` blocks fetches to private addresses, so under `wrangler dev` every quote fails and results says "We can't price this trip online yet" — and `MEDUSA_BACKEND_URL` in `vars` points at production anyway. Check routing on the Worker; check the booking flow with `next start` against the local backend.

> ## 🚫 Never cache a quote or a cart.
>
> The `/store/quotes` response, `retrieveCart` and `listCartShippingMethods` must be **`no-store`**. A fare quote is tied to one person's coordinates and one person's passenger count; a cart belongs to one visitor and changes on every interaction. There is nothing to win and correctness — and privacy — to lose.
>
> Do not "optimise" this later with a per-visitor cache tag. That pattern breaks silently the moment `bypassTagCacheOnCacheHit` is set, because a regional hit no longer consults the tag cache at all.

**Don't read cookies in cached code paths.** Reading them during render forces the route out of static rendering, which stops the incremental cache serving the page at all. Keep two helpers — `getCacheOptions` (per-visitor tag, for cart and order) and `getPublicCacheOptions` (no cookie read, for marketing pages and the fleet). Marketing pages cache hard; the funnel does not cache at all.

---

## Using the AI website cloner

[`ai-website-cloner-template`](https://github.com/JCodesMore/ai-website-cloner-template) is a design-extraction tool for this project, and **nothing else**.

- **Run it in a throwaway sibling directory.** Never inside this repo, never as a workspace.
- **It emits Next.js 16 + Tailwind v4 + shadcn/ui.** This storefront is **Next 16 + Tailwind 3** on the Medusa starter. Do not merge its app skeleton — adopting it means rewriting the cart, checkout and order plumbing the Medusa starter provides.
- **Harvest `docs/research/`** — extracted design tokens, measured CSS values, layout and component specs — and hand-build those components into the starter with Desert Drive's own tokens.
- Reference target is the Booking.com airport-taxi funnel. **Take structure, not identity.**

---

## Accessibility & web standards

Target: **WCAG 2.1 level AA**, plus valid markup, a custom 404, working redirects and basic SEO hygiene.

Audit with axe-core across home, results, details, payment and confirmation × both locales × 375px and 1280px. Aim for **zero violations** and re-run after any significant UI change.

Traps worth not walking into:

- **Verify every text-carrying token's contrast ratio and record the numbers in `brand.css`.** Mid-tones that look best usually fail AA. On a sand/desert palette this is a live risk — light warm tones on white are frequently around 3:1. Nothing under 4.5:1 may carry body text.
- **A `role` on a `<ul>` replaces its implicit `list` role,** orphaning every `<li>` inside it. `role="list"` is the one you want when adding `tabindex` to a scrolling rail.
- **Radix renders `Accordion.Header` as `h3`.** Under an `h1` that skips a level; pass `asChild` and supply your own `h2`.
- **Cards take their heading level from context** — `h2` under a page heading, `h3` under a rail. Don't hardcode it.
- The skip link is `sr-only` until focused, so automated tap-target checks flag it at 1px. That is correct — exclude visually-hidden controls from those checks.
- > **A controlled input wipes what the customer typed before hydration.** The destination field is server-rendered, so on a slow connection someone can type into it well before the bundle lands — measured at **14 seconds** to hydrate at 250 kbit / 400 ms. Those keystrokes reach the DOM but fire no `onChange`, so when React attaches it renders `value={query}` — still `""` — straight over them, and the text vanishes. A mount effect in `location-picker` adopts `inputRef.current.value` once, and only when nothing has been chosen. **Testing this needs a wait for React to actually attach** (poll for a `__react*` key on the element), not a fixed timeout: a 6-second wait on that throttle only ever observes the pre-hydration page and proves nothing.

**The date/time picker and the Places autocomplete listbox are where booking funnels fail audits.** They must be fully keyboard-operable, expose `role="combobox"` / `aria-expanded` / `aria-activedescendant` correctly, and announce the result count. Google's `PlaceAutocompleteElement` handles much of this; a hand-rolled dropdown around the suggestions API does not. Test both with a screen reader, not just axe.

**Payment and confirmation pages are `noindex`** — no canonical, no hreflang. The confirmation page holds personal data behind a signed token and must never be indexed.

**Catch unmatched paths inside the locale** with `[countryCode]/(main)/[...notFound]` calling `notFound()`. Without it they fall through to the root not-found, which renders outside `[countryCode]` — so an Arabic visitor gets an English 404 on a bare page with no way back.

---

## Environment & secrets

`.env` files are **never committed**. `.env.template` documents every variable and is committed.

### Backend (`apps/backend/.env` locally · Railway variables in production)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Supabase Postgres — **session pooler**, see gotchas |
| `REDIS_URL` | Railway Redis private URL; drives cache, events, workflows, locks |
| `JWT_SECRET` / `COOKIE_SECRET` | Generate real secrets. Never ship the starter defaults |
| `STORE_CORS` | Storefront origins allowed to call the Store API |
| `ADMIN_CORS` | Admin dashboard origins |
| `AUTH_CORS` | Origins allowed to hit auth endpoints |
| `MEDUSA_BACKEND_URL` | Public backend URL; used by the admin build |
| `MEDUSA_WORKER_MODE` | `shared` for now; split to `server` + `worker` when traffic warrants |
| `RESEND_API_KEY` | Email over Resend's HTTPS API. If unset, `SMTP_PASS` is used as the key when `SMTP_HOST=smtp.resend.com` |
| `SMTP_FROM` / `SMTP_REPLY_TO` | Sender (`bookings@`, verified in Resend) and where replies land (`info@`) |
| `OFFICE_ALERT_COPY_TO` | Second inbox for every office alert. Default `info@desertdriverental.com`; `none` turns it off |
| `OWNER_NOTIFY_EMAIL` | The office alert's address. Default `desertdrivetransportation@gmail.com` |
| `BOOKING_TOKEN_SECRET` | HMAC secret for the signed booking-lookup link. **Set the same value on the storefront** — the backend signs the email link, the storefront verifies it |
| `BOOKING_SLOT_MINUTES` | How long one transfer occupies a vehicle, either side of the pickup. Default 120 |
| `BOOKING_HOLD_MINUTES` | How long an unpaid checkout holds a car. Default 30 |
| `BUSINESS_ADDRESS` / `BUSINESS_CR` | Trader identity printed in the confirmation email |
| `AIRPORT_LAT` / `AIRPORT_LNG` | Hamad International origin point for the distance calculation |
| `SKIPCASH_CLIENT_ID` · `SKIPCASH_KEY_ID` · `SKIPCASH_KEY_SECRET` · `SKIPCASH_WEBHOOK_KEY` · `SKIPCASH_BASE_URL` | Payment gateway |

### Storefront (`apps/storefront/.env.local` · Cloudflare Worker vars in production)

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_MEDUSA_BACKEND_URL` | Railway backend URL |
| `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` | From Admin → Settings → API Key Management. **Store API requests fail without it** |
| `NEXT_PUBLIC_BASE_URL` | Storefront's own public URL |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Places Autocomplete. Referrer-restricted, Places API only |
| `BOOKING_TOKEN_SECRET` | Same value as the backend's. Server-side only, never `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_MIN_LEAD_MINUTES` | Minimum notice for a pickup. Default 720 (the owner's twelve hours; luxury is 24, per vehicle, from the backend) |

### GitHub Actions secrets

`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`

---

## Git & CI workflow

`main` is always deployable. All work happens on short-lived branches merged through PRs.

```
feat/…    new functionality
fix/…     bug fixes
chore/…   tooling, deps, config
docs/…    documentation
```

**Conventional commits** — `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`.

**Commit early and often.** Land a commit before starting any significant phase of work, so there is always a clean point to roll back to. Push to `origin` at those boundaries rather than batching a week of work into one commit.

**CI** (`.github/workflows/ci.yml`) runs on every PR and push to `main`, as three parallel jobs:

| Job | What it does |
|---|---|
| Lint & typecheck | `npm run lint`, then `tsc --noEmit` on both apps |
| Build backend | `medusa build` with placeholder env vars |
| Backend tests | unit + HTTP integration against throwaway Postgres and Redis containers |
| **Journeys (e2e)** | every customer and admin journey in **`docs/user-journeys.md`**, in Chromium at 375 px (site pages at 1280 too): migrates and seeds an empty Postgres, starts the backend, **builds and starts the storefront against it**, runs Playwright (`apps/storefront/e2e/`). Checks outcomes — what lands on the cart — plus no sideways scroll and no serious WCAG AA violations |

CI never touches Supabase or SkipCash. The `e2e` job is the only place CI builds the storefront, because it is the only one with a backend to build against. **A journey change ships with its test change.** Locally: start both apps, then `E2E_BASE_URL=… E2E_BACKEND_URL=… E2E_PUBLISHABLE_KEY=… npm run test:e2e` in `apps/storefront` (admin journeys also need `E2E_ADMIN_EMAIL` / `_PASSWORD`; without them they skip). Locally it uses installed Chrome (`channel: "chrome"`); CI downloads Chromium.

> GitHub gates branch protection and rulesets behind Pro for private repos. If this repo is private on the Free plan, `main` is protected by convention only. Upgrade to Pro (~$4/mo) or make the repo public if mechanical protection is wanted.

**Uptime and automatic rollback** (taken from Flowershop, 18 Nov 2026):
- `.github/workflows/uptime.yml` runs every 30 minutes. It checks home in both languages, contact, terms, cancellation and the backend `/health`, plus **a real fare**: a results page to West Bay three days out must list cars. GitHub emails the repo owner when it fails.
- `deploy-storefront.yml` records the live Worker version before deploying. Afterwards it walks the same pages, past the cache. If any fails, it runs `wrangler rollback` to the previous version by itself, so a broken storefront build is live for about a minute rather than until someone notices.

**Deploys:**
- Backend → Railway, watching `apps/backend/**` on `main`. **Railway has deprecated `railway.json` config-as-code** (Sept 2026, in favour of `.railway/railway.ts`); the API refuses to set `railwayConfigFile`. The settings are therefore stored **on the service itself** (Settings → Build/Deploy), set via the API on 2026-09-19: root directory `/`, build `npm run build --workspace=@dd/backend`, start `cd apps/backend/.medusa/server && npm run start`, pre-deploy `cd apps/backend/.medusa/server && npx medusa db:migrate`, health `/health`, region `sin`, `PORT=9000`. The `railway.json` in the repo documents the intended shape but is not read.
- Storefront → `.github/workflows/deploy-storefront.yml`, watching `apps/storefront/**` on `main`. It also pushes `BOOKING_TOKEN_SECRET` to the Worker, so the GitHub secret is the source of truth for the storefront side.

> **Two things try to deploy the storefront, and only one of them works.** `Build & deploy to Cloudflare Workers` is ours (`.github/workflows/deploy-storefront.yml`) and is the one that ships. `Workers Builds: desertdrive` is **Cloudflare's own git integration**, connected on the Worker itself, and it has failed on every PR since #25 — it builds from the repo root without the publishable key or the backend URL, which `next build` needs (see the gotcha below). It has never deployed anything, so the red X is noise, not a broken build. **Disconnect it** in Cloudflare → Workers → `desertdrive` → Settings → Build → disconnect the GitHub repository. Until then, a green PR has three green checks and one red one, and merging is still correct.

**The storefront and the backend deploy separately, and the storefront usually wins.** Cloudflare publishes in about two minutes; a Railway build of Medusa takes ten to twenty. So for the length of every backend deploy, the *new* storefront is talking to the *old* API — and Medusa validates request bodies strictly, so a field the new storefront sends is rejected outright rather than ignored. Adding `pickup_at` to `/store/quotes` took every fare on the live site down for a quarter of an hour this way (22 Sept 2026).

Two rules follow:
- **A new request field must be optional on the backend and survivable on the storefront.** `getQuote` drops `pickup_at` and re-asks when the backend rejects it; `reserveVehicle` treats a 404 on `/store/reservations` as "not deployed yet" and lets the booking through rather than blocking every checkout.
- **A new response field must be optional in the storefront's types** and read as `x === false`, never `!x` — an older backend omits it entirely, and `!undefined` is `true`, which would grey out every vehicle on the page.

> **⚠️ Adding `routes` to wrangler config switches workers.dev OFF, and only warns.** This took the live site down for fifteen minutes on 25 Sept 2026. Declaring the custom domains looked safe because a failure "would just leave workers.dev serving" — it does not. wrangler disables the workers.dev hostname whenever a `routes` block exists unless `workers_dev` is set explicitly, then attempts the custom domains, and **the ordering is not transactional**: the custom domain binding failed and the deploy exited having already removed the only hostname that was serving. `"workers_dev": true` is now pinned in `wrangler.jsonc` and must stay.
>
> The binding failed with `Hostname 'desertdriverental.com' already has externally managed DNS records (A, CNAME, etc). Delete them first`. **A zone whose DNS is "already set up" is not a zone ready for a Worker** — the old site's records were still there, answering with Cloudflare's own "Website not found" page, which reads like a Worker problem and is not one. Delete them before re-adding the routes.

**Deploying the storefront from Windows.** wrangler ≥4.12 auto-delegates `wrangler deploy` to `opennextjs-cloudflare deploy`, whose "populate remote R2 cache" step starts a local proxy Worker that fails on Windows (`Failed to send request to R2 worker: fetch failed`, retried forever). Set `OPEN_NEXT_DEPLOY=true` to skip the delegation and do a plain upload; the R2 cache then fills on first request. CI runs on Linux where the populate step works, so prefer CI for real deploys.

`railway.json` shape:

```json
{
  "build": {
    "builder": "NIXPACKS",
    "buildCommand": "npm run build --workspace=@dd/backend",
    "watchPatterns": ["apps/backend/**", "package.json", "package-lock.json", "railway.json"]
  },
  "deploy": {
    "region": "asia-southeast1-eqsg3a",
    "startCommand": "cd apps/backend/.medusa/server && npm run start",
    "preDeployCommand": "cd apps/backend/.medusa/server && npx medusa db:migrate",
    "healthcheckPath": "/health",
    "healthcheckTimeout": 300,
    "restartPolicyType": "ON_FAILURE",
    "restartPolicyMaxRetries": 10
  }
}
```

Set `region` **in this file**, not the dashboard: `railway.json` is authoritative once `railwayConfigFile` is set, so a dashboard region is reset to the default on the next deploy.

### Live environment

Fill in as each piece goes live. **Ship on `workers.dev` first** — nothing in the build depends on the custom domain except CORS and canonical URLs, both single-variable changes.

| | |
|---|---|
| Backend API | `https://ddbackend-production-e9d1.up.railway.app` ✅ live |
| Admin | `https://ddbackend-production-e9d1.up.railway.app/app` ✅ live |
| Storefront | **`https://desertdriverental.com`** ✅ live (25 Sept 2026), `www` too; `https://desertdrive.officialyuvraj24.workers.dev` stays as the pinned fallback |
| Railway project | `trustworthy-miracle`, Singapore — services `@dd/backend` (+ Redis with a `/data` volume, `redis.railway.internal`) |
| Cloudflare | account `officialyuvraj24@gmail.com` (`715d05fd…`); R2 buckets `desertdrive-cache` ✅ (page cache) and `desertdrive-uploads` ✅ (sign pictures, public at `pub-17999bb869e748c0bc4c54eaceb7de06.r2.dev`, 30 Sept 2026); Worker `desertdrive` ✅. **The Cloudflare login on the dev machine is the Flowershop account — never create Desert Drive resources through it** |
| Database | Supabase `desertdrive` (`nlkicwkeqadkooumeavr`), **session pooler**, Singapore ✅ migrated + seeded |

Adding a new storefront origin means updating **`STORE_CORS` and `AUTH_CORS` on Railway**, not just Cloudflare.

---

## Gotchas

Every one of these was paid for once already on a sibling project. None are hypothetical.

**Supabase connection string — this one bites silently.** Supabase offers three connection strings. Use the **session pooler on port 5432**:

- ❌ *Direct* (5432) — IPv6-only, may be unreachable from Railway
- ✅ **Session pooler (5432)** — IPv4, holds a session, prepared statements work
- ❌ *Transaction pooler (6543)* — breaks MikroORM. Prepared statements don't survive connection swaps, and migrations fail

A wrong port does not fail at boot. It surfaces later as intermittent `prepared statement "s1" does not exist` errors under load.

**Don't put `?sslmode=require` in `DATABASE_URL`.** node-postgres treats it as `verify-full` and rejects Supabase's certificate chain with `SELF_SIGNED_CERT_IN_CHAIN`. Configure TLS via `databaseDriverOptions` in `medusa-config.ts` instead.

**Railway does not shell-expand `$VAR` in a start command.** `redis-server --requirepass $REDIS_PASSWORD` sets the password to that literal string and the backend fails with `WRONGPASS invalid username-password pair`. Write the password out literally. `${{service.VAR}}` references *between* services do resolve — that syntax is Railway's own, evaluated before the container starts.

**Redis must be wired into all four modules** — cache, event bus, workflow engine, and locking. Miss one and Medusa silently falls back to in-memory, which breaks scheduled jobs, subscribers, and long-running workflows across restarts.

**An admin password cannot be reset by email until email is configured.** Medusa's reset route emails a signed token, which is useless on a system with no mail provider — and that is exactly when you are locked out. `npx medusa exec ./src/scripts/set-admin-password.ts <email> <password>` goes at the emailpass provider directly. Against production, run it with the production `DATABASE_URL` and `ALLOW_INMEMORY_INFRA=true`.

**Adding a product option value takes three steps in Medusa 2.16+, not one.** Options can be shared between products, so a product is linked to the specific values it offers. Adding a value to the option persists a row that reads still do not return, and creating a variant then fails with the thoroughly misleading `Option value <x> does not exist for option <y>` while the row sits in `product_option_value` looking correct. The sequence is: `updateProductOptionsWorkflow` to create the value, look up its **id**, then `setProductProductOptionsWorkflow` with `update: [{ product_option_id, add: [valueId] }]` to link the product to it. `POST /admin/products/:id` no longer accepts `options` at all (removed in 2.16), and there is no `POST /admin/products/:id/options/:id` route. `src/scripts/price-zone.ts` does all of this.

**The publishable API key is not optional.** Store API requests without `x-publishable-api-key` are rejected. The key must also be linked to a sales channel.

**CORS is three separate variables.** `STORE_CORS`, `ADMIN_CORS` and `AUTH_CORS` are distinct. Adding a new storefront origin usually means updating `STORE_CORS` *and* `AUTH_CORS`.

**Backend test scripts use POSIX env-prefix syntax** (`TEST_TYPE=… jest`). They work in Git Bash and CI, but **not in PowerShell or cmd** — relevant, since this is a Windows machine.

**The storefront cannot build without a running backend.** `next build` statically generates pages that fetch the Store API and dies with `ECONNREFUSED` otherwise. Consequences: `npm run build` at the repo root fails unless the backend is up (use `npm run build --workspace=@dd/backend` when you only need the backend), and CI lints and typechecks the storefront instead of building it. The real build happens in the deploy workflow, pointed at the live Railway backend.

**`SKIP_ENV_VALIDATION=true` bypasses the storefront's env check.** `next.config.js` demands a publishable key. CI's lint and typecheck steps set it, because CI has no storefront secrets; nothing else should. (On Next 15 `next lint` loaded next.config.js; ESLint on 16 does not, so the flag is now belt and braces there.)

**Turbo runs in strict env mode.** Environment variables are not passed through to tasks unless declared in `turbo.json` (`globalPassThroughEnv`, or a task's `env` array). A var that works in your shell but is empty inside a turbo task is a missing declaration, not a shell problem.

**`medusa build` silently drops any folder named `test`, `unit-tests` or `integration-tests`.** The push test route lived at `api/admin/push/test/` and worked locally. In production it answered 404, and the owner's iPhone showed "The test did not send: HTTP 404" (18 Nov 2026). It is now `push/send-test`. `build-ignored-folders.unit.spec.ts` fails if such a folder appears anywhere in the backend source again.

**`medusa build` emits a standalone app into `.medusa/server`** — with its own `package.json`. That directory is what runs in production. Starting from `apps/backend` fails with `Could not find index.html in the admin build directory`.

**`medusa start` forces `NODE_ENV=production`,** even locally. If `medusa-config.ts` guards against a missing Redis in production, running a production build on a dev machine needs `ALLOW_INMEMORY_INFRA=true`. **Never set that on Railway** — it disables the guard that stops a Redis-less deploy.

**`next build` skips type and lint checks** (`ignoreBuildErrors` / `ignoreDuringBuilds` in `next.config.js`). A green build proves nothing about types. `npx tsc --noEmit` is what gates storefront type safety.

**The reverse is also true: `tsc` does not gate the build.** Next has rules TypeScript knows nothing about:
- Every export from a `"use server"` module is a Server Action and must be `async`. A synchronous helper next to a fetch fails with *"Server Actions must be async functions"*. Keep pure helpers in a separate module.
- `useSearchParams()` opts a component out of static rendering unless it is under a `<Suspense>` boundary. In a nav component, that silently stops every page prerendering.

Run `npm run build` in `apps/storefront`, not just `tsc`, before pushing anything touching a server module or a nav component.

**Railway's `railwayConfigFile` is a stored per-service path.** Moving `railway.json` in the repo does **not** update it — the deploy fails at *Snapshot code* with `service config at '<old path>' not found`. Update the service setting too.

**Google Places session tokens are billing-critical** — see the Google Maps section. Reusing a token, or closing a session with an Essentials/IDs-only Place Details call, silently reverts every autocomplete keystroke to per-request pricing.

**The `No delivery` shipping option is load-bearing.** It exists because Medusa's checkout will not complete without a shipping method. It is not dead code.

---

## Roadmap

| # | Phase | Status |
|---|---|---|
| 0 | Repo scaffold — Turborepo, both apps, Medusa agent skills, docs MCP | ✅ Done |
| 1 | Supabase + Railway + Redis; backend live | ✅ Done — live, migrated, seeded |
| 2 | Cloudflare Worker + R2; storefront live on `workers.dev` | ✅ Done — live on `workers.dev`; CI deploys on push once `CLOUDFLARE_API_TOKEN` is in GitHub secrets |
| 3 | Branding — palette from the logo, fonts, vehicle photography | 🟡 Palette, fonts, brand.css done; photography pending |
| 4 | Fare bands + fleet products + seed scripts | ✅ Done — all four bands priced for all four vehicles (26 Sept 2026). The line-up is Rush, MPV, H1, Hiace; the Tesla is a DRAFT until the owner adds a Luxury tier |
| 5 | Booking funnel — search widget, results, details | ✅ Done — all five steps, both languages |
| 6 | Google Places + server-side band resolution | ✅ Built — Places merged into the destination field behind `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, curated list as the fallback. **Needs a key from the owner to go live**; verified against a stubbed Maps API, not against Google |
| 7 | Checkout — SkipCash card (cash removed 27 Sept 2026) | ✅ **Live on PRODUCTION keys** (26 Sept 2026) — signature verified against `api.skipcash.app`, webhook pointed at Medusa. Sandbox verified earlier incl. 3DS. **No real card has been run end to end yet** |
| 8 | Confirmation email + signed-token lookup | ✅ Done — **Resend** (HTTPS API since 18 Nov 2026 — SMTP was blocked by Railway and no email had been leaving production) from `bookings@desertdriverental.com`, domain verified, reply-to `info@desertdriverental.com`. A real message was delivered. ⚠️ **Outlook can never be the sender**: an app password needs basic auth, which Microsoft disabled for personal Outlook on 16 Sept 2024 and removes from M365 tenants end of Dec 2026 |
| 9 | Admin Bookings screen | ✅ Done — simplified to Bookings + Prices (21 Oct 2026): cancel / record refund / WhatsApp buttons, office email per booking (paid = confirmed), mobile-first. *Mark cash collected* stays on the order card |
| 10 | Arabic / RTL | 🟡 Locale routing, dictionary, RTL, fonts done; native review pending |
| 11 | Accessibility audit — target zero axe violations | ✅ 0 violations (axe-core, 7 pages × en/ar × 375/1280, 2026-09-21); re-run after UI changes |
| 12 | Legal pages, SEO, custom domain | 🟡 Live on **desertdriverental.com** (25 Sept 2026) with canonicals and hreflang; CR 211743 and the registered address are in. Cancellation is complete: no refund inside 24 hours or for a no-show (owner, 31 Oct 2026). The 90-minute airport wait went in 27 Sept 2026. Force majeure = full refund (2 Nov 2026). The Terms have no placeholders left: departure waiting time and liability were removed at the owner's request (2 Nov 2026), leaving "governed by the laws of the State of Qatar" |
| 13 | Later: hourly chauffeur, day tours, self-drive rental | 🔒 Later |

### Legal compliance (Qatar)

What the site does to meet the laws that actually apply to it — Qatar has no COPPA, CAN-SPAM, auto-renewal or DMCA equivalents, and the site has no accounts, analytics, marketing email or subscriptions, so those checklists do not apply. What does:

| Law | Requirement | Where it is met |
|---|---|---|
| E-Commerce Law No. 16 of 2010 | Terms available and accepted before the contract; trader name, registration and address shown before contracting and on the confirmation | Consent checkbox on `/payment` (`payment-chooser`), recorded as `terms_accepted_at` + `terms_version` on the order; footer, `/contact` and the email footer print name · CR · address from `CONTACT` / `BUSINESS_*` |
| Personal Data Privacy Protection Law No. 13 of 2016 | Consent to processing; purpose, recipients and retention disclosed; access/erasure route | Same checkbox covers the privacy policy; `/privacy` is written from what the system actually does; erasure by email. ⚠️ The list of recipients ("Who processes it": driver, SkipCash, hosting outside Qatar) was replaced by the MOCI licence line at the owner's request (2 Nov 2026) — the law expects recipients and cross-border transfer to be disclosed, so have a lawyer look at that before relying on it. WhatsApp marketing is opt-in, separately, with a timestamp |
| Civil Code (capacity at 18) | Contract with an adult | The consent line includes "I confirm I am 18 or older" |
| Consumer Protection Law No. 8 of 2008 | Price shown is the price charged; no hidden fees | Results page says so explicitly; tax region is 0% |
| Copyright Law No. 7 of 2002 | Licensed imagery | CC-licensed photos credited on `/credits` until the owner's own photography replaces them |

Fonts are self-hosted by `next/font` (no request to Google at runtime — verified: the live page references only its own origin and `wa.me`). No analytics, session replay or tracking cookies exist; the one cookie is the two-hour booking cart. **There is no per-visit log** either: the security log (`visit-log.ts`) was removed with its privacy paragraph on 2 Nov 2026 — add one back and the policy must say so again. Bump `TERMS_VERSION` in `src/lib/data/booking.ts` when the legal pages change materially.

### SkipCash notes

Custom payment provider at `apps/backend/src/modules/skipcash/`, extending `AbstractPaymentProvider`, registered under the `@medusajs/medusa/payment` module's `providers` array in `medusa-config.ts`.

Methods to implement: `initiatePayment`, `authorizePayment`, `capturePayment`, `refundPayment`, `cancelPayment`, `getPaymentStatus`, `getWebhookActionAndData`.

API surface, **verified against the sandbox** (a real payment was created, paid through 3-D Secure, and confirmed) and taken from SkipCash's own first-party Magento module, not third-party packages:

- Sandbox `https://skipcashtest.azurewebsites.net` · Production `https://api.skipcash.app`
- `POST /api/v1/payments` — `Authorization: base64(HMAC-SHA256(plaintext, KeySecret))` where plaintext is `Uid=…,KeyId=…,Amount=…,FirstName=…,LastName=…,Phone=…,Email=…,[Street,City,State,Country,PostalCode,]TransactionId=…,Custom1=…` — non-empty fields only, in that order; `returnUrl`/`webhookUrl` go in the body but are **not** signed. Amount is `"40.00"`.
- `GET /api/v1/payments/{id}` — `Authorization: <ClientId>` (the client id, not a signature — a different scheme, returns a bare 403 if wrong).
- Status ids: 0 new · 1 pending · **2 paid** · 3 cancelled · 4 failed · 5 rejected · 6–8 refund states.
- Webhook → `/hooks/payment/skipcash_skipcash`, signed with the Webhook Key over `PaymentId,Amount,StatusId,TransactionId,Custom1,VisaId`. Our provider verifies it (SkipCash's own Magento module does not) **and still asks SkipCash's API before marking anything paid** — a forged-but-signed webhook cannot mark a failed payment as paid.
- The Medusa payment session id rides on `Custom1`; that is how the webhook finds its session.
- Refunds: not implemented against the API (endpoint unverified). Issued from the merchant portal.

Sandbox test cards are at https://dev.skipcash.app/doc/test-cases/ — the 3DS challenge prints its OTP on the page.

**Portal settings still to make once the backend is on Railway:** Webhook URL = `<MEDUSA_BACKEND_URL>/hooks/payment/skipcash_skipcash`. The Return URL is set per payment by the storefront.

The cash-to-driver path was removed from the funnel on 27 Sept 2026 (owner's call). It was never a payment provider — the manual provider (`pp_system_default`) with the order marked as awaiting cash. The admin's *mark it collected* action stays, for the orders taken before the change and for phone bookings.

---

## Deliberately out of scope for v1

Do not build these without asking. Each was considered and cut:

- **Customer accounts / login** — the whole point is booking an airport pickup in ninety seconds on a phone
- **Self-drive car rental** — a different product entirely: per-unit availability calendar, driving licence and passport upload, security deposit hold, insurance tiers, mileage limits, damage terms
- **Hourly / daily chauffeur booking** — priced on duration, not distance; a second pricing axis
- **Day tour booking** — marketing page only in v1
- **WhatsApp or SMS dispatch** — WhatsApp Business API needs Meta approval; admin dashboard only for now
- **Live fare calculation, Distance Matrix, demand surge, or traffic-aware pricing** — fares are fixed per band. The one exception is the owner's **short-notice fare** (below): a fixed, published rule about booking notice, not a price that moves with demand
- **Multi-stop trips and recurring transfers** — a return leg *is* now supported (owner's call, 22 Sept 2026): one booking, two legs
- **Loyalty or a promotions engine** beyond what Medusa provides for free
- **A currency switcher** — raised and dropped by the owner (27 Sept 2026). Displaying USD/EUR/GBP/INR while charging QAR needs a daily-cached rate feed, a picker, and an explicit "charged in QAR" line at payment; the site prices in QAR for a Qatari market and the owner decided it was not worth the surface area
- **Distance-based fares** — investigated at the owner's request (26 Sept 2026) and dropped. Booking.com, the model to copy, does not price by distance: five of their quotes had Al Khor at 58 km costing MORE than Dukhan at 90 km, and their minibus six times dearer to the nearer town. They are a marketplace assigning local providers, so there is no curve to follow. Bands stay

---

## Needs input before you get far

Ask the owner. Several of these block real work:

1. ~~Band prices~~ — superseded by the owner's area price list of 29 Sept 2026 (above). Band C is a midpoint the owner has not seen priced. ~~Band prices for B, C and D~~ — set 26 Sept 2026 and live; every destination is bookable. **Two open judgements, both the owner's:** band A stays ~65% above Booking.com's equivalent (100 vs 60 QAR for the smallest car) and that gap carries into every band; and the H1 is priced above the Hiace at every band, so a 7-seater is dearer than a 12-seater. The owner was shown both and chose to keep the prices as they are.
2. **Hamad International coordinates** — approximately `25.273 N, 51.608 E`. **Verify precisely before committing.** Every fare in the system keys off this one point.
3. **Fleet detail** — the 120 QAR vehicle's make/model, real passenger and luggage capacities for all five, and photography (`public/fleet/<handle>.jpg`). Also **how many of each vehicle exist** (`units` on product metadata, seeded at 1): it is what the availability guard counts, so too low turns customers away and too high double-books a driver.
4. ~~Logo and brand colours~~ — supplied and sampled. Still wanted: an SVG or transparent original, and a mark-only version.
5. ~~Contact details~~ — phone `+974 5151 4161`, CR **211743**, registered address **2nd Floor, Office 3, Building 64, Zone 27, Street 950, Umm Ghuwailina Street, Doha** (changed 1 Nov 2026; the email footer reads `BUSINESS_ADDRESS` on Railway, which must be changed with it). All three live in the footer, `/contact`, the terms and the confirmation email. The Arabic address still wants a native reviewer.
6. **Domain** — the live domain is `desertdriverental.com` (Namecheap, DNS on Cloudflare in the `officialyuvraj24@gmail.com` account). `desertdrive.qa` is unregistered and still an option: a plain `.qa` needs **no** Qatari commercial registration (only `.com.qa` does), but must be bought through a Qatar-accredited registrar or reseller.
7. ~~SkipCash credentials~~ — **production keys are live** (26 Sept 2026), webhook pointed at Medusa. Still to do: **one real booking with a real card**, to prove the merchant account settles — the plumbing is verified, the settlement is not.
8. **Cancellation and refund policy** — free cancellation up to **24 hours**, full refund to the card, is live (Booking.com's window, the owner's call). The driver waits **90 minutes** from actual landing, after which it is a no-show — live since 27 Sept 2026. **Inside 24 hours, and a no-show: no refund** (owner, 31 Oct 2026). **Force majeure: full refund** (owner, 2 Nov 2026; `TERMS_VERSION` 2026-11-02). Departure waiting time was dropped from the Terms rather than decided.

   > ⚠️ The 90 minutes came from a one-line meeting note, "no show 90 minutes", which admits two readings: how long the driver waits, or how close to pickup a cancellation counts as a no-show. It is written as the **waiting period** — the standard meaning in airport transfer, and the one that fits the words — but it is an interpretation and the owner should confirm it.
9. **Minimum notice for a booking** — **none for standard cars**, **36 hours for the S-Class and V-Class** (owner, 12 Nov 2026), enforced in the funnel and at cart completion. A luxury car sooner is sent to WhatsApp. The 2× short-notice fare is off. ⚠️ With no notice, a customer can pay for a pickup minutes away; the office email is the only alert, so someone has to be watching it.
10. **How long one transfer occupies a vehicle** — defaulted to **120 minutes** either side of the pickup (`BOOKING_SLOT_MINUTES`). It decides when the same car can be sold again.
11. ~~Production SkipCash keys and an SMTP sender~~ — both live. The site takes real money and sends real confirmation emails.
