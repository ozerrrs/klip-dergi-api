// /clips sıralaması. Veritabanından bağımsız saf fonksiyonlar: aynı girdi → hep aynı çıktı.
// Böylece algoritma, veritabanı açmadan küçük örneklerle test edilebiliyor.

// 1. AŞAMA: izlenmeye göre sırala.
// Generic (<T>): sıralanacak nesnenin başka alanları da olabilir (başlık, kişiler...),
// fonksiyon onlara dokunmadan aynen geri verir.
export function sortClipsByViews<
  T extends { views: number; publishedAt: Date; reel: string },
>(clips: readonly T[]): T[] {
  // [...clips]: sort() diziyi yerinde değiştirir; çağıranın dizisi bozulmasın diye kopya
  return [...clips].sort(
    (a, b) =>
      // İzlenmesi yüksek olan önce
      b.views - a.views ||
      // Eşitse yeni yayınlanan önce
      b.publishedAt.getTime() - a.publishedAt.getTime() ||
      // O da eşitse reel koduna göre: sıra her istekte aynı kalsın (deterministik)
      compareCodes(a.reel, b.reel),
  );
}

// localeCompare yerine düz karşılaştırma: localeCompare bilgisayarın dil ayarına göre
// (büyük/küçük harf, "_" ve "-") farklı sıra verebilir. Bu ise her ortamda aynı sonucu verir.
function compareCodes(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// 2. AŞAMA: sayfa çeşitlendirme.
// Girdi 1. aşamadan gelen sırada olmalı (önce gelen = daha öncelikli).
// Her adımda: önceki kliple aynı sayfadan OLMAYAN ilk (= en çok izlenen) klibi seç.
// Böyle klip kalmadıysa sıradakini (kalan en çok izleneni) seç.
export function diversifyClips<T extends { page: string | null }>(
  clips: readonly T[],
): T[] {
  const remaining = [...clips];
  const result: T[] = [];
  let previousPage: string | null = null;

  while (remaining.length > 0) {
    // Sayfası null olan klip "bilinmeyen sayfa": hiçbir klibi engellemez ve engellenmez.
    // İki null'ı aynı sayfa saysaydık, sayfasız klipler gereksiz yere geriye itilirdi.
    let index = remaining.findIndex(
      (clip) =>
        previousPage === null || clip.page === null || clip.page !== previousPage,
    );

    // Hepsi önceki kliple aynı sayfadan: art arda gelmesi kaçınılmaz
    if (index === -1) index = 0;

    const [next] = remaining.splice(index, 1);
    result.push(next);
    previousPage = next.page;
  }

  return result;
}

// İki aşama birlikte: /clips servisi bunu kullanır
export function rankClips<
  T extends {
    views: number;
    publishedAt: Date;
    reel: string;
    page: string | null;
  },
>(clips: readonly T[]): T[] {
  return diversifyClips(sortClipsByViews(clips));
}
