import { model } from "@medusajs/framework/utils"

/**
 * Something a customer typed into the destination box that the index did not
 * have — the owner's list of what to add (owner, 29 Nov 2026).
 *
 * One row per distinct search, counted, not one per keystroke or per visitor:
 * there is no IP, no cart and no person on it, only the words. When the
 * customer went on to pin the place or paste a map link, the point they gave
 * rides along as a SUGGESTION for the owner to check — it is never added to
 * the public search by itself, because one careless tap would then quote the
 * next customer the wrong fare for that name.
 */
const PlaceMiss = model
  .define("place_miss", {
    id: model.id().primaryKey(),

    /** Normalised (lowercase, unaccented) — what makes two searches the same search. */
    query: model.text().unique(),
    /** As the customer last typed it, which is what the owner reads. */
    typed: model.text(),

    count: model.number().default(1),
    last_seen_at: model.dateTime(),

    /** Where a customer said it is, when one did. */
    lat: model.float().nullable(),
    lng: model.float().nullable(),
    /** "pin" | "link" — how they said so. */
    via: model.text().nullable(),
    /** The name a pasted map link gave the place, when it had one. */
    link_name: model.text().nullable(),

    /** "open" | "added" | "dismissed" */
    status: model.text().default("open"),
    /** The place created from it, once added. */
    place_id: model.text().nullable(),
  })
  .indexes([{ on: ["status", "last_seen_at"] }])

export default PlaceMiss
