import Fastify from "fastify";
import { peopleRoutes } from "./routes/people";
import { clipsRoutes } from "./routes/clips";

export const app = Fastify({
  logger: true,
});
app.register(clipsRoutes);

app.register(peopleRoutes);
