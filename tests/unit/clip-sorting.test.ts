import { describe, it, expect } from "vitest";
import {
  sortClipsByViews,
  diversifyClips,
  rankClips,
} from "../../src/lib/clip-sorting";

// Testte sadece önemli olan alanlar yazılsın diye: tarih ve reel varsayılandan gelir
function clip(
  reel: string,
  page: string | null,
  views: number,
  publishedAt = "2026-11-01T00:00:00Z",
) {
  return { reel, page, views, publishedAt: new Date(publishedAt) };
}

// Sonucu okunaklı karşılaştırmak için sadece reel kodları
const reels = (clips: { reel: string }[]) => clips.map((c) => c.reel);

describe("sortClipsByViews (1. aşama)", () => {
  it("izlenmeye göre büyükten küçüğe sıralamalı", () => {
    const result = sortClipsByViews([
      clip("B", "x", 100),
      clip("A", "x", 300),
      clip("C", "x", 200),
    ]);

    expect(reels(result)).toEqual(["A", "C", "B"]);
  });

  it("izlenme eşitse yeni yayınlanan önce gelmeli", () => {
    const result = sortClipsByViews([
      clip("ESKI", "x", 9000, "2026-12-01T00:00:00Z"),
      clip("YENI", "y", 9000, "2026-12-03T00:00:00Z"),
    ]);

    expect(reels(result)).toEqual(["YENI", "ESKI"]);
  });

  it("izlenme ve tarih eşitse reel koduna göre sabit sıra vermeli", () => {
    const input = [clip("Z", "x", 5), clip("A", "x", 5), clip("M", "x", 5)];

    expect(reels(sortClipsByViews(input))).toEqual(["A", "M", "Z"]);
    // Girdinin sırası değişse de sonuç aynı (deterministik)
    expect(reels(sortClipsByViews([...input].reverse()))).toEqual([
      "A",
      "M",
      "Z",
    ]);
  });

  it("reel kodlarını dil ayarından bağımsız (karakter koduna göre) sıralamalı", () => {
    // Karakter kodu sırası: "-" < "0" < "A" < "_" < "a". localeCompare bunları
    // dile göre farklı dizebilirdi (ör. büyük/küçük harfi yan yana koyardı).
    const input = [
      clip("a1", "x", 5),
      clip("_1", "x", 5),
      clip("A1", "x", 5),
      clip("01", "x", 5),
      clip("-1", "x", 5),
    ];

    expect(reels(sortClipsByViews(input))).toEqual(["-1", "01", "A1", "_1", "a1"]);
  });

  it("gelen diziyi değiştirmemeli", () => {
    const input = [clip("B", "x", 1), clip("A", "x", 2)];
    sortClipsByViews(input);

    expect(reels(input)).toEqual(["B", "A"]);
  });
});

describe("diversifyClips (2. aşama)", () => {
  it("Test 1: bütün klipler aynı sayfadansa izlenme sırası korunmalı", () => {
    const input = [
      clip("A", "liderlerburaya", 15000),
      clip("B", "liderlerburaya", 12000),
      clip("C", "liderlerburaya", 9000),
    ];

    const result = diversifyClips(input);

    expect(reels(result)).toEqual(["A", "B", "C"]);
    expect(result).toHaveLength(3); // kayıp ya da çoğalma yok
  });

  it("Test 2: iki sayfa sırayla gelmeli", () => {
    const result = diversifyClips([
      clip("A", "liderlerburaya", 15000),
      clip("B", "liderlerburaya", 14000),
      clip("C", "viralgirisimci", 12000),
      clip("D", "viralgirisimci", 10000),
    ]);

    // 2. sıraya B (14000) değil C gelir: B, A ile aynı sayfadan
    expect(reels(result)).toEqual(["A", "C", "B", "D"]);
  });

  it("Test 4: tek klip aynen dönmeli", () => {
    const input = [clip("A", "liderlerburaya", 15000)];

    expect(diversifyClips(input)).toEqual(input);
  });

  it("boş dizi için boş dizi dönmeli", () => {
    expect(diversifyClips([])).toEqual([]);
  });

  it("sayfası null olan klipler birbirini engellememeli", () => {
    const result = diversifyClips([
      clip("A", null, 300),
      clip("B", null, 200),
      clip("C", "x", 100),
    ]);

    // null'lar aynı sayfa sayılsaydı sonuç A, C, B olurdu
    expect(reels(result)).toEqual(["A", "B", "C"]);
  });

  it("art arda aynı sayfa ancak başka sayfa kalmadıysa gelmeli", () => {
    const result = diversifyClips([
      clip("A", "x", 500),
      clip("B", "y", 400),
      clip("C", "x", 300),
      clip("D", "x", 200),
    ]);

    // A, B, C sırayla; D için x dışında klip kalmadı → C, D art arda
    expect(reels(result)).toEqual(["A", "B", "C", "D"]);
  });

  it("gelen diziyi değiştirmemeli", () => {
    const input = [clip("A", "x", 2), clip("B", "x", 1), clip("C", "y", 0)];
    diversifyClips(input);

    expect(reels(input)).toEqual(["A", "B", "C"]);
  });
});

describe("rankClips (iki aşama birlikte)", () => {
  it("onaylanan örnek tabloyu üretmeli", () => {
    // Girdi karışık sırada: önce izlenmeye göre sıralanıp sonra çeşitlendirilmeli
    const result = rankClips([
      clip("A4", "liderlerburaya", 9000, "2026-12-01T00:00:00Z"),
      clip("C1", "girisimcivizyonu", 10000),
      clip("A2", "liderlerburaya", 14000),
      clip("B2", "viralgirisimci", 9000, "2026-12-03T00:00:00Z"),
      clip("A1", "liderlerburaya", 15000),
      clip("B1", "viralgirisimci", 11000),
      clip("A3", "liderlerburaya", 12000),
    ]);

    expect(reels(result)).toEqual(["A1", "B1", "A2", "C1", "A3", "B2", "A4"]);
  });

  it("görev metnindeki 7 klipte kurala göre sıralamalı", () => {
    const result = rankClips([
      clip("A", "liderlerburaya", 15000),
      clip("B", "liderlerburaya", 14000),
      clip("C", "liderlerburaya", 12000),
      clip("D", "viralgirisimci", 11000),
      clip("E", "girisimcivizyonu", 10000),
      clip("F", "viralgirisimci", 9000),
      clip("G", "vizyonerceo", 8000),
    ]);

    // Görev metnindeki tablo A D E B F C G diyordu, ama yazılı kural B'yi 3. sıraya
    // koyar (önceki D viral, B lider ve 14000 > E'nin 10000'i). Kural esas alındı.
    expect(reels(result)).toEqual(["A", "D", "B", "E", "C", "F", "G"]);
  });

  it("Test 3: izlenmesi 0 olan klip kaybolmamalı, sıralamada 0 sayılmalı", () => {
    const result = rankClips([
      clip("B", "viralgirisimci", 0),
      clip("A", "liderlerburaya", 15000),
      clip("C", "girisimcivizyonu", 9000),
    ]);

    expect(reels(result)).toEqual(["A", "C", "B"]);
  });

  it("hiç izlenme yoksa (hepsi 0) yeni yayınlanan önce gelmeli", () => {
    const result = rankClips([
      clip("ESKI", "x", 0, "2026-10-01T00:00:00Z"),
      clip("YENI", "y", 0, "2026-11-01T00:00:00Z"),
    ]);

    expect(reels(result)).toEqual(["YENI", "ESKI"]);
  });
});
