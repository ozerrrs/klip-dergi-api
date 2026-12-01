import { describe, it, expect } from "vitest";
import { app, testDb } from "./setup";

import { validateOpenApi } from "../helpers/openapi-contract";
import { isValidSiteClipFeed } from "../helpers/clip-contract-zod";
import {
  createPerson,
  createClip,
  createPodcast,
  createEpisode,
  linkClip,
} from "../helpers/factories";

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
        expect.arrayContaining(["reel", "kisiler", "kaynak.youtubeId"]),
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
