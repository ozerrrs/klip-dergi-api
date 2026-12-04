import { inArray } from "drizzle-orm";
import type { createDb } from "../db";
import { clips, clipMetrics, episodes, importLogs } from "../db/schema";
import { fetchExternalClips } from "./external-clips.service";

type Database = ReturnType<typeof createDb>["db"];

type SyncOptions = {
  url: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
};

export async function syncExternalClips(db: Database, options: SyncOptions) {
  // 1. Önce dış API'den verileri çek ve doğrula.
  // Bu aşamada veritabanına hiçbir kayıt yazılmaz.
  const result = await fetchExternalClips(options);

  const { validClips, invalidRecords } = result;

  // 2. Veritabanı işlemlerini tek transaction içinde yap.
  return db.transaction(async (tx) => {
    let inserted = 0;
    let updated = 0;

    const reelCodes = validClips.map((clip) => clip.reel);

    const existingRows = reelCodes.length
      ? await tx
          .select({ reel: clips.reel })
          .from(clips)
          .where(inArray(clips.reel, reelCodes))
      : [];

    const existingReels = new Set(existingRows.map((row) => row.reel));

    const processedReels = new Set<string>();

    for (const clip of validClips) {
      const isExisting =
        existingReels.has(clip.reel) || processedReels.has(clip.reel);

      // 3. Kaynak video varsa episodes'a yaz; seed ile aynı kural (youtubeId tekil),
      // böylece aynı video iki farklı yoldan gelse de tek episode olur.
      let episodeId: string | undefined;

      if (clip.kaynak) {
        const episodeUrl = `https://www.youtube.com/watch?v=${clip.kaynak.youtubeId}`;

        const [savedEpisode] = await tx
          .insert(episodes)
          .values({
            title: clip.kaynak.videoBasligi,
            youtubeId: clip.kaynak.youtubeId,
            url: episodeUrl,
          })
          .onConflictDoUpdate({
            target: episodes.youtubeId,
            set: { title: clip.kaynak.videoBasligi, url: episodeUrl },
          })
          .returning({ id: episodes.id });

        episodeId = savedEpisode.id;
      }

      // 4. Klip kaydını ekle veya güncelle.
      const [savedClip] = await tx
        .insert(clips)
        .values({
          reel: clip.reel,
          url: clip.url,
          platform: "instagram",
          title: clip.baslik,
          publishedAt: new Date(clip.yayinTarihi),
          page: clip.sayfa,
          episodeId: episodeId ?? null,
        })
        .onConflictDoUpdate({
          target: clips.reel,
          set: {
            url: clip.url,
            title: clip.baslik,
            publishedAt: new Date(clip.yayinTarihi),
            page: clip.sayfa,
            // Beslemede kaynak yoksa mevcut bağlantıyı silme: elle/seed ile
            // bağlanmış bir kaynak olabilir. undefined alan SET'e hiç girmez.
            episodeId,
          },
        })
        .returning({ id: clips.id });

      // 5. İstatistikleri ekle veya güncelle.
      await tx
        .insert(clipMetrics)
        .values({
          clipId: savedClip.id,
          views: clip.metrikler.izlenme,
          reach: clip.metrikler.erisim,
          likes: clip.metrikler.begeni,
          saves: clip.metrikler.kaydetme,
          shares: clip.metrikler.paylasim,
          comments: clip.metrikler.yorum,
          updatedAt: new Date(clip.metrikler.guncellendi),
        })
        .onConflictDoUpdate({
          target: clipMetrics.clipId,
          set: {
            views: clip.metrikler.izlenme,
            reach: clip.metrikler.erisim,
            likes: clip.metrikler.begeni,
            saves: clip.metrikler.kaydetme,
            shares: clip.metrikler.paylasim,
            comments: clip.metrikler.yorum,
            updatedAt: new Date(clip.metrikler.guncellendi),
          },
        });

      if (isExisting) {
        updated++;
      } else {
        inserted++;
      }

      processedReels.add(clip.reel);
    }

    // 6. Hatalı kayıtları import_logs tablosuna yaz.
    if (invalidRecords.length > 0) {
      await tx.insert(importLogs).values(
        invalidRecords.map((record) => ({
          fileName: "external-clips-api",
          recordIndex: record.index,
          recordIdentifier: record.reel,
          fieldName: "record",
          errorMessage: record.error,
        })),
      );
    }

    return {
      totalReceived: result.totalReceived,
      inserted,
      updated,
      skipped: invalidRecords.length,
    };
  });
}
