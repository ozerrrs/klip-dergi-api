import { it, expect } from "vitest";

// Bu test, branch korumasının kırmızı CI'da merge'ü engellediğini
// göstermek için kasten başarısız. PR birleştirilmeden kapatılacak.
it("CI kırmızı denemesi", () => {
  expect(1).toBe(2);
});
