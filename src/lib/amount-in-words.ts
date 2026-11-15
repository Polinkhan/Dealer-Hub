/**
 * Amount in words for memos and receipts, using the South Asian
 * numbering system (hundred, thousand, lakh, crore).
 *
 *   amountInWords(12500050, "en") → "Taka One Lakh Twenty Five Thousand and Fifty Paisa Only"
 *   amountInWords(12500000, "bn") → "এক লক্ষ পঁচিশ হাজার টাকা মাত্র"
 */
import type { Locale } from "./money";

const EN_ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen",
];
const EN_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

// Bangla number words below 100 are irregular, so they are listed in full.
const BN_0_99 = [
  "শূন্য", "এক", "দুই", "তিন", "চার", "পাঁচ", "ছয়", "সাত", "আট", "নয়",
  "দশ", "এগারো", "বারো", "তেরো", "চৌদ্দ", "পনেরো", "ষোলো", "সতেরো", "আঠারো", "উনিশ",
  "বিশ", "একুশ", "বাইশ", "তেইশ", "চব্বিশ", "পঁচিশ", "ছাব্বিশ", "সাতাশ", "আটাশ", "ঊনত্রিশ",
  "ত্রিশ", "একত্রিশ", "বত্রিশ", "তেত্রিশ", "চৌত্রিশ", "পঁয়ত্রিশ", "ছত্রিশ", "সাঁইত্রিশ", "আটত্রিশ", "ঊনচল্লিশ",
  "চল্লিশ", "একচল্লিশ", "বিয়াল্লিশ", "তেতাল্লিশ", "চুয়াল্লিশ", "পঁয়তাল্লিশ", "ছেচল্লিশ", "সাতচল্লিশ", "আটচল্লিশ", "ঊনপঞ্চাশ",
  "পঞ্চাশ", "একান্ন", "বায়ান্ন", "তিপ্পান্ন", "চুয়ান্ন", "পঞ্চান্ন", "ছাপ্পান্ন", "সাতান্ন", "আটান্ন", "ঊনষাট",
  "ষাট", "একষট্টি", "বাষট্টি", "তেষট্টি", "চৌষট্টি", "পঁয়ষট্টি", "ছেষট্টি", "সাতষট্টি", "আটষট্টি", "ঊনসত্তর",
  "সত্তর", "একাত্তর", "বাহাত্তর", "তিয়াত্তর", "চুয়াত্তর", "পঁচাত্তর", "ছিয়াত্তর", "সাতাত্তর", "আটাত্তর", "ঊনআশি",
  "আশি", "একাশি", "বিরাশি", "তিরাশি", "চুরাশি", "পঁচাশি", "ছিয়াশি", "সাতাশি", "অষ্টাশি", "ঊননব্বই",
  "নব্বই", "একানব্বই", "বিরানব্বই", "তিরানব্বই", "চুরানব্বই", "পঁচানব্বই", "ছিয়ানব্বই", "সাতানব্বই", "আটানব্বই", "নিরানব্বই",
];

interface Scale {
  value: number;
  en: string;
  bn: string;
}

const SCALES: Scale[] = [
  { value: 10_000_000, en: "Crore", bn: "কোটি" },
  { value: 100_000, en: "Lakh", bn: "লক্ষ" },
  { value: 1_000, en: "Thousand", bn: "হাজার" },
  { value: 100, en: "Hundred", bn: "শত" },
];

function below100(n: number, locale: Locale): string {
  if (locale === "bn") return BN_0_99[n];
  if (n < 20) return EN_ONES[n];
  const tens = EN_TENS[Math.floor(n / 10)];
  const ones = EN_ONES[n % 10];
  return ones ? `${tens} ${ones}` : tens;
}

/** Whole number → words. 0 → "" (callers decide how to say zero). */
export function integerToWords(n: number, locale: Locale): string {
  if (n === 0) return "";
  const parts: string[] = [];
  let rest = n;
  for (const scale of SCALES) {
    if (rest >= scale.value) {
      const count = Math.floor(rest / scale.value);
      rest %= scale.value;
      // Crore can exceed 99 (e.g. 150 crore), so recurse for its count.
      const countWords = scale.value === 10_000_000 ? integerToWords(count, locale) : below100(count, locale);
      parts.push(`${countWords} ${locale === "bn" ? scale.bn : scale.en}`);
    }
  }
  if (rest > 0) parts.push(below100(rest, locale));
  return parts.join(" ");
}

export function amountInWords(paisa: number, locale: Locale = "en"): string {
  const abs = Math.abs(Math.round(paisa));
  const taka = Math.floor(abs / 100);
  const poisha = abs % 100;

  if (locale === "bn") {
    const takaWords = taka > 0 ? integerToWords(taka, "bn") : BN_0_99[0];
    const poishaWords = poisha > 0 ? ` ${integerToWords(poisha, "bn")} পয়সা` : "";
    return `${takaWords} টাকা${poishaWords} মাত্র`;
  }

  const takaWords = taka > 0 ? integerToWords(taka, "en") : "Zero";
  const poishaWords = poisha > 0 ? ` and ${integerToWords(poisha, "en")} Paisa` : "";
  return `Taka ${takaWords}${poishaWords} Only`;
}
