import type { createDb } from "../db";
import { syncExternalClips } from "./external-clips-sync.service";
import { syncStatus } from "../db/schema";

type Database = ReturnType<typeof createDb>["db"];

type SchedulerOptions = {
  db: Database;
  url: string;
  apiKey: string;
  interval?: number;
  onSuccess?: (result: Awaited<ReturnType<typeof syncExternalClips>>) => void;
  onError?: (error: unknown) => void;
};

export function startClipSyncScheduler({
  db,
  url,
  apiKey,
  interval = 60 * 60 * 1000,
  onSuccess,
  onError,
}: SchedulerOptions) {
  let syncInProgress = false;

  const runSync = async () => {
    if (syncInProgress) {
      return;
    }

    syncInProgress = true;

    try {
      const result = await syncExternalClips(db, { url, apiKey });

      // Son başarılı senkronizasyon zamanını kaydet.
      await db
        .insert(syncStatus)
        .values({
          id: "clips",
          lastSuccessfulSyncAt: new Date(),
        })
        .onConflictDoUpdate({
          target: syncStatus.id,
          set: {
            lastSuccessfulSyncAt: new Date(),
          },
        });

      onSuccess?.(result);
    } catch (error) {
      onError?.(error);
    } finally {
      syncInProgress = false;
    }
  };

  // İlk senkronizasyonu hemen başlat.
  void runSync();

  // Sonrasında belirlenen aralıkta tekrarla.
  const timer = setInterval(() => {
    void runSync();
  }, interval);

  // Zamanlayıcıyı durdurmak için kullanılacak fonksiyon.
  return () => clearInterval(timer);
}
