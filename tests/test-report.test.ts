import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  parseVitestJson,
  cleanFailureMessage,
  groupResults,
  renderPdf,
  toPdfText,
  type VitestJson,
} from "../scripts/test-report";

// PDF rapor script'inin testleri. Veritabanı gerekmez: girdi Vitest'in JSON çıktısı.

// Gerçek Vitest çıktısının küçültülmüş hâli: 2 dosya, biri kalan testli
function sampleJson(): VitestJson {
  const root = path.resolve(__dirname, "..");
  return {
    startTime: Date.UTC(2026, 11, 1, 10, 0),
    testResults: [
      {
        // Bilerek sona yazıldı: raporda kategori sırası dosya sırasından değil listeden gelmeli
        name: path.join(root, "tests/integration/clips.test.ts"),
        assertionResults: [
          {
            ancestorTitles: ["GET /clips"],
            title: "boş veritabanında boş klip listesi dönmeli",
            status: "passed",
            failureMessages: [],
          },
        ],
      },
      {
        name: path.join(root, "tests/integration/people.test.ts"),
        assertionResults: [
          {
            ancestorTitles: ["People API", "GET /people"],
            title: "kişileri listelemeli",
            status: "passed",
            failureMessages: [],
          },
          {
            ancestorTitles: ["People API", "GET /people/:slug"],
            title: "olmayan slug için 404 dönmeli",
            status: "failed",
            failureMessages: ["AssertionError: expected 200 to be 404"],
          },
          {
            ancestorTitles: ["People API", "GET /people/:slug"],
            title: "atlanan test",
            status: "skipped",
            failureMessages: [],
          },
        ],
      },
    ],
  };
}

describe("parseVitestJson", () => {
  it("geçerli Vitest çıktısını kabul etmeli, fazladan alanları yok saymalı", () => {
    const raw = { ...sampleJson(), numTotalTests: 4, success: false };

    expect(parseVitestJson(raw).testResults).toHaveLength(2);
  });

  it("biçimi bozuk girdide anlaşılır hata vermeli (yarım rapor üretmemeli)", () => {
    expect(() => parseVitestJson({ sonuclar: [] })).toThrow(
      "Vitest JSON çıktısı beklenen biçimde değil",
    );
  });
});

describe("cleanFailureMessage", () => {
  it("terminal renk kodlarını (ANSI) temizlemeli", () => {
    expect(cleanFailureMessage("\u001b[31mexpected\u001b[39m 200")).toBe(
      "expected 200",
    );
  });

  it("stack trace'teki tam yolu proje köküne göre kısaltmalı (kullanıcı adı görünmesin)", () => {
    const root = path.resolve(__dirname, "..");
    const message = `at ${path.join(root, "tests/integration/people.test.ts")}:195:35`;

    expect(cleanFailureMessage(message)).toBe(
      "at tests/integration/people.test.ts:195:35",
    );
  });

  it("Vitest ve Node iç dosyalarının stack satırlarını atmalı, bizim dosyamızı tutmalı", () => {
    const message = [
      "AssertionError: expected 2 to be 3",
      "    at tests/gecici-kalan.test.ts:6:19",
      "    at file://node_modules/vitest/dist/chunks/run.js:1695:35",
      "    at processTicksAndRejections (node:internal/process/task_queues:105:5)",
      "    at new Promise (<anonymous>)",
    ].join("\n");

    expect(cleanFailureMessage(message)).toBe(
      "AssertionError: expected 2 to be 3\n    at tests/gecici-kalan.test.ts:6:19",
    );
  });

  it("uzun stack trace'i kısaltmalı", () => {
    const longMessage = Array.from({ length: 20 }, (_, i) => `satır ${i}`).join(
      "\n",
    );

    const result = cleanFailureMessage(longMessage, 3).split("\n");

    expect(result).toEqual(["satır 0", "satır 1", "satır 2", "…"]);
  });
});

describe("toPdfText", () => {
  it("yazı tipinde olmayan oku (→) PDF'te görünen bir karaktere çevirmeli", () => {
    // Yazı tipinde olmayan karakter PDF'te boş kutu (□) olarak basılıyordu
    expect(toPdfText("nev → Nevzat")).toBe("nev -> Nevzat");
    // Türkçe karakterlere dokunmamalı
    expect(toPdfText("ğüşıöç İ")).toBe("ğüşıöç İ");
  });
});

describe("groupResults", () => {
  it("testleri dosyaya göre kategorilere, describe başlığına göre alt gruplara ayırmalı", () => {
    const [people] = groupResults(sampleJson());

    expect(people.title).toBe("People (/people, /people/:slug)");
    expect(people.groups.map((group) => group.title)).toEqual([
      "People API › GET /people",
      "People API › GET /people/:slug",
    ]);
  });

  it("kategorileri sabit sırayla dizmeli (People, Clips'ten önce)", () => {
    const titles = groupResults(sampleJson()).map((category) => category.title);

    expect(titles).toEqual([
      "People (/people, /people/:slug)",
      "Clips (/clips)",
    ]);
  });

  it("geçen/toplam sayısını ve kalan testin hatasını taşımalı", () => {
    const [people] = groupResults(sampleJson());
    const slugTests = people.groups[1].tests;

    expect(people.passed).toBe(1);
    expect(people.total).toBe(3);
    expect(slugTests[0]).toEqual({
      title: "olmayan slug için 404 dönmeli",
      status: "failed",
      error: "AssertionError: expected 200 to be 404",
    });
    // Geçen ve atlanan testte error alanı hiç olmamalı
    expect(slugTests[1]).toEqual({ title: "atlanan test", status: "skipped" });
  });

  it("hiç çalışamayan dosyanın hatasını kaybetmemeli (ör. beforeAll zaman aşımı)", () => {
    const json = sampleJson();
    json.testResults[0] = {
      ...json.testResults[0],
      message: "HookTimeoutError: Hook timed out in 10000ms.",
      assertionResults: [],
    };

    const clipsCategory = groupResults(json).find(
      (category) => category.title === "Clips (/clips)",
    );

    // Hata saklanırsa rapor bu dosyayı "0 / 0" diye masum gösterirdi
    expect(clipsCategory?.fileError).toContain("HookTimeoutError");
  });

  it("listede olmayan yeni test dosyasını da rapora almalı", () => {
    const json = sampleJson();
    json.testResults.push({
      name: path.resolve(__dirname, "yeni-ozellik.test.ts"),
      assertionResults: [],
    });

    const titles = groupResults(json).map((category) => category.title);

    // Sona eklenir, adı dosya adıdır
    expect(titles.at(-1)).toBe("yeni-ozellik.test.ts");
  });
});

describe("renderPdf", () => {
  it("geçerli bir PDF dosyası üretmeli ve Türkçe yazı tipini gömmeli", async () => {
    const outputPath = path.join(
      mkdtempSync(path.join(tmpdir(), "test-raporu-")),
      "rapor.pdf",
    );

    await renderPdf(
      groupResults(sampleJson()),
      new Date(sampleJson().startTime),
      outputPath,
    );

    const pdf = readFileSync(outputPath);
    // PDF dosyaları "%PDF" imzasıyla başlar
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    // Font gömülmediyse ğ, ş, ı, İ PDF'te bozuk görünür
    expect(pdf.toString("latin1")).toContain("NotoSans");
  });
});
