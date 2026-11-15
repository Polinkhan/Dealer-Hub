import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import bn from "../messages/bn.json";
import { amountInWords } from "@/lib/amount-in-words";
import { addDays, dateRangeWhere, fromDateInput, presetRange, toDateInput } from "@/lib/dates";
import { formatMoney, lineTotal, parseMoneyInput } from "@/lib/money";
import { formatQty, parseQtyInput } from "@/lib/qty";

describe("money", () => {
  it("formats with lakh grouping", () => {
    expect(formatMoney(12_500_050, "en")).toBe("৳ 1,25,000.50");
    expect(formatMoney(-50_000, "en")).toBe("-৳ 500.00");
    expect(formatMoney(12_500_000, "bn")).toBe("৳ ১,২৫,০০০.০০");
  });

  it("parses typed amounts into paisa", () => {
    expect(parseMoneyInput("1,25,000.5")).toBe(12_500_050);
    expect(parseMoneyInput("১২৫০")).toBe(125_000);
    expect(parseMoneyInput("12.345")).toBeNull();
    expect(parseMoneyInput("abc")).toBeNull();
    expect(parseMoneyInput("")).toBeNull();
  });

  it("computes line totals from milli-units", () => {
    expect(lineTotal(100_000, 52_000)).toBe(5_200_000); // 100 bags × ৳520
    expect(lineTotal(2_500, 1_999)).toBe(4_998); // 2.5 kg × ৳19.99 = ৳49.975 → 4998 paisa
  });
});

describe("qty", () => {
  it("parses and formats", () => {
    expect(parseQtyInput("2.5")).toBe(2_500);
    expect(parseQtyInput("2.5", false)).toBeNull();
    expect(parseQtyInput("10", false)).toBe(10_000);
    expect(formatQty(2_500)).toBe("2.5");
    expect(formatQty(100_000, "bn")).toBe("১০০");
  });
});

describe("amount in words", () => {
  it("English, South Asian system", () => {
    expect(amountInWords(12_500_050, "en")).toBe("Taka One Lakh Twenty Five Thousand and Fifty Paisa Only");
    expect(amountInWords(0, "en")).toBe("Taka Zero Only");
    expect(amountInWords(2_345_678_900, "en")).toBe(
      "Taka Two Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred Eighty Nine Only",
    );
  });

  it("Bangla", () => {
    expect(amountInWords(12_500_000, "bn")).toBe("এক লক্ষ পঁচিশ হাজার টাকা মাত্র");
    expect(amountInWords(52_050, "bn")).toBe("পাঁচ শত বিশ টাকা পঞ্চাশ পয়সা মাত্র");
  });
});

describe("dates", () => {
  it("round-trips business dates in Dhaka time", () => {
    const d = fromDateInput("2026-11-15");
    expect(d.toISOString()).toBe("2026-11-14T18:00:00.000Z");
    expect(toDateInput(d)).toBe("2026-11-15");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("builds inclusive ranges", () => {
    const r = dateRangeWhere("2026-11-01", "2026-11-30");
    expect(toDateInput(r.gte)).toBe("2026-11-01");
    expect(toDateInput(r.lt)).toBe("2026-12-01");
  });

  it("presets", () => {
    expect(presetRange("thisFiscalYear", "2026-11-15")).toEqual({ from: "2026-07-01", to: "2026-11-15" });
    expect(presetRange("thisFiscalYear", "2027-03-02")).toEqual({ from: "2026-07-01", to: "2027-03-02" });
    expect(presetRange("lastMonth", "2026-01-10")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    // 15 Nov 2026 is a Sunday; the week starts on Saturday 14 Nov.
    expect(presetRange("thisWeek", "2026-11-15")).toEqual({ from: "2026-11-14", to: "2026-11-15" });
  });
});

describe("translations", () => {
  function keys(obj: object, prefix = ""): string[] {
    return Object.entries(obj).flatMap(([k, v]) =>
      v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
    );
  }

  it("en and bn have the same keys", () => {
    const enKeys = new Set(keys(en));
    const bnKeys = new Set(keys(bn));
    expect([...enKeys].filter((k) => !bnKeys.has(k)), "missing in bn.json").toEqual([]);
    expect([...bnKeys].filter((k) => !enKeys.has(k)), "missing in en.json").toEqual([]);
  });
});
