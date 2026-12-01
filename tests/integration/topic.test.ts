import { describe, it, expect } from "vitest";
import { app, testDb } from "./setup";
import { validateOpenApi } from "../helpers/openapi-contract";
import { createPerson, createClip, linkClip } from "../helpers/factories";

describe("GET /topics", () => {
  it("veritabanında konu yoksa boş dizi dönmeli", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/topics",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it("konuları tekrarsız ve doğru sırayla döndürmeli", async () => {
    const person = await createPerson(testDb);
    // reel adları önemli: servis bir kişinin kliplerini reel'e göre sıralıyor (a → b)
    const firstClip = await createClip(testDb, { reel: "a-reel" });
    const secondClip = await createClip(testDb, { reel: "b-reel" });

    await linkClip(testDb, { person, clip: firstClip, topic: "Yazılım" });
    await linkClip(testDb, { person, clip: secondClip, topic: "Girişimcilik" });

    const response = await app.inject({
      method: "GET",
      url: "/topics",
    });

    expect(response.statusCode).toBe(200);
    // Alfabetik değil: ilk görülen konu önce ("Y" > "G" olsa da Yazılım başta)
    expect(response.json()).toEqual(["Yazılım", "Girişimcilik"]);
  });

  it("yanıt OpenAPI TopicList şemasına uymalı", async () => {
    // Boş liste her şemadan geçer; uniqueItems kuralını denemek için
    // aynı konuyu iki klipte kullanıyoruz (yanıtta bir kez çıkmalı)
    const person = await createPerson(testDb);

    for (const topic of ["ekip", "ekip", "risk almak"]) {
      const clip = await createClip(testDb);
      await linkClip(testDb, { person, clip, topic });
    }

    const response = await app.inject({
      method: "GET",
      url: "/topics",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toHaveLength(2);

    const result = validateOpenApi("topics", response.json());

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });
});
