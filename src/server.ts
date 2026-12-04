import "dotenv/config";
import { buildApp } from "./app";
import { createDb } from "./db";
import { startClipSyncScheduler } from "./services/clip-sync-scheduler";

const SYNC_INTERVAL = 60 * 60 * 1000; // 1 saat

const start = async () => {
  const { db, pool } = createDb(process.env.DATABASE_URL!);
  const app = buildApp(db);

  const url = process.env.EXTERNAL_CLIPS_API_URL;
  const apiKey = process.env.EXTERNAL_CLIPS_API_KEY;

  let stopSyncScheduler: (() => void) | undefined;

  app.addHook("onClose", async () => {
    stopSyncScheduler?.();
    await pool.end();
  });

  try {
    await app.listen({
      port: Number(process.env.PORT) || 3000,
      host: "0.0.0.0",
    });

    app.log.info("Sunucu başlatıldı.");

    if (!url || !apiKey) {
      app.log.error("Dış API URL veya API anahtarı tanımlanmamış.");
    } else {
      stopSyncScheduler = startClipSyncScheduler({
        db,
        url,
        apiKey,
        interval: SYNC_INTERVAL,
        onSuccess: (result) => {
          app.log.info(
            {
              inserted: result.inserted,
              updated: result.updated,
              skipped: result.skipped,
              newLogs: result.newLogs,
              totalReceived: result.totalReceived,
            },
            "Klip senkronizasyonu tamamlandı.",
          );
        },
        onError: (error) => {
          app.log.error(error, "Klip senkronizasyonu başarısız.");
        },
      });
    }
  } catch (error) {
    app.log.error(error);
    await pool.end();
    process.exit(1);
  }
};

void start();
