import { describe, it, expect } from "vitest";
import { count, eq } from "drizzle-orm";
import { testDb } from "./setup";
import {
  importData,
  readDataFiles,
  validateImportData,
} from "../../scripts/import-data";
import {
  people,
  photos,
  socialLinks,
  podcasts,
  episodes,
  clips,
  clipPeople,
  importLogs,
} from "../../src/db/schema";

// Veri aktarımı (seed/import) testleri.
// CLAUDE.md: "Bozuk bir kayıt bütün yanıtı çökertmesin: yalnızca veri aktarımı sırasında
// atlanabilir ve log'a yazılabilir." → asıl test edilen davranış bu.

// people.json'daki bir kişinin biçimi. Testler bunun TEK alanını bozar,
// böylece hangi alan yüzünden reddedildiği açıkça görünür.
function validPerson(overrides: Record<string, unknown> = {}) {
  return {
    slug: "nevzat-aydin",
    name: "Nevzat Aydın",
    bio: "Girişimci.",
    dek: "Yemeksepeti'nin kurucusu.",
    links: ["https://www.instagram.com/nevzataydin/"],
    clipNotes: [
      { reel: "Ddqm-BsAxNj", topic: "girişimcilik", quote: "Korkma, dene." },
    ],
    updatedAt: "2026-11-14",
    editor: "Test Editörü",
    photo: {
      src: "/fotograflar/nevzat-aydin.jpg",
      width: 800,
      height: 1000,
      author: "Test Fotoğrafçı",
      license: "CC BY 4.0",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Nevzat.jpg",
    },
    ...overrides,
  };
}

// ornek-api.json'daki bir klibin biçimi
function validClip(overrides: Record<string, unknown> = {}) {
  return {
    reel: "Ddqm-BsAxNj",
    url: "https://www.instagram.com/reel/Ddqm-BsAxNj/",
    yayinTarihi: "2026-09-24",
    baslik: "Başarısızlıktan korkma",
    kaynak: { videoBasligi: "Nevzat Aydın ile Girişimcilik", youtubeId: "sD09TB7M7u4" },
    kisiler: ["Nevzat Aydın"],
    ...overrides,
  };
}

// kanallar.json'un biçimi: anahtar youtubeId, değer kanal
function validChannels(overrides: Record<string, unknown> = {}) {
  return {
    _aciklama: "Test dosyası",
    sD09TB7M7u4: {
      ad: "Kolay Değil",
      adres: "https://www.youtube.com/@KolayDe%C4%9Fil",
    },
    ...overrides,
  };
}

async function countRows() {
  const tables = {
    people,
    photos,
    socialLinks,
    podcasts,
    episodes,
    clips,
    clipPeople,
    importLogs,
  };
  const result: Record<string, number> = {};

  for (const [name, table] of Object.entries(tables)) {
    const [row] = await testDb.select({ total: count() }).from(table);
    result[name] = Number(row.total);
  }

  return result;
}

describe("Veri aktarımı (importData)", () => {
  describe("geçerli veri", () => {
    it("bütün tablolara doğru aktarılmalı", async () => {
      await importData(testDb, [validPerson()], { klipler: [validClip()] });

      expect(await countRows()).toEqual({
        people: 1,
        photos: 1,
        socialLinks: 1,
        podcasts: 0, // kanal dosyası verilmedi
        episodes: 1, // klibin kaynağı
        clips: 1,
        clipPeople: 1,
        importLogs: 0, // hata yok → log yok
      });

      // Konu ve alıntı, kişinin klip notundan (clipNotes) bağlantıya geçmeli
      const [link] = await testDb.select().from(clipPeople);
      expect(link.topic).toBe("girişimcilik");
      expect(link.quote).toBe("Korkma, dene.");
    });

    it("gerçek people.json ve ornek-api.json hatasız aktarılmalı (npm run db:seed)", async () => {
      // Seed'in yaptığı işin aynısı, ama test container'ına
      const { rawPeople, rawClips, rawChannels } = readDataFiles();

      await importData(testDb, rawPeople, rawClips, rawChannels);

      const rows = await countRows();
      expect(rows.people).toBe(12); // CLAUDE.md: örnek veride 12 kişi var
      expect(rows.podcasts).toBe(8); // kanallar.json: 10 video, 8 farklı kanal
      expect(rows.importLogs).toBe(0);
    });

    it("iki kez çalıştırılınca kayıt sayısı değişmemeli (idempotency)", async () => {
      // scripts/test-idempotency.ts'in otomatik karşılığı
      const { rawPeople, rawClips, rawChannels } = readDataFiles();

      await importData(testDb, rawPeople, rawClips, rawChannels);
      const firstRun = await countRows();

      await importData(testDb, rawPeople, rawClips, rawChannels);
      const secondRun = await countRows();

      expect(secondRun).toEqual(firstRun);
    });

    it("klip notu olmayan kişinin bağlantısında konu 'klip' olmalı", async () => {
      // Kişi klipte geçiyor ama bu klip için notu yok → varsayılan konu
      await importData(testDb, [validPerson({ clipNotes: [] })], {
        klipler: [validClip()],
      });

      const [link] = await testDb.select().from(clipPeople);
      expect(link.topic).toBe("klip");
      expect(link.quote).toBeNull();
    });
  });

  describe("podcast kanalları (kanallar.json)", () => {
    it("kanal podcasts'a yazılmalı ve videonun episode'u ona bağlanmalı", async () => {
      await importData(
        testDb,
        [validPerson()],
        { klipler: [validClip()] },
        validChannels(),
      );

      const [podcast] = await testDb.select().from(podcasts);
      expect(podcast).toMatchObject({
        slug: "kolay-degil",
        name: "Kolay Değil",
        url: "https://www.youtube.com/@KolayDe%C4%9Fil",
        host: null, // veride yok (sorular.md)
        platforms: [],
      });

      const [episode] = await testDb.select().from(episodes);
      expect(episode.podcastId).toBe(podcast.id);
    });

    it("aynı kanalın iki videosu tek podcast kaydı oluşturmalı", async () => {
      const channel = { ad: "Y Combinator", adres: "https://www.youtube.com/@ycombinator" };

      await importData(
        testDb,
        [validPerson()],
        {
          klipler: [
            validClip(),
            validClip({
              reel: "ikinci-reel",
              url: "https://www.instagram.com/reel/ikinci-reel/",
              kaynak: { videoBasligi: "Başka video", youtubeId: "tnBQmEqBCY0" },
            }),
          ],
        },
        { sD09TB7M7u4: channel, tnBQmEqBCY0: channel },
      );

      const savedPodcasts = await testDb.select().from(podcasts);
      expect(savedPodcasts).toHaveLength(1);

      const savedEpisodes = await testDb.select().from(episodes);
      expect(savedEpisodes).toHaveLength(2);
      for (const episode of savedEpisodes) {
        expect(episode.podcastId).toBe(savedPodcasts[0].id);
      }
    });

    it("kanalı listede olmayan videonun episode'u podcastsiz kalmalı", async () => {
      await importData(
        testDb,
        [validPerson()],
        { klipler: [validClip()] },
        { _aciklama: "boş" },
      );

      const [episode] = await testDb.select().from(episodes);
      expect(episode.podcastId).toBeNull();
    });

    it("bozuk kanal atlanmalı ve youtubeId ile log'a yazılmalı", async () => {
      await importData(
        testDb,
        [validPerson()],
        { klipler: [validClip()] },
        validChannels({
          bozukVideo1: { ad: "Bozuk Kanal", adres: "adres-degil" },
          bozukVideo2: { ad: "!!!", adres: "https://www.youtube.com/@x" },
        }),
      );

      // Geçerli kanal yine aktarıldı
      expect((await countRows()).podcasts).toBe(1);

      const logs = await testDb.select().from(importLogs);
      expect(
        logs.map((log) => [log.recordIdentifier, log.fieldName]).sort(),
      ).toEqual([
        ["bozukVideo1", "adres"],
        ["bozukVideo2", "ad"],
      ]);
      for (const log of logs) {
        expect(log.fileName).toBe("kanallar.json");
      }
    });

    it("kanallar.json nesne değilse hiçbir şey yazmadan durmalı", async () => {
      await expect(
        importData(testDb, [validPerson()], { klipler: [] }, ["dizi"]),
      ).rejects.toThrow("kanallar.json dosyasının yapısı geçersiz.");

      expect(await countRows()).toMatchObject({ people: 0, podcasts: 0 });
    });
  });

  describe("bozuk kayıt", () => {
    it("bozuk kişi atlanmalı, log'a yazılmalı, diğer kişiler aktarılmalı", async () => {
      await importData(
        testDb,
        [
          validPerson(),
          // 2. kayıt: slug kalıba uymuyor VE bio boş
          validPerson({
            slug: "Bozuk Slug",
            name: "Bozuk Kişi",
            bio: "",
            clipNotes: [],
          }),
        ],
        { klipler: [] },
      );

      const savedPeople = await testDb.select().from(people);
      expect(savedPeople.map((person) => person.name)).toEqual(["Nevzat Aydın"]);

      // Her bozuk alan ayrı bir log satırı: hangi dosya, kaçıncı kayıt, kim, hangi alan
      const logs = await testDb.select().from(importLogs);
      expect(logs.map((log) => log.fieldName).sort()).toEqual(["bio", "slug"]);
      for (const log of logs) {
        expect(log.fileName).toBe("people.json");
        expect(log.recordIndex).toBe(2); // 1'den başlıyor: dosyadaki 2. kayıt
        expect(log.recordIdentifier).toBe("Bozuk Kişi");
        expect(log.errorMessage.length).toBeGreaterThan(0);
      }
    });

    it("bozuk klip atlanmalı, log'a yazılmalı, diğer klipler aktarılmalı", async () => {
      await importData(testDb, [validPerson()], {
        klipler: [
          validClip(),
          validClip({ reel: "bozuk-reel", url: "geçersiz-adres" }),
        ],
      });

      const savedClips = await testDb.select().from(clips);
      expect(savedClips.map((clip) => clip.reel)).toEqual(["Ddqm-BsAxNj"]);

      const logs = await testDb.select().from(importLogs);
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        fileName: "ornek-api.json",
        recordIndex: 2,
        recordIdentifier: "bozuk-reel",
        fieldName: "url",
      });
    });

    it("klipteki kişi aktarılmamışsa yalnızca o bağlantı atlanmalı", async () => {
      await importData(testDb, [validPerson()], {
        klipler: [validClip({ kisiler: ["Nevzat Aydın", "Olmayan Kişi"] })],
      });

      // Klip ve geçerli kişinin bağlantısı aktarıldı
      expect((await countRows()).clips).toBe(1);
      expect((await countRows()).clipPeople).toBe(1);

      const logs = await testDb.select().from(importLogs);
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        fileName: "ornek-api.json",
        recordIdentifier: "Ddqm-BsAxNj",
        fieldName: "kisiler",
      });
      expect(logs[0].errorMessage).toContain("Olmayan Kişi");
    });

    it("sonraki import'ta kaydı bozuk olan kişinin eski bağlantısı korunmalı", async () => {
      // İki kişi şart: tek kişi bozuk olunca geçerli kişi kalmaz ve kod silme
      // adımına hiç girmez (validPersonIds boş) → test asıl kuralı denemezdi.
      const hamdi = validPerson({
        slug: "hamdi-ulukaya",
        name: "Hamdi Ulukaya",
        links: [],
        clipNotes: [{ reel: "Ddqm-BsAxNj", topic: "ekip" }],
      });
      const clipFile = {
        klipler: [validClip({ kisiler: ["Nevzat Aydın", "Hamdi Ulukaya"] })],
      };

      // 1. import: ikisi de geçerli, ikisi de klibe bağlandı
      await importData(testDb, [validPerson(), hamdi], clipFile);

      // 2. import: Nevzat geçerli (bağlantıları yenilenir), Hamdi bozuk (bio boş → atlanır)
      await importData(
        testDb,
        [validPerson(), { ...hamdi, bio: "" }],
        clipFile,
      );

      // Klibin bağlantıları silinip yeniden yazılırken yalnızca GEÇERLİ kişilerinki
      // silinmeli. "Atlamak" Hamdi'ye hiç dokunmamak demek: eski bağlantısı durmalı.
      const links = await testDb
        .select({ name: people.name, topic: clipPeople.topic })
        .from(clipPeople)
        .innerJoin(people, eq(clipPeople.personId, people.id));

      expect(links).toEqual(
        expect.arrayContaining([
          { name: "Nevzat Aydın", topic: "girişimcilik" },
          { name: "Hamdi Ulukaya", topic: "ekip" },
        ]),
      );
      expect(links).toHaveLength(2);

      const [savedHamdi] = await testDb
        .select()
        .from(people)
        .where(eq(people.slug, "hamdi-ulukaya"));
      expect(savedHamdi.bio).toBe("Girişimci."); // eski (geçerli) değer duruyor
    });
  });

  describe("dosyanın dış yapısı bozuk", () => {
    it("people.json dizi değilse hiçbir şey yazmadan durmalı", async () => {
      await expect(
        importData(testDb, { kisiler: [] }, { klipler: [validClip()] }),
      ).rejects.toThrow("people.json bir dizi olmalıdır.");

      // Önce doğrulama, sonra yazma: yarım aktarım yok
      expect(await countRows()).toMatchObject({
        people: 0,
        clips: 0,
        importLogs: 0,
      });
    });

    it("ornek-api.json'da 'klipler' yoksa hiçbir şey yazmadan durmalı", async () => {
      await expect(
        importData(testDb, [validPerson()], { clips: [] }),
      ).rejects.toThrow("ornek-api.json dosyasının yapısı geçersiz.");

      expect(await countRows()).toMatchObject({ people: 0, importLogs: 0 });
    });
  });
});

describe("validateImportData", () => {
  it("veritabanına dokunmadan geçerli ve geçersiz kayıtları ayırmalı", async () => {
    const result = validateImportData(
      [validPerson(), validPerson({ editor: "" })],
      { klipler: [validClip(), validClip({ baslik: "" })] },
    );

    expect(result.peopleData).toHaveLength(1);
    expect(result.clipsData).toHaveLength(1);
    expect(result.invalidRecords.map((record) => record.fieldName)).toEqual([
      "editor",
      "baslik",
    ]);
    // Fonksiyon saf (pure): hiçbir tabloya yazmamalı
    expect((await countRows()).importLogs).toBe(0);
  });

  it("iki kez çağrılınca önceki çağrının hataları birikmemeli", () => {
    // Eskiden liste modül seviyesindeydi; ikinci çağrı ilkinin hatalarını da taşırdı
    validateImportData([validPerson({ editor: "" })], { klipler: [] });
    const second = validateImportData([validPerson()], { klipler: [] });

    expect(second.invalidRecords).toEqual([]);
  });

  it("tarih dizesini Date nesnesine çevirmeli", () => {
    const result = validateImportData([validPerson()], {
      klipler: [validClip({ yayinTarihi: "2026-09-24T10:00:00+03:00" })],
    });

    // Saat dilimli tarih UTC'ye çevrilir: 10:00 (+03) = 07:00 UTC
    expect(result.clipsData[0].yayinTarihi.toISOString()).toBe(
      "2026-09-24T07:00:00.000Z",
    );
  });
});
