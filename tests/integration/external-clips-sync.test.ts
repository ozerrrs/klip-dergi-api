import { describe, it, expect, vi } from "vitest";
import { eq, count } from "drizzle-orm";
import {
  clips,
  clipMetrics,
  clipPeople,
  episodes,
  importLogs,
} from "../../src/db/schema";
import { testDb } from "./setup";
import { syncExternalClips } from "../../src/services/external-clips-sync.service";

// Her testin değiştirebileceği bağımsız bir kopya dönsün diye fonksiyon.
function makeClip(reel: string, overrides: Record<string, unknown> = {}) {
  return {
    reel,
    url: `https://www.instagram.com/reel/${reel}/`,
    sayfa: "liderlerburaya",
    yayinTarihi: "2026-11-28T10:00:00.000Z",
    baslik: `Test klibi ${reel}`,
    metrikler: {
      izlenme: 1000,
      erisim: 800,
      begeni: 50,
      kaydetme: 10,
      paylasim: 5,
      yorum: 3,
      guncellendi: "2026-12-01T10:00:00.000Z",
    },
    ...overrides,
  };
}

const fakeResponse = { klipler: [makeClip("TEST_REEL_001")] };

// Gerçek ağa çıkmadan sync'i çalıştırmak için sahte fetch.
// Veritabanı gerçek (Testcontainers); sadece dış sunucu taklit ediliyor.
function createFakeFetch(payload: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  }) as unknown as typeof fetch;
}

function runSync(fetchImpl: typeof fetch) {
  return syncExternalClips(testDb, {
    url: "https://example.com/clips",
    apiKey: "test-key",
    fetchImpl,
  });
}

async function countRows() {
  const tables = { clips, clipMetrics, episodes } as const;
  const result: Record<string, number> = {};

  for (const [name, table] of Object.entries(tables)) {
    const [row] = await testDb.select({ total: count() }).from(table);
    result[name] = Number(row.total);
  }

  return result;
}

describe("External clips sync", () => {
  describe("ilk ve tekrar çalıştırma", () => {
    it("ilk çalıştırmada yeni klip ve metrik eklemeli", async () => {
      const result = await runSync(createFakeFetch(fakeResponse));

      expect(result.inserted).toBe(1);
      expect(result.updated).toBe(0);

      const savedClips = await testDb
        .select()
        .from(clips)
        .where(eq(clips.reel, "TEST_REEL_001"));

      expect(savedClips).toHaveLength(1);
      expect(savedClips[0].page).toBe("liderlerburaya");

      const savedMetrics = await testDb
        .select()
        .from(clipMetrics)
        .where(eq(clipMetrics.clipId, savedClips[0].id));

      expect(savedMetrics).toHaveLength(1);
      expect(savedMetrics[0].views).toBe(1000);
    });

    it("ikinci çalıştırmada klibi çoğaltmamalı ve metrikleri güncellemeli", async () => {
      await runSync(createFakeFetch(fakeResponse));

      const updatedResponse = structuredClone(fakeResponse);
      updatedResponse.klipler[0].metrikler.izlenme = 2500;

      const secondResult = await runSync(createFakeFetch(updatedResponse));

      expect(secondResult.inserted).toBe(0);
      expect(secondResult.updated).toBe(1);

      const savedClips = await testDb
        .select()
        .from(clips)
        .where(eq(clips.reel, "TEST_REEL_001"));

      expect(savedClips).toHaveLength(1);

      const savedMetrics = await testDb
        .select()
        .from(clipMetrics)
        .where(eq(clipMetrics.clipId, savedClips[0].id));

      expect(savedMetrics).toHaveLength(1);
      expect(savedMetrics[0].views).toBe(2500);
    });

    it("beş sayfalık beslemede ikinci çalıştırma yeni kayıt oluşturmamalı (çıktı)", async () => {
      const pages = [
        "liderlerburaya",
        "girisimcivizyonu",
        "viralgirisimci",
        "vizyonerceo",
        "teknolojinereyegidiyor",
      ];

      // Her sayfadan 4 reel; bazılarının kaynak videosu var, ikisi aynı videoyu paylaşıyor.
      const feed = {
        klipler: pages.flatMap((sayfa, p) =>
          Array.from({ length: 4 }, (_, i) =>
            makeClip(`REEL_${p}_${i}`, {
              sayfa,
              ...(i < 2 && {
                kaynak: {
                  videoBasligi: `Video ${p}`,
                  // YouTube ID'si tam 11 karakter olmalı (şema bunu doğruluyor).
                  youtubeId: `video${p}abcde`,
                },
              }),
            }),
          ),
        ),
      };

      const first = await runSync(createFakeFetch(feed));
      const afterFirst = await countRows();

      const second = await runSync(createFakeFetch(feed));
      const afterSecond = await countRows();

      // Testi çalıştıran kişi sonucu terminalde görsün diye tablo halinde basılıyor.
      console.table({
        "1. çalıştırma": { ...first, ...afterFirst },
        "2. çalıştırma": { ...second, ...afterSecond },
      });

      expect(first).toMatchObject({ totalReceived: 20, inserted: 20, updated: 0 });
      expect(second).toMatchObject({ totalReceived: 20, inserted: 0, updated: 20 });
      expect(afterFirst).toEqual({ clips: 20, clipMetrics: 20, episodes: 5 });
      expect(afterSecond).toEqual(afterFirst);
    });
  });

  describe("kaynak video ve kişi", () => {
    it("kaynak varsa episode oluşturup klibe bağlamalı", async () => {
      const feed = {
        klipler: [
          makeClip("WITH_SOURCE", {
            kaynak: {
              videoBasligi: "How to Build the Future",
              youtubeId: "tnBQmEqBCY0",
            },
          }),
        ],
      };

      await runSync(createFakeFetch(feed));
      await runSync(createFakeFetch(feed));

      const savedEpisodes = await testDb.select().from(episodes);
      expect(savedEpisodes).toHaveLength(1);
      expect(savedEpisodes[0]).toMatchObject({
        title: "How to Build the Future",
        youtubeId: "tnBQmEqBCY0",
        url: "https://www.youtube.com/watch?v=tnBQmEqBCY0",
      });

      const [savedClip] = await testDb
        .select()
        .from(clips)
        .where(eq(clips.reel, "WITH_SOURCE"));
      expect(savedClip.episodeId).toBe(savedEpisodes[0].id);
    });

    it("beslemede kaynak gelmezse mevcut episode bağlantısını silmemeli", async () => {
      const withSource = makeClip("KEEP_SOURCE", {
        kaynak: { videoBasligi: "Video", youtubeId: "tnBQmEqBCY0" },
      });

      await runSync(createFakeFetch({ klipler: [withSource] }));
      await runSync(createFakeFetch({ klipler: [makeClip("KEEP_SOURCE")] }));

      const [savedClip] = await testDb
        .select()
        .from(clips)
        .where(eq(clips.reel, "KEEP_SOURCE"));
      expect(savedClip.episodeId).not.toBeNull();
    });

    it("yeni gelen klip kişisi atanmamış olarak kalmalı", async () => {
      await runSync(createFakeFetch(fakeResponse));

      const [savedClip] = await testDb
        .select()
        .from(clips)
        .where(eq(clips.reel, "TEST_REEL_001"));

      // "Kişisi atanmamış" = clip_people tablosunda bu klip için satır yok.
      const links = await testDb
        .select()
        .from(clipPeople)
        .where(eq(clipPeople.clipId, savedClip.id));
      expect(links).toHaveLength(0);
    });
  });

  describe("bozuk kayıt", () => {
    it("hatalı kayıtları atlamalı ve import_logs tablosuna yazmalı", async () => {
      const result = await runSync(
        createFakeFetch({
          klipler: [
            fakeResponse.klipler[0],
            { reel: "INVALID_REEL", url: "geçersiz-url" },
          ],
        }),
      );

      expect(result.inserted).toBe(1);
      expect(result.skipped).toBe(1);

      const invalid = await testDb
        .select()
        .from(clips)
        .where(eq(clips.reel, "INVALID_REEL"));
      expect(invalid).toHaveLength(0);

      const logs = await testDb.select().from(importLogs);
      expect(logs.some((log) => log.recordIdentifier === "INVALID_REEL")).toBe(
        true,
      );
    });

    const badRecord = { reel: "INVALID_REEL", url: "geçersiz-url" };

    it("aynı bozuk kayıt tekrar gelince log'a ikinci kez yazılmamalı", async () => {
      const feed = { klipler: [fakeResponse.klipler[0], badRecord] };

      const first = await runSync(createFakeFetch(feed));
      const second = await runSync(createFakeFetch(feed));

      expect(first.newLogs).toBe(1);
      // Kayıt hâlâ atlanıyor, ama log satırı tekrar yazılmıyor
      expect(second.skipped).toBe(1);
      expect(second.newLogs).toBe(0);
      expect(await testDb.select().from(importLogs)).toHaveLength(1);
    });

    it("aynı kaydın hatası değişirse yeni bir log satırı yazmalı", async () => {
      await runSync(createFakeFetch({ klipler: [badRecord] }));
      // Bu kez url düzeldi ama başlık eksik: farklı hata
      const changed = makeClip("INVALID_REEL", { baslik: "" });
      const second = await runSync(createFakeFetch({ klipler: [changed] }));

      expect(second.newLogs).toBe(1);
      expect(await testDb.select().from(importLogs)).toHaveLength(2);
    });

    it("aynı cevapta iki kez gelen bozuk kayıt bir kez yazılmalı", async () => {
      const result = await runSync(
        createFakeFetch({ klipler: [badRecord, badRecord] }),
      );

      expect(result.skipped).toBe(2);
      expect(result.newLogs).toBe(1);
    });

    it("reel kodu olmayan bozuk kayıt da tekrar yazılmamalı", async () => {
      const noReel = { url: "geçersiz-url" };

      await runSync(createFakeFetch({ klipler: [noReel] }));
      await runSync(createFakeFetch({ klipler: [noReel] }));

      const logs = await testDb.select().from(importLogs);
      expect(logs).toHaveLength(1);
      expect(logs[0].recordIdentifier).toBeNull();
    });

    it("senkron çökse bile bozuk kayıt logu kalmalı", async () => {
      // OTHER_REEL, TEST_REEL_001 ile aynı URL'yi taşıyor → transaction geri alınır
      const feed = {
        klipler: [
          makeClip("TEST_REEL_001"),
          makeClip("OTHER_REEL", {
            url: "https://www.instagram.com/reel/TEST_REEL_001/",
          }),
          badRecord,
        ],
      };

      await expect(runSync(createFakeFetch(feed))).rejects.toThrow();

      expect((await countRows()).clips).toBe(0);
      const logs = await testDb.select().from(importLogs);
      expect(logs.map((log) => log.recordIdentifier)).toEqual(["INVALID_REEL"]);
    });
  });

  describe("sunucu hatası: var olan veriye dokunmamalı", () => {
    // Her senaryoda önce sağlam veri yazılır, sonra hata tetiklenir
    // ve verinin aynen durduğu kontrol edilir.
    async function expectDataUnchanged(failingSync: () => Promise<unknown>) {
      await runSync(createFakeFetch(fakeResponse));
      const before = await countRows();

      await expect(failingSync()).rejects.toThrow();

      expect(await countRows()).toEqual(before);

      const [savedClip] = await testDb
        .select()
        .from(clips)
        .where(eq(clips.reel, "TEST_REEL_001"));
      expect(savedClip.title).toBe("Test klibi TEST_REEL_001");
    }

    it("HTTP 500 dönerse", async () => {
      await expectDataUnchanged(() => runSync(createFakeFetch({}, 500)));
    });

    it("sunucuya hiç ulaşılamazsa (ağ hatası)", async () => {
      const networkError = vi
        .fn()
        .mockRejectedValue(new TypeError("fetch failed")) as unknown as typeof fetch;

      await expectDataUnchanged(() => runSync(networkError));
    });

    it("cevap gövdesi beklenen formatta değilse", async () => {
      await expectDataUnchanged(() =>
        runSync(createFakeFetch({ hata: "beklenmeyen" })),
      );
    });

    it("yazma sırasında veritabanı hatası olursa transaction geri alınmalı", async () => {
      // İki farklı reel aynı URL'yi taşıyor: clips.url tekil olduğu için ikincisi
      // patlar. İlk reel'in güncellemesi de geri alınmalı (yarım yazma olmamalı).
      const conflicting = {
        klipler: [
          makeClip("TEST_REEL_001", { baslik: "Değişmiş başlık" }),
          makeClip("OTHER_REEL", {
            url: "https://www.instagram.com/reel/TEST_REEL_001/",
          }),
        ],
      };

      await expectDataUnchanged(() => runSync(createFakeFetch(conflicting)));
    });
  });
});
