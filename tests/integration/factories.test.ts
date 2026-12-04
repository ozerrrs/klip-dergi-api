import { describe, it, expect } from "vitest";
import { testDb } from "./setup";
import {
  createPerson,
  createClip,
  createPodcast,
  createEpisode,
  linkClip,
  createClipMetrics,
} from "../helpers/factories";

// Fabrikalar bozuk veri üretirse onları kullanan bütün testler yanıltıcı olur;
// bu yüzden fabrikaların kendisi de test ediliyor.
describe("Test fabrikaları", () => {
  it("varsayılanlarla art arda çağrılınca unique alanlar çakışmamalı", async () => {
    // Çakışma olsaydı unique kısıtı yüzünden insert hata fırlatırdı
    const first = await createPerson(testDb);
    const second = await createPerson(testDb);
    const clipA = await createClip(testDb);
    const clipB = await createClip(testDb);

    expect(first.slug).not.toBe(second.slug);
    expect(clipA.reel).not.toBe(clipB.reel);
  });

  it("verilen alanlar (overrides) varsayılanın yerine geçmeli", async () => {
    const person = await createPerson(testDb, {
      slug: "nevzat-aydin",
      name: "Nevzat Aydın",
    });

    expect(person.slug).toBe("nevzat-aydin");
    expect(person.name).toBe("Nevzat Aydın");
    // Verilmeyen zorunlu alanlar varsayılandan doldu
    expect(person.editor).toBe("Test Editörü");
  });

  it("createClip: reel verilince url ve kapak reel'den türemeli", async () => {
    const clip = await createClip(testDb, { reel: "Ddqm-BsAxNj" });

    expect(clip.url).toBe("https://www.instagram.com/reel/Ddqm-BsAxNj/");
    expect(clip.cover).toBe("/kapaklar/Ddqm-BsAxNj.jpg");
  });

  it("createEpisode: varsayılan youtubeId sitenin istediği gibi 11 karakter olmalı", async () => {
    const podcast = await createPodcast(testDb);
    const episode = await createEpisode(testDb, { podcastId: podcast.id });

    expect(episode.youtubeId).toMatch(/^[\w-]{11}$/);
    expect(episode.podcastId).toBe(podcast.id);
  });

  it("linkClip: quote verilmezse veritabanında null olmalı", async () => {
    const person = await createPerson(testDb);
    const clip = await createClip(testDb);

    const withoutQuote = await linkClip(testDb, {
      person,
      clip,
      topic: "girişimcilik",
    });

    // DB'de nullable; API bunu yanıtta "alan yok" olarak çevirir (people.test.ts)
    expect(withoutQuote.quote).toBeNull();
    expect(withoutQuote.topic).toBe("girişimcilik");
  });

  it("createClipMetrics: klibe bağlı metrik eklemeli, verilmeyen sayılar 0 olmalı", async () => {
    const clip = await createClip(testDb);

    const metrics = await createClipMetrics(testDb, clip, { views: 1500 });

    expect(metrics.clipId).toBe(clip.id);
    expect(metrics.views).toBe(1500);
    expect(metrics.likes).toBe(0);
  });
});
