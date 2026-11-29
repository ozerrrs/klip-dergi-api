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
    // Sözleşmedeki kalıp: sadece küçük harf, rakam ve tire.
    // "+" en az bir karakter istediği için ayrıca min(1) gerekmiyor.
    // trim yok: boşluklu slug düzeltilmesin, 400 alsın
    slug: z.string().regex(/^[a-z0-9-]+$/),
  })
  .strict();
