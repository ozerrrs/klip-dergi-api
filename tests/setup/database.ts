import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { createDb } from "../../src/db";

let container: Awaited<ReturnType<PostgreSqlContainer["start"]>>;
let testDatabase: ReturnType<typeof createDb> | undefined;

export async function startTestDatabase() {
  // Testler için bağımsız PostgreSQL container oluştur.
  container = await new PostgreSqlContainer("postgres:16").start();

  // Container'ın bağlantı adresi rastgele atanmış portu içerir.
  const connectionString = container.getConnectionUri();

  // Test veritabanı bağlantısını oluştur.
  testDatabase = createDb(connectionString);

  try {
    // Migration dosyalarını yalnızca test veritabanına uygula.
    await migrate(testDatabase.db, {
      migrationsFolder: "./drizzle",
    });

    return testDatabase.db;
  } catch (error) {
    await testDatabase.pool.end();
    await container.stop();
    throw error;
  }
}

export async function resetTestDatabase() {
  if (!testDatabase) {
    throw new Error("Test veritabanı başlatılmadı.");
  }

  await testDatabase.db.execute(
    sql.raw(`
    TRUNCATE TABLE
      "clip_people",
      "social_links",
      "photos",
      "clips",
      "episodes",
      "podcasts",
      "people",
      "import_logs"
    RESTART IDENTITY CASCADE
  `),
  );
}

export async function stopTestDatabase() {
  if (testDatabase) {
    await testDatabase.pool.end();
    testDatabase = undefined;
  }

  if (container) {
    await container.stop();
  }
}
