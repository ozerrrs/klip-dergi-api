import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  primaryKey,
  timestamp,
} from "drizzle-orm/pg-core";

// Klip platformları
export const clipPlatformEnum = pgEnum("clip_platform", [
  "instagram",
  "youtube",
]);

// 1. PEOPLE — Kişiler
export const people = pgTable("people", {
  id: uuid("id").defaultRandom().primaryKey(),

  slug: varchar("slug", { length: 100 }).notNull().unique(),

  name: varchar("name", { length: 255 }).notNull(),
  bio: text("bio").notNull(),
  dek: text("dek").notNull(),

  updatedAt: timestamp("updated_at", {
    withTimezone: true,
    mode: "date",
  }).notNull(),
  editor: varchar("editor", { length: 255 }).notNull(),
});

// 2. SOCIAL_LINKS — Kişilerin sosyal medya bağlantıları
export const socialLinks = pgTable("social_links", {
  id: uuid("id").defaultRandom().primaryKey(),

  personId: uuid("person_id")
    .notNull()
    .references(() => people.id, { onDelete: "cascade" }),

  platform: varchar("platform", { length: 50 }),
  url: text("url").notNull(),
});

// 3. PHOTOS — Kişi fotoğrafları
export const photos = pgTable("photos", {
  id: uuid("id").defaultRandom().primaryKey(),

  personId: uuid("person_id")
    .notNull()
    .unique()
    .references(() => people.id, { onDelete: "cascade" }),

  src: text("src").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),

  focus: varchar("focus", { length: 100 }),
  author: varchar("author", { length: 255 }).notNull(),
  license: varchar("license", { length: 100 }).notNull(),
  licenseUrl: text("license_url"),
  sourceUrl: text("source_url").notNull(),
});

// 4. PODCASTS — Podcast programları
export const podcasts = pgTable("podcasts", {
  id: uuid("id").defaultRandom().primaryKey(),

  slug: varchar("slug", { length: 100 }).notNull().unique(),

  name: varchar("name", { length: 255 }).notNull(),
  // Nullable: hiçbir veri kaynağında (kanallar.json, besleme) sunucu bilgisi yok.
  // Sütunun tamamen silinip silinmeyeceği açık soru (sorular.md).
  host: varchar("host", { length: 255 }),
  url: text("url").notNull(),

  platforms: text("platforms").array().notNull().default([]),
});

// 5. EPISODES — Podcast bölümleri
export const episodes = pgTable("episodes", {
  id: uuid("id").defaultRandom().primaryKey(),

  podcastId: uuid("podcast_id").references(() => podcasts.id, {
    onDelete: "set null",
  }),

  title: text("title").notNull(),

  youtubeId: varchar("youtube_id", { length: 11 }).notNull().unique(),

  url: text("url").notNull().unique(),
});

// 6. CLIPS — Klipler
export const clips = pgTable("clips", {
  id: uuid("id").defaultRandom().primaryKey(),

  reel: varchar("reel", { length: 100 }).notNull().unique(),

  url: text("url").notNull().unique(),

  platform: clipPlatformEnum("platform").notNull(),

  title: text("title").notNull(),

  publishedAt: timestamp("published_at", {
    withTimezone: true,
    mode: "date",
  }).notNull(),

  cover: text("cover"),

  episodeId: uuid("episode_id").references(() => episodes.id, {
    onDelete: "set null",
  }),

  // Bölüm içindeki zaman: ör. 12:34
  sourceTimestamp: varchar("source_timestamp", { length: 20 }),
  // Nullable: kaynak veride (ornek-api.json) sayfa bilgisi yok, bilinmiyorsa null kalır
  page: varchar("page", { length: 100 }),
});

export const clipMetrics = pgTable("clip_metrics", {
  id: uuid("id").defaultRandom().primaryKey(),

  clipId: uuid("clip_id")
    .notNull()
    .unique()
    .references(() => clips.id, { onDelete: "cascade" }),

  views: integer("views").notNull().default(0),
  reach: integer("reach").notNull().default(0),
  likes: integer("likes").notNull().default(0),
  saves: integer("saves").notNull().default(0),
  shares: integer("shares").notNull().default(0),
  comments: integer("comments").notNull().default(0),

  updatedAt: timestamp("updated_at", {
    withTimezone: true,
    mode: "date",
  }).notNull(),
});

// 7. CLIP_PEOPLE — Klip ve kişi arasındaki çoktan çoğa ilişki
export const clipPeople = pgTable(
  "clip_people",
  {
    clipId: uuid("clip_id")
      .notNull()
      .references(() => clips.id, { onDelete: "cascade" }),

    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),

    // Kişiye özel klip notları
    topic: text("topic").notNull(),
    quote: text("quote"),
  },
  (table) => [
    primaryKey({
      columns: [table.clipId, table.personId],
    }),
  ],
);

// 8. IMPORT_LOGS — Veri aktarım hataları
export const importLogs = pgTable("import_logs", {
  id: uuid("id").defaultRandom().primaryKey(),

  fileName: varchar("file_name", { length: 255 }).notNull(),

  recordIndex: integer("record_index").notNull(),

  recordIdentifier: varchar("record_identifier", {
    length: 255,
  }),

  fieldName: varchar("field_name", { length: 255 }).notNull(),

  errorMessage: text("error_message").notNull(),

  createdAt: timestamp("created_at", {
    withTimezone: true,
    mode: "date",
  })
    .defaultNow()
    .notNull(),
});

// Son başarılı senkronizasyon bilgisi
export const syncStatus = pgTable("sync_status", {
  id: varchar("id", { length: 50 }).primaryKey(),

  lastSuccessfulSyncAt: timestamp("last_successful_sync_at", {
    withTimezone: true,
    mode: "date",
  }),
});
