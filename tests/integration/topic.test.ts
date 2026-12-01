import { describe, it, expect } from "vitest";
import { app, testDb } from "./setup";
import { people, clips, clipPeople } from "../../src/db/schema";
import { validateOpenApi } from "../helpers/openapi-contract";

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
    const [person] = await testDb
      .insert(people)
      .values({
        slug: "test-kisi",
        name: "Test Kişi",
        bio: "Test biyografisi",
        dek: "Test açıklaması",
        updatedAt: new Date("2026-01-01T12:00:00Z"),
        editor: "Test Editörü",
      })
      .returning();

    const [firstClip] = await testDb
      .insert(clips)
      .values({
        reel: "a-reel",
        url: "https://example.com/a-reel",
        platform: "instagram",
        title: "İlk klip",
        publishedAt: new Date("2026-01-01"),
        cover: "https://example.com/cover-a.jpg",
      })
      .returning();

    const [secondClip] = await testDb
      .insert(clips)
      .values({
        reel: "b-reel",
        url: "https://example.com/b-reel",
        platform: "instagram",
        title: "İkinci klip",
        publishedAt: new Date("2026-01-02"),
        cover: "https://example.com/cover-b.jpg",
      })
      .returning();

    await testDb.insert(clipPeople).values([
      {
        personId: person.id,
        clipId: firstClip.id,
        topic: "Yazılım",
      },
      {
        personId: person.id,
        clipId: secondClip.id,
        topic: "Girişimcilik",
      },
    ]);

    const response = await app.inject({
      method: "GET",
      url: "/topics",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(["Yazılım", "Girişimcilik"]);
  });

  it("yanıt OpenAPI TopicList şemasına uymalı", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/topics",
    });

    expect(response.statusCode).toBe(200);

    const result = validateOpenApi("topics", response.json());

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });
});
