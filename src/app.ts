import Fastify, { FastifyError } from "fastify";

import { peopleRoutes } from "./routes/people";
import { clipsRoutes } from "./routes/clips";
import { errorResponseSchema } from "./schemas/error.schema";
import { AppError } from "./errors";

export const app = Fastify({
  logger: true,
});

// Tek hata işleyici: bütün hata yanıtları { message } biçiminde buradan çıkar
app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
  let statusCode = 500;
  let message = "Sunucu hatası oluştu.";

  if (error instanceof AppError) {
    // Bizim fırlattığımız hata: kodu ve mesajı bilerek seçtik
    statusCode = error.statusCode;
    message = error.message;
  } else if (
    error.statusCode &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  ) {
    // Fastify'ın kendi istemci hataları (ör. bozuk istek)
    statusCode = error.statusCode;
    message = error.message;
  }

  if (statusCode >= 500) {
    // Ayrıntı (stack, SQL) sadece sunucu log'unda kalır, istemciye gitmez
    request.log.error(error);
  } else {
    // İstemci hatası bir arıza değil; error seviyesinde log'u kirletmesin
    request.log.info({ statusCode, message }, "istemci hatası");
  }

  const response = errorResponseSchema.parse({ message });

  return reply.code(statusCode).send(response);
});

// Olmayan adres için Fastify'ın kendi biçimi yerine bizim { message } biçimimiz
app.setNotFoundHandler((request, reply) => {
  const response = errorResponseSchema.parse({
    message: "İstenen adres bulunamadı.",
  });

  return reply.code(404).send(response);
});

app.register(clipsRoutes);
app.register(peopleRoutes);
