import { describe, it, expect } from "vitest";
import { app, testDb } from "./setup";
import {
  people,
  clips,
  clipPeople,
  podcasts,
  episodes,
} from "../../src/db/schema";
import { isValidClipFeed, getClipFeedErrors } from "../helpers/clip-contract";
import { isValidSiteClipFeed } from "../helpers/clip-contract-zod";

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
    const [person] = await testDb
      .insert(people)
      .values({
        slug: "test-kisi",
        name: "Test Kişisi",
        bio: "Test biyografisi",
        dek: "Test açıklaması",
        updatedAt: new Date("2026-01-01T12:00:00Z"),
        editor: "Test Editörü",
      })
      .returning();

    const [clip] = await testDb
      .insert(clips)
      .values({
        reel: "test-reel",
        url: "https://example.com/test-reel",
        platform: "instagram",
        title: "Test Klip Başlığı",
        publishedAt: new Date("2026-01-01T12:00:00Z"),
        cover: "https://example.com/cover.jpg",
      })
      .returning();

    await testDb.insert(clipPeople).values({
      clipId: clip.id,
      personId: person.id,
      topic: "Yazılım",
    });

    const response = await app.inject({
      method: "GET",
      url: "/clips",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      klipler: [
        {
          reel: "test-reel",
          url: "https://example.com/test-reel",
          yayinTarihi: "2026-01-01T12:00:00.000Z",
          baslik: "Test Klip Başlığı",
          kisiler: ["Test Kişisi"],
        },
      ],
    });
  });

  it("aynı klibe bağlı birden fazla kişiyi döndürmeli", async () => {
    const [person1, person2] = await testDb
      .insert(people)
      .values([
        {
          slug: "test-kisi-1",
          name: "Birinci Kişi",
          bio: "Biyografi 1",
          dek: "Açıklama 1",
          updatedAt: new Date("2026-01-01T12:00:00Z"),
          editor: "Test",
        },
        {
          slug: "test-kisi-2",
          name: "İkinci Kişi",
          bio: "Biyografi 2",
          dek: "Açıklama 2",
          updatedAt: new Date("2026-01-01T12:00:00Z"),
          editor: "Test",
        },
      ])
      .returning();

    const [clip] = await testDb
      .insert(clips)
      .values({
        reel: "ortak-reel",
        url: "https://example.com/ortak-reel",
        platform: "instagram",
        title: "Ortak Klip",
        publishedAt: new Date("2026-01-01T12:00:00Z"),
        cover: "https://example.com/cover.jpg",
      })
      .returning();

    await testDb.insert(clipPeople).values([
      {
        clipId: clip.id,
        personId: person1.id,
        topic: "Yazılım",
      },
      {
        clipId: clip.id,
        personId: person2.id,
        topic: "Girişimcilik",
      },
    ]);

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
    const [person] = await testDb
      .insert(people)
      .values({
        slug: "podcast-test-kisi",
        name: "Podcast Test Kişisi",
        bio: "Test biyografisi",
        dek: "Test açıklaması",
        updatedAt: new Date("2026-01-01T12:00:00Z"),
        editor: "Test",
      })
      .returning();

    const [podcast] = await testDb
      .insert(podcasts)
      .values({
        slug: "test-podcast",
        name: "Test Podcast",
        host: "Test Sunucusu",
        url: "https://example.com/podcast",
        platforms: ["youtube"],
      })
      .returning();

    const [episode] = await testDb
      .insert(episodes)
      .values({
        podcastId: podcast.id,
        title: "Test Podcast Bölümü",
        youtubeId: "abc12345678",
        url: "https://example.com/episode",
      })
      .returning();

    const [clip] = await testDb
      .insert(clips)
      .values({
        reel: "podcast-test-reel",
        url: "https://example.com/reel",
        platform: "instagram",
        title: "Podcast Klip Başlığı",
        publishedAt: new Date("2026-01-01T12:00:00Z"),
        cover: "https://example.com/cover.jpg",
        episodeId: episode.id,
      })
      .returning();

    await testDb.insert(clipPeople).values({
      clipId: clip.id,
      personId: person.id,
      topic: "Teknoloji",
    });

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
    const response = await app.inject({
      method: "GET",
      url: "/clips",
    });

    expect(response.statusCode).toBe(200);

    const data = response.json();

    expect(isValidClipFeed(data)).toBe(true);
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

    expect(isValidClipFeed(invalidResponse)).toBe(false);
    expect(getClipFeedErrors()).not.toBeNull();
  });
  it("GET /clips yanıtı site Zod şemasıyla uyumlu olmalı", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/clips",
    });

    const result = isValidSiteClipFeed(response.json());

    expect(response.statusCode).toBe(200);
    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });
});
