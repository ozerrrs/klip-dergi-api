import { describe, it, expect } from "vitest";
import { app, testDb } from "./setup";
import { validateOpenApi } from "../helpers/openapi-contract";
import { seedSearchPeople } from "../helpers/search-fixtures";
import { createPerson } from "../helpers/factories";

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
    await createPerson(testDb, { slug: "ayse-ozer", name: "Ayşe Özer" });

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
      // Varsayılan ad "Test Kişi N": hepsi "Test" aramasıyla eşleşir
      await createPerson(testDb);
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
    await createPerson(testDb, { slug: "ayse-ozer", name: "Ayşe Özer" });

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
    expect(response.json()).toEqual({
      message: "Geçersiz sorgu parametreleri.",
    });
    expect(validateOpenApi("errorResponse", response.json()).errors).toEqual(
      [],
    );
  });

  it("dizi biçimindeki parametrede (search[]) 400 dönmeli", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/suggestions?search%5B%5D=Elon",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      message: "Geçersiz sorgu parametreleri.",
    });
  });

  it("tek harfle arama: yalnızca kelimesi o harfle başlayanlar gelmeli (a → Aydın)", async () => {
    await seedSearchPeople(testDb);

    const response = await app.inject({
      method: "GET",
      url: "/suggestions?search=a",
    });

    expect(response.statusCode).toBe(200);
    // Hamdi Ulukaya'da "a" var ama kelime ortasında → gelmemeli
    expect(response.json()).toEqual([
      { name: "Nevzat Aydın", slug: "nevzat-aydin", topics: ["girişimcilik"] },
    ]);
  });

  it("büyük harfle arama: harf duyarsız olmalı (NEV → Nevzat)", async () => {
    await seedSearchPeople(testDb);

    const response = await app.inject({
      method: "GET",
      url: "/suggestions?search=NEV",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([
      { name: "Nevzat Aydın", slug: "nevzat-aydin", topics: ["girişimcilik"] },
    ]);
  });
});
