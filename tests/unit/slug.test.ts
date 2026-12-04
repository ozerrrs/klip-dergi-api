import { describe, it, expect } from "vitest";
import { slugify } from "../../src/lib/slug";

describe("slugify", () => {
  it("Türkçe harfleri sadeleştirmeli", () => {
    expect(slugify("Kolay Değil")).toBe("kolay-degil");
    expect(slugify("Çağrı Şükrü Öztürk Işık")).toBe("cagri-sukru-ozturk-isik");
  });

  it("büyük İ harfini i yapmalı (noktalı ek karakter bırakmamalı)", () => {
    expect(slugify("İNOVASYON")).toBe("inovasyon");
  });

  it("kesme işareti ve boşlukları tek tireye çevirmeli", () => {
    expect(slugify("Fatih Güner'le Açık Oturum")).toBe(
      "fatih-guner-le-acik-oturum",
    );
    expect(slugify("  YD   İnovasyon  ")).toBe("yd-inovasyon");
  });

  it("diğer dillerin aksanlı harflerini sadeleştirmeli", () => {
    expect(slugify("Café Société")).toBe("cafe-societe");
  });

  it("harf veya rakam yoksa boş metin dönmeli", () => {
    expect(slugify("!!!")).toBe("");
  });

  it("people.slug ile aynı kalıbı üretmeli", () => {
    expect(slugify("Hamdi Ulukaya Girişimi")).toMatch(/^[a-z0-9-]+$/);
  });
});
