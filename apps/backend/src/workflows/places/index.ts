import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import type { Logger } from "@medusajs/framework/types"
import { PLACE_INDEX_MODULE } from "../../modules/place-index"
import { searchText } from "../../lib/osm-places"
import { searchPlaceIndex, type PlaceRow } from "../../lib/place-search"
import { cleanMissQuery, cleanPlaceName, inQatar, MANUAL_KINDS, nearestDistrict, type ManualKind } from "../../lib/place-miss"
import { sendPushToAll } from "../../lib/push"

/**
 * The missing-places list (owner, 29 Nov 2026): what customers typed that the
 * search did not have, and the owner's one-tap way to add it.
 *
 * Adding is the owner's act, never automatic. A customer's pin is a
 * suggestion; put straight into the public search, one careless tap would
 * quote the next customer the wrong fare under a real hotel's name.
 */

type MissRow = {
  id: string
  query: string
  typed: string
  count: number
  last_seen_at: Date | string
  lat: number | null
  lng: number | null
  via: string | null
  link_name: string | null
  status: string
  place_id: string | null
}

type PlaceService = {
  listPlaces: (filters: object, config?: object) => Promise<PlaceRow[]>
  createPlaces: (data: object) => Promise<{ id: string }>
  deletePlaces: (id: string | string[]) => Promise<unknown>
  listPlaceMisses: (filters: object, config?: object) => Promise<MissRow[]>
  createPlaceMisses: (data: object) => Promise<MissRow>
  updatePlaceMisses: (data: object) => Promise<MissRow>
  deletePlaceMisses: (id: string | string[]) => Promise<unknown>
  retrievePlaceMiss: (id: string) => Promise<MissRow>
}

/** Beyond this many waiting rows, new ones are not taken: it is a to-do list, not a log. */
const MAX_OPEN = 300

export type RecordPlaceMissInput = {
  typed: string
  lat?: number | null
  lng?: number | null
  via?: "pin" | "link" | null
  link_name?: string | null
}

type RecordUndo = { kind: "created"; id: string } | { kind: "updated"; previous: MissRow } | null
type RecordResult = { recorded: boolean; is_new: boolean; typed: string }

const recordPlaceMissStep = createStep(
  "record-place-miss",
  async (input: RecordPlaceMissInput, { container }) => {
    const none = new StepResponse<RecordResult, RecordUndo>({ recorded: false, is_new: false, typed: "" }, null)
    const cleaned = cleanMissQuery(input.typed)
    if (!cleaned) return none

    const service = container.resolve<PlaceService>(PLACE_INDEX_MODULE)

    // The browser says nothing matched. Ask the index before believing it:
    // this is a public endpoint, and it is also what makes the list heal
    // itself — once the owner adds the place, it stops being reported.
    const found = await searchPlaceIndex(service, cleaned.typed)
    if (found.exact) return none

    const point = inQatar(input.lat, input.lng)
      ? { lat: input.lat as number, lng: input.lng as number, via: input.via ?? "pin", link_name: cleanPlaceName(input.link_name) }
      : null

    const [existing] = await service.listPlaceMisses({ query: cleaned.query }, { take: 1 })
    if (existing) {
      const updated = await service.updatePlaceMisses({
        id: existing.id,
        typed: cleaned.typed,
        // A report that carries the customer's point is the same search
        // continuing, not a second person: do not count it twice.
        count: point ? existing.count : existing.count + 1,
        last_seen_at: new Date(),
        ...(point ?? {}),
      })
      return new StepResponse<RecordResult, RecordUndo>(
        { recorded: true, is_new: false, typed: updated.typed },
        { kind: "updated", previous: existing }
      )
    }

    const open = await service.listPlaceMisses({ status: "open" }, { take: MAX_OPEN + 1, select: ["id"] })
    if (open.length > MAX_OPEN) return none

    const created = await service.createPlaceMisses({
      query: cleaned.query,
      typed: cleaned.typed,
      count: 1,
      last_seen_at: new Date(),
      status: "open",
      ...(point ?? {}),
    })
    return new StepResponse<RecordResult, RecordUndo>({ recorded: true, is_new: true, typed: created.typed }, { kind: "created", id: created.id })
  },
  async (undo, { container }) => {
    if (!undo) return
    const service = container.resolve<PlaceService>(PLACE_INDEX_MODULE)
    if (undo.kind === "created") await service.deletePlaceMisses(undo.id)
    else await service.updatePlaceMisses(pickMiss(undo.previous))
  }
)

/**
 * Tells the owner, once per new search: the admin feed and a push, so a
 * missing hotel can be added while the customer is still on the page. No
 * compensation — a notification cannot be unsent, and it never throws.
 */
const notifyMissingPlaceStep = createStep("notify-missing-place", async (input: RecordResult, { container }) => {
  if (!input.is_new) return new StepResponse({ notified: false })
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as Logger
  const title = `Not found in search: ${input.typed}`
  const description = "A customer searched for this and it is not on the list. Open Missing places to add it."
  try {
    const notification = container.resolve(Modules.NOTIFICATION) as { createNotifications: (data: never) => Promise<unknown> }
    await notification.createNotifications({
      to: "",
      channel: "feed",
      template: "admin-ui",
      trigger_type: "missing_place",
      data: { title, description, kind: "missing_place", path: "/missing-places" },
    } as never)
  } catch (e) {
    logger.warn(`missing places: feed entry failed — ${(e as Error).message}`)
  }
  await sendPushToAll(container, { title, body: description, url: "/app/missing-places", tag: "missing-place" })
  return new StepResponse({ notified: true })
})

export const recordPlaceMissWorkflow = createWorkflow("record-place-miss", function (input: RecordPlaceMissInput) {
  const recorded = recordPlaceMissStep(input)
  notifyMissingPlaceStep(recorded)
  return new WorkflowResponse(recorded)
})

export type AddPlaceInput = {
  /** The missing-places row this answers, if it came from one. */
  miss_id?: string | null
  name_en: string
  name_ar?: string | null
  kind: string
  lat: number
  lng: number
}

type AddUndo = { place_id: string; miss: MissRow | null }

const addPlaceStep = createStep(
  "add-manual-place",
  async (input: AddPlaceInput, { container }) => {
    const service = container.resolve<PlaceService>(PLACE_INDEX_MODULE)

    const name_en = cleanPlaceName(input.name_en)
    if (!name_en) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Give the place a name.")
    if (!MANUAL_KINDS.includes(input.kind as ManualKind)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose what kind of place it is.")
    }
    if (!inQatar(input.lat, input.lng)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "That location is outside Qatar.")
    }
    const name_ar = cleanPlaceName(input.name_ar)

    const districts = await service.listPlaces(
      { kind: ["city", "district", "island"] },
      { take: 2000, select: ["id", "name_en", "lat", "lng"] }
    )
    const context = nearestDistrict({ lat: input.lat, lng: input.lng }, districts)

    const miss = input.miss_id ? await service.retrievePlaceMiss(input.miss_id) : null

    const place = await service.createPlaces({
      // "manual" is its own namespace beside node / way / relation, so the
      // weekly OpenStreetMap refresh can never match, change or duplicate it.
      osm_type: "manual",
      osm_id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      name_en,
      name_ar,
      kind: input.kind,
      context,
      lat: input.lat,
      lng: input.lng,
      // What the customer typed is searchable too: it is, by definition, what
      // someone calls this place.
      search: searchText({ name_en: [name_en, miss?.typed].filter(Boolean).join(" "), name_ar, context }),
    })

    if (miss) await service.updatePlaceMisses({ id: miss.id, status: "added", place_id: place.id })

    return new StepResponse<{ id: string; name_en: string; context: string | null }, AddUndo>(
      { id: place.id, name_en, context },
      { place_id: place.id, miss }
    )
  },
  async (undo, { container }) => {
    if (!undo) return
    const service = container.resolve<PlaceService>(PLACE_INDEX_MODULE)
    await service.deletePlaces(undo.place_id)
    if (undo.miss) await service.updatePlaceMisses(pickMiss(undo.miss))
  }
)

export const addPlaceWorkflow = createWorkflow("add-manual-place", function (input: AddPlaceInput) {
  return new WorkflowResponse(addPlaceStep(input))
})

const setPlaceMissStatusStep = createStep(
  "set-place-miss-status",
  async (input: { id: string; status: "open" | "dismissed" }, { container }) => {
    const service = container.resolve<PlaceService>(PLACE_INDEX_MODULE)
    const previous = await service.retrievePlaceMiss(input.id)
    await service.updatePlaceMisses({ id: input.id, status: input.status })
    return new StepResponse({ id: input.id, status: input.status }, previous)
  },
  async (previous, { container }) => {
    if (!previous) return
    await container.resolve<PlaceService>(PLACE_INDEX_MODULE).updatePlaceMisses(pickMiss(previous))
  }
)

export const setPlaceMissStatusWorkflow = createWorkflow(
  "set-place-miss-status",
  function (input: { id: string; status: "open" | "dismissed" }) {
    return new WorkflowResponse(setPlaceMissStatusStep(input))
  }
)

/** Takes back a place the owner added by hand — a wrong pin, a duplicate. OpenStreetMap's rows cannot be removed here. */
const removeManualPlaceStep = createStep(
  "remove-manual-place",
  async (input: { id: string }, { container }) => {
    const service = container.resolve<PlaceService>(PLACE_INDEX_MODULE)
    const [place] = (await service.listPlaces({ id: input.id }, { take: 1 })) as Array<PlaceRow & { osm_type: string; osm_id: string }>
    if (!place) throw new MedusaError(MedusaError.Types.NOT_FOUND, "That place was not found.")
    if (place.osm_type !== "manual") {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Only places added by hand can be removed here.")
    }
    const misses = await service.listPlaceMisses({ place_id: place.id }, { take: 20 })
    await service.deletePlaces(place.id)
    for (const m of misses) await service.updatePlaceMisses({ id: m.id, status: "open", place_id: null })
    return new StepResponse({ id: place.id }, { place, misses })
  },
  async (undo, { container }) => {
    if (!undo) return
    const service = container.resolve<PlaceService>(PLACE_INDEX_MODULE)
    const p = undo.place
    const restored = await service.createPlaces({
      osm_type: p.osm_type,
      osm_id: p.osm_id,
      name_en: p.name_en,
      name_ar: p.name_ar,
      kind: p.kind,
      context: p.context,
      lat: p.lat,
      lng: p.lng,
      search: p.search,
    })
    for (const m of undo.misses) await service.updatePlaceMisses({ id: m.id, status: "added", place_id: restored.id })
  }
)

export const removeManualPlaceWorkflow = createWorkflow("remove-manual-place", function (input: { id: string }) {
  return new WorkflowResponse(removeManualPlaceStep(input))
})

function pickMiss(m: MissRow) {
  return {
    id: m.id,
    typed: m.typed,
    count: m.count,
    last_seen_at: m.last_seen_at,
    lat: m.lat,
    lng: m.lng,
    via: m.via,
    link_name: m.link_name,
    status: m.status,
    place_id: m.place_id,
  }
}
