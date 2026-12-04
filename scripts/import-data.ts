import "dotenv/config";
import { readFileSync } from "node:fs";
import { createDb } from "../src/db/index";
import {
  people,
  photos,
  socialLinks,
  podcasts,
  episodes,
  clips,
  clipPeople,
  importLogs,
} from "../src/db/schema";
import { and, eq, count, inArray } from "drizzle-orm";

import {
  personImportSchema,
  clipImportSchema,
  clipsFileSchema,
  channelImportSchema,
  channelsFileSchema,
  invalidRecordsSchema,
  type InvalidRecord,
} from "../src/schemas/import.schema";
import { slugify } from "../src/lib/slug";

type Database = ReturnType<typeof createDb>["db"];

// Hatalı kayıtları logla. Liste parametre olarak geliyor (modül seviyesinde değil):
// importData iki kez çağrılınca önceki çağrının log'ları tekrar yazılmasın.
function logInvalidRecord(
  invalidRecords: InvalidRecord[],
  fileName: string,
  index: number,
  record: unknown,
  issues: { path: PropertyKey[]; message: string }[],
  // kanallar.json'da kimlik kaydın içinde değil, anahtarında (youtubeId) duruyor
  identifierOverride?: string,
) {
  const data =
    typeof record === "object" && record !== null
      ? (record as Record<string, unknown>)
      : {};

  const identifier =
    identifierOverride ??
    (typeof data.name === "string"
      ? data.name
      : typeof data.reel === "string"
        ? data.reel
        : typeof data.slug === "string"
          ? data.slug
          : null);

  for (const issue of issues) {
    const log: InvalidRecord = {
      fileName,
      recordIndex: index + 1,
      recordIdentifier: identifier,
      fieldName: issue.path.map(String).join(".") || "record",
      errorMessage: issue.message,
    };

    invalidRecords.push(log);

    console.error(
      `[GEÇERSİZ KAYIT] ${fileName} | Kayıt: ${index + 1} | Kimlik: ${identifier ?? "Bilinmiyor"} | Alan: ${log.fieldName} | Hata: ${log.errorMessage}`,
    );
  }
}

// Veritabanına dokunmadan doğrular. Ayrı fonksiyon: dosyanın dış yapısı bozuksa
// importData daha hiçbir şey yazmadan dursun (önce hepsini doğrula, sonra yaz).
export function validateImportData(
  rawPeople: unknown,
  rawClips: unknown,
  // Varsayılan {}: kanal dosyası verilmezse podcast aktarılmaz, gerisi aynen çalışır
  rawChannels: unknown = {},
) {
  const invalidRecords: InvalidRecord[] = [];

  // Dış yapı bozuksa tek tek kayıt atlamanın anlamı yok: bütün aktarım durur
  if (!Array.isArray(rawPeople)) {
    throw new Error("people.json bir dizi olmalıdır.");
  }

  const clipsFileResult = clipsFileSchema.safeParse(rawClips);

  if (!clipsFileResult.success) {
    throw new Error("ornek-api.json dosyasının yapısı geçersiz.");
  }

  const channelsFileResult = channelsFileSchema.safeParse(rawChannels);

  if (!channelsFileResult.success) {
    throw new Error("kanallar.json dosyasının yapısı geçersiz.");
  }

  // KANAL kayıtlarını tek tek doğrula. "_" ile başlayan anahtarlar (ör. _aciklama)
  // veri değil, dosyanın içindeki açıklama: onları atlıyoruz.
  const channelsData = Object.entries(channelsFileResult.data)
    .filter(([key]) => !key.startsWith("_"))
    .flatMap(([youtubeId, record], index) => {
      const result = channelImportSchema.safeParse(record);

      if (!result.success) {
        logInvalidRecord(
          invalidRecords,
          "kanallar.json",
          index,
          record,
          result.error.issues,
          youtubeId,
        );
        return [];
      }

      return [{ youtubeId, ...result.data }];
    });

  // PEOPLE kayıtlarını tek tek doğrula: bozuk kayıt atlanır, diğerleri devam eder
  const peopleData = rawPeople.flatMap((record, index) => {
    const result = personImportSchema.safeParse(record);

    if (!result.success) {
      logInvalidRecord(
        invalidRecords,
        "people.json",
        index,
        record,
        result.error.issues,
      );
      return [];
    }

    return [result.data];
  });

  // KLİP kayıtlarını tek tek doğrula
  const clipsData = clipsFileResult.data.klipler.flatMap((record, index) => {
    const result = clipImportSchema.safeParse(record);

    if (!result.success) {
      logInvalidRecord(
        invalidRecords,
        "ornek-api.json",
        index,
        record,
        result.error.issues,
      );
      return [];
    }

    // Dosyadaki sırayı saklıyoruz: geçersizler atlandığı için dizideki sıra değişiyor,
    // ama ilişki hatası log'a yazılırken "dosyada kaçıncı kayıt" bilgisi gerekiyor.
    return [{ ...result.data, recordIndex: index + 1 }];
  });

  return {
    peopleData,
    clipsData,
    channelsData,
    invalidRecords: invalidRecordsSchema.parse(invalidRecords),
  };
}

// URL'den sosyal medya platformunu belirle
function getPlatform(url: string): string {
  const hostname = new URL(url).hostname.replace(/^www\./, "");

  if (hostname.includes("instagram")) return "instagram";
  if (hostname.includes("youtube") || hostname === "youtu.be") return "youtube";
  if (hostname.includes("linkedin")) return "linkedin";
  if (hostname === "x.com" || hostname.includes("twitter")) return "x";
  if (hostname.includes("tiktok")) return "tiktok";

  return hostname;
}

// db ve ham veri parametre: script .env'deki veritabanını ve gerçek dosyaları verir,
// testler ise test container'ını ve elle yazılmış (bozuk da olabilen) veriyi verir.
export async function importData(
  db: Database,
  rawPeople: unknown,
  rawClips: unknown,
  rawChannels: unknown = {},
) {
  console.log("Veri aktarımı başlıyor...");

  const {
    peopleData,
    clipsData,
    channelsData,
    invalidRecords: validatedInvalidRecords,
  } = validateImportData(rawPeople, rawClips, rawChannels);

  console.log(`Toplam hatalı alan: ${validatedInvalidRecords.length}`);

  // Loglar transaction'dan ÖNCE ve ayrı yazılıyor: aktarım yarıda çökse (rollback)
  // bile hangi kayıtların neden atlandığı tabloda kalsın.
  // Boş diziyle insert Drizzle'da hata verdiği için önce uzunluğa bakıyoruz.
  if (validatedInvalidRecords.length > 0) {
    await db.insert(importLogs).values(validatedInvalidRecords);
    console.log(
      `${validatedInvalidRecords.length} hatalı alan import_logs tablosuna yazıldı.`,
    );
  }

  // Aktarım sırasında bulunan ilişki hataları (ör. klipteki kişi aktarılamamış).
  const relationErrors: InvalidRecord[] = [];

  try {
    await db.transaction(async (tx) => {
      const personIds = new Map<string, string>();
      const clipIds = new Map<string, string>();
      const episodeIds = new Map<string, string>();

      // 1. KİŞİLER
      for (const person of peopleData) {
        const [savedPerson] = await tx
          .insert(people)
          .values({
            slug: person.slug,
            name: person.name,
            bio: person.bio,
            dek: person.dek,
            updatedAt: person.updatedAt,
            editor: person.editor,
          })
          .onConflictDoUpdate({
            target: people.slug,
            set: {
              name: person.name,
              bio: person.bio,
              dek: person.dek,
              updatedAt: person.updatedAt,
              editor: person.editor,
            },
          })
          .returning({ id: people.id });

        personIds.set(person.name, savedPerson.id);

        // 2. SOSYAL MEDYA BAĞLANTILARI
        for (const link of person.links ?? []) {
          const existingLink = await tx
            .select({ id: socialLinks.id })
            .from(socialLinks)
            .where(
              and(
                eq(socialLinks.personId, savedPerson.id),
                eq(socialLinks.url, link),
              ),
            )
            .limit(1);

          if (existingLink.length === 0) {
            await tx.insert(socialLinks).values({
              personId: savedPerson.id,
              platform: getPlatform(link),
              url: link,
            });
          }
        }

        // 3. FOTOĞRAFLAR
        if (person.photo) {
          await tx
            .insert(photos)
            .values({
              personId: savedPerson.id,
              src: person.photo.src,
              width: person.photo.width,
              height: person.photo.height,
              focus: person.photo.focus ?? null,
              author: person.photo.author,
              license: person.photo.license,
              licenseUrl: person.photo.licenseUrl ?? null,
              sourceUrl: person.photo.sourceUrl,
            })
            .onConflictDoUpdate({
              target: photos.personId,
              set: {
                src: person.photo.src,
                width: person.photo.width,
                height: person.photo.height,
                focus: person.photo.focus ?? null,
                author: person.photo.author,
                license: person.photo.license,
                licenseUrl: person.photo.licenseUrl ?? null,
                sourceUrl: person.photo.sourceUrl,
              },
            });
        }
      }

      console.log(`${personIds.size} kişi aktarıldı.`);

      // 4. PODCAST KANALLARI
      // Birden çok video aynı kanala ait olabilir (ör. Y Combinator): slug'a göre tek kayıt.
      const podcastIdsBySlug = new Map<string, string>();
      // Episode yazarken "bu video hangi kanalın?" sorusuna cevap için
      const podcastIdsByVideo = new Map<string, string>();

      for (const channel of channelsData) {
        const slug = slugify(channel.ad);
        let podcastId = podcastIdsBySlug.get(slug);

        if (!podcastId) {
          const [savedPodcast] = await tx
            .insert(podcasts)
            .values({ slug, name: channel.ad, url: channel.adres })
            .onConflictDoUpdate({
              target: podcasts.slug,
              set: { name: channel.ad, url: channel.adres },
            })
            .returning({ id: podcasts.id });

          podcastId = savedPodcast.id;
          podcastIdsBySlug.set(slug, podcastId);
        }

        podcastIdsByVideo.set(channel.youtubeId, podcastId);
      }

      console.log(`${podcastIdsBySlug.size} podcast kanalı aktarıldı.`);

      // 5. YOUTUBE KAYNAKLARI (EPISODES)
      for (const clip of clipsData) {
        if (!clip.kaynak) continue;

        const youtubeId = clip.kaynak.youtubeId;
        const episodeUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
        // Kanalı bilinmeyen video için undefined: güncellemede SET'e girmez,
        // yani daha önce bağlanmış bir kanal silinmez.
        const podcastId = podcastIdsByVideo.get(youtubeId);

        if (!episodeIds.has(youtubeId)) {
          const [savedEpisode] = await tx
            .insert(episodes)
            .values({
              title: clip.kaynak.videoBasligi,
              youtubeId,
              url: episodeUrl,
              podcastId: podcastId ?? null,
            })
            .onConflictDoUpdate({
              target: episodes.youtubeId,
              set: {
                title: clip.kaynak.videoBasligi,
                url: episodeUrl,
                podcastId,
              },
            })
            .returning({ id: episodes.id });

          episodeIds.set(youtubeId, savedEpisode.id);
        }
      }

      console.log(`${episodeIds.size} YouTube kaynağı aktarıldı.`);

      // 6. KLİPLER
      for (const clip of clipsData) {
        const episodeId = clip.kaynak
          ? (episodeIds.get(clip.kaynak.youtubeId) ?? null)
          : null;

        const [savedClip] = await tx
          .insert(clips)
          .values({
            reel: clip.reel,
            url: clip.url,
            platform: "instagram",
            title: clip.baslik,
            publishedAt: clip.yayinTarihi,
            cover: `/kapaklar/${clip.reel}.jpg`,
            episodeId,
          })
          .onConflictDoUpdate({
            target: clips.reel,
            set: {
              url: clip.url,
              platform: "instagram",
              title: clip.baslik,
              publishedAt: clip.yayinTarihi,
              cover: `/kapaklar/${clip.reel}.jpg`,
              episodeId,
            },
          })
          .returning({ id: clips.id });

        clipIds.set(clip.reel, savedClip.id);

        // 7. KİŞİ - KLİP İLİŞKİLERİ
        // Önce bu klibin eski ilişkilerini temizle; ama SADECE bu import'ta geçerli olan
        // kişilerinkini. Kaydı geçersiz olup atlanan kişinin eski bağlantısı silinmesin,
        // "atlamak" o kişiye hiç dokunmamak demek (veri düzeltilince sonraki import günceller).
        const validPersonIds = [...personIds.values()];
        if (validPersonIds.length > 0) {
          await tx
            .delete(clipPeople)
            .where(
              and(
                eq(clipPeople.clipId, savedClip.id),
                inArray(clipPeople.personId, validPersonIds),
              ),
            );
        }

        for (const personName of clip.kisiler) {
          const personId = personIds.get(personName);

          // Kişi kaydı geçersiz olduğu için aktarılmadıysa bütün aktarımı durdurmak yerine
          // sadece bu bağlantıyı atlıyoruz; klip ve diğer kişiler yine aktarılıyor.
          if (!personId) {
            relationErrors.push({
              fileName: "ornek-api.json",
              recordIndex: clip.recordIndex,
              recordIdentifier: clip.reel,
              fieldName: "kisiler",
              errorMessage: `Kişi bulunamadı: ${personName}. Klip-kişi bağlantısı güncellenmedi, varsa eskisi korundu.`,
            });
            console.error(
              `[ATLANAN BAĞLANTI] Klip: ${clip.reel} | Kişi bulunamadı: ${personName}`,
            );
            continue;
          }

          const note = peopleData
            .find((person) => person.name === personName)
            ?.clipNotes?.find((item) => item.reel === clip.reel);

          await tx.insert(clipPeople).values({
            clipId: savedClip.id,
            personId,
            topic: note?.topic ?? "klip",
            quote: note?.quote ?? null,
          });
        }
      }

      console.log(`${clipIds.size} klip aktarıldı.`);
    });
  } finally {
    // finally: transaction başarılı da olsa çökse de (rollback) bu loglar kalsın.
    // db ile (tx değil) yazıyoruz ki rollback'ten etkilenmesin.
    if (relationErrors.length > 0) {
      await db
        .insert(importLogs)
        .values(invalidRecordsSchema.parse(relationErrors));
      console.log(
        `${relationErrors.length} atlanan bağlantı import_logs tablosuna yazıldı.`,
      );
    }
  }

  // 8. TABLO KAYIT SAYILARI
  const tables = [
    ["people", people],
    ["photos", photos],
    ["social_links", socialLinks],
    ["podcasts", podcasts],
    ["episodes", episodes],
    ["clips", clips],
    ["clip_people", clipPeople],
  ] as const;

  console.log("\n--- Veritabanı kayıt sayıları ---");

  for (const [name, table] of tables) {
    const [result] = await db.select({ total: count() }).from(table);

    console.log(`${name}: ${result.total}`);
  }

  console.log("\nVeri aktarımı başarıyla tamamlandı!");
}

// Gerçek dosyaları okur. Ayrı fonksiyon: test-idempotency.ts de aynı dosyaları kullanıyor.
export function readDataFiles() {
  return {
    rawPeople: JSON.parse(
      readFileSync("src/data/people.json", "utf-8"),
    ) as unknown,
    rawClips: JSON.parse(
      readFileSync("src/data/ornek-api.json", "utf-8"),
    ) as unknown,
    // Frontend'deki ../klip-dergi/src/data/kanallar.json'un kopyası
    rawChannels: JSON.parse(
      readFileSync("src/data/kanallar.json", "utf-8"),
    ) as unknown,
  };
}

// Script'lerin giriş noktası: .env'deki veritabanına gerçek dosyaları aktarır.
// seed.ts ve bu dosya aynı işi yapıyor; kod tek yerde dursun diye burada.
export async function runImportFromFiles() {
  const { db, pool } = createDb(process.env.DATABASE_URL!);

  try {
    const { rawPeople, rawClips, rawChannels } = readDataFiles();
    await importData(db, rawPeople, rawClips, rawChannels);
  } catch (error) {
    console.error("Veri aktarımı başarısız:", error);
    process.exitCode = 1;
  } finally {
    // Bağlantı havuzu kapanmazsa Node açık bağlantıları bekler ve script bitmez.
    await pool.end();
  }
}

// Sadece "npx tsx scripts/import-data.ts" ile doğrudan çalıştırılınca aktarım yapılsın.
// seed.ts / test-idempotency.ts bu dosyayı import ettiğinde require.main o dosyalar olur,
// böylece aktarım fazladan bir kez daha çalışmaz.
if (require.main === module) {
  void runImportFromFiles();
}
