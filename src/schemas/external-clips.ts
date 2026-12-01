import { z } from "zod";

// Dış API'den gelen kaynak video bilgisi
const ExternalSourceSchema = z.object({
  videoBasligi: z.string().min(1),
  youtubeId: z.string().regex(/^[\w-]{11}$/),
});

// Dış API'den gelen klip metrikleri
const ExternalMetricsSchema = z.object({
  izlenme: z.number().int().nonnegative(),
  erisim: z.number().int().nonnegative(),
  begeni: z.number().int().nonnegative(),
  kaydetme: z.number().int().nonnegative(),
  paylasim: z.number().int().nonnegative(),
  yorum: z.number().int().nonnegative(),
  guncellendi: z.iso.datetime(),
});

// Tek bir dış API klibi
export const ExternalClipSchema = z.object({
  reel: z.string().min(1),
  url: z.url(),
  sayfa: z.string().min(1),
  yayinTarihi: z.iso.datetime(),
  baslik: z.string().min(1),
  kaynak: ExternalSourceSchema.optional(),
  metrikler: ExternalMetricsSchema,
});

// API'nin genel cevabı
export const ExternalClipsResponseSchema = z.object({
  klipler: z.array(z.unknown()),
});

export type ExternalClip = z.infer<typeof ExternalClipSchema>;
