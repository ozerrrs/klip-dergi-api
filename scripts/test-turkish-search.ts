import assert from "node:assert/strict";
import {
  normalizeTurkish,
  startsWithAnyWord,
} from "../src/services/people.service";
//npx tsx scripts/test-turkish-search.ts
// Türkçe karakter dönüşüm testleri
assert.equal(normalizeTurkish("IŞIK"), "ışık");
assert.equal(normalizeTurkish("ışık"), "ışık");

assert.equal(normalizeTurkish("İLKER"), "ilker");
assert.equal(normalizeTurkish("ilker"), "ilker");

// Büyük/küçük harf duyarsız arama testleri
assert.equal(startsWithAnyWord("IŞIK", "ışık"), true);
assert.equal(startsWithAnyWord("İLKER", "ilker"), true);

// Kelime başlangıcına göre eşleşme testleri
assert.equal(startsWithAnyWord("harekete geçmek", "geç"), true);
assert.equal(startsWithAnyWord("risk almak", "al"), true);

// Kelime ortasından eşleşme yapılmamalı
assert.equal(startsWithAnyWord("girişimcilik", "şim"), false);
assert.equal(startsWithAnyWord("harekete geçmek", "kip"), false);

console.log("Bütün Türkçe arama testleri başarılı!");
