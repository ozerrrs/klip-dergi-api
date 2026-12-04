// Türkçe harflerin Latin karşılığı. NFD ayrıştırması ı ve ğ gibi harfleri tek başına
// doğru çeviremediği için (ı'nın ayrılabilir bir işareti yok) elle eşliyoruz.
const TURKISH_MAP: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  ö: "o",
  ş: "s",
  ü: "u",
};

// Adı adreste kullanılabilir bir koda çevirir: "Kolay Değil" → "kolay-degil".
// people.slug ile aynı kalıbı üretir: sadece a-z, 0-9 ve tire.
export function slugify(text: string): string {
  return (
    text
      // tr-TR: "İ" → "i" olsun ("i̇" gibi noktalı ek karakter oluşmasın)
      .toLocaleLowerCase("tr-TR")
      .replace(/[çğıöşü]/g, (char) => TURKISH_MAP[char])
      // Diğer dillerin aksanlı harfleri (é, á…) için: harfi ve işaretini ayırıp işareti at
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
  );
}
