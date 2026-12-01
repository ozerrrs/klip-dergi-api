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
      db: {} as never,
      url: "https://example.com/clips",
      apiKey: "test-key",
    });

    expect(syncExternalClipsMock).toHaveBeenCalledTimes(1);
  });

  it("belirlenen süre sonunda senkronizasyonu tekrar yapmalı", async () => {
    const stop = startClipSyncScheduler({
      db: {} as never,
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
      db: {} as never,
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

  it("zamanlayıcı durdurulduğunda yeni senkronizasyon başlatmamalı", async () => {
    const stop = startClipSyncScheduler({
      db: {} as never,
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
