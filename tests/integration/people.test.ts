import { describe, it, expect } from "vitest";
import { app, testDb } from "./setup";
import { people, clips, clipPeople } from "../../src/db/schema";
import { validateOpenApi } from "../helpers/openapi-contract";

async function createTestPerson(slug: string, name: string) {
  const [person] = await testDb
    .insert(people)
    .values({
      slug,
      name,
      bio: `${name} biyografisi`,
      dek: `${name} açıklaması`,
      updatedAt: new Date("2026-01-01T12:00:00Z"),
      editor: "Test Editörü",
    })
    .returning();

  return person;
}

async function createTestClip(reel: string, title: string) {
  const [clip] = await testDb
    .insert(clips)
    .values({
      reel,
      url: `https://www.instagram.com/reel/${reel}/`,
      platform: "instagram",
      title,
      publishedAt: new Date("2026-01-01T12:00:00Z"),
      cover: "https://example.com/cover.jpg",
    })
    .returning();

  return clip;
}

describe("People API", () => {
  describe("GET /people", () => {
    it("kişileri listelemeli", async () => {
      await createTestPerson("ayse-ozer", "Ayşe Özer");
      await createTestPerson("mehmet-yilmaz", "Mehmet Yılmaz");

      const response = await app.inject({
        method: "GET",
        url: "/people",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toHaveLength(2);
    });

    it("eşleşmeyen aramada boş liste dönmeli", async () => {
      await createTestPerson("ayse-ozer", "Ayşe Özer");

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
    });
  });

  describe("GET /people/:slug", () => {
    it("slug ile kişiyi getirmeli", async () => {
      await createTestPerson("ayse-ozer", "Ayşe Özer");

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
    });

    it("geçersiz slug için 400 dönmeli", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/people/GEÇERSİZ",
      });

      expect(response.statusCode).toBe(400);
    });
  });
  it("yanıt OpenAPI PersonData listesi şemasına uymalı", async () => {
    await createTestPerson("ayse-ozer", "Ayşe Özer");

    const response = await app.inject({
      method: "GET",
      url: "/people",
    });

    expect(response.statusCode).toBe(200);

    const result = validateOpenApi("peopleList", response.json());

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });
  it("kişi detay yanıtı OpenAPI PersonData şemasına uymalı", async () => {
    await createTestPerson("ayse-ozer", "Ayşe Özer");

    const response = await app.inject({
      method: "GET",
      url: "/people/ayse-ozer",
    });

    expect(response.statusCode).toBe(200);

    const result = validateOpenApi("personData", response.json());

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });
});
