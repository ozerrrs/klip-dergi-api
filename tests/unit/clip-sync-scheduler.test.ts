import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { syncExternalClipsMock } = vi.hoisted(() => ({
  syncExternalClipsMock: vi.fn(),
}));

vi.mock("../../src/services/external-clips-sync.service", () => ({
  syncExternalClips: syncExternalClipsMock,
}));

import { startClipSyncScheduler } from "../../src/services/clip-sync-scheduler";

const syncResult = {
  inserted: 1,
  updated: 0,
  skipped: 0,
  totalReceived: 1,
};
function createMockDb() {
  const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);

  const values = vi.fn().mockReturnValue({
    onConflictDoUpdate,
  });

  const insert = vi.fn().mockReturnValue({
    values,
  });

  return {
    insert,
    values,
    onConflictDoUpdate,
  };
}

describe("Clip Sync Scheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    syncExternalClipsMock.mockReset();
    syncExternalClipsMock.mockResolvedValue(syncResult);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("başlatıldığında ilk senkronizasyonu hemen yapmalı", () => {
    startClipSyncScheduler({
      db: createMockDb() as never,
      url: "https://example.com/clips",
      apiKey: "test-key",
    });

    expect(syncExternalClipsMock).toHaveBeenCalledTimes(1);
  });

  it("belirlenen süre sonunda senkronizasyonu tekrar yapmalı", async () => {
    const stop = startClipSyncScheduler({
      db: createMockDb() as never,
      url: "https://example.com/clips",
      apiKey: "test-key",
      interval: 60_000,
    });

    expect(syncExternalClipsMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(60_000);

    expect(syncExternalClipsMock).toHaveBeenCalledTimes(2);

    stop();
  });

  it("senkronizasyon devam ederken ikinci işlemi başlatmamalı", async () => {
    let resolveSync!: (value: typeof syncResult) => void;

    syncExternalClipsMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSync = resolve;
        }),
    );

    const stop = startClipSyncScheduler({
      db: createMockDb() as never,
      url: "https://example.com/clips",
      apiKey: "test-key",
      interval: 60_000,
    });

    expect(syncExternalClipsMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(60_000);

    expect(syncExternalClipsMock).toHaveBeenCalledTimes(1);

    resolveSync(syncResult);
    await Promise.resolve();

    stop();
  });

  it("senkron hata verince onError'a hatayı iletmeli (log'a yazılsın diye)", async () => {
    const syncError = new Error("Dış API hatası: HTTP 500");
    syncExternalClipsMock.mockRejectedValue(syncError);
    const onError = vi.fn();
    const onSuccess = vi.fn();

    const stop = startClipSyncScheduler({
      db: createMockDb() as never,
      url: "https://example.com/clips",
      apiKey: "test-key",
      onError,
      onSuccess,
    });

    // runSync async: reddedilen promise'in catch bloğuna ulaşması için bekle
    await vi.advanceTimersByTimeAsync(0);

    expect(onError).toHaveBeenCalledWith(syncError);
    expect(onSuccess).not.toHaveBeenCalled();

    stop();
  });

  it("hatadan sonra bir sonraki aralıkta yine senkron yapmalı", async () => {
    // İlk çalıştırma patlar, ikincisi başarılı: tek hata zamanlayıcıyı kilitlememeli
    syncExternalClipsMock
      .mockRejectedValueOnce(new Error("fetch failed"))
      .mockResolvedValueOnce(syncResult);
    const onError = vi.fn();
    const onSuccess = vi.fn();

    const stop = startClipSyncScheduler({
      db: createMockDb() as never,
      url: "https://example.com/clips",
      apiKey: "test-key",
      interval: 60_000,
      onError,
      onSuccess,
    });

    await vi.advanceTimersByTimeAsync(60_000);

    expect(syncExternalClipsMock).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledWith(syncResult);

    stop();
  });

  it("başarılı senkronda sonucu onSuccess'e iletmeli", async () => {
    const onSuccess = vi.fn();

    const stop = startClipSyncScheduler({
      db: createMockDb() as never,
      url: "https://example.com/clips",
      apiKey: "test-key",
      onSuccess,
    });

    await vi.advanceTimersByTimeAsync(0);

    expect(onSuccess).toHaveBeenCalledWith(syncResult);

    stop();
  });

  it("zamanlayıcı durdurulduğunda yeni senkronizasyon başlatmamalı", async () => {
    const stop = startClipSyncScheduler({
      db: createMockDb() as never,
      url: "https://example.com/clips",
      apiKey: "test-key",
      interval: 60_000,
    });

    expect(syncExternalClipsMock).toHaveBeenCalledTimes(1);

    stop();

    await vi.advanceTimersByTimeAsync(120_000);

    expect(syncExternalClipsMock).toHaveBeenCalledTimes(1);
  });
});
