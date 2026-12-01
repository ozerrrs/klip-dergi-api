import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { app, testDb } from "./setup";
import { buildApp } from "../../src/app";
import { validateOpenApi } from "../helpers/openapi-contract";

// Uç dosyalarına değil bütün uygulamaya ait hata davranışları:
// app.ts'teki setErrorHandler (500) ve setNotFoundHandler (bilinmeyen adres)

describe("Beklenmeyen sunucu hatası (500)", () => {
  // Ortak app'e dokunmuyoruz: hata route'u yalnızca bu test app'inde olsun,
  // gerçek API'de böyle bir adres hiç bulunmasın
  let errorApp: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    errorApp = buildApp(testDb);

    // Gerçek bir hatayı taklit ediyor: mesajında istemciye gitmemesi gereken bilgi var
    errorApp.get("/test-hata", async () => {
      throw new Error('relation "people" does not exist: SELECT * FROM people');
    });

    await errorApp.ready();
  });

  afterAll(async () => {
    await errorApp.close();
  });

  it("500 ve sabit, genel bir mesaj dönmeli", async () => {
    const response = await errorApp.inject({
      method: "GET",
      url: "/test-hata",
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ message: "Sunucu hatası oluştu." });
    expect(validateOpenApi("errorResponse", response.json()).errors).toEqual(
      [],
    );
  });

  it("istemciye SQL, hata ayrıntısı veya stack trace göndermemeli", async () => {
    const response = await errorApp.inject({
      method: "GET",
      url: "/test-hata",
    });

    // toEqual yukarıda biçimi kontrol etti; burada asıl kaygıyı açıkça yazıyoruz
    expect(response.body).not.toContain("SELECT");
    expect(response.body).not.toContain("people");
    expect(response.body).not.toContain("stack");
  });
});

describe("Bilinmeyen adres (404)", () => {
  it("tanımlı olmayan adreste 404 ve aynı hata biçimini dönmeli", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/olmayan-adres",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ message: "İstenen adres bulunamadı." });
    expect(validateOpenApi("errorResponse", response.json()).errors).toEqual(
      [],
    );
  });
});
