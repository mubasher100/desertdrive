import { defineRouteConfig } from "@medusajs/admin-sdk"
import { MagnifyingGlass } from "@medusajs/icons"
import { Badge, Button, Container, Heading, Input, Label, Select, Text, toast, usePrompt } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { sdk } from "../../lib/client"
import "../../lib/simplify"

type Miss = {
  id: string
  typed: string
  count: number
  last_seen_at: string
  lat: number | null
  lng: number | null
  via: "pin" | "link" | null
  link_name: string | null
}
type AddedPlace = { id: string; name_en: string; kind: string; context: string | null; lat: number; lng: number }
type Listing = { misses: Miss[]; added: AddedPlace[] }
type Point = { lat: number; lng: number }
type LinkAnswer = { location?: { lat: number; lng: number; name: string | null }; error?: string; name?: string | null }

/** The kinds a place can be added as (lib/place-miss.ts, MANUAL_KINDS), in the owner's words. */
const KINDS: Array<[string, string]> = [
  ["hotel", "Hotel"],
  ["compound", "Compound or residence"],
  ["building", "Building or tower"],
  ["mall", "Mall or shop"],
  ["hospital", "Hospital or clinic"],
  ["landmark", "Landmark or attraction"],
  ["food", "Restaurant or café"],
  ["office", "Office"],
  ["amenity", "Other place"],
]

const KEY = ["missing-places"]
const mapUrl = (p: Point) => `https://www.google.com/maps?q=${p.lat},${p.lng}`

/**
 * What customers searched for and did not find, and the way to add it.
 *
 * Every search that finds nothing lands here within seconds (and as a
 * notification), with the place the customer marked if they marked one. "Add
 * to search" puts it in the customer search box immediately — no deploy, no
 * waiting for the weekly OpenStreetMap refresh.
 *
 * Built for a phone: cards, 44px buttons, one form at a time.
 */
const MissingPlacesPage = () => {
  const { data, isLoading, isError } = useQuery({
    queryKey: KEY,
    queryFn: () => sdk.client.fetch<Listing>("/admin/missing-places"),
    // "Real time": a miss shows up while the customer may still be on the page.
    refetchInterval: 20_000,
  })
  const [adding, setAdding] = useState<string | null>(null)

  const misses = data?.misses ?? []
  const added = data?.added ?? []

  return (
    <div className="flex flex-col gap-3">
      <Container className="flex flex-col gap-2 px-4 py-4 small:px-6">
        <Heading level="h1">Missing places</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Places customers typed into the search and did not find. Add one and customers can pick it straight away. The
          fare still comes from where the place is, exactly like every other destination.
        </Text>
        {adding !== "new" && (
          <Button size="small" variant="secondary" className="min-h-[44px] self-start" onClick={() => setAdding("new")}>
            Add a place
          </Button>
        )}
        {adding === "new" && <AddForm onDone={() => setAdding(null)} />}
      </Container>

      <Container className="flex flex-col gap-3 px-4 py-4 small:px-6">
        <Heading level="h2">Searched for and not found</Heading>
        {isLoading ? (
          <Text size="small" className="text-ui-fg-subtle">Loading…</Text>
        ) : isError ? (
          <Text size="small" className="text-ui-fg-error">The list could not be loaded. It will be tried again shortly.</Text>
        ) : misses.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle">
            Nothing waiting. When a customer searches for a place that is not on the list, it appears here.
          </Text>
        ) : (
          <ul className="flex flex-col gap-3">
            {misses.map((m) => (
              <li key={m.id} className="flex flex-col gap-2 rounded-md border p-3">
                <div className="flex items-start justify-between gap-2">
                  <Text weight="plus" className="break-words">{m.typed}</Text>
                  <Badge size="2xsmall" className="shrink-0">
                    {m.count === 1 ? "1 search" : `${m.count} searches`}
                  </Badge>
                </div>
                <Text size="small" className="text-ui-fg-subtle">
                  Last searched {ago(m.last_seen_at)}.
                  {m.lat != null && m.lng != null && (
                    <>
                      {" "}
                      The customer {m.via === "link" ? "pasted a map link for it" : "marked it on the map"}
                      {m.link_name ? ` (“${m.link_name}”)` : ""}.{" "}
                      <a href={mapUrl({ lat: m.lat, lng: m.lng })} target="_blank" rel="noopener noreferrer" className="text-ui-fg-interactive underline">
                        See where
                      </a>
                    </>
                  )}
                </Text>
                {adding === m.id ? (
                  <AddForm miss={m} onDone={() => setAdding(null)} />
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button size="small" className="min-h-[44px]" onClick={() => setAdding(m.id)}>
                      Add to search
                    </Button>
                    <DismissButton miss={m} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Container>

      <Container className="flex flex-col gap-3 px-4 py-4 small:px-6">
        <Heading level="h2">Places you added</Heading>
        {added.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle">None yet.</Text>
        ) : (
          <ul className="flex flex-col divide-y rounded-md border">
            {added.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <Text size="small" weight="plus" className="break-words">{p.name_en}</Text>
                  <Text size="small" className="text-ui-fg-subtle">
                    {[kindLabel(p.kind), p.context].filter(Boolean).join(" · ")} ·{" "}
                    <a href={mapUrl(p)} target="_blank" rel="noopener noreferrer" className="text-ui-fg-interactive underline">
                      Map
                    </a>
                  </Text>
                </div>
                <RemoveButton place={p} />
              </li>
            ))}
          </ul>
        )}
      </Container>
    </div>
  )
}

/**
 * Name, kind and location for a new place. The location is the customer's own
 * point when they gave one, or a Google Maps link the owner pastes — and it is
 * always shown as a link to check before saving, because this point is what
 * prices the trip and where the driver goes.
 */
function AddForm({ miss, onDone }: { miss?: Miss; onDone: () => void }) {
  const client = useQueryClient()
  const [name, setName] = useState(miss ? miss.link_name || titleCase(miss.typed) : "")
  const [kind, setKind] = useState("hotel")
  const [link, setLink] = useState("")
  const [point, setPoint] = useState<Point | null>(miss && miss.lat != null && miss.lng != null ? { lat: miss.lat, lng: miss.lng } : null)
  const [fromCustomer, setFromCustomer] = useState(!!(miss && miss.lat != null))

  const find = useMutation({
    mutationFn: () => sdk.client.fetch<LinkAnswer>("/admin/missing-places/resolve-link", { method: "POST", body: { url: link.trim() } }),
    onSuccess: (r) => {
      if (r.location) {
        setPoint({ lat: r.location.lat, lng: r.location.lng })
        setFromCustomer(false)
        if (!name.trim() && r.location.name) setName(r.location.name)
        toast.success("Location found. Check it on the map before saving.")
      } else if (r.error === "outside_qatar") {
        toast.error("That link points outside Qatar.")
      } else if (r.error === "not_a_map_link") {
        toast.error("That is not a Google Maps link. In Google Maps, open the place, tap Share, then Copy link.")
      } else {
        toast.error("That link does not say where the place is. In Google Maps, open the place itself, tap Share, then Copy link.")
      }
    },
    onError: () => toast.error("The link could not be checked. Try again."),
  })

  const save = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ place: { name_en: string } }>("/admin/missing-places/places", {
        method: "POST",
        body: { miss_id: miss?.id ?? null, name_en: name.trim(), kind, lat: point!.lat, lng: point!.lng },
      }),
    onSuccess: (r) => {
      client.invalidateQueries({ queryKey: KEY })
      toast.success(`${r.place.name_en} is now in the customer search.`)
      onDone()
    },
    onError: (e) => toast.error((e as Error).message || "The place could not be added."),
  })

  const uid = miss?.id ?? "new"
  return (
    <div className="flex flex-col gap-3 rounded-md bg-ui-bg-subtle p-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`name-${uid}`} size="small" weight="plus">Name customers will see</Label>
        <Input id={`name-${uid}`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Premier Inn Doha Airport" />
        <Text size="xsmall" className="text-ui-fg-subtle">In English. The driver reads it off the booking.</Text>
      </div>

      <div className="flex flex-col gap-1">
        <Label size="small" weight="plus">What it is</Label>
        <Select value={kind} onValueChange={setKind}>
          <Select.Trigger aria-label="What it is">
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            {KINDS.map(([value, label]) => (
              <Select.Item key={value} value={value}>{label}</Select.Item>
            ))}
          </Select.Content>
        </Select>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor={`link-${uid}`} size="small" weight="plus">Where it is</Label>
        {point && (
          <Text size="small">
            {fromCustomer ? "Where the customer marked it. " : "Location set. "}
            <a href={mapUrl(point)} target="_blank" rel="noopener noreferrer" className="text-ui-fg-interactive underline">
              Check it on the map
            </a>
          </Text>
        )}
        <div className="flex flex-wrap gap-2">
          <Input
            id={`link-${uid}`}
            className="min-w-0 flex-1"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="Paste a Google Maps link"
            inputMode="url"
          />
          <Button size="small" variant="secondary" className="min-h-[44px]" disabled={!link.trim() || find.isPending} isLoading={find.isPending} onClick={() => find.mutate()}>
            {point ? "Use this link instead" : "Find"}
          </Button>
        </div>
        <Text size="xsmall" className="text-ui-fg-subtle">
          In Google Maps: open the place, tap Share, then Copy link. This point sets the fare and is where the driver goes.
        </Text>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          size="small"
          className="min-h-[44px]"
          disabled={!point || name.trim().length < 2 || save.isPending}
          isLoading={save.isPending}
          onClick={() => save.mutate()}
        >
          Add to search
        </Button>
        <Button size="small" variant="secondary" className="min-h-[44px]" disabled={save.isPending} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

function DismissButton({ miss }: { miss: Miss }) {
  const client = useQueryClient()
  const dismiss = useMutation({
    mutationFn: () => sdk.client.fetch(`/admin/missing-places/${miss.id}/dismiss`, { method: "POST" }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: KEY })
      toast.success("Removed from the list.")
    },
    onError: () => toast.error("That could not be removed. Try again."),
  })
  return (
    <Button size="small" variant="secondary" className="min-h-[44px]" disabled={dismiss.isPending} isLoading={dismiss.isPending} onClick={() => dismiss.mutate()}>
      Not a place
    </Button>
  )
}

function RemoveButton({ place }: { place: AddedPlace }) {
  const client = useQueryClient()
  const prompt = usePrompt()
  const remove = useMutation({
    mutationFn: () => sdk.client.fetch(`/admin/missing-places/places/${place.id}`, { method: "DELETE" }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: KEY })
      toast.success(`${place.name_en} was removed from the search.`)
    },
    onError: () => toast.error("That could not be removed. Try again."),
  })
  return (
    <Button
      size="small"
      variant="secondary"
      className="min-h-[44px]"
      disabled={remove.isPending}
      isLoading={remove.isPending}
      onClick={async () => {
        const yes = await prompt({
          title: `Remove ${place.name_en}?`,
          description: "Customers will no longer find it in the search. Bookings already made are not changed.",
          confirmText: "Remove",
          cancelText: "Keep",
        })
        if (yes) remove.mutate()
      }}
    >
      Remove
    </Button>
  )
}

const kindLabel = (kind: string) => KINDS.find(([k]) => k === kind)?.[1] ?? "Place"

/** "premier inn doha airport" → "Premier Inn Doha Airport", as a starting point the owner can edit. */
function titleCase(text: string): string {
  return text.replace(/\S+/g, (w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w))
}

function ago(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return days === 1 ? "yesterday" : `${days} days ago`
}

export const config = defineRouteConfig({
  label: "Missing places",
  icon: MagnifyingGlass,
})

export default MissingPlacesPage
