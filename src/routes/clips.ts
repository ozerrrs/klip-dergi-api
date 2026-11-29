import { FastifyInstance } from "fastify";
import { getAllClips } from "../services/clips.service";

export async function clipsRoutes(app: FastifyInstance) {
  app.get("/clips", async () => {
    return getAllClips();
  });
}
