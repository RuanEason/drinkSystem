import type { LocalOrderHistoryV1, LocalOrderHistoryV2 } from "@/lib/types";

export const historyV1Key = "order-system:history:v1";
export const historyV2Key = "order-system:history:v2";

export function parseOrderHistoryV2(raw: string | null): LocalOrderHistoryV2 {
  try {
    const parsed = raw ? JSON.parse(raw) as Partial<LocalOrderHistoryV2> : null;
    if (parsed?.version !== 2 || !Array.isArray(parsed.orderIds)) throw new Error("invalid history");
    return { version: 2, orderIds: [...new Set(parsed.orderIds.filter((id) => Number.isInteger(id) && id > 0))].slice(0, 50) };
  } catch {
    return { version: 2, orderIds: [] };
  }
}

export function parseLegacyOrderHistory(raw: string | null): LocalOrderHistoryV1 {
  try {
    const parsed = raw ? JSON.parse(raw) as Partial<LocalOrderHistoryV1> : null;
    if (parsed?.version !== 1 || !Array.isArray(parsed.orders)) throw new Error("invalid legacy history");
    return { version: 1, orders: parsed.orders.filter((order) => order && typeof order.id === "string" && Array.isArray(order.lines)) };
  } catch {
    return { version: 1, orders: [] };
  }
}

export function addOrderToHistory(raw: string | null, id: number) {
  const history = parseOrderHistoryV2(raw);
  return { version: 2 as const, orderIds: [id, ...history.orderIds.filter((value) => value !== id)].slice(0, 50) };
}
