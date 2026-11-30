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

export async function peopleRoutes(app: FastifyInstance) {
  app.get("/people", async (request, reply) => {
    const validation = peopleQuerySchema.safeParse(request.query);

    // Yanıtı burada yazmıyoruz: hata işleyici tek biçimde yazsın
    if (!validation.success) {
      throw new BadRequestError("Geçersiz sorgu parametreleri.");
    }

    // request.query değil validation.data: doğrulanmış ve trim edilmiş değer
    const { topic, search } = validation.data;

    const people = await getAllPeople(topic, search);

    return reply.code(200).send(people);
  });

  app.get("/people/:slug", async (request, reply) => {
    const validation = personParamsSchema.safeParse(request.params);

    if (!validation.success) {
      throw new BadRequestError("Geçersiz kişi parametresi.");
    }

    const { slug } = validation.data;

    const person = await getPersonBySlug(slug);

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

    const suggestions = await getSuggestions(validation.data.search);

    return reply.code(200).send(suggestions);
  });

  app.get("/topics", async (request, reply) => {
    const topics = await getAllTopics();

    return reply.code(200).send(topics);
  });
}
