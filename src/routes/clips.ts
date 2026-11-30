import { FastifyInstance } from "fastify";
import { getAllClips } from "../services/clips.service";
import type { createDb } from "../db";

type Database = ReturnType<typeof createDb>["db"];

export async function clipsRoutes(app: FastifyInstance, db: Database) {
  app.get("/clips", async () => {
    return getAllClips(db);
  });
}
