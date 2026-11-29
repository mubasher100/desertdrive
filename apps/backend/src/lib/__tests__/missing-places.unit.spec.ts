import { coreTokens, judgeMatches } from "../place-search"
import { coordsFromText, extractUrl, isAllowedMapHost, nameFromUrl, resolveMapLink } from "../map-link"
import { cleanMissQuery, cleanPlaceName, inQatar, nearestDistrict } from "../place-miss"
import { boxQuery, searchText } from "../osm-places"

const row = (name: string, context?: string) => ({ name, search: searchText({ name_en: name, name_ar: null, context: context ?? null }) })

describe("judgeMatches — found it, or near misses", () => {
  // The customer's screenshot, 29 Nov 2026.
  const rows = [
    row("Premier Inn Hotel Education City", "Education City"),
    row("Premier Paint", "Muaither North"),
    row("Alfardan Premier Motors", "Al Sadd"),
    row("HSBC Premier", "West Bay"),
  ]

  it("a hotel we do not have is not 'found' as a paint shop", () => {
    const j = judgeMatches(rows, "premier inn doha airport")
    expect(j.exact).toBe(false)
    // Only the row sharing at least half the words that matter survives, as a near miss.
    expect(j.rows.map((r) => r.name)).toEqual(["Premier Inn Hotel Education City"])
  })

  it("once the hotel exists it is the answer, and the near misses go", () => {
    const j = judgeMatches([...rows, row("Premier Inn Doha Airport", "Umm Ghuwailina")], "premier inn doha airport")
    expect(j.exact).toBe(true)
    expect(j.rows.map((r) => r.name)).toEqual(["Premier Inn Doha Airport"])
  })

  it("filler words are not required: 'ritz carlton qatar' finds the Ritz", () => {
    expect(judgeMatches([row("The Ritz-Carlton Doha", "West Bay Lagoon")], "ritz carlton qatar").exact).toBe(true)
    expect(coreTokens("the ritz carlton hotel doha")).toEqual(["ritz", "carlton"])
  })

  it("but a query that is only filler still searches for it", () => {
    expect(coreTokens("doha")).toEqual(["doha"])
  })

  it("a name and a district in one breath still matches across both", () => {
    expect(judgeMatches([row("Al Meera", "Al Wakrah"), row("Al Meera", "Al Sadd")], "al meera wakra").rows).toHaveLength(1)
  })

  it("half-typed words are not a miss", () => {
    expect(judgeMatches(rows, "premier in").exact).toBe(true)
  })

  it("one word keeps everything that came back", () => {
    const j = judgeMatches(rows, "premier")
    expect(j.exact).toBe(true)
    expect(j.rows).toHaveLength(4)
  })

  it("nothing at all is a miss with no near misses", () => {
    expect(judgeMatches([], "zzyzx hotel")).toEqual({ rows: [], exact: false })
  })
})

describe("the import asks for places named only in English", () => {
  it("includes name:en-only features, which is how Premier Inn Doha Airport was missed", () => {
    const q = boxQuery([25, 51, 26, 52])
    expect(q).toContain('nwr["tourism"]["name"](25,51,26,52);')
    expect(q).toContain('nwr["tourism"]["name:en"][!"name"](25,51,26,52);')
  })
})

describe("map links", () => {
  it("only map hosts are followed", () => {
    for (const h of ["maps.app.goo.gl", "goo.gl", "www.google.com", "google.com", "maps.google.com", "www.google.com.qa", "google.co.uk", "maps.apple.com"]) {
      expect(isAllowedMapHost(h)).toBe(true)
    }
    for (const h of ["evil.com", "google.com.evil.com", "maps.app.goo.gl.evil.io", "localhost", "169.254.169.254", "notgoogle.com", "redis.railway.internal"]) {
      expect(isAllowedMapHost(h)).toBe(false)
    }
  })

  it("finds the link inside what a share sheet pastes", () => {
    expect(extractUrl("Premier Inn Doha Airport\nhttps://maps.app.goo.gl/AbC123?g_st=ic")?.hostname).toBe("maps.app.goo.gl")
    expect(extractUrl("http://maps.google.com/?q=25.28,51.55")?.protocol).toBe("https:")
    expect(extractUrl("https://evil.com/maps")).toBeNull()
    expect(extractUrl("premier inn doha airport")).toBeNull()
  })

  it("prefers the place's own point to the middle of the screen", () => {
    expect(coordsFromText("/maps/place/X/@25.30,51.50,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d25.281254!4d51.5505516")).toEqual({
      lat: 25.281254,
      lng: 51.5505516,
    })
  })

  it("reads the other shapes a link takes", () => {
    expect(coordsFromText("/maps?q=25.281254,51.5505516")).toEqual({ lat: 25.281254, lng: 51.5505516 })
    expect(coordsFromText("/maps/search/?api=1&query=25.28%2C51.55")).toEqual({ lat: 25.28, lng: 51.55 })
    expect(coordsFromText("/maps/place/25.2812,51.5505")).toEqual({ lat: 25.2812, lng: 51.5505 })
    expect(coordsFromText("/maps/@25.2812,51.5505,15z")).toEqual({ lat: 25.2812, lng: 51.5505 })
    expect(coordsFromText("/?ll=25.2812,51.5505&q=Premier%20Inn")).toEqual({ lat: 25.2812, lng: 51.5505 })
    expect(coordsFromText("/maps/place/Premier+Inn/data=!4m2!3m1!1s0x3e45:0x1")).toBeNull()
    expect(coordsFromText("/maps?q=Premier+Inn+Doha")).toBeNull()
  })

  it("takes the place's name from the link, and not a pin's own numbers", () => {
    expect(nameFromUrl(new URL("https://www.google.com/maps/place/Premier+Inn+Doha+Airport+Hotel/@25.28,51.55,17z"))).toBe("Premier Inn Doha Airport Hotel")
    expect(nameFromUrl(new URL("https://www.google.com/maps/place/25.2812,51.5505"))).toBeNull()
    expect(nameFromUrl(new URL("https://maps.apple.com/?ll=25.28,51.55&q=Souq%20Waqif"))).toBe("Souq Waqif")
  })

  const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } })

  it("follows a short link to the place", async () => {
    const calls: string[] = []
    const fake = (async (u: string) => {
      calls.push(u)
      return redirect("https://www.google.com/maps/place/Premier+Inn+Doha+Airport/@25.28,51.55,17z/data=!8m2!3d25.281254!4d51.5505516")
    }) as unknown as typeof fetch
    const out = await resolveMapLink("https://maps.app.goo.gl/AbC123", fake)
    expect(out).toEqual({ ok: true, result: { lat: 25.281254, lng: 51.5505516, name: "Premier Inn Doha Airport" } })
    expect(calls).toEqual(["https://maps.app.goo.gl/AbC123"])
  })

  it("never follows a redirect off the map hosts", async () => {
    const calls: string[] = []
    const fake = (async (u: string) => {
      calls.push(u)
      return redirect("https://redis.railway.internal/?q=25.28,51.55")
    }) as unknown as typeof fetch
    const out = await resolveMapLink("https://maps.app.goo.gl/AbC123", fake)
    expect(out.ok).toBe(false)
    expect(calls).toHaveLength(1)
  })

  it("does not invent a location from a page: a link with only a place id comes back with its name", async () => {
    // What Google really returns for these: a page whose only coordinates are a default view.
    const fake = (async () => new Response("<html>center=24.9921536%2C51.5506176</html>", { status: 200 })) as unknown as typeof fetch
    const out = await resolveMapLink("https://www.google.com/maps/place/Premier+Inn+Doha+Airport+Hotel/data=!4m2!3m1!1s0x3e45:0x1", fake)
    expect(out).toEqual({ ok: false, reason: "no_location", name: "Premier Inn Doha Airport Hotel" })
  })

  it("stops after a few hops", async () => {
    let n = 0
    const fake = (async () => redirect(`https://maps.app.goo.gl/loop${n++}`)) as unknown as typeof fetch
    expect((await resolveMapLink("https://maps.app.goo.gl/a", fake)).ok).toBe(false)
    expect(n).toBeLessThanOrEqual(6)
  })

  it("needs no network when the link already says where", async () => {
    const fake = (async () => {
      throw new Error("should not be called")
    }) as unknown as typeof fetch
    expect(await resolveMapLink("https://www.google.com/maps?q=25.281254,51.5505516", fake)).toEqual({
      ok: true,
      result: { lat: 25.281254, lng: 51.5505516, name: null },
    })
  })
})

describe("what goes on the missing-places list", () => {
  it("keeps what a person would call a place", () => {
    expect(cleanMissQuery("  Premier  Inn doha Airport ")).toEqual({ query: "premier inn doha airport", typed: "Premier Inn doha Airport" })
    expect(cleanMissQuery("فندق بريمير إن")?.typed).toBe("فندق بريمير إن")
    expect(cleanMissQuery("villa 12 street 940")).not.toBeNull()
  })

  it("drops links, contact details, mashing and anything too short or long", () => {
    for (const junk of ["abc", "https://maps.app.goo.gl/x", "me@example.com", "+974 5151 4161", "55514161 call me", "aaaaaaa", "asasasas", "1234", "x".repeat(81), 42, null]) {
      expect(cleanMissQuery(junk)).toBeNull()
    }
  })

  it("only believes a point inside Qatar", () => {
    expect(inQatar(25.281254, 51.5505516)).toBe(true)
    expect(inQatar(48.85, 2.29)).toBe(false)
    expect(inQatar("25.28", 51.55)).toBe(false)
    expect(inQatar(null, undefined)).toBe(false)
  })

  it("names the nearest district, within reach", () => {
    const areas = [
      { name_en: "Umm Ghuwailina", lat: 25.2795, lng: 51.5478 },
      { name_en: "Al Khor", lat: 25.6839, lng: 51.5058 },
    ]
    expect(nearestDistrict({ lat: 25.281254, lng: 51.5505516 }, areas)).toBe("Umm Ghuwailina")
    expect(nearestDistrict({ lat: 24.6, lng: 50.9 }, areas)).toBeNull()
  })

  it("cleans a name for the job sheet", () => {
    expect(cleanPlaceName("  Premier   Inn Doha Airport ")).toBe("Premier Inn Doha Airport")
    expect(cleanPlaceName("")).toBeNull()
    expect(cleanPlaceName(undefined)).toBeNull()
  })
})
