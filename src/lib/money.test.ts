import { describe, expect, it } from "vitest";
import { calculatePrice, formatMoney, pickBestPromotion } from "./money";

const promotions = [
  { id: "a", thresholdFen: 2000, discountFen: 200, enabled: true },
  { id: "b", thresholdFen: 3000, discountFen: 500, enabled: true },
  { id: "c", thresholdFen: 4000, discountFen: 500, enabled: true },
];

describe("money", () => {
  it("formats integer and decimal yuan", () => { expect(formatMoney(1200)).toBe("12"); expect(formatMoney(1690)).toBe("16.9"); expect(formatMoney(1699)).toBe("16.99"); });
  it("chooses the largest discount and then the highest threshold", () => { expect(pickBestPromotion(4500, promotions)?.id).toBe("c"); });
  it("calculates discount and minimum order by discounted goods total", () => { expect(calculatePrice(3000, promotions, 2800)).toMatchObject({ discountFen: 500, totalFen: 2500, remainingFen: 300, reachedMinimum: false }); });
  it("never returns a negative total", () => { expect(calculatePrice(100, [{ id: "x", thresholdFen: 1, discountFen: 500, enabled: true }], 0).totalFen).toBe(0); });
});
