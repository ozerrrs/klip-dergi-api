import { describe, it, expect } from "vitest";
import { app, testDb } from "./setup";
import { photos, socialLinks } from "../../src/db/schema";
import { validateOpenApi } from "../helpers/openapi-contract";
import { seedSearchPeople } from "../helpers/search-fixtures";
import { createPerson, createClip, linkClip } from "../helpers/factories";

// /people sorgusunda ORDER BY yok → sıra garanti değil; slug'ları sıralayıp karşılaştırıyoruz
async function getPeopleSlugs(query: string) {
  const response = await app.inject({ method: "GET", url: `/people?${query}` });

  expect(response.statusCode).toBe(200);

  return response
    .json()
    .map((person: { slug: string }) => person.slug)
    .sort();
}

// Sözleşme testleri için: optional alanların İKİ hâli de denensin.
// Ayşe'de focus, licenseUrl ve quote VAR; Mehmet'te hiç YOK.
// Eksik olan alan yanıtta hiç bulunmamalı (null değil), yoksa şema reddeder.
async function seedPeopleWithDetails() {
  const ayse = await createPerson(testDb, { slug: "ayse-ozer", name: "Ayşe Özer" });
  const mehmet = await createPerson(testDb, { slug: "mehmet-yilmaz", name: "Mehmet Yılmaz" });

  await testDb.insert(photos).values([
    {
      personId: ayse.id,
      src: "/fotograflar/ayse-ozer.jpg",
      width: 800,
      height: 1000,
      focus: "50% 20%",
      author: "Test Fotoğrafçı",
      license: "CC BY 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Ayse.jpg",
    },
    {
      personId: mehmet.id,
      src: "/fotograflar/mehmet-yilmaz.jpg",
      width: 600,
      height: 800,
      author: "Test Fotoğrafçı",
      license: "Public domain",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Mehmet.jpg",
    },
  ]);

  await testDb.insert(socialLinks).values([
    { personId: ayse.id, platform: "instagram", url: "https://instagram.com/ayse" },
    { personId: ayse.id, platform: "x", url: "https://x.com/ayse" },
  ]);

  const clip = await createClip(testDb, { reel: "Ddqm-BsAxNj" });

  await linkClip(testDb, {
    person: ayse,
    clip,
    topic: "girişimcilik",
    quote: "Korkma, dene.",
  });
  // quote bilerek yok: yanıtta "quote" anahtarı hiç olmamalı
  await linkClip(testDb, { person: mehmet, clip, topic: "risk almak" });
}

describe("People API", () => {
  describe("GET /people", () => {
    it("kişileri listelemeli", async () => {
      await createPerson(testDb, { slug: "ayse-ozer", name: "Ayşe Özer" });
      await createPerson(testDb, { slug: "mehmet-yilmaz", name: "Mehmet Yılmaz" });

      const response = await app.inject({
        method: "GET",
        url: "/people",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toHaveLength(2);
    });

    it("eşleşmeyen aramada boş liste dönmeli", async () => {
      await createPerson(testDb, { slug: "ayse-ozer", name: "Ayşe Özer" });

      const response = await app.inject({
        method: "GET",
        url: "/people?search=bulunamayan",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual([]);
    });

    it("geçersiz sorgu parametresinde 400 dönmeli", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/people?bilinmeyen=deger",
      });

      expect(response.statusCode).toBe(400);
      // Sadece kod yetmez: site hata mesajını bu biçimde okuyacak
      expect(response.json()).toEqual({
        message: "Geçersiz sorgu parametreleri.",
      });
      expect(validateOpenApi("errorResponse", response.json()).errors).toEqual(
        [],
      );
    });

    it("dizi biçimindeki parametrede (search[]) 400 dönmeli", async () => {
      // Fastify "search[]"'i dizi olarak çözmez; bilinmeyen anahtar sayılır → .strict() reddeder
      const response = await app.inject({
        method: "GET",
        url: "/people?search%5B%5D=Elon",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        message: "Geçersiz sorgu parametreleri.",
      });
    });
  });

  // Postman koleksiyonundaki arama/filtre istekleri.
  // Her test hem doğru kişinin geldiğini hem yanlış kişinin GELMEDİĞİNİ kontrol eder.
  describe("GET /people arama ve filtre", () => {
    it("isim ile arama: kelime başından eşleşmeli (nev → Nevzat)", async () => {
      await seedSearchPeople(testDb);

      expect(await getPeopleSlugs("search=nev")).toEqual(["nevzat-aydin"]);
    });

    it("büyük harfle arama: Türkçe kurallarla harf duyarsız olmalı (ULU → Ulukaya)", async () => {
      await seedSearchPeople(testDb);

      expect(await getPeopleSlugs("search=ULU")).toEqual(["hamdi-ulukaya"]);
    });

    it("Türkçe karakterle arama: klip konusunda eşleşmeli (geç → harekete geçmek)", async () => {
      await seedSearchPeople(testDb);

      // encodeURIComponent: tarayıcı/Postman da "ç"yi böyle kodlayarak gönderir
      expect(
        await getPeopleSlugs(`search=${encodeURIComponent("geç")}`),
      ).toEqual(["elon-musk"]);
    });

    it("baştaki ve sondaki boşluklar yok sayılmalı (' Elon ')", async () => {
      await seedSearchPeople(testDb);

      // Boşluk silinmeseydi "elon" kelimesi " elon " ile başlamaz, sonuç boş dönerdi
      expect(await getPeopleSlugs("search=%20Elon%20")).toEqual(["elon-musk"]);
    });

    it("konu filtresi: konusu eşleşen herkesi getirmeli (girişim)", async () => {
      await seedSearchPeople(testDb);

      // Elon'un konusu "harekete geçmek" → gelmemeli
      expect(
        await getPeopleSlugs(`topic=${encodeURIComponent("girişim")}`),
      ).toEqual(["hamdi-ulukaya", "nevzat-aydin"]);
    });

    it("konu ve arama birlikte: ikisine de uyan kişiler gelmeli", async () => {
      await seedSearchPeople(testDb);

      // Hamdi konu filtresinden geçer ama "nev" aramasından geçmez → gelmemeli
      expect(
        await getPeopleSlugs(`topic=${encodeURIComponent("giriş")}&search=nev`),
      ).toEqual(["nevzat-aydin"]);
    });
  });

  describe("GET /people/:slug", () => {
    it("slug ile kişiyi getirmeli", async () => {
      await createPerson(testDb, { slug: "ayse-ozer", name: "Ayşe Özer" });

      const response = await app.inject({
        method: "GET",
        url: "/people/ayse-ozer",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().slug).toBe("ayse-ozer");
      expect(response.json().name).toBe("Ayşe Özer");
    });

    it("olmayan slug için 404 dönmeli", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/people/olmayan-kisi",
      });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ message: "Kişi bulunamadı." });
      expect(validateOpenApi("errorResponse", response.json()).errors).toEqual(
        [],
      );
    });

    it("geçersiz slug için 400 dönmeli", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/people/GEÇERSİZ",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        message: "Geçersiz kişi parametresi.",
      });
      expect(validateOpenApi("errorResponse", response.json()).errors).toEqual(
        [],
      );
    });

    // Slug kalıbı: ^[a-z0-9-]+$. Her kuralı ayrı denemek için tek tek yazıldı;
    // böylece hangi kural bozulursa hangi testin kırıldığı belli olur.
    it("alt çizgi içeren slug için 400 dönmeli", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/people/nevzat_aydin",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        message: "Geçersiz kişi parametresi.",
      });
    });

    it("küçük harfli Türkçe karakter içeren slug için 400 dönmeli", async () => {
      // "ışık": büyük harf yok, sadece Türkçe karakter kuralını dener
      const response = await app.inject({
        method: "GET",
        url: `/people/${encodeURIComponent("ışık")}`,
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        message: "Geçersiz kişi parametresi.",
      });
    });
  });
  it("yanıt OpenAPI PersonData listesi şemasına uymalı", async () => {
    await seedPeopleWithDetails();

    const response = await app.inject({
      method: "GET",
      url: "/people",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toHaveLength(2);

    const result = validateOpenApi("peopleList", response.json());

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });
  it("kişi detay yanıtı OpenAPI PersonData şemasına uymalı", async () => {
    await seedPeopleWithDetails();

    const response = await app.inject({
      method: "GET",
      url: "/people/ayse-ozer",
    });

    expect(response.statusCode).toBe(200);

    // Optional alanlar gerçekten yanıtta mı? Yoksa şema testi onları hiç görmemiş olur
    const body = response.json();
    expect(body.photo.focus).toBe("50% 20%");
    expect(body.photo.licenseUrl).toBeDefined();
    expect(body.links).toHaveLength(2);
    expect(body.clipNotes[0].quote).toBe("Korkma, dene.");

    const result = validateOpenApi("personData", body);

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("optional alanı olmayan kişide o alanlar hiç bulunmamalı (null değil)", async () => {
    await seedPeopleWithDetails();

    const response = await app.inject({
      method: "GET",
      url: "/people/mehmet-yilmaz",
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();
    // optional ≠ nullable: anahtar hiç yok olmalı
    expect(body.photo).not.toHaveProperty("focus");
    expect(body.photo).not.toHaveProperty("licenseUrl");
    expect(body.clipNotes[0]).not.toHaveProperty("quote");

    const result = validateOpenApi("personData", body);

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });
});
