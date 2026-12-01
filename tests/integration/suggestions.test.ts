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

describe("GET /suggestions", () => {
  it("boş aramada boş liste dönmeli", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/suggestions",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it("eşleşen kişiler için öneri dönmeli", async () => {
    await createTestPerson("ayse-ozer", "Ayşe Özer");

    const response = await app.inject({
      method: "GET",
      url: "/suggestions?search=Ayşe",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toHaveLength(1);
    expect(response.json()[0]).toEqual({
      name: "Ayşe Özer",
      slug: "ayse-ozer",
      topics: [],
    });
  });

  it("en fazla 5 öneri döndürmeli", async () => {
    for (let i = 1; i <= 6; i++) {
      await createTestPerson(`test-kisi-${i}`, `Test Kişi ${i}`);
    }

    const response = await app.inject({
      method: "GET",
      url: "/suggestions?search=Test",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toHaveLength(5);
  });

  it("eşleşme yoksa boş liste dönmeli", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/suggestions?search=bulunamayan",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it("yanıt OpenAPI PersonSuggestion şemasına uymalı", async () => {
    await createTestPerson("ayse-ozer", "Ayşe Özer");

    const response = await app.inject({
      method: "GET",
      url: "/suggestions?search=Ayşe",
    });

    expect(response.statusCode).toBe(200);

    const result = validateOpenApi("suggestions", response.json());

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("geçersiz sorgu parametresinde 400 dönmeli", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/suggestions?bilinmeyen=deger",
    });

    expect(response.statusCode).toBe(400);
  });
});
