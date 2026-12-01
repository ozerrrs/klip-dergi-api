import { readFileSync, mkdirSync, createWriteStream } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { z } from "zod";

// npm run test:report → Vitest'in JSON çıktısından hocaya teslim edilecek PDF rapor üretir.
// Akış: vitest (--reporter=json) → reports/test-sonuclari.json → bu script → reports/test-raporu.pdf

const ROOT = path.resolve(__dirname, "..");
const INPUT = path.join(ROOT, "reports/test-sonuclari.json");
const OUTPUT = path.join(ROOT, "reports/test-raporu.pdf");

// pdfkit'in hazır yazı tipleri ğ, ş, ı, İ gösteremiyor → Noto Sans (OFL lisanslı)
const FONT_REGULAR = path.join(ROOT, "assets/fonts/NotoSans-Regular.ttf");
const FONT_BOLD = path.join(ROOT, "assets/fonts/NotoSans-Bold.ttf");

// --- 1. Vitest JSON çıktısını doğrula ---
// Sadece kullandığımız alanlar; Vitest fazlasını da yazıyor, onları yok sayıyoruz.
const assertionSchema = z.object({
  ancestorTitles: z.array(z.string()),
  title: z.string(),
  status: z.string(),
  failureMessages: z.array(z.string()),
});

const fileResultSchema = z.object({
  name: z.string(), // test dosyasının tam yolu
  // Dosya hiç çalışamadıysa (ör. beforeAll zaman aşımı) hata burada olur
  message: z.string().optional(),
  assertionResults: z.array(assertionSchema),
});

const vitestJsonSchema = z.object({
  startTime: z.number(),
  testResults: z.array(fileResultSchema),
});

export type VitestJson = z.infer<typeof vitestJsonSchema>;

export function parseVitestJson(raw: unknown): VitestJson {
  const result = vitestJsonSchema.safeParse(raw);

  if (!result.success) {
    // Yarım rapor üretmektense dur: hocaya eksik rapor gitmesin
    throw new Error(
      "Vitest JSON çıktısı beklenen biçimde değil. Önce 'npm run test:report' ile testleri çalıştırın.",
    );
  }

  return result.data;
}

// --- 2. Kategorilere ayır ---
// Dosya adı → raporda görünecek kategori adı. Sıra da buradan gelir
// (önce endpoint'ler, sonra yardımcı katmanlar).
const CATEGORIES: [file: string, title: string][] = [
  ["people.test.ts", "People (/people, /people/:slug)"],
  ["suggestions.test.ts", "Suggestions (/suggestions)"],
  ["topic.test.ts", "Topics (/topics)"],
  ["clips.test.ts", "Clips (/clips)"],
  ["errors.test.ts", "Hata işleyici (400 / 404 / 500)"],
  ["import.test.ts", "Veri aktarımı (import / seed)"],
  ["test-turkish-search.test.ts", "Türkçe arama kuralları"],
  ["factories.test.ts", "Test fabrikaları"],
  ["postgres.test.ts", "Altyapı (PostgreSQL / Testcontainers)"],
  ["test-report.test.ts", "Test raporu üretici (bu PDF)"],
];

export type TestStatus = "passed" | "failed" | "skipped";

export type ReportTest = {
  title: string;
  status: TestStatus;
  error?: string; // yalnızca kalan testte
};

export type ReportCategory = {
  title: string;
  file: string;
  fileError?: string; // dosya hiç çalışamadıysa
  groups: { title: string; tests: ReportTest[] }[];
  passed: number;
  total: number;
};

function toStatus(status: string): TestStatus {
  if (status === "passed") return "passed";
  if (status === "failed") return "failed";
  // pending, skipped, todo: çalışmadı
  return "skipped";
}

function isInternalStackLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith("at ")) return false; // stack satırı değil, hata mesajının parçası

  return (
    trimmed.includes("node_modules") ||
    trimmed.includes("node:internal") ||
    trimmed.includes("(<anonymous>)")
  );
}

// Vitest hata mesajı stack trace ve renk kodları (ANSI) içerir.
// Raporda ilk birkaç satır yeter: hata ne + hangi satırda.
export function cleanFailureMessage(message: string, maxLines = 8): string {
  // eslint-disable-next-line no-control-regex
  const withoutColors = message.replace(/\u001b\[[0-9;]*m/g, "");
  // Stack trace'teki tam yol bilgisayardaki kullanıcı adını içeriyor;
  // hocaya giden belgede proje köküne göre kısa yol yeterli (ve daha okunur)
  const withoutRoot = withoutColors.replaceAll(`${ROOT}${path.sep}`, "");
  const lines = withoutRoot
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    // Vitest'in ve Node'un iç dosyalarından gelen stack satırları hocaya bir şey anlatmıyor;
    // geriye hata mesajı ve bizim dosyalarımızdaki satır kalsın
    .filter((line) => !isInternalStackLine(line));

  if (lines.length <= maxLines) return lines.join("\n");

  return [...lines.slice(0, maxLines), "…"].join("\n");
}

export function groupResults(json: VitestJson): ReportCategory[] {
  const categories = json.testResults.map((file): ReportCategory => {
    const fileName = path.basename(file.name);
    const known = CATEGORIES.find(([name]) => name === fileName);

    // Aynı describe başlığı altındaki testler aynı alt grupta;
    // Map ekleme sırasını korur → raporda sıra dosyadaki sırayla aynı
    const groups = new Map<string, ReportTest[]>();

    for (const assertion of file.assertionResults) {
      const groupTitle = assertion.ancestorTitles.join(" › ") || "Genel";
      const status = toStatus(assertion.status);

      const test: ReportTest = { title: assertion.title, status };
      if (status === "failed" && assertion.failureMessages.length > 0) {
        test.error = cleanFailureMessage(assertion.failureMessages.join("\n"));
      }

      groups.set(groupTitle, [...(groups.get(groupTitle) ?? []), test]);
    }

    const tests = [...groups.values()].flat();

    return {
      title: known?.[1] ?? fileName, // listede olmayan yeni dosya da raporda görünsün
      file: path.relative(ROOT, file.name),
      ...(file.message && { fileError: cleanFailureMessage(file.message) }),
      groups: [...groups].map(([title, groupTests]) => ({
        title,
        tests: groupTests,
      })),
      passed: tests.filter((test) => test.status === "passed").length,
      total: tests.length,
    };
  });

  const order = (category: ReportCategory) => {
    const index = CATEGORIES.findIndex(
      ([name]) => name === path.basename(category.file),
    );
    return index === -1 ? CATEGORIES.length : index;
  };

  return categories.sort((a, b) => order(a) - order(b));
}

// --- 3. PDF'i çiz ---
const COLORS = {
  passed: "#1a7f37",
  failed: "#cf222e",
  skipped: "#6e7781",
  text: "#1f2328",
  muted: "#59636e",
  line: "#d1d9e0",
  errorBackground: "#fff0f0",
};

// Noto Sans'ta olmayan karakterler PDF'te boş kutu (□) olarak çıkıyor.
// Test adlarını değiştirmek yerine yalnızca PDF'e yazarken çeviriyoruz.
export function toPdfText(text: string): string {
  return text.replace(/→/g, "->");
}

const LABELS: Record<TestStatus, string> = {
  passed: "GEÇTİ",
  failed: "KALDI",
  skipped: "ATLANDI",
};

export function renderPdf(
  categories: ReportCategory[],
  startTime: Date,
  outputPath: string,
): Promise<void> {
  const doc = new PDFDocument({ size: "A4", margin: 50 });
  doc.registerFont("regular", FONT_REGULAR);
  doc.registerFont("bold", FONT_BOLD);

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom;

  // pdfkit taşan metni kendisi yeni sayfaya geçirir ama rozet ile başlık
  // ayrı sayfalara düşebilir; satırdan önce yer yoksa sayfayı biz çeviriyoruz
  const ensureSpace = (needed: number) => {
    if (doc.y + needed > bottom()) doc.addPage();
  };

  const all = categories.flatMap((category) =>
    category.groups.flatMap((group) => group.tests),
  );
  const count = (status: TestStatus) =>
    all.filter((test) => test.status === status).length;
  const brokenFiles = categories.filter((category) => category.fileError);

  // Başlık ve özet
  doc.font("bold").fontSize(20).fillColor(COLORS.text);
  doc.text("Klip Dergi API: Test Raporu");
  doc.moveDown(0.3);
  doc.font("regular").fontSize(10).fillColor(COLORS.muted);
  doc.text(
    `Çalıştırılma zamanı: ${startTime.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}`,
  );
  doc.text("Testler gerçek PostgreSQL'e karşı çalışır (Testcontainers).");
  doc.moveDown(0.8);

  doc.font("bold").fontSize(12).fillColor(COLORS.text);
  doc.text(
    `Toplam ${all.length} test: ${count("passed")} geçti, ${count("failed")} kaldı, ${count("skipped")} atlandı`,
  );
  if (brokenFiles.length > 0) {
    doc.fillColor(COLORS.failed);
    doc.text(`${brokenFiles.length} test dosyası çalışamadı (ayrıntı aşağıda).`);
  }
  doc.moveDown(0.5);

  // Kategori özet tablosu: hoca tek bakışta hangi alanın durumunu görsün
  doc.font("regular").fontSize(10);
  for (const category of categories) {
    const ok = category.passed === category.total && !category.fileError;
    const y = doc.y;
    doc.fillColor(COLORS.text).text(category.title, left, y, { width: width - 90 });
    doc
      .fillColor(ok ? COLORS.passed : COLORS.failed)
      .text(`${category.passed} / ${category.total}`, left + width - 90, y, {
        width: 90,
        align: "right",
      });
  }

  // Kategoriler
  for (const category of categories) {
    ensureSpace(80);
    doc.moveDown(1.2);
    doc
      .moveTo(left, doc.y)
      .lineTo(left + width, doc.y)
      .strokeColor(COLORS.line)
      .stroke();
    doc.moveDown(0.5);

    doc.font("bold").fontSize(14).fillColor(COLORS.text);
    doc.text(category.title, left);
    doc.font("regular").fontSize(9).fillColor(COLORS.muted);
    doc.text(
      `${category.file}  ·  ${category.passed} / ${category.total} geçti`,
    );

    if (category.fileError) {
      doc.moveDown(0.4);
      doc.font("bold").fontSize(10).fillColor(COLORS.failed);
      doc.text("Dosya çalışamadı:");
      doc.font("regular").fontSize(8).fillColor(COLORS.text);
      doc.text(category.fileError, { width });
    }

    for (const group of category.groups) {
      ensureSpace(40);
      doc.moveDown(0.6);
      doc.font("bold").fontSize(10).fillColor(COLORS.muted);
      doc.text(group.title, left);
      doc.moveDown(0.2);

      for (const test of group.tests) {
        ensureSpace(test.error ? 80 : 18);

        const y = doc.y;
        doc.font("bold").fontSize(9).fillColor(COLORS[test.status]);
        doc.text(LABELS[test.status], left, y, { width: 55 });
        doc.font("regular").fontSize(10).fillColor(COLORS.text);
        doc.text(toPdfText(test.title), left + 60, y, { width: width - 60 });

        if (test.error) {
          doc.moveDown(0.2);
          const errorTop = doc.y;
          doc.font("regular").fontSize(8);
          const errorHeight =
            doc.heightOfString(test.error, { width: width - 76 }) + 10;
          doc
            .rect(left + 60, errorTop, width - 60, errorHeight)
            .fill(COLORS.errorBackground);
          doc
            .fillColor(COLORS.failed)
            .text(test.error, left + 68, errorTop + 5, { width: width - 76 });
          doc.y = errorTop + errorHeight;
        }

        doc.moveDown(0.25);
      }
    }
  }

  mkdirSync(path.dirname(outputPath), { recursive: true });
  const stream = createWriteStream(outputPath);
  doc.pipe(stream);
  doc.end();

  // Dosya diske tamamen yazılınca bitmiş say (yoksa test yarım dosyayı okuyabilir)
  return new Promise((resolve, reject) => {
    stream.on("finish", resolve);
    stream.on("error", reject);
  });
}

async function main() {
  const json = parseVitestJson(JSON.parse(readFileSync(INPUT, "utf-8")));
  const categories = groupResults(json);

  await renderPdf(categories, new Date(json.startTime), OUTPUT);

  const failed = categories.some(
    (category) =>
      category.fileError ||
      category.groups.some((group) =>
        group.tests.some((test) => test.status === "failed"),
      ),
  );

  console.log(`Rapor oluşturuldu: ${path.relative(ROOT, OUTPUT)}`);

  // Rapor kalan test olsa da üretilir, ama komut başarısız bitsin: CI ve terminal fark etsin
  if (failed) process.exitCode = 1;
}

// Sadece "tsx scripts/test-report.ts" ile çalıştırılınca; test dosyası import ettiğinde değil
if (require.main === module) {
  main().catch((error) => {
    console.error("Rapor oluşturulamadı:", error);
    process.exitCode = 1;
  });
}
