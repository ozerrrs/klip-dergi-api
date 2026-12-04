[![CI](https://github.com/ozerrrs/klip-dergi-api/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ozerrrs/klip-dergi-api/actions/workflows/ci.yml)

## Database Migrations

A migration records database schema changes and applies them consistently across environments.

Database schema is managed using Drizzle ORM and Drizzle Kit.

### Migration Commands

Generate a migration:

```bash
npx drizzle-kit generate
```

Apply migrations to PostgreSQL:

```bash
npx drizzle-kit migrate
```

### Migration Structure

```text
drizzle/
├── meta/
│   ├── _journal.json
│   └── 0000_snapshot.json
└── 0000_skinny_umar.sql
```

Drizzle tracks applied migrations in the `__drizzle_migrations` table.

### Database Structure

The following screenshots show the migration history and database tables in DBeaver.

![Migration History](notlar/dbvear_migration.png)

![Database Tables](notlar/dbvear_table.png)

The complete database schema, including tables, columns, primary keys, foreign keys and relationships, is documented in the Draw.io ER diagram.

![Database ER Diagram](notlar/klip-dergi-schema.drawio.png)

# install fastify

npm install fastify
npm install zod
npm run dev

## test

npm run db:test-idempotency

# ya da

npx tsx scripts/test-idempotency.ts

# Turkish Case-Insensitive Search

Türkçe büyük/küçük harf farklılıklarından kaynaklanan arama problemini çözmek için toLocaleLowerCase("tr-TR") kullanılmıştır.

normalizeTurkish() fonksiyonu:

trim(): Başındaki ve sonundaki boşlukları temizler.

toLocaleLowerCase("tr-TR"): Metni Türkçe yerel ayarına göre küçük harfe dönüştürür.

startsWithAnyWord() fonksiyonu:

Aranan metni ve kaynak metni normalize eder.

startsWith(): Metnin veya kelimenin aranan ifadeyle başlayıp başlamadığını kontrol eder.

split(/\s+/u): Metni bir veya daha fazla boşluk karakterine göre kelimelerine ayırır.

\s: Boşluk, tab ve satır sonu gibi boşluk karakterlerini ifade eder.

+: Bir veya daha fazla tekrar anlamına gelir.

u: Unicode modunu etkinleştirir.(const text = "Merhaba 👩‍💻 Dünya";)

Kelimelerden herhangi birinin başlangıcında eşleşme arar.

Kelimenin ortasındaki eşleşmeleri kabul etmez.

Örnekler:

IŞIK ve ışık aynı şekilde eşleşir.

İLKER ve ilker aynı şekilde eşleşir.

harekete geçmek metninde geç eşleşir.

harekete geçmek metninde kip eşleşmez.

https://www.postman.com/bookstore-8886/klip-deri-api/collection/790htud/klip-deri-api?sideView=agentMode

# Test

npm test
npm run test:watch
npx tsc --noEmit
npm run test:report

İki aşamada (`src/lib/clip-sorting.ts`):

1. **İzlenmeye göre:** büyükten küçüğe. Eşitse yeni yayınlanan önce. Metriği olmayan klibin izlenmesi 0 sayılıyor.
2. **Sayfa çeşitlendirme:** Her adımda, önceki kliple aynı sayfadan olmayan en çok izlenen klip seçiliyor. Böyle klip kalmadıysa kalan en çok izlenen klip geliyor.

Örnek:

| Sıra | 1               | 2               | 3               | 4                 | 5               | 6              | 7              |
| ---- | --------------- | --------------- | --------------- | ----------------- | --------------- | -------------- | -------------- |
| Klip | A1 lider 15.000 | B1 viral 11.000 | A2 lider 14.000 | C1 girişim 10.000 | A3 lider 12.000 | B2 viral 9.000 | A4 lider 9.000 |
