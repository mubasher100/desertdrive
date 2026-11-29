import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261129122737 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "place_miss" drop constraint if exists "place_miss_query_unique";`);
    this.addSql(`create table if not exists "place_miss" ("id" text not null, "query" text not null, "typed" text not null, "count" integer not null default 1, "last_seen_at" timestamptz not null, "lat" real null, "lng" real null, "via" text null, "link_name" text null, "status" text not null default 'open', "place_id" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "place_miss_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_place_miss_query_unique" ON "place_miss" ("query") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_place_miss_deleted_at" ON "place_miss" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_place_miss_status_last_seen_at" ON "place_miss" ("status", "last_seen_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "place_miss" cascade;`);
  }

}
