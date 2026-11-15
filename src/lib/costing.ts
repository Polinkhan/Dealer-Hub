/**
 * Pure document arithmetic (no database), shared by services, forms and tests.
 * All money is integer paisa, all quantities integer milli-units.
 */
import { lineTotal } from "./money";

export interface PricedLine {
  qty: number;
  unitPrice: number;
}

export function lineTotals(lines: PricedLine[]): number[] {
  return lines.map((l) => lineTotal(l.qty, l.unitPrice));
}

export function subTotal(lines: PricedLine[]): number {
  return lineTotals(lines).reduce((s, v) => s + v, 0);
}

/** Split `amount` across weights proportionally, in whole paisa; the remainder goes to the last line. */
export function allocate(amount: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  const shares =
    totalWeight > 0
      ? weights.map((w) => Math.floor((amount * w) / totalWeight))
      : weights.map(() => Math.floor(amount / weights.length));
  const used = shares.reduce((s, v) => s + v, 0);
  shares[shares.length - 1] += amount - used;
  return shares;
}

/**
 * Landed cost per unit for each purchase line: the line's share of the
 * discount is taken off and its share of transport + labour added, both in
 * proportion to line value (by quantity when every line is free).
 */
export function landedUnitCosts(lines: PricedLine[], discount: number, extraCost: number): number[] {
  const totals = lineTotals(lines);
  const weights = totals.some((v) => v > 0) ? totals : lines.map((l) => l.qty);
  const discountShares = allocate(discount, weights);
  const extraShares = allocate(extraCost, weights);
  return lines.map((l, i) => {
    const effective = totals[i] - discountShares[i] + extraShares[i];
    return l.qty > 0 ? Math.round((effective * 1000) / l.qty) : 0;
  });
}

/** Weighted average after receiving `inQty` at `inCost`. Negative/zero stock resets to the incoming cost. */
export function nextAverage(onHand: number, avg: number, inQty: number, inCost: number): number {
  if (onHand <= 0) return inCost;
  return Math.round((onHand * avg + inQty * inCost) / (onHand + inQty));
}

/** Memo payment state from total and cleared payments received against it. */
export function memoStatus(total: number, received: number): "PAID" | "PARTIAL" | "DUE" {
  if (received >= total) return "PAID";
  return received > 0 ? "PARTIAL" : "DUE";
}
