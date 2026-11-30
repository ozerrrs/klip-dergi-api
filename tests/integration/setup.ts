import { beforeAll, afterAll, beforeEach } from "vitest";
import { buildApp } from "../../src/app";
import {
  startTestDatabase,
  resetTestDatabase,
  stopTestDatabase,
} from "../setup/database";
import type { createDb } from "../../src/db";

type Database = ReturnType<typeof createDb>["db"];

export let app: ReturnType<typeof buildApp>;
export let testDb: Database;

beforeAll(async () => {
  testDb = await startTestDatabase();
  app = buildApp(testDb);
});

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await app?.close();
  await stopTestDatabase();
});
