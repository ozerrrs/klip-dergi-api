import { FastifyInstance } from "fastify";
import {
  getAllPeople,
  getPersonBySlug,
  getSuggestions,
  getAllTopics,
} from "../services/people.service";

export async function peopleRoutes(app: FastifyInstance) {
  app.get<{
    Querystring: {
      topic?: string;
      search?: string;
    };
  }>("/people", async (request, reply) => {
    const { topic, search } = request.query;

    const people = await getAllPeople(topic, search);

    return reply.code(200).send(people);
  });

  app.get<{
    Params: {
      slug: string;
    };
  }>("/people/:slug", async (request, reply) => {
    const { slug } = request.params;

    const person = await getPersonBySlug(slug);

    if (!person) {
      return reply.code(404).send({
        message: "Kişi bulunamadı.",
      });
    }

    return reply.code(200).send(person);
  });

  app.get<{
    Querystring: {
      search?: string;
    };
  }>("/suggestions", async (request, reply) => {
    const { search } = request.query;

    const suggestions = await getSuggestions(search);

    return reply.code(200).send(suggestions);
  });

  app.get("/topics", async (request, reply) => {
    const topics = await getAllTopics();

    return reply.code(200).send(topics);
  });
}
