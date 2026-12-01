import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { Client } from "pg";

describe("Testcontainers - PostgreSQL", () => {
  let container: Awaited<ReturnType<PostgreSqlContainer["start"]>>;
  let client: Client;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();

    client = new Client({
      connectionString: container.getConnectionUri(),
    });

    await client.connect();
  }, 120_000);

  afterAll(async () => {
    await client?.end();
    await container?.stop();
  });

  it("gerçek PostgreSQL bağlantısı kurabilmeli", async () => {
    const result = await client.query("SELECT 1 AS result");

    expect(result.rows[0].result).toBe(1);
  });

  it("PostgreSQL sürümünü okuyabilmeli", async () => {
    const result = await client.query("SELECT version()");

    expect(result.rows[0].version).toContain("PostgreSQL");
  });
});
