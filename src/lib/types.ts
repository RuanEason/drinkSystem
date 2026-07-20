export type OptionItemDTO = { id: string; name: string; priceDeltaFen: number; isDefault: boolean; enabled: boolean; sortOrder: number };
export type OptionGroupDTO = {
  id: string; name: string; required: boolean; selectionType: "SINGLE" | "MULTIPLE";
  minSelect: number; maxSelect: number; sortOrder: number; items: OptionItemDTO[];
};
export type ProductDTO = {
  id: string; categoryId: string; categoryIds: string[]; name: string; description: string; basePriceFen: number;
  imageUrl: string | null; sortOrder: number; enabled: boolean; optionGroups: OptionGroupDTO[];
};
export type CategoryDTO = { id: string; name: string; sortOrder: number; enabled: boolean; products: ProductDTO[] };
export type StorefrontDTO = {
  shop: { id: number; name: string; intro: string; avatarUrl: string | null; bannerUrl: string | null; themeColor: string; minOrderFen: number; manualClosed: boolean; closedMessage: string };
  hours: Array<{ id: string; weekday: number; enabled: boolean; startMinute: number; endMinute: number }>;
  categories: CategoryDTO[];
  promotions: Array<{ id: string; thresholdFen: number; discountFen: number; enabled: boolean; sortOrder: number }>;
};
export type CartOptionSnapshot = { groupId: string; groupName: string; itemId: string; itemName: string; priceDeltaFen: number };
export type CartLine = {
  key: string; productId: string; productName: string; imageUrl: string | null; basePriceFen: number;
  unitPriceFen: number; options: CartOptionSnapshot[]; quantity: number;
};
export type CartStateV1 = { version: 1; lines: CartLine[]; updatedAt: string };
export type LocalOrderHistoryV1 = {
  version: 1;
  orders: Array<{ id: string; createdAt: string; totalFen: number; lines: CartLine[] }>;
};
export type LocalOrderHistoryV2 = { version: 2; orderIds: number[] };

export type OrderStatusValue = "PENDING_CONFIRMATION" | "PREPARING" | "READY_PENDING_PAYMENT" | "READY" | "COMPLETED";
export type OrderItemDTO = {
  id: string; productId: string; productName: string; imageUrl: string | null; optionsText: string;
  basePriceFen: number; unitPriceFen: number; quantity: number; lineTotalFen: number;
};
export type OrderDTO = {
  id: number; status: OrderStatusValue; subtotalFen: number; discountFen: number; totalFen: number;
  promotionThresholdFen: number | null; promotionDiscountFen: number | null;
  createdAt: string; confirmedAt: string | null; readyAt: string | null; paidAt: string | null; completedAt: string | null;
  items: OrderItemDTO[];
};
