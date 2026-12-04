## Sorular API sözleşmesi

### 1. Boş parametre: `?topic=` ve `?search=`

Site bugün boş değeri "filtre yok" sayıyor ve herkesi gösteriyor.

- **A)** 200, herkes (sitenin bugünkü davranışı, şu anki sözleşme)
- **B)** 400, "boş değer gönderme, parametreyi hiç gönderme"

### 2. Var olmayan konu: `?topic=olmayan`

- **A)** 200 ve `[]` (şu anki sözleşme: istek doğru, sadece sonuç boş)
- **B)** 400, "böyle bir konu yok" (API konu listesini bildiği için kontrol edebilir)
- **C)** 404

### 3. Çok uzun arama: `?search=` ve 500 karakter

Şu an uzunluk sınırı yok.

- **A)** Sınır olmasın, 200
- **B)** Sınır olsun (ör. en fazla 100 karakter), aşılırsa 400

### 4. Tanınmayan parametre: `/people?foo=bar`, `/topics?x=1`, `/clips?page=2`

Sözleşmede tanımlı olmayan bir parametre gönderilirse ne olsun? Şu an sözleşme bu konuda bir şey söylemiyor.

- **A)** 400 dönülsün. Cevap şu biçimde olur:

  ```json
  { "error": { "code": "BAD_REQUEST", "message": "Tanınmayan parametre: foo" } }
  ```

  `code` alanı `BAD_REQUEST`, `NOT_FOUND` ya da `INTERNAL_ERROR` olur; 404 ve 500 de aynı biçimde döner.

- **B)** Yok sayılsın, 200 (çoğu API böyle yapar)

## Sitenin yaptığı ama sözleşmede yazmayan şeyler

### 5. Klibi olmayan kişi gizlenmeli mi?

`klip-dergi/src/lib/people.ts`:

```ts
// Hiç klibi kalmayan kişi gösterilmez (sayfalar en az bir klip bekliyor)
return hepsi.filter((kisi) => {
  if (kisi.clips.length === 0)
    console.warn(`[klip-api] ${kisi.name}: hiç klip yok, sitede gösterilmedi`);
  return kisi.clips.length > 0;
});
```

Site, hiç klibi olmayan kişiyi listeden çıkarıyor. Sözleşmede `GET /people` "bütün kişiler" diyor. Bugün böyle bir kişi yok, ama veritabanına klibi henüz olmayan yeni bir kişi eklenince olabilir.

- **A)** API de gizlesin: `/people` sadece en az bir klibi olan kişileri döner, `/people/{slug}` böyle bir kişi için 404 döner
- **B)** API herkesi dönsün, gizleme kararını site versin (bugünkü gibi)

### 6. Notu olmayan klibin konusu ne olacak?

`klip-dergi/src/lib/people.ts`, `klibeCevir`:

```ts
topic: not?.topic ?? "klip", // notu olmayan yeni klipte konu henüz yok
```

Konu (`topic`) editörün `people.json`'daki klip notundan geliyor. API'de yeni bir klip olup editör henüz not yazmamışsa site o klibe konu olarak `"klip"` yazıyor. Sözleşmede `Clip.topic` zorunlu. Bugün böyle bir klip yok.

- **A)** API de `"klip"` yazsın (sitenin bugünkü davranışı). Ama o zaman `/topics` listesinde de "klip" diye bir konu görünür.
- **B)** Notu (konusu) olmayan klip API'de hiç gösterilmesin
- **C)** `topic` isteğe bağlı olsun (`topic?`): site konusu olmayan klibi kendisi ele alsın. Bu, `types.ts`'deki `Clip` tipini değiştirir.

### 7. Kişiler hangi sırayla dönsün?

`klip-dergi/src/app/page.tsx`:

```ts
const vitrin = kisiler.slice(0, 5); // Vitrin: ilk 5 kişi (0, 1, 2, 3, 4)
```

Ana sayfadaki vitrin, listedeki **ilk 5 kişiyi** gösteriyor. Bugün sıra `people.json`'daki sıra. Sözleşmede `GET /people` için bir sıra yazmıyor; API kişileri başka bir sırayla dönerse vitrin değişir. Kişilerin klipleri de bugün `people.json`'daki klip notlarının sırasıyla gösteriliyor.

- **A)** `people.json`'daki sıra korunsun (veritabanında bir sıra alanı tutulur, editör sırayı belirler)
- **B)** İsme göre (A → Z)
- **C)** `updatedAt`'e göre (en son güncellenen önce)

> **Şimdilik:** Tablolarda sıra sütunu yok. Sorgular `orderBy(name)` ile isme göre sıralanacak; böylece sıra her seferinde aynı olur ama `people.json`'daki gibi olmaz (vitrin ve konu düğmelerinin sırası değişir).
> **Cevap A olursa:** `people` ve `clip_people` tablolarına `position` sütunu eklenir (yeni migration), seed yeniden çalıştırılır ve sorgular `orderBy(position)` olur.

### 8. Görseller nerede duracak?

API görsel dosyası değil, görselin **adresini** döndürüyor:

```json
"photo": { "src": "/fotograflar/hamdi-ulukaya.jpg" },
"clips": [{ "cover": "/kapaklar/Ddqm-BsAxNj.jpg" }]
```

Bu dosyalar sitenin `public/` klasöründe (`public/fotograflar/`: 5 fotoğraf, `public/kapaklar/`: 21 kapak). API'ye yeni bir kişi ya da klip eklenince onun görseli sitede olmayacak ve kırık görünecek.

- **A)** Görseller sitede kalsın; yeni görseli site tarafı `public/`'e ekler (API sadece adresi döner)
- **B)** API görselleri sunsun (ör. `http://localhost:3001/kapaklar/...`); adresler tam adres olur
- **C)** Görseller ayrı bir depolama servisinde dursun (ör. bulut depolama); API oradaki tam adresi döner

## Oturtamadığım yerler

### 9. `paths` içindeki `/clips` ucunu tam oturtamadım

### 10. `publishedAt ne olmalı date mi string mi su an string(Date)

### 11. Pagination olucak mı people/ da(olucak)

### 12. suggestion da sadece topicsin ilki mi dönmesi lazım hepsimi (hepsi verilmelşi)

### peopllar izlenme sayısına göre sıralanıcak, random ,popüler olması aynı kanallar yan yana gelmesi

### wiki api ile fıtoğrafları alıyoruz bazı kişilerin fotoğrafları yok bunu bulabileceğimiz bir yer lisansı önemli (next.business.com.tr olucak)

### rss haber siteleri https://klip-dergi-git-hafta6-symkllcis-projects.vercel.app (haber çekip filitireleme)

### seo geo haber siteleri görünürlüğünü arttırmak için neler yapıyorlar

# 2. hafta sorularım

Herhangi bir yanlış yokken 79 kişi vardı. Ancak Nevzat ın slug ını sildikten sonra sildikten sonra tabii atlanan tipler de olduğu için 77 kişi kaldı. Şimdi bu durumun böyle gerçekleşmesi idempotency testi için normal mi, yanlış mı? Yoksa doğru veri kalıp 79 mu olmalı yine? (Ben 79 şeklinde yaptım )

"kaynak": { "videoBasligi": "How to Build the Future", "youtubeId": "tnBQmEqBCY0" } }ekledim silinmesi gerekirse silerim

### Podcast tablosundaki `host` ve `platforms` silinsin mi?

`podcasts` tablosu `types.ts`'deki `Podcast` tipinden geldi: `slug, name, host, url, platforms[]`. Ama:

- Hiçbir veri kaynağında (`kanallar.json`, `people.json`, klip beslemesi) `host` ve `platforms` bilgisi yok. `kanallar.json` sadece kanal adı ve adresi veriyor.
- Frontend `Podcast` tipini hiçbir yerde kullanmıyor; sadece klibin `source.channel` ve `source.channelUrl` alanlarını gösteriyor.

> **Şimdilik:** `host` nullable yapıldı (hep `null`), `platforms` boş liste `[]` kalıyor.

- **A)** İkisi de silinsin (veride olmayan alan tabloda da olmasın; gerekirse ileride migration ile eklenir)
- **B)** Kalsın, ileride podcast sayfası olursa doldurulur

### Podcast `slug` veride yok, addan üretiliyor; doğru mu?

`kanallar.json`'da slug alanı yok, sadece `ad` ve `adres` var. Seed, slug'ı kanal adından üretiyor (`src/lib/slug.ts`):

```text
"Kolay Değil"                 → kolay-degil
"Fatih Güner'le Açık Oturum"  → fatih-guner-le-acik-oturum
```

Slug şu an tabloda tekil anahtar: aynı kanalın birden çok videosu tek podcast kaydında birleşiyor. Frontend podcast slug'ını hiçbir yerde kullanmıyor (`Source.podcastSlug` hiç doldurulmuyor).

Risk: kanal adı değişirse (ör. "Kolay Değil" → "Kolay Değil Podcast") slug da değişir ve aynı kanal için ikinci bir podcast kaydı oluşur.

> **Şimdilik:** Slug addan üretiliyor ve zorunlu (NOT NULL, tekil).

- **A)** Addan üretilmeye devam etsin (okunaklı adres, ör. `/podcasts/kolay-degil`)
- **B)** Slug silinsin, tekil anahtar kanal adresi (`url`) olsun (ad değişse de aynı kanal tek kayıt kalır)
- **C)** Slug, YouTube kullanıcı adından üretilsin (`@ycombinator` → `ycombinator`; ad değişse de sabit kalır)

### Beslemedeki `olusturuldu` ve `hesaplar` kullanılsın mı?

Senkron sadece `klipler`'i okuyor; bu iki alan sessizce atılıyor.

- **A)** Kullanılsın: `hesaplar` toplamı (531) gelen klip sayısıyla tutmazsa senkron dursun
- **B)** Görmezden gelinsin (şu anki durum)

### Beslemede iki reel aynı URL ile gelirse ne olsun?

`clips.url` tekil. Böyle bir durumda bütün senkron geri alınıyor (eski veri korunur) ve metrikler sorun düzelene kadar güncellenmiyor. URL reel kodunu içerdiği için pratikte beklenmiyor; örnek beslemede tekrar eden URL yok.

- **A)** Sadece o reel atlansın, diğerleri yazılsın (kayıt başına savepoint)
- **B)** Böyle kalsın (şu anki durum)

### `/clips` sıralaması nasıl yapıldı?

İki aşamada (`src/lib/clip-sorting.ts`):

1. **İzlenmeye göre:** büyükten küçüğe. Eşitse yeni yayınlanan önce. Metriği olmayan klibin izlenmesi 0 sayılıyor.
2. **Sayfa çeşitlendirme:** Her adımda, önceki kliple aynı sayfadan olmayan en çok izlenen klip seçiliyor. Böyle klip kalmadıysa kalan en çok izlenen klip geliyor.

Örnek:

| Sıra | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| Klip | A1 lider 15.000 | B1 viral 11.000 | A2 lider 14.000 | C1 girişim 10.000 | A3 lider 12.000 | B2 viral 9.000 | A4 lider 9.000 |

Sadece kişisi atanmış klipler dönüyor; yanıtın biçimi (Türkçe alanlar) değişmedi, sayfa ve izlenme yanıta eklenmedi.

> **Şu anki veride çeşitlendirme görünmüyor:** Kişisi atanmış 21 klibin hepsi `viralgirisimci` sayfasından. Araya girecek farklı bir sayfa olmadığı için sıra saf izlenme sırası oluyor. Diğer sayfalardaki reellere kişi bağlandıkça çeşitlendirme görünecek.
