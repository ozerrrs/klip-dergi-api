import { describe, it, expect } from "vitest";

import {
  normalizeTurkish,
  startsWithAnyWord,
} from "../src/services/people.service";

describe("Türkçe arama testleri", () => {
  describe("normalizeTurkish", () => {
    it("I ve ı karakterlerini doğru normalize etmeli", () => {
      expect(normalizeTurkish("IŞIK")).toBe("ışık");
      expect(normalizeTurkish("ışık")).toBe("ışık");
    });

    it("İ ve i karakterlerini doğru normalize etmeli", () => {
      expect(normalizeTurkish("İLKER")).toBe("ilker");
      expect(normalizeTurkish("ilker")).toBe("ilker");
    });
  });

  describe("startsWithAnyWord", () => {
    it("büyük/küçük harf duyarsız eşleşme yapmalı", () => {
      expect(startsWithAnyWord("IŞIK", "ışık")).toBe(true);
      expect(startsWithAnyWord("İLKER", "ilker")).toBe(true);
    });

    it("kelime başlangıcından eşleşme yapmalı", () => {
      expect(startsWithAnyWord("harekete geçmek", "geç")).toBe(true);
      expect(startsWithAnyWord("risk almak", "al")).toBe(true);
    });

    it("kelime ortasından eşleşme yapmamalı", () => {
      expect(startsWithAnyWord("girişimcilik", "şim")).toBe(false);
      expect(startsWithAnyWord("harekete geçmek", "kip")).toBe(false);
    });
  });
});
