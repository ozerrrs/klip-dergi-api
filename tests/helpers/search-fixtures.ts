import type { createDb } from "../../src/db";
import { createPerson, createClip, linkClip } from "./factories";

type Database = ReturnType<typeof createDb>["db"];

// Arama/filtre testleri için 3 kişi (people.test.ts ve suggestions.test.ts ortak kullanır).
// Veri bilerek "ayırt edici" seçildi:
// bir arama doğru kişiyi getirmeli VE yanlış kişiyi getirmemeli.
//
// | Kişi          | Konu            | Neyi kanıtlar                                    |
// | Nevzat Aydın  | girişimcilik    | "nev", "a" (Aydın'ın başı)                       |
// | Hamdi Ulukaya | girişimcilik    | "ULU"; içinde "a" var ama hiçbir kelimesi "a" ile |
// |               |                 | başlamıyor → "a" aramasında GELMEMELİ             |
// | Elon Musk     | harekete geçmek | "geç" (isimde değil, konuda eşleşir), " Elon "   |
//
// Not: kişi adlarında ve klip başlıklarında "geç" yok; yani "geç" araması gerçekten
// konu üzerinden eşleşmeli. Başlıklar fabrikanın varsayılanı ("reel-x klibi"):
// hiçbir kelimesi arama sözcükleriyle başlamıyor.
export async function seedSearchPeople(db: Database) {
  const nevzat = await createPerson(db, {
    slug: "nevzat-aydin",
    name: "Nevzat Aydın",
  });
  const hamdi = await createPerson(db, {
    slug: "hamdi-ulukaya",
    name: "Hamdi Ulukaya",
  });
  const elon = await createPerson(db, { slug: "elon-musk", name: "Elon Musk" });

  const nevzatClip = await createClip(db, { reel: "reel-nevzat" });
  const hamdiClip = await createClip(db, { reel: "reel-hamdi" });
  const elonClip = await createClip(db, { reel: "reel-elon" });

  await linkClip(db, { person: nevzat, clip: nevzatClip, topic: "girişimcilik" });
  await linkClip(db, { person: hamdi, clip: hamdiClip, topic: "girişimcilik" });
  await linkClip(db, { person: elon, clip: elonClip, topic: "harekete geçmek" });
}
