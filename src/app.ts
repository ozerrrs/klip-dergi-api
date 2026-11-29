import Fastify, { FastifyError } from "fastify";

import { peopleRoutes } from "./routes/people";
import { clipsRoutes } from "./routes/clips";
import { errorResponseSchema } from "./schemas/error.schema";

export const app = Fastify({
  logger: true,
});

app.setErrorHandler((error: FastifyError, request, reply) => {
  request.log.error(error);

  const statusCode =
    error.statusCode && error.statusCode >= 400 && error.statusCode < 500
      ? error.statusCode
      : 500;

  const response = errorResponseSchema.parse({
    message: statusCode === 500 ? "Sunucu hatası oluştu." : error.message,
  });

  return reply.code(statusCode).send(response);
});

app.register(clipsRoutes);
app.register(peopleRoutes);
