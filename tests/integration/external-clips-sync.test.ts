import { describe, it, expect, vi } from "vitest";
import { clips, clipMetrics, importLogs } from "../../src/db/schema";
import { eq, count } from "drizzle-orm";
import { testDb } from "./setup";
import { syncExternalClips } from "../../src/services/external-clips-sync.service";

const fakeResponse = {
  klipler: [
    {
      reel: "TEST_REEL_001",
      url: "https://www.instagram.com/reel/TEST_REEL_001/",
      sayfa: "liderlerburaya",
      yayinTarihi: "2026-11-28T10:00:00.000Z",
      baslik: "Test klibi",
      metrikler: {
        izlenme: 1000,
        erisim: 800,
        begeni: 50,
        kaydetme: 10,
        paylasim: 5,
        yorum: 3,
        guncellendi: "2026-12-01T10:00:00.000Z",
      },
    },
  ],
};

function createFakeFetch(payload: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  });
}

describe("External clips sync", () => {
  it("ilk çalıştırmada yeni klip ve metrik eklemeli", async () => {
    const fetchImpl = createFakeFetch(fakeResponse);

    const result = await syncExternalClips(testDb, {
      url: "https://example.com/clips",
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result.inserted).toBe(1);
    expect(result.updated).toBe(0);

    const savedClips = await testDb
      .select()
      .from(clips)
      .where(eq(clips.reel, "TEST_REEL_001"));

    expect(savedClips).toHaveLength(1);
    expect(savedClips[0].page).toBe("liderlerburaya");

    const savedMetrics = await testDb
      .select()
      .from(clipMetrics)
      .where(eq(clipMetrics.clipId, savedClips[0].id));

    expect(savedMetrics).toHaveLength(1);
    expect(savedMetrics[0].views).toBe(1000);
  });

  it("ikinci çalıştırmada klibi çoğaltmamalı ve metrikleri güncellemeli", async () => {
    const firstFetch = createFakeFetch(fakeResponse);

    const options = {
      url: "https://example.com/clips",
      apiKey: "test-key",
      fetchImpl: firstFetch as unknown as typeof fetch,
    };

    // İlk senkronizasyon: klip eklenir.
    await syncExternalClips(testDb, options);

    // İkinci senkronizasyon: izlenme sayısı değişir.
    const updatedResponse = structuredClone(fakeResponse);
    updatedResponse.klipler[0].metrikler.izlenme = 2500;

    const updatedFetch = createFakeFetch(updatedResponse);

    const secondResult = await syncExternalClips(testDb, {
      ...options,
      fetchImpl: updatedFetch as unknown as typeof fetch,
    });

    expect(secondResult.inserted).toBe(0);
    expect(secondResult.updated).toBe(1);

    // Klip tekrar eklenmemiş olmalı.
    const savedClips = await testDb
      .select()
      .from(clips)
      .where(eq(clips.reel, "TEST_REEL_001"));

    expect(savedClips).toHaveLength(1);

    // Metrik güncellenmiş olmalı.
    const savedMetrics = await testDb
      .select()
      .from(clipMetrics)
      .where(eq(clipMetrics.clipId, savedClips[0].id));

    expect(savedMetrics).toHaveLength(1);
    expect(savedMetrics[0].views).toBe(2500);
  });
});

it("API hata verdiğinde mevcut veriyi değiştirmemeli", async () => {
  const successfulFetch = createFakeFetch(fakeResponse);

  await syncExternalClips(testDb, {
    url: "https://example.com/clips",
    apiKey: "test-key",
    fetchImpl: successfulFetch as unknown as typeof fetch,
  });

  const failingFetch = createFakeFetch({}, 500);

  await expect(
    syncExternalClips(testDb, {
      url: "https://example.com/clips",
      apiKey: "test-key",
      fetchImpl: failingFetch as unknown as typeof fetch,
    }),
  ).rejects.toThrow("HTTP 500");

  const savedClips = await testDb
    .select()
    .from(clips)
    .where(eq(clips.reel, "TEST_REEL_001"));

  expect(savedClips).toHaveLength(1);
  expect(savedClips[0].title).toBe("Test klibi");
});
it("hatalı kayıtları atlamalı ve import_logs tablosuna yazmalı", async () => {
  const fetchImpl = createFakeFetch({
    klipler: [
      fakeResponse.klipler[0],
      {
        reel: "INVALID_REEL",
        url: "geçersiz-url",
      },
    ],
  });

  const result = await syncExternalClips(testDb, {
    url: "https://example.com/clips",
    apiKey: "test-key",
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });

  expect(result.inserted).toBe(1);
  expect(result.skipped).toBe(1);
  const logs = await testDb.select().from(importLogs);

  expect(logs.some((log) => log.recordIdentifier === "INVALID_REEL")).toBe(
    true,
  );
});
