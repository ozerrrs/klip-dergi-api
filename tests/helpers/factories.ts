import {
  people,
  clips,
  clipPeople,
  clipMetrics,
  podcasts,
  episodes,
} from "../../src/db/schema";
import type { createDb } from "../../src/db";

type Database = ReturnType<typeof createDb>["db"];

// Fabrika (factory): varsayılan değerlerle TEK kayıt ekler.
// Test yalnızca kendisi için önemli alanı verir (overrides), gerisi varsayılandan gelir.
// Böylece testte görünen her değer "bu test için önemli" demektir.
//
// Tipler Drizzle şemasından ($inferInsert) geliyor: tabloya alan eklenirse
// fabrikalar da otomatik o alanı tanır, aynı şeyi iki kez yazmıyoruz.

// slug, reel, youtubeId, url gibi alanlar unique: aynı testte iki kayıt çakışmasın diye
let counter = 0;
function next() {
  counter += 1;
  return counter;
}

export async function createPerson(
  db: Database,
  overrides: Partial<typeof people.$inferInsert> = {},
) {
  const n = next();

  const [person] = await db
    .insert(people)
    .values({
      slug: `test-kisi-${n}`,
      name: `Test Kişi ${n}`,
      bio: "Test biyografisi",
      dek: "Test açıklaması",
      updatedAt: new Date("2026-01-01T12:00:00Z"),
      editor: "Test Editörü",
      ...overrides,
    })
    .returning();

  return person;
}

export async function createClip(
  db: Database,
  overrides: Partial<typeof clips.$inferInsert> = {},
) {
  // reel verilmişse url ve kapak da ondan türesin: gerçek veride de böyle
  const reel = overrides.reel ?? `test-reel-${next()}`;

  const [clip] = await db
    .insert(clips)
    .values({
      url: `https://www.instagram.com/reel/${reel}/`,
      platform: "instagram",
      title: `${reel} klibi`,
      publishedAt: new Date("2026-01-01T12:00:00Z"),
      cover: `/kapaklar/${reel}.jpg`,
      ...overrides,
      reel,
    })
    .returning();

  return clip;
}

export async function createPodcast(
  db: Database,
  overrides: Partial<typeof podcasts.$inferInsert> = {},
) {
  const n = next();

  const [podcast] = await db
    .insert(podcasts)
    .values({
      slug: `test-podcast-${n}`,
      name: `Test Podcast ${n}`,
      host: "Test Sunucusu",
      url: `https://www.youtube.com/@test-podcast-${n}`,
      platforms: ["youtube"],
      ...overrides,
    })
    .returning();

  return podcast;
}

export async function createEpisode(
  db: Database,
  overrides: Partial<typeof episodes.$inferInsert> = {},
) {
  const youtubeId =
    overrides.youtubeId ?? `testvid${String(next()).padStart(4, "0")}`;

  const [episode] = await db
    .insert(episodes)
    .values({
      title: "Test Podcast Bölümü",
      url: `https://www.youtube.com/watch?v=${youtubeId}`,
      ...overrides,
      youtubeId,
    })
    .returning();

  return episode;
}

// Klibin izlenme metrikleri. /clips sıralaması için sadece views önemli; diğerleri 0.
export async function createClipMetrics(
  db: Database,
  clip: { id: string },
  overrides: Partial<typeof clipMetrics.$inferInsert> = {},
) {
  const [metrics] = await db
    .insert(clipMetrics)
    .values({
      clipId: clip.id,
      views: 0,
      updatedAt: new Date("2026-01-01T12:00:00Z"),
      ...overrides,
    })
    .returning();

  return metrics;
}

export async function linkClip(
  db: Database,
  link: {
    person: { id: string };
    clip: { id: string };
    topic: string;
    quote?: string;
  },
) {
  const [row] = await db
    .insert(clipPeople)
    .values({
      personId: link.person.id,
      clipId: link.clip.id,
      topic: link.topic,
      quote: link.quote,
    })
    .returning();

  return row;
}
