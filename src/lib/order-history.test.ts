import { describe, expect, it } from "vitest";
import { addOrderToHistory, parseOrderHistoryV2 } from "./order-history";

describe("order history", () => {
  it("falls back for damaged data", () => expect(parseOrderHistoryV2("{" ).orderIds).toEqual([]));
  it("deduplicates and prepends orders", () => {
    const next = addOrderToHistory(JSON.stringify({ version: 2, orderIds: [2, 1, 2] }), 1);
    expect(next.orderIds).toEqual([1, 2]);
  });
});
