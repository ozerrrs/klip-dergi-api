import Fastify, { FastifyError } from "fastify";
import type { createDb } from "./db";

import { peopleRoutes } from "./routes/people";
import { clipsRoutes } from "./routes/clips";
import { errorResponseSchema } from "./schemas/error.schema";
import { AppError } from "./errors";

type Database = ReturnType<typeof createDb>["db"];

export function buildApp(db: Database) {
  const app = Fastify({
    logger: true,
  });

  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    let statusCode = 500;
    let message = "Sunucu hatası oluştu.";

    if (error instanceof AppError) {
      statusCode = error.statusCode;
      message = error.message;
    } else if (
      error.statusCode &&
      error.statusCode >= 400 &&
      error.statusCode < 500
    ) {
      statusCode = error.statusCode;
      message = error.message;
    }

    if (statusCode >= 500) {
      request.log.error(error);
    } else {
      request.log.info({ statusCode, message }, "istemci hatası");
    }

    const response = errorResponseSchema.parse({ message });
    return reply.code(statusCode).send(response);
  });

  app.setNotFoundHandler((request, reply) => {
    const response = errorResponseSchema.parse({
      message: "İstenen adres bulunamadı.",
    });

    return reply.code(404).send(response);
  });

  app.register(async (instance) => {
    await clipsRoutes(instance, db);
  });

  app.register(async (instance) => {
    await peopleRoutes(instance, db);
  });

  return app;
}
