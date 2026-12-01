import type { createDb } from "../db";
import { clips, clipPeople, people, episodes } from "../db/schema";
import { eq } from "drizzle-orm";

type Database = ReturnType<typeof createDb>["db"];

export async function getAllClips(db: Database) {
  const clipDetails = await db
    .select({
      id: clips.id,
      reel: clips.reel,
      url: clips.url,
      publishedAt: clips.publishedAt,
      title: clips.title,
      personName: people.name,
      episodeTitle: episodes.title,
      youtubeId: episodes.youtubeId,
    })
    .from(clips)
    .leftJoin(clipPeople, eq(clips.id, clipPeople.clipId))
    .leftJoin(people, eq(clipPeople.personId, people.id))
    .leftJoin(episodes, eq(clips.episodeId, episodes.id));

  const clipsMap = new Map<
    string,
    {
      reel: string;
      url: string;
      yayinTarihi: string;
      baslik: string;
      kaynak?: {
        videoBasligi: string;
        youtubeId: string;
      };
      kisiler: string[];
    }
  >();

  for (const row of clipDetails) {
    let clip = clipsMap.get(row.id);

    if (!clip) {
      clip = {
        reel: row.reel,
        url: row.url,
        yayinTarihi: row.publishedAt.toISOString(),
        baslik: row.title,
        ...(row.episodeTitle && row.youtubeId
          ? {
              kaynak: {
                videoBasligi: row.episodeTitle,
                youtubeId: row.youtubeId,
              },
            }
          : {}),
        kisiler: [],
      };

      clipsMap.set(row.id, clip);
    }

    if (row.personName && !clip.kisiler.includes(row.personName)) {
      clip.kisiler.push(row.personName);
    }
  }

  return {
    klipler: Array.from(clipsMap.values()),
  };
}
