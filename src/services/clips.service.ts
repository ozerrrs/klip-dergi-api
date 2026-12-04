import type { createDb } from "../db";
import {
  clips,
  clipPeople,
  people,
  episodes,
  clipMetrics,
} from "../db/schema";
import { eq } from "drizzle-orm";
import { rankClips } from "../lib/clip-sorting";

type Database = ReturnType<typeof createDb>["db"];

// Yanıttaki tek klip: Şeyma'nın örnek cevabıyla (ornek-api.json) aynı Türkçe alanlar.
// Sözleşmede olmayan sayfa ve izlenme bilgisi burada YOK: sadece sıralamada kullanılıyor.
type ClipResponse = {
  reel: string;
  url: string;
  yayinTarihi: string;
  baslik: string;
  kaynak?: {
    videoBasligi: string;
    youtubeId: string;
  };
  kisiler: string[];
};

export async function getAllClips(db: Database) {
  const rows = await db
    .select({
      id: clips.id,
      reel: clips.reel,
      url: clips.url,
      publishedAt: clips.publishedAt,
      title: clips.title,
      page: clips.page,
      views: clipMetrics.views,
      personName: people.name,
      episodeTitle: episodes.title,
      youtubeId: episodes.youtubeId,
    })
    .from(clips)
    // innerJoin: clip_people'da satırı olmayan (kişisi atanmamış) klip sonuca hiç girmez.
    // Site kişisiz klibi zaten göstermiyor.
    .innerJoin(clipPeople, eq(clips.id, clipPeople.clipId))
    .innerJoin(people, eq(clipPeople.personId, people.id))
    .leftJoin(episodes, eq(clips.episodeId, episodes.id))
    // leftJoin: metriği olmayan klip kaybolmasın (views null gelir, aşağıda 0 sayılır).
    // clip_metrics.clip_id tekil: bu join satır çoğaltmaz. Çoğalma sadece klibin
    // birden çok kişisi olunca olur, onu da aşağıda klip id'sine göre birleştiriyoruz.
    .leftJoin(clipMetrics, eq(clips.id, clipMetrics.clipId))
    // Kişi adları her istekte aynı sırada gelsin
    .orderBy(people.name);

  // Bir klibin her kişisi ayrı satır olarak geliyor: klip id'sine göre tek kayıtta topla
  const clipsById = new Map<
    string,
    {
      reel: string;
      publishedAt: Date;
      page: string | null;
      views: number;
      response: ClipResponse;
    }
  >();

  for (const row of rows) {
    let clip = clipsById.get(row.id);

    if (!clip) {
      clip = {
        reel: row.reel,
        publishedAt: row.publishedAt,
        page: row.page,
        // Metrik kaydı yoksa izlenme 0 kabul edilir
        views: row.views ?? 0,
        response: {
          reel: row.reel,
          url: row.url,
          yayinTarihi: row.publishedAt.toISOString(),
          baslik: row.title,
          // kaynak opsiyonel: bölümü yoksa alan hiç eklenmez (null değil)
          ...(row.episodeTitle && row.youtubeId
            ? {
                kaynak: {
                  videoBasligi: row.episodeTitle,
                  youtubeId: row.youtubeId,
                },
              }
            : {}),
          kisiler: [],
        },
      };

      clipsById.set(row.id, clip);
    }

    if (!clip.response.kisiler.includes(row.personName)) {
      clip.response.kisiler.push(row.personName);
    }
  }

  // Sıralama SQL'de değil burada: sayfa çeşitlendirme her adımda bir önceki seçime
  // bakıyor, bunu tek bir ORDER BY ile yazmak mümkün değil.
  const ranked = rankClips([...clipsById.values()]);

  return {
    klipler: ranked.map((clip) => clip.response),
  };
}
