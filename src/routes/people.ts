import { FastifyInstance } from "fastify";
import { getAllPeople } from "../services/people.service";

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
}
