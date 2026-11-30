import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export function createDb(connectionString: string) {
  const pool = new Pool({
    connectionString,
  });

  const db = drizzle(pool);

  return { db, pool };
}
