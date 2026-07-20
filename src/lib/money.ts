export type PromotionLike = {
  id: string;
  thresholdFen: number;
  discountFen: number;
  enabled: boolean;
};

export function formatMoney(fen: number) {
  const value = Math.max(0, Math.round(fen)) / 100;
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, "");
}

export function pickBestPromotion(subtotalFen: number, promotions: PromotionLike[]) {
  return promotions
    .filter((item) => item.enabled && subtotalFen >= item.thresholdFen)
    .sort((a, b) => b.discountFen - a.discountFen || b.thresholdFen - a.thresholdFen)[0] ?? null;
}

export function calculatePrice(subtotalFen: number, promotions: PromotionLike[], minOrderFen: number) {
  const promotion = pickBestPromotion(subtotalFen, promotions);
  const discountFen = promotion?.discountFen ?? 0;
  const totalFen = Math.max(0, subtotalFen - discountFen);
  return {
    subtotalFen,
    discountFen,
    totalFen,
    promotion,
    remainingFen: Math.max(0, minOrderFen - totalFen),
    reachedMinimum: totalFen >= minOrderFen,
  };
}
