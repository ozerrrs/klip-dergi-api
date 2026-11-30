// Route'lar yanıtı kendileri yazmasın diye bu hataları fırlatır (throw);
// yanıtı app.ts'teki tek hata işleyici (error handler) üretir.
// Bu sınıflardan gelen mesaj istemciye gidebilir: biz yazdık, iç ayrıntı içermez.
export class AppError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Geçersiz istek.") {
    super(400, message);
    this.name = "BadRequestError";
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Kayıt bulunamadı.") {
    super(404, message);
    this.name = "NotFoundError";
  }
}
