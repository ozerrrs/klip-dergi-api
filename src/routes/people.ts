import { FastifyInstance } from "fastify";
import {
  getAllPeople,
  getPersonBySlug,
  getSuggestions,
  getAllTopics,
} from "../services/people.service";
import {
  peopleQuerySchema,
  suggestionsQuerySchema,
  personParamsSchema,
} from "../schemas/people.schema";
import { BadRequestError, NotFoundError } from "../errors";
import type { createDb } from "../db";

type Database = ReturnType<typeof createDb>["db"];

export async function peopleRoutes(app: FastifyInstance, db: Database) {
  app.get("/people", async (request, reply) => {
    const validation = peopleQuerySchema.safeParse(request.query);

    // Yanıtı burada yazmıyoruz: hata işleyici tek biçimde yazsın
    if (!validation.success) {
      throw new BadRequestError("Geçersiz sorgu parametreleri.");
    }

    // request.query değil validation.data: doğrulanmış ve trim edilmiş değer
    const { topic, search } = validation.data;

    const people = await getAllPeople(db, topic, search);

    return reply.code(200).send(people);
  });

  app.get("/people/:slug", async (request, reply) => {
    const validation = personParamsSchema.safeParse(request.params);

    if (!validation.success) {
      throw new BadRequestError("Geçersiz kişi parametresi.");
    }

    const { slug } = validation.data;

    const person = await getPersonBySlug(db, slug);

    if (!person) {
      throw new NotFoundError("Kişi bulunamadı.");
    }

    return reply.code(200).send(person);
  });

  app.get("/suggestions", async (request, reply) => {
    const validation = suggestionsQuerySchema.safeParse(request.query);

    if (!validation.success) {
      throw new BadRequestError("Geçersiz sorgu parametreleri.");
    }

    const suggestions = await getSuggestions(db, validation.data.search);

    return reply.code(200).send(suggestions);
  });

  app.get("/topics", async (request, reply) => {
    const topics = await getAllTopics(db);

    return reply.code(200).send(topics);
  });
}
