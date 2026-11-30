import { db } from "../db";
import { people, photos, socialLinks, clipPeople, clips } from "../db/schema";
import { eq, asc, inArray } from "drizzle-orm";
export function normalizeTurkish(value: string): string {
  return value.trim().toLocaleLowerCase("tr-TR");
}

export function startsWithAnyWord(value: string, search: string): boolean {
  const normalizedValue = normalizeTurkish(value);
  const normalizedSearch = normalizeTurkish(search);

  return (
    normalizedValue.startsWith(normalizedSearch) ||
    normalizedValue
      .split(/\s+/u)
      .some((word) => word.startsWith(normalizedSearch))
  );
}
async function formatPerson(person: typeof people.$inferSelect) {
  const [photo] = await db
    .select()
    .from(photos)
    .where(eq(photos.personId, person.id));

  const links = await db
    .select({ url: socialLinks.url })
    .from(socialLinks)
    .where(eq(socialLinks.personId, person.id));

  const notes = await db
    .select({
      reel: clips.reel,
      topic: clipPeople.topic,
      quote: clipPeople.quote,
    })
    .from(clipPeople)
    .innerJoin(clips, eq(clipPeople.clipId, clips.id))
    .where(eq(clipPeople.personId, person.id))
    .orderBy(asc(clips.reel));

  return {
    slug: person.slug,
    name: person.name,
    bio: person.bio,
    dek: person.dek,
    ...(photo && {
      photo: {
        src: photo.src,
        width: photo.width,
        height: photo.height,
        ...(photo.focus && { focus: photo.focus }),
        author: photo.author,
        license: photo.license,
        ...(photo.licenseUrl && {
          licenseUrl: photo.licenseUrl,
        }),
        sourceUrl: photo.sourceUrl,
      },
    }),
    links: links.map((link) => link.url),
    clipNotes: notes.map((note) => ({
      reel: note.reel,
      topic: note.topic,
      ...(note.quote && { quote: note.quote }),
    })),
    updatedAt: person.updatedAt.toISOString(),
    editor: person.editor,
  };
}

export async function getAllPeople(topic?: string, search?: string) {
  let personIds: string[] | undefined;

  if (topic?.trim()) {
    const allTopics = await db
      .select({
        personId: clipPeople.personId,
        topic: clipPeople.topic,
      })
      .from(clipPeople);

    personIds = [
      ...new Set(
        allTopics
          .filter((item) => startsWithAnyWord(item.topic, topic))
          .map((item) => item.personId),
      ),
    ];
  }
  if (search?.trim()) {
    const allPeopleData = await db
      .select({
        id: people.id,
        name: people.name,
      })
      .from(people);

    const allClipData = await db
      .select({
        personId: clipPeople.personId,
        topic: clipPeople.topic,
        title: clips.title,
      })
      .from(clipPeople)
      .innerJoin(clips, eq(clipPeople.clipId, clips.id));

    const matchingPersonIds = new Set<string>();

    for (const person of allPeopleData) {
      const nameMatches = startsWithAnyWord(person.name, search);

      const clipMatches = allClipData.some(
        (clip) =>
          clip.personId === person.id &&
          (startsWithAnyWord(clip.topic, search) ||
            startsWithAnyWord(clip.title, search)),
      );

      if (nameMatches || clipMatches) {
        matchingPersonIds.add(person.id);
      }
    }

    const searchPersonIds = [...matchingPersonIds];

    personIds =
      personIds === undefined
        ? searchPersonIds
        : personIds.filter((id) => matchingPersonIds.has(id));
  }

  const allPeople =
    personIds !== undefined && personIds.length === 0
      ? []
      : await db
          .select()
          .from(people)
          .where(personIds ? inArray(people.id, personIds) : undefined);
  const result = await Promise.all(
    allPeople.map((person) => formatPerson(person)),
  );

  return result;
}
export async function getSuggestions(search?: string) {
  if (!search?.trim()) {
    return [];
  }

  const allPeople = await getAllPeople(undefined, search);

  return allPeople.slice(0, 5).map((person) => ({
    name: person.name,
    slug: person.slug,
    // Konular clipNotes'ta zaten var; Set ile tekrarları siliyoruz (sözleşmede uniqueItems)
    topics: [...new Set(person.clipNotes.map((note) => note.topic))],
  }));
}

export async function getPersonBySlug(slug: string) {
  const [person] = await db.select().from(people).where(eq(people.slug, slug));

  if (!person) {
    return null;
  }

  return formatPerson(person);
}
export async function getAllTopics() {
  const allPeople = await db.select().from(people);

  const topics: string[] = [];

  for (const person of allPeople) {
    const personTopics = await db
      .select({
        topic: clipPeople.topic,
      })
      .from(clipPeople)
      .innerJoin(clips, eq(clipPeople.clipId, clips.id))
      .where(eq(clipPeople.personId, person.id))
      .orderBy(asc(clips.reel));

    for (const item of personTopics) {
      if (!topics.includes(item.topic)) {
        topics.push(item.topic);
      }
    }
  }

  return topics;
}
