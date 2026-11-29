import { z } from "zod";

export const peopleQuerySchema = z
  .object({
    topic: z.string().trim().optional(),
    search: z.string().trim().optional(),
  })
  .strict(); // bilinmeyen parametrenin çalışmasını engeller

export const suggestionsQuerySchema = z
  .object({
    search: z.string().trim().optional(),
  })
  .strict();

export const personParamsSchema = z
  .object({
    slug: z.string().trim().min(1), //bos metin olamaz ondan min 1
  })
  .strict();
