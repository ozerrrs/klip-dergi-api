import { z } from "zod";
import { slugify } from "../lib/slug";

const nonEmptyString = z.string().trim().min(1, "Bu alan boş olamaz.");

// JSON'da hem "2026-11-14" hem "2026-11-14T10:00:00Z" gelebilir; ikisini de kabul edip
// veritabanındaki timestamptz sütununa uygun Date nesnesine çeviriyoruz.
// Sadece tarih gelirse new Date() onu UTC gece yarısı sayar, yani gün kaymaz.
// offset: true → "+03:00" gibi saat dilimli değerler de geçerli; saat dilimi olmayan
// "2026-11-14T10:00:00" ise reddedilir, çünkü hangi ülkenin saati olduğu belirsiz.
const validTimestamp = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform((value) => new Date(value));

// PEOPLE.JSON
export const personImportSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9-]+$/),
    name: nonEmptyString,
    bio: nonEmptyString,
    dek: nonEmptyString,
    links: z.array(z.url()).optional(),
    clipNotes: z
      .array(
        z
          .object({
            reel: nonEmptyString,
            topic: nonEmptyString,
            quote: z.string().optional(),
          })
          .strict(),
      )
      .optional(),
    updatedAt: validTimestamp,
    editor: nonEmptyString,
    photo: z
      .object({
        src: nonEmptyString,
        width: z.number().int().positive(),
        height: z.number().int().positive(),
        focus: z.string().optional(),
        author: nonEmptyString,
        license: nonEmptyString,
        licenseUrl: z.string().optional(),
        sourceUrl: nonEmptyString,
      })
      .strict()
      .optional(),
  })
  .strict();

// ORNEK-API.JSON
export const clipImportSchema = z
  .object({
    reel: nonEmptyString,
    url: z.string().url(),
    yayinTarihi: validTimestamp,
    baslik: nonEmptyString,
    kaynak: z
      .object({
        videoBasligi: nonEmptyString,
        youtubeId: nonEmptyString,
      })
      .strict()
      .optional(),
    kisiler: z.array(nonEmptyString),
  })
  .strict();

// KANALLAR.JSON — tek bir kanal girdisi (anahtar: youtubeId)
export const channelImportSchema = z
  .object({
    // Slug addan üretildiği için, slug'a çevrilince boş kalan ad ("!!!") da geçersiz
    ad: nonEmptyString.refine((value) => slugify(value).length > 0, {
      message: "Addan geçerli bir slug üretilemedi.",
    }),
    adres: z.url(),
  })
  .strict();

// Dosya: { "_aciklama": "...", "<youtubeId>": { ad, adres }, ... }
export const channelsFileSchema = z.record(z.string(), z.unknown());

export const clipsFileSchema = z
  .object({
    klipler: z.array(z.unknown()),
  })
  .strict();

export const invalidRecordSchema = z.object({
  fileName: z.string().min(1),
  recordIndex: z.number().int().positive(),
  recordIdentifier: z.string().nullable(),
  fieldName: z.string().min(1),
  errorMessage: z.string().min(1),
});

export const invalidRecordsSchema = z.array(invalidRecordSchema);

export type InvalidRecord = z.infer<typeof invalidRecordSchema>;
