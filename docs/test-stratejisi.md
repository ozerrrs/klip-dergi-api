# Test Stratejisi: klip-dergi-api

Bu belge üç soruyu cevaplıyor:

1. Hangi katmanı neyle test ediyoruz?
2. Her test tam olarak neyi kontrol ediyor? (veri → istek → beklenen sonuç)
3. Neyi bilerek test etmiyoruz, neden?

Çalıştırmak için: `npm test` (Docker açık olmalı; testler kendi PostgreSQL'ini açar).

### PDF test raporu

```bash
npm run test:report
```

Bütün testleri çalıştırır ve sonucu teslim edilebilir bir PDF'e yazar: **`reports/test-raporu.pdf`**.

- **Nasıl çalışır:** Vitest sonuçları JSON olarak `reports/test-sonuclari.json`'a yazar (`--reporter=json`), `scripts/test-report.ts` bu dosyayı okuyup PDF'i üretir (pdfkit).
- **Raporda ne var:** toplam geçen / kalan / atlanan sayısı; kategori özeti; her kategoride (People, Suggestions, Topics, Clips, …) `describe` başlıklarına göre gruplanmış testler ve her birinin GEÇTİ / KALDI / ATLANDI durumu.
- **Kalan test olursa:** hata mesajı testin altında gösterilir (renk kodları temizlenir, Vitest/Node iç dosyalarının stack satırları atılır, en fazla 8 satır, dosya yolları proje köküne göre kısaltılır). Örnek: `AssertionError: expected 2 to be 3` + `at tests/...test.ts:6:19`. Hiç çalışamayan dosyanın hatası (ör. `HookTimeoutError`) da "Dosya çalışamadı" başlığıyla yazılır.
- **Kalan test varken de** rapor üretilir; ama komut hata koduyla biter, böylece terminal ve CI durumu fark eder.
- **Yazı tipi:** pdfkit'in hazır yazı tipleri ğ, ş, ı, İ gösteremediği için `assets/fonts/` altındaki Noto Sans gömülür (OFL lisansı, `assets/fonts/OFL.txt`). Yazı tipinde olmayan `→` karakteri PDF'te `->` olarak basılır.
- **Yeni test dosyası eklenirse:** rapora otomatik girer. Okunur bir kategori adı için `scripts/test-report.ts` içindeki `CATEGORIES` listesine eklenmeli; eklenmezse dosya adıyla en sonda görünür.

---

## 1. Katmanlar ve araçlar

| Katman                 | Ne test ediliyor                                                                       | Araç                                   | Dosya                                 |
| ---------------------- | -------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------- |
| Birim (unit)           | Türkçe arama kuralları (`normalizeTurkish`, `startsWithAnyWord`). Veritabanı gerekmez. | Vitest                                 | `tests/test-turkish-search.test.ts`   |
| Altyapı                | Testcontainers gerçekten bir PostgreSQL açabiliyor mu?                                 | Vitest + Testcontainers                | `tests/postgres.test.ts`              |
| Endpoint (entegrasyon) | İstek → route → servis → Drizzle → **gerçek PostgreSQL** → yanıt zinciri               | Vitest + Testcontainers + `app.inject` | `tests/integration/*.test.ts`         |
| Sözleşme (contract)    | Yanıtlar `openapi.yaml`'daki şemalara uyuyor mu?                                       | Ajv (OpenAPI şemasını okur)            | `tests/helpers/openapi-contract.ts`   |
| Site şeması            | `/clips` yanıtı sitenin Zod şemasından (`src/lib/klip-semasi.ts`) geçiyor mu?          | Zod                                    | `tests/helpers/clip-contract-zod.ts`  |
| Hata işleyici          | 400 / 404 / 500 aynı `{ message }` biçiminde mi, iç bilgi sızıyor mu?                  | Vitest + ayrı test app'i               | `tests/integration/errors.test.ts`    |
| Test yardımcıları      | Fabrikalar doğru veri üretiyor mu?                                                     | Vitest + Testcontainers                | `tests/integration/factories.test.ts` |
| Veri aktarımı (import) | Bozuk kayıt atlanıp log'a yazılıyor mu, iki kez çalışınca veri çoğalıyor mu?           | Vitest + Testcontainers                | `tests/integration/import.test.ts`    |
| PDF rapor üretici      | Sonuçlar doğru kategorilere ayrılıyor mu, PDF geçerli mi? Veritabanı gerekmez.         | Vitest                                 | `tests/test-report.test.ts`           |

`app.inject`: Fastify'ın sunucuyu gerçekten port'ta açmadan istek göndermesini sağlar. HTTP katmanı (route, doğrulama, hata işleyici) yine çalışır; sadece ağ yoktur.

### Ortak kurallar

- **Veritabanı mock'lanmaz.** Her test dosyası Testcontainers ile kendi `postgres:16` container'ını açar ve migration'ları uygular.
- **Her test temiz veriyle başlar.** `tests/integration/setup.ts` içindeki `beforeEach` bütün tabloları `TRUNCATE` eder.
- **Dosyalar sırayla çalışır** (`vitest.config.ts`: `fileParallelism: false`). Aynı anda birden çok container açılınca Docker yavaşlıyor ve hook'lar zaman aşımına düşüyordu.
- **Test verisi fabrikalarla kurulur** (`tests/helpers/factories.ts`). Testte görünen her değer o test için önemlidir; geri kalanı varsayılandır.
- **Veri ayırt edici seçilir.** Bir arama testi hem doğru kişinin geldiğini hem de yanlış kişinin **gelmediğini** kontrol eder.
- **Şema testleri boş veriyle yapılmaz.** `{ klipler: [] }` her şemadan geçer; bu yüzden şema testleri önce gerçekçi veri ekler ve verinin yanıtta olduğunu doğrular.

---

## 2. Test kataloğu

Okuma biçimi: **Veri** = test başlamadan veritabanına eklenen kayıtlar, **İstek** = gönderilen istek, **Beklenen** = testin kontrol ettiği sonuç, **Neden** = bu test bozulursa ne kırılmış olur.

### 2.1 Ortak arama verisi (`tests/helpers/search-fixtures.ts`)

`/people` ve `/suggestions` arama testleri bu üç kişiyi kullanır:

| Kişi          | Klip konusu     | Bu kişi neyi kanıtlar                                                                          |
| ------------- | --------------- | ---------------------------------------------------------------------------------------------- |
| Nevzat Aydın  | girişimcilik    | `nev` ve `a` (Aydın'ın başı) aramalarında gelmeli                                              |
| Hamdi Ulukaya | girişimcilik    | `ULU`'da gelmeli. Adında "a" var ama hiçbir kelimesi "a" ile başlamıyor → `a`'da **gelmemeli** |
| Elon Musk     | harekete geçmek | `geç` aramasında **konu üzerinden** gelmeli (adında "geç" yok)                                 |

### 2.2 `GET /people` (`people.test.ts`)

| Test                         | Veri                     | İstek                     | Beklenen                                                                           | Neden                                                                               |
| ---------------------------- | ------------------------ | ------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| kişileri listelemeli         | Ayşe Özer, Mehmet Yılmaz | `/people`                 | 200, 2 kişi                                                                        | Temel liste çalışıyor                                                               |
| eşleşmeyen aramada boş liste | Ayşe Özer                | `?search=bulunamayan`     | 200, `[]`                                                                          | Sonuç yoksa 404 değil boş liste (sözleşme böyle diyor)                              |
| geçersiz sorgu parametresi   | —                        | `?bilinmeyen=deger`       | 400, `{ message: "Geçersiz sorgu parametreleri." }`, `ErrorResponse` şemasına uyar | Yazım hatalı parametre sessizce yok sayılmasın                                      |
| dizi biçimindeki parametre   | —                        | `?search[]=Elon`          | 400, aynı mesaj                                                                    | Fastify `search[]`'i bilinmeyen anahtar sayar; `.strict()` reddeder                 |
| isim ile arama               | 2.1'deki 3 kişi          | `?search=nev`             | yalnızca `nevzat-aydin`                                                            | Kelime başından eşleşme                                                             |
| büyük harfle arama           | 2.1                      | `?search=ULU`             | yalnızca `hamdi-ulukaya`                                                           | Türkçe kurallarla harf duyarsız; soyadın başı da eşleşir                            |
| Türkçe karakterle arama      | 2.1                      | `?search=geç`             | yalnızca `elon-musk`                                                               | Arama klip **konusunda** da yapılıyor; "ç" doğru çözülüyor                          |
| baştaki/sondaki boşluk       | 2.1                      | `?search=%20Elon%20`      | yalnızca `elon-musk`                                                               | Boşluk silinmeseydi " elon " hiçbir kelimeyle başlamaz, sonuç boş olurdu            |
| konu filtresi                | 2.1                      | `?topic=girişim`          | `hamdi-ulukaya`, `nevzat-aydin` (Elon **yok**)                                     | Konusu eşleşen herkes gelir, eşleşmeyen gelmez                                      |
| konu ve arama birlikte       | 2.1                      | `?topic=giriş&search=nev` | yalnızca `nevzat-aydin`                                                            | Hamdi konudan geçer ama aramadan geçemez → iki filtre **birlikte** (VE) uygulanıyor |

> Not: `/people`'da `ORDER BY` olmadığı için çok sonuçlu testler slug'ları sıralayıp karşılaştırır (bkz. bölüm 4).

### 2.3 `GET /people/:slug` (`people.test.ts`)

| Test                         | Veri                    | İstek                  | Beklenen                                         | Neden                                                       |
| ---------------------------- | ----------------------- | ---------------------- | ------------------------------------------------ | ----------------------------------------------------------- |
| slug ile kişiyi getirmeli    | Ayşe Özer (`ayse-ozer`) | `/people/ayse-ozer`    | 200, `slug: "ayse-ozer"`, `name: "Ayşe Özer"`    | Doğru kişi bulunuyor                                        |
| olmayan slug                 | —                       | `/people/olmayan-kisi` | 404, `{ message: "Kişi bulunamadı." }`           | Site bu durumda 404 sayfası gösteriyor                      |
| geçersiz slug                | —                       | `/people/GEÇERSİZ`     | 400, `{ message: "Geçersiz kişi parametresi." }` | Kalıp dışı slug veritabanına hiç gitmesin                   |
| alt çizgi içeren slug        | —                       | `/people/nevzat_aydin` | 400                                              | Kalıp `^[a-z0-9-]+$`: `_` yasak                             |
| küçük harfli Türkçe karakter | —                       | `/people/ışık`         | 400                                              | Büyük harf olmadan, yalnızca Türkçe karakter kuralını dener |

Slug kuralları ayrı ayrı test edilir; böylece hangi kural bozulursa hangi testin kırıldığı belli olur.

### 2.4 `/people` sözleşme testleri (`people.test.ts`)

Veri (`seedPeopleWithDetails`), optional alanların **iki hâlini** de içerir:

| Kişi          | Fotoğraf                                   | Link   | Klip notu                       |
| ------------- | ------------------------------------------ | ------ | ------------------------------- |
| Ayşe Özer     | `focus: "50% 20%"` ve `licenseUrl` **var** | 2 link | konu + `quote: "Korkma, dene."` |
| Mehmet Yılmaz | `focus` ve `licenseUrl` **yok**            | yok    | konu var, `quote` **yok**       |

| Test                                | İstek                   | Beklenen                                                                                         | Neden                                                            |
| ----------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| liste OpenAPI şemasına uymalı       | `/people`               | 2 kişi, `PersonData[]` şemasına uyar                                                             | Liste yanıtı sözleşmeyle aynı                                    |
| detay OpenAPI şemasına uymalı       | `/people/ayse-ozer`     | `photo.focus = "50% 20%"`, `licenseUrl` var, 2 link, `quote` var; şemaya uyar                    | Dolu optional alanlar doğru biçimde geliyor                      |
| optional alan yoksa hiç bulunmamalı | `/people/mehmet-yilmaz` | `photo`'da `focus` ve `licenseUrl` **anahtarı yok**, notta `quote` **anahtarı yok**; şemaya uyar | optional ≠ nullable: `focus: null` gönderilseydi şema reddederdi |

### 2.5 `GET /suggestions` (`suggestions.test.ts`)

| Test                       | Veri                     | İstek                 | Beklenen                                                 | Neden                                                     |
| -------------------------- | ------------------------ | --------------------- | -------------------------------------------------------- | --------------------------------------------------------- |
| boş aramada boş liste      | —                        | `/suggestions`        | 200, `[]`                                                | Arama yoksa öneri de yok                                  |
| eşleşen kişiler için öneri | Ayşe Özer                | `?search=Ayşe`        | `[{ name: "Ayşe Özer", slug: "ayse-ozer", topics: [] }]` | Öneri yalnızca kısa bilgi taşır (biyografi, fotoğraf yok) |
| en fazla 5 öneri           | 6 kişi (`Test Kişi 1…6`) | `?search=Test`        | 5 öneri                                                  | Site en fazla 5 öneri gösteriyor                          |
| eşleşme yoksa boş liste    | —                        | `?search=bulunamayan` | `[]`                                                     | Bkz. bölüm 4: veri olmadan çalışıyor                      |
| OpenAPI şemasına uymalı    | Ayşe Özer                | `?search=Ayşe`        | `PersonSuggestion[]` şemasına uyar                       | Sözleşme                                                  |
| geçersiz sorgu parametresi | —                        | `?bilinmeyen=deger`   | 400, `{ message: "Geçersiz sorgu parametreleri." }`      | `/people` ile aynı kural                                  |
| dizi biçimindeki parametre | —                        | `?search[]=Elon`      | 400                                                      | `/people` ile aynı kural                                  |
| tek harfle arama           | 2.1                      | `?search=a`           | yalnızca Nevzat, `topics: ["girişimcilik"]`              | Hamdi Ulukaya'da "a" kelime **ortasında** → gelmemeli     |
| büyük harfle arama         | 2.1                      | `?search=NEV`         | yalnızca Nevzat                                          | Harf duyarsız                                             |

### 2.6 `GET /topics` (`topic.test.ts`)

| Test                       | Veri                                                            | İstek     | Beklenen                                          | Neden                                                                               |
| -------------------------- | --------------------------------------------------------------- | --------- | ------------------------------------------------- | ----------------------------------------------------------------------------------- |
| konu yoksa boş dizi        | —                                                               | `/topics` | `[]`                                              | Boş veritabanında hata yok                                                          |
| tekrarsız ve doğru sırayla | 1 kişi; `a-reel` klibi "Yazılım", `b-reel` klibi "Girişimcilik" | `/topics` | `["Yazılım", "Girişimcilik"]`                     | Alfabetik **değil**: konu ilk görüldüğü yerde listeye girer (site de böyle yapıyor) |
| OpenAPI şemasına uymalı    | 1 kişi, 3 klip: "ekip", "ekip", "risk almak"                    | `/topics` | 2 konu, `TopicList` şemasına uyar (`uniqueItems`) | Aynı konu iki klipte geçse de bir kez çıkar                                         |

### 2.7 `GET /clips` (`clips.test.ts`)

| Test                                   | Veri                                                                                      | İstek    | Beklenen                                                                                                                                           | Neden                                                                               |
| -------------------------------------- | ----------------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| boş veritabanı                         | —                                                                                         | `/clips` | `{ klipler: [] }`                                                                                                                                  | Liste boşken de dış kap (`klipler`) var                                             |
| bir klip ve ilişkili kişi              | "Test Kişisi" ↔ `test-reel` klibi ("Test Klip Başlığı", 2026-01-01 12:00), konu "Yazılım" | `/clips` | Yanıtın **tamamı**: `reel`, `url`, `yayinTarihi: "2026-01-01T12:00:00.000Z"`, `baslik`, `kisiler: ["Test Kişisi"]`; `kaynak` **yok**, konu **yok** | Alan adları Türkçe ve sitenin beklediği biçimde; tek alan değişse site bozulur      |
| aynı klibe bağlı birden fazla kişi     | "Birinci Kişi" ve "İkinci Kişi" aynı klibe bağlı                                          | `/clips` | 1 klip, `kisiler` içinde iki ad                                                                                                                    | SQL join her kişi için ayrı satır döndürür; servis bunları tek klipte birleştirmeli |
| podcast bölümü `kaynak` alanında       | Klip → bölüm ("Test Podcast Bölümü", `abc12345678`)                                       | `/clips` | `kaynak: { videoBasligi: "Test Podcast Bölümü", youtubeId: "abc12345678" }`                                                                        | Bölüm bilgisi sitenin beklediği adlarla geliyor                                     |
| OpenAPI `ClipFeed` şemasına uymalı     | `seedRealisticClips`: kaynaklı `Ddqm-BsAxNj` + kaynaksız `Ab_12cd-34E` (2 kişi)           | `/clips` | 2 klip, şemaya uyar                                                                                                                                | Kaynaklı ve kaynaksız iki biçim de sözleşmeye uyuyor                                |
| OpenAPI şeması bozuk yanıtı reddetmeli | Elle yazılmış bozuk nesne (geçersiz url, tarih, boş başlık, boş `kisiler`, fazladan alan) | —        | şema reddeder                                                                                                                                      | Doğrulayıcı her şeye "geçti" demiyor                                                |

### 2.8 Site şeması (`clips.test.ts` → `site şeması`)

Site her kaydı `klip-semasi.ts` ile kontrol eder; uymayan kayıt sitede **görünmez**.

| Test                             | Veri                                                                                                  | Beklenen                                                                          | Neden                                                                |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| her kayıt `KlipSemasi`'na uymalı | `seedRealisticClips` (2.7) → `/clips` yanıtı                                                          | hata listesi boş                                                                  | API'nin ürettiği her klip sitede görünecek                           |
| uymayan kaydı yakalamalı         | Elle: 1. kayıt geçerli; 2. kayıtta `reel: "bozuk kayit"` (boşluk), `kisiler: []`, `youtubeId: "kisa"` | başarısız; hatalar **yalnızca 2. kayıtta**: `reel`, `kisiler`, `kaynak.youtubeId` | Bozuk kayıt diğerlerini yakmıyor; kontrol fonksiyonu doğru çalışıyor |
| dış kap bozuksa yakalamalı       | `{ clips: [] }` (`klipler` değil)                                                                     | başarısız                                                                         | Kap adı yanlışsa site hiçbir klibi gösteremez                        |

### 2.9 Hata işleyici (`errors.test.ts`)

| Test               | Hazırlık                                                                             | İstek            | Beklenen                                                                   | Neden                                       |
| ------------------ | ------------------------------------------------------------------------------------ | ---------------- | -------------------------------------------------------------------------- | ------------------------------------------- |
| 500 ve genel mesaj | Ayrı test app'ine eklenen `/test-hata` route'u, mesajında SQL olan bir hata fırlatır | `/test-hata`     | 500, `{ message: "Sunucu hatası oluştu." }`, `ErrorResponse` şemasına uyar | Beklenmeyen hatalar da aynı biçimde dönüyor |
| iç bilgi sızmamalı | aynı                                                                                 | `/test-hata`     | Gövdede `SELECT`, `people`, `stack` **yok**                                | İstemciye SQL veya stack trace gitmiyor     |
| bilinmeyen adres   | —                                                                                    | `/olmayan-adres` | 404, `{ message: "İstenen adres bulunamadı." }`                            | Tanımsız adres de aynı hata biçiminde       |

`/test-hata` yalnızca bu testin app'inde vardır; gerçek API'de böyle bir adres yoktur.

### 2.10 Türkçe arama kuralları (`test-turkish-search.test.ts`)

| Test          | Girdi                                                   | Beklenen  | Neden                                                          |
| ------------- | ------------------------------------------------------- | --------- | -------------------------------------------------------------- |
| I / ı         | `normalizeTurkish("IŞIK")`                              | `"ışık"`  | JavaScript'in varsayılanı "I"yı "i" yapar; Türkçede "ı" olmalı |
| İ / i         | `normalizeTurkish("İLKER")`                             | `"ilker"` | "İ" → "i"                                                      |
| harf duyarsız | `startsWithAnyWord("IŞIK", "ışık")`                     | `true`    | Büyük/küçük harf fark etmez                                    |
| kelime başı   | `("harekete geçmek", "geç")`, `("risk almak", "al")`    | `true`    | Herhangi bir kelimenin başı eşleşir                            |
| kelime ortası | `("girişimcilik", "şim")`, `("harekete geçmek", "kip")` | `false`   | Kelime ortasından eşleşme yok (site de böyle)                  |

Bu kurallar endpoint testlerinde de dolaylı olarak denenir (2.2, 2.5).

### 2.11 Altyapı ve yardımcılar

| Test                                   | Beklenen                                                                                                                     | Neden                                                |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `postgres.test.ts`: bağlantı           | `SELECT 1` → `1`                                                                                                             | Testcontainers + Docker çalışıyor                    |
| `postgres.test.ts`: sürüm              | `version()` "PostgreSQL" içerir                                                                                              | Gerçek PostgreSQL'e bağlanılıyor                     |
| fabrikalar: unique alanlar çakışmamalı | İki `createPerson()` / `createClip()` farklı slug/reel üretir                                                                | Aynı testte birden çok kayıt eklenebiliyor           |
| fabrikalar: overrides                  | `createPerson({ slug: "nevzat-aydin", name: "Nevzat Aydın" })` bu değerleri kullanır, `editor` varsayılandan gelir           | Test yalnızca önemli alanı yazabiliyor               |
| fabrikalar: reel'den türeme            | `createClip({ reel: "Ddqm-BsAxNj" })` → url `https://www.instagram.com/reel/Ddqm-BsAxNj/`, kapak `/kapaklar/Ddqm-BsAxNj.jpg` | Gerçek veriyle aynı biçim                            |
| fabrikalar: youtubeId                  | Varsayılan `youtubeId` 11 karakter                                                                                           | Site şeması testleri sahte veriden dolayı kırılmasın |
| fabrikalar: linkClip                   | `quote` verilmezse veritabanında `null`                                                                                      | API bunu "alan yok"a çeviriyor (2.4)                 |

### 2.12 Veri aktarımı (`import.test.ts`)

`importData(db, rawPeople, rawClips)` önce **her şeyi doğrular**, sonra yazar. Testler elle yazılmış küçük JSON kullanır: `validPerson()` / `validClip()` geçerli bir kayıt üretir, bozuk kayıt testleri bunun **tek** alanını bozar.

| Test | Veri | Beklenen | Neden |
| --- | --- | --- | --- |
| bütün tablolara doğru aktarılmalı | Nevzat (fotoğraf, 1 link, klip notu: "girişimcilik" + alıntı) ↔ kaynaklı 1 klip | people 1, photos 1, social_links 1, episodes 1, clips 1, clip_people 1, import_logs 0; bağlantıda konu "girişimcilik", alıntı "Korkma, dene." | Her alan doğru tabloya gidiyor; konu kişinin notundan bağlantıya geçiyor |
| gerçek dosyalar hatasız aktarılmalı | Gerçek `people.json` + `ornek-api.json` | 12 kişi, 0 log | `npm run db:seed`'in yaptığı işin aynısı |
| iki kez çalıştırılınca sayı değişmemeli | Gerçek dosyalar, 2 kez | 2. çalıştırmadan sonra bütün tablo sayıları aynı | Seed tekrar çalıştırılabilir (idempotency); `scripts/test-idempotency.ts`'in otomatik karşılığı |
| klip notu yoksa konu "klip" | Nevzat'ın `clipNotes` boş, klipte adı geçiyor | Bağlantı konusu "klip", alıntı `null` | Kodun varsayılanı belgelenmiş olsun |
| bozuk kişi atlanmalı | 1. Nevzat (geçerli), 2. "Bozuk Kişi": slug `Bozuk Slug`, bio boş | Sadece Nevzat aktarılır; 2 log satırı (`slug`, `bio`), hepsinde `people.json`, kayıt no 2, kimlik "Bozuk Kişi" | Bozuk kayıt diğerlerini durdurmuyor; log'dan hangi kaydın hangi alanının bozuk olduğu bulunabiliyor |
| bozuk klip atlanmalı | 1. geçerli klip, 2. `url: "geçersiz-adres"` | Sadece 1. klip; 1 log: `ornek-api.json`, kayıt 2, `bozuk-reel`, alan `url` | Aynı kural klipler için |
| klipteki kişi aktarılmamışsa | Klipte "Nevzat Aydın" + "Olmayan Kişi" | Klip ve Nevzat'ın bağlantısı aktarılır; 1 log: alan `kisiler`, mesajda "Olmayan Kişi" | Sadece o bağlantı atlanıyor, klip kaybolmuyor |
| bozuk kişinin eski bağlantısı korunmalı | 1. import: Nevzat + Hamdi aynı klipte. 2. import: Nevzat geçerli, Hamdi'nin bio'su boş | Hamdi'nin "ekip" bağlantısı ve eski bio'su duruyor; toplam 2 bağlantı | "Atlamak" = o kişiye hiç dokunmamak. İki kişi şart: tek kişi bozuk olsa geçerli kişi kalmaz ve silme adımı hiç çalışmaz, test kuralı denemezdi |
| people.json dizi değilse | `{ kisiler: [] }` | Hata: "people.json bir dizi olmalıdır."; hiçbir tabloya yazılmamış | Yarım aktarım yok |
| ornek-api.json'da `klipler` yoksa | `{ clips: [] }` | Hata: "ornek-api.json dosyasının yapısı geçersiz."; hiçbir şey yazılmamış | Aynı kural |
| `validateImportData`: ayırma | 1 geçerli + 1 bozuk (`editor` boş) kişi, 1 geçerli + 1 bozuk (`baslik` boş) klip | 1 kişi, 1 klip, hatalar `["editor", "baslik"]`; `import_logs` boş | Doğrulama veritabanına dokunmuyor |
| `validateImportData`: birikmemeli | Önce bozuk veriyle, sonra geçerli veriyle çağrılır | 2. çağrıda hata listesi boş | Eskiden liste modül seviyesindeydi ve hatalar çağrılar arasında birikiyordu |
| `validateImportData`: tarih | `yayinTarihi: "2026-09-24T10:00:00+03:00"` | `2026-09-24T07:00:00.000Z` | Saat dilimli tarih doğru UTC'ye çevriliyor |

### 2.13 PDF rapor üretici (`test-report.test.ts`)

Girdi, Vitest JSON çıktısının küçültülmüş bir örneği: 2 dosya (`clips.test.ts` önce, `people.test.ts` sonra); People'da 1 geçen, 1 kalan ("olmayan slug için 404 dönmeli"), 1 atlanan test.

| Test | Girdi | Beklenen | Neden |
| --- | --- | --- | --- |
| `parseVitestJson`: geçerli çıktı | Örnek + fazladan alanlar (`numTotalTests`, `success`) | Kabul edilir, 2 dosya | Vitest'in yazdığı ama kullanmadığımız alanlar sorun çıkarmasın |
| `parseVitestJson`: bozuk girdi | `{ sonuclar: [] }` | Hata: "Vitest JSON çıktısı beklenen biçimde değil" | Yarım/boş rapor hocaya gitmesin |
| `toPdfText` | `"nev → Nevzat"`, `"ğüşıöç İ"` | `"nev -> Nevzat"`; Türkçe metin aynen kalır | Yazı tipinde olmayan ok PDF'te boş kutu (□) çıkıyordu |
| `cleanFailureMessage`: renk kodları | `"\u001b[31mexpected\u001b[39m 200"` | `"expected 200"` | Terminal renk kodları PDF'te çöp karakter olur |
| `cleanFailureMessage`: tam yol | `at /…/klip-dergi-api/tests/integration/people.test.ts:195:35` | `at tests/integration/people.test.ts:195:35` | Belgede bilgisayardaki kullanıcı adı görünmesin |
| `cleanFailureMessage`: kısaltma | 20 satırlık mesaj, sınır 3 | İlk 3 satır + `…` | Uzun stack trace raporu boğmasın |
| `groupResults`: kategori ve alt grup | Örnek | People kategorisi; alt gruplar `People API › GET /people` ve `People API › GET /people/:slug` | Testler dosyaya, sonra `describe` başlığına göre ayrılıyor |
| `groupResults`: sıra | Örnek (Clips önce yazılmış) | `People`, sonra `Clips` | Sıra dosyadan değil sabit listeden geliyor |
| `groupResults`: sayılar ve hata | Örnek | People: 1 / 3 geçti; kalan testte `error` var; atlanan testte `error` alanı **yok** | Özet doğru; hata yalnızca kalan testte |
| `groupResults`: çalışamayan dosya | Clips dosyasına `HookTimeoutError` mesajı, test yok | Clips kategorisinde `fileError` "HookTimeoutError" içerir | Yoksa rapor bu dosyayı "0 / 0" diye masum gösterirdi |
| `groupResults`: yeni dosya | Listede olmayan `yeni-ozellik.test.ts` | Raporda en sonda, adı dosya adı | Yeni test dosyası rapordan sessizce kaybolmasın |
| `renderPdf` | Örnek → geçici klasöre PDF | Dosya `%PDF` ile başlar ve `NotoSans` yazı tipini içerir | Geçerli PDF; yazı tipi gömülmeseydi Türkçe karakterler bozuk çıkardı |

---

## 3. Bilerek test etmediklerimiz

| Ne                               | Neden                                                                                                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Gerçek veritabanı hatasıyla 500  | Tabloyu bozmak (ör. adını değiştirmek) sonraki testleri bozma riski taşıyor. Bunun yerine ayrı bir test app'inde hata fırlatan route kullanıldı (2.9). Bu, hata işleyiciyi test eder ama "veritabanı çökünce hangi endpoint ne yapıyor" sorusunu test etmez. |
| Fastify, Drizzle, Zod'un kendisi | Bu kütüphaneler kendi testlerine sahip. Biz onları **nasıl kullandığımızı** test ediyoruz.                                                                                                                                                                   |

| Performans ve yük | Site tek seferde az veri istiyor (12 kişi). Şimdilik gerekli görülmedi. |
| Log içeriği | Log'lar geliştiriciye yönelik; biçimleri değişebilir. Sadece istemciye sızmadıkları test ediliyor (2.9). |

---

## 4. Bilinen eksikler (karar bekliyor)

Bunlar "bilerek" değil; henüz yapılmadı.

| Eksik                                                                                   | Etkisi                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/people`, `/topics`, `/clips` sorgularında `ORDER BY` yok                              | PostgreSQL sırayı garanti etmez. `/topics` sözleşmesi "sıra /people sırasıyla aynı" diyor ama `/people`'ın kendi sırası belirsiz. Testler şimdilik ya tek kişiyle çalışıyor ya da sonucu sıralayıp karşılaştırıyor. |
| `/topics` ve `/clips` parametre doğrulaması yapmıyor                                    | `/clips?abc=1` 200 dönüyor, `/people?abc=1` 400. Karar verilince 400 testleri eklenecek.                                                                                                                            |
| `suggestions`: "eşleşme yoksa boş liste" testi boş veritabanında çalışıyor              | Arama bozuk olsa da geçer. Veri eklenip eşleşmeyen bir arama yapılmalı.                                                                                                                                             |
