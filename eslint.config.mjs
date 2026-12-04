import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // Üretilen/üçüncü taraf dosyalar bizim kodumuz değil; lint'lemek boşa zaman.
  { ignores: ["node_modules/", "drizzle/", "reports/", ".history/", ".lh/"] },

  // Başlangıç için topluluğun önerdiği kural setleri; gerekirse sonra sıkılaştırırız.
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
