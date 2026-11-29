import { MiddlewareRoute, validateAndTransformBody } from "@medusajs/framework"
import { z } from "@medusajs/framework/zod"

/** A search that found nothing, and optionally where the customer then said the place is. */
export const PlaceMissSchema = z.object({
  q: z.string().min(1).max(120),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  via: z.enum(["pin", "link"]).nullish(),
  link_name: z.string().max(160).nullish(),
})
export type PlaceMissSchema = z.infer<typeof PlaceMissSchema>

export const MapLinkSchema = z.object({ url: z.string().min(8).max(2000) })
export type MapLinkSchema = z.infer<typeof MapLinkSchema>

export const AddPlaceSchema = z.object({
  miss_id: z.string().max(80).nullish(),
  name_en: z.string().min(2).max(120),
  name_ar: z.string().max(120).nullish(),
  kind: z.string().max(30),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
})
export type AddPlaceSchema = z.infer<typeof AddPlaceSchema>

export const placeMissMiddlewares: MiddlewareRoute[] = [
  { matcher: "/store/place-misses", method: "POST", middlewares: [validateAndTransformBody(PlaceMissSchema)] },
  { matcher: "/store/map-links", method: "POST", middlewares: [validateAndTransformBody(MapLinkSchema)] },
  { matcher: "/admin/missing-places/resolve-link", method: "POST", middlewares: [validateAndTransformBody(MapLinkSchema)] },
  { matcher: "/admin/missing-places/places", method: "POST", middlewares: [validateAndTransformBody(AddPlaceSchema)] },
]
