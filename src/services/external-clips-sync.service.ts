import { eq, inArray } from "drizzle-orm";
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

  // 2. Hatalı kayıtları logla. Transaction'dan ÖNCE ve db ile: senkron aşağıda
  // çökse (rollback) bile "hangi kayıt neden atlandı" bilgisi kaybolmasın.
  const newLogCount = await logNewInvalidRecords(db, invalidRecords);

  // 3. Veritabanı işlemlerini tek transaction içinde yap.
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

      // 4. Kaynak video varsa episodes'a yaz; seed ile aynı kural (youtubeId tekil),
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

      // 5. Klip kaydını ekle veya güncelle.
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

      // 6. İstatistikleri ekle veya güncelle.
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

    return {
      totalReceived: result.totalReceived,
      inserted,
      updated,
      skipped: invalidRecords.length,
      newLogs: newLogCount,
    };
  });
}

const LOG_FILE_NAME = "external-clips-api";

type InvalidRecord = Awaited<
  ReturnType<typeof fetchExternalClips>
>["invalidRecords"][number];

// "Aynı kayıt, aynı hata" anahtarı. reel null olabilir (kayıtta reel kodu bile yoksa);
// null'ı ayrı bir işaretle tutuyoruz ki "null" metni olan bir reel koduyla karışmasın.
function logKey(reel: string | null, error: string) {
  return `${reel === null ? "\u0000" : reel}|${error}`;
}

// Bozuk kayıt beslemede durdukça senkron her saat onu yeniden görür. Sadece daha önce
// yazılmamış (reel + hata) çiftlerini yazıyoruz: tablo büyümez, ilk görülme zamanı korunur.
// Hata değişirse (ör. başka bir alan bozuldu) yeni bir satır olarak yazılır.
export async function logNewInvalidRecords(
  db: Database,
  invalidRecords: InvalidRecord[],
) {
  if (invalidRecords.length === 0) return 0;

  const existing = await db
    .select({
      reel: importLogs.recordIdentifier,
      error: importLogs.errorMessage,
    })
    .from(importLogs)
    .where(eq(importLogs.fileName, LOG_FILE_NAME));

  const seen = new Set(existing.map((row) => logKey(row.reel, row.error)));

  const newRecords = invalidRecords.filter((record) => {
    const key = logKey(record.reel, record.error);
    // Aynı cevapta aynı bozuk kayıt iki kez gelirse de bir kez yazılsın
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Boş diziyle insert Drizzle'da hata veriyor
  if (newRecords.length > 0) {
    await db.insert(importLogs).values(
      newRecords.map((record) => ({
        fileName: LOG_FILE_NAME,
        recordIndex: record.index,
        recordIdentifier: record.reel,
        fieldName: "record",
        errorMessage: record.error,
      })),
    );
  }

  return newRecords.length;
}
