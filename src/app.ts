import Fastify from "fastify";
import { peopleRoutes } from "./routes/people";

export const app = Fastify({
  logger: true,
});

app.register(peopleRoutes);
