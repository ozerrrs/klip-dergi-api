import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { app, testDb } from "./setup";
import { buildApp } from "../../src/app";
import { createDb } from "../../src/db";

import { validateOpenApi } from "../helpers/openapi-contract";
import { isValidSiteClipFeed } from "../helpers/clip-contract-zod";
import {
  createPerson,
  createClip,
  createPodcast,
  createEpisode,
  linkClip,
  createClipMetrics,
} from "../helpers/factories";

// Sıralama testleri için: kişiye bağlı, sayfası ve izlenmesi belli bir klip.
// views verilmezse metrik kaydı hiç oluşturulmaz (metriği olmayan klip durumu).
async function createRankedClip(
  person: { id: string },
  reel: string,
  page: string | null,
  views?: number,
  publishedAt = "2026-11-01T00:00:00Z",
) {
  const clip = await createClip(testDb, {
    reel,
    page,
    publishedAt: new Date(publishedAt),
  });
  await linkClip(testDb, { person, clip, topic: "girişimcilik" });
  if (views !== undefined) {
    await createClipMetrics(testDb, clip, { views });
  }
  return clip;
}

async function getClipReels(): Promise<string[]> {
  const response = await app.inject({ method: "GET", url: "/clips" });
  expect(response.statusCode).toBe(200);
  return response.json().klipler.map((clip: { reel: string }) => clip.reel);
}

// Şema testleri boş listeyle anlamsız: { klipler: [] } her şemadan geçer.
// Bu yüzden people.json'a benzeyen gerçekçi veri ekliyoruz:
// biri kaynaklı (kaynak alanı dolu), biri kaynaksız (kaynak hiç yok) iki klip.
// Yalnızca bu dosyada kullanıldığı için helpers'a taşınmadı.
async function seedRealisticClips() {
  const nevzat = await createPerson(testDb, { name: "Nevzat Aydın" });
  const hamdi = await createPerson(testDb, { name: "Hamdi Ulukaya" });

  const podcast = await createPodcast(testDb);
  const episode = await createEpisode(testDb, {
    podcastId: podcast.id,
    title: "Nevzat Aydın ile Girişimcilik",
    // Gerçek biçimde bir YouTube kimliği (site 11 karakter bekliyor)
    youtubeId: "sD09TB7M7u4",
  });

  const withSource = await createClip(testDb, {
    reel: "Ddqm-BsAxNj",
    title: "Başarısızlıktan korkma",
    episodeId: episode.id,
  });
  // reel'de "_" var: sitenin reel regex'i ([\w-]) bunu kabul etmeli
  const withoutSource = await createClip(testDb, {
    reel: "Ab_12cd-34E",
    title: "Ekip kurmak",
  });

  await linkClip(testDb, {
    person: nevzat,
    clip: withSource,
    topic: "girişimcilik",
  });
  await linkClip(testDb, {
    person: nevzat,
    clip: withoutSource,
    topic: "ekip",
  });
  await linkClip(testDb, { person: hamdi, clip: withoutSource, topic: "ekip" });
}

describe("GET /clips", () => {
  it("boş veritabanında boş klip listesi dönmeli", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/clips",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      klipler: [],
    });
  });

  it("bir klip ve ilişkili kişiyi doğru döndürmeli", async () => {
    const person = await createPerson(testDb, { name: "Test Kişisi" });
    const clip = await createClip(testDb, {
      reel: "test-reel",
      title: "Test Klip Başlığı",
      publishedAt: new Date("2026-01-01T12:00:00Z"),
    });

    await linkClip(testDb, { person, clip, topic: "Yazılım" });

    const response = await app.inject({
      method: "GET",
      url: "/clips",
    });

    expect(response.statusCode).toBe(200);
    // Beklenen yanıtın tamamı yazılı: alan adı/biçim değişirse site bozulur
    expect(response.json()).toEqual({
      klipler: [
        {
          reel: "test-reel",
          url: "https://www.instagram.com/reel/test-reel/",
          yayinTarihi: "2026-01-01T12:00:00.000Z",
          baslik: "Test Klip Başlığı",
          kisiler: ["Test Kişisi"],
        },
      ],
    });
  });

  it("aynı klibe bağlı birden fazla kişiyi döndürmeli", async () => {
    const person1 = await createPerson(testDb, { name: "Birinci Kişi" });
    const person2 = await createPerson(testDb, { name: "İkinci Kişi" });
    const clip = await createClip(testDb);

    // Aynı klip, iki kişi: yanıtta klip bir kez, kisiler'de iki ad olmalı
    await linkClip(testDb, { person: person1, clip, topic: "Yazılım" });
    await linkClip(testDb, { person: person2, clip, topic: "Girişimcilik" });

    const response = await app.inject({
      method: "GET",
      url: "/clips",
    });

    expect(response.statusCode).toBe(200);

    expect(response.json().klipler).toHaveLength(1);
    expect(response.json().klipler[0].kisiler).toHaveLength(2);
    expect(response.json().klipler[0].kisiler).toEqual(
      expect.arrayContaining(["Birinci Kişi", "İkinci Kişi"]),
    );
  });

  it("klibin podcast bölüm bilgilerini kaynak alanında döndürmeli", async () => {
    const person = await createPerson(testDb);
    const podcast = await createPodcast(testDb);
    const episode = await createEpisode(testDb, {
      podcastId: podcast.id,
      title: "Test Podcast Bölümü",
      youtubeId: "abc12345678",
    });
    const clip = await createClip(testDb, { episodeId: episode.id });

    await linkClip(testDb, { person, clip, topic: "Teknoloji" });

    const response = await app.inject({
      method: "GET",
      url: "/clips",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().klipler[0].kaynak).toEqual({
      videoBasligi: "Test Podcast Bölümü",
      youtubeId: "abc12345678",
    });
  });

  describe("veritabanına ulaşılamazsa (500)", () => {
    // Ayrı bir app: ortak app'in bağlantısı bozulmasın. Port 1'de PostgreSQL yok,
    // sorgu gerçek bir bağlantı hatası (ECONNREFUSED) alır; mock kullanılmıyor.
    let brokenDb: ReturnType<typeof createDb>;
    let brokenApp: ReturnType<typeof buildApp>;

    beforeAll(async () => {
      brokenDb = createDb("postgres://kullanici:sifre@127.0.0.1:1/yok");
      brokenApp = buildApp(brokenDb.db);
      await brokenApp.ready();
    });

    afterAll(async () => {
      await brokenApp.close();
      await brokenDb.pool.end();
    });

    it("500 ve genel hata mesajı dönmeli, bağlantı ayrıntısı sızmamalı", async () => {
      const response = await brokenApp.inject({ method: "GET", url: "/clips" });

      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({ message: "Sunucu hatası oluştu." });
      expect(validateOpenApi("errorResponse", response.json()).errors).toEqual(
        [],
      );
      // Bağlantı adresi, şifre veya hata kodu istemciye gitmemeli
      expect(response.body).not.toContain("127.0.0.1");
      expect(response.body).not.toContain("sifre");
      expect(response.body).not.toContain("ECONNREFUSED");
    });
  });

  describe("kişi filtresi", () => {
    it("kişisi atanmamış klip yanıtta olmamalı", async () => {
      const person = await createPerson(testDb);
      await createRankedClip(person, "KISILI", "x", 100);
      // Senkronla gelen, kimseye bağlanmamış klip
      await createClip(testDb, { reel: "KISISIZ" });

      expect(await getClipReels()).toEqual(["KISILI"]);
    });

    it("hiçbir klibin kişisi yoksa boş liste dönmeli", async () => {
      await createClip(testDb);

      expect(await getClipReels()).toEqual([]);
    });
  });

  describe("sıralama (izlenme + sayfa çeşitlendirme)", () => {
    it("onaylanan örnek tabloyu üretmeli", async () => {
      const person = await createPerson(testDb);
      // Veritabanına karışık sırada ekleniyor: sıra SQL'den değil algoritmadan gelmeli
      await createRankedClip(person, "A4", "liderlerburaya", 9000, "2026-12-01T00:00:00Z");
      await createRankedClip(person, "C1", "girisimcivizyonu", 10000);
      await createRankedClip(person, "A2", "liderlerburaya", 14000);
      await createRankedClip(person, "B2", "viralgirisimci", 9000, "2026-12-03T00:00:00Z");
      await createRankedClip(person, "A1", "liderlerburaya", 15000);
      await createRankedClip(person, "B1", "viralgirisimci", 11000);
      await createRankedClip(person, "A3", "liderlerburaya", 12000);

      expect(await getClipReels()).toEqual([
        "A1", "B1", "A2", "C1", "A3", "B2", "A4",
      ]);
    });

    it("metriği olmayan klip kaybolmamalı ve izlenmesi 0 sayılmalı", async () => {
      const person = await createPerson(testDb);
      await createRankedClip(person, "METRIKSIZ", "viralgirisimci");
      await createRankedClip(person, "A", "liderlerburaya", 15000);
      await createRankedClip(person, "C", "girisimcivizyonu", 9000);

      expect(await getClipReels()).toEqual(["A", "C", "METRIKSIZ"]);
    });

    it("hiçbir klibin metriği yoksa yeni yayınlanan önce gelmeli", async () => {
      const person = await createPerson(testDb);
      await createRankedClip(person, "ESKI", "x", undefined, "2026-10-01T00:00:00Z");
      await createRankedClip(person, "YENI", "y", undefined, "2026-11-01T00:00:00Z");

      expect(await getClipReels()).toEqual(["YENI", "ESKI"]);
    });

    it("birden çok kişisi olan klip bir kez dönmeli, izlenmesi katlanmamalı", async () => {
      const person1 = await createPerson(testDb, { name: "Birinci Kişi" });
      const person2 = await createPerson(testDb, { name: "İkinci Kişi" });

      // İki kişili klip: 100 izlenme. JOIN yüzünden iki satır gelir; izlenme
      // yanlışlıkla toplansaydı 200 olur ve 150'lik klibin önüne geçerdi.
      const shared = await createRankedClip(person1, "IKI_KISILI", "x", 100);
      await linkClip(testDb, { person: person2, clip: shared, topic: "ekip" });
      await createRankedClip(person1, "TEK_KISILI", "y", 150);

      const response = await app.inject({ method: "GET", url: "/clips" });
      const klipler = response.json().klipler;

      expect(klipler.map((clip: { reel: string }) => clip.reel)).toEqual([
        "TEK_KISILI",
        "IKI_KISILI",
      ]);
      expect(klipler[1].kisiler).toEqual(["Birinci Kişi", "İkinci Kişi"]);
    });

    it("sayfa ve izlenme bilgisi yanıta eklenmemeli (sözleşme aynı kalmalı)", async () => {
      const person = await createPerson(testDb);
      await createRankedClip(person, "A", "liderlerburaya", 15000);

      const response = await app.inject({ method: "GET", url: "/clips" });

      // Sadece sözleşmedeki alanlar (kaynak bu klipte yok, opsiyonel)
      expect(Object.keys(response.json().klipler[0]).sort()).toEqual([
        "baslik",
        "kisiler",
        "reel",
        "url",
        "yayinTarihi",
      ]);
    });
  });

  it("yanıt OpenAPI ClipFeed şemasına uymalı", async () => {
    await seedRealisticClips();

    const response = await app.inject({
      method: "GET",
      url: "/clips",
    });

    expect(response.statusCode).toBe(200);

    // Veri gerçekten geldi mi? Gelmediyse şema testi boş listeyi onaylamış olur
    expect(response.json().klipler).toHaveLength(2);

    const result = validateOpenApi("clipFeed", response.json());

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });

  describe("site şeması (klip-semasi.ts)", () => {
    it("her kayıt sitenin KlipSemasi'na uymalı (uymayan kayıt sitede görünmez)", async () => {
      await seedRealisticClips();

      const response = await app.inject({
        method: "GET",
        url: "/clips",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().klipler).toHaveLength(2);

      const result = isValidSiteClipFeed(response.json());

      // errors önce: test kırılırsa hangi kaydın hangi alanının bozuk olduğu görünsün
      expect(result.errors).toEqual([]);
      expect(result.success).toBe(true);
    });

    it("site şemasına uymayan kaydı yakalamalı", () => {
      // Yardımcı fonksiyonun kendi testi: her şeye "geçti" diyen bir kontrol işe yaramaz
      const result = isValidSiteClipFeed({
        klipler: [
          {
            reel: "Ddqm-BsAxNj",
            url: "https://www.instagram.com/reel/Ddqm-BsAxNj/",
            yayinTarihi: "2026-09-24",
            baslik: "Geçerli klip",
            kisiler: ["Nevzat Aydın"],
          },
          {
            reel: "bozuk kayit", // boşluk var: regex'e uymaz
            url: "https://www.instagram.com/reel/x/",
            yayinTarihi: "2026-09-24",
            baslik: "Kişisiz klip",
            kisiler: [], // site en az bir kişi istiyor
            kaynak: { videoBasligi: "Bölüm", youtubeId: "kisa" }, // 11 karakter değil
          },
        ],
      });

      expect(result.success).toBe(false);
      // Hatalar yalnızca 2. kayda (index 1) ait olmalı: bozuk kayıt diğerini yakmasın
      // "index" in: dış kap hatalarında index yok, TypeScript'e önce varlığını kanıtlıyoruz
      expect(
        result.errors.every((error) => "index" in error && error.index === 1),
      ).toBe(true);
      expect(result.errors.map((error) => error.path.join("."))).toEqual(
        expect.arrayContaining(["reel", "kaynak.youtubeId"]),
      );
    });

    it("dış kap (klipler listesi) bozuksa yakalamalı", () => {
      const result = isValidSiteClipFeed({ clips: [] });

      expect(result.success).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });
  });

  it("OpenAPI şemasına uymayan yanıtı reddetmeli", () => {
    const invalidResponse = {
      klipler: [
        {
          reel: "test-reel",
          url: "geçersiz-url",
          yayinTarihi: "geçersiz-tarih",
          baslik: "",
          kisiler: [],
          bilinmeyenAlan: "hata",
        },
      ],
    };

    const result = validateOpenApi("clipFeed", invalidResponse);

    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });
});
