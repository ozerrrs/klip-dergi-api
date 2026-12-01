import { buildApp } from "./app";
import { createDb } from "./db";

const start = async () => {
  const { db, pool } = createDb(process.env.DATABASE_URL!);
  const app = buildApp(db);

  try {
    await app.listen({
      port: 3000,
      host: "0.0.0.0",
    });
  } catch (error) {
    app.log.error(error);
    await pool.end();
    process.exit(1);
  }
};

start();
