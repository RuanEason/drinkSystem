import { describe, expect, it } from "vitest";
import { makeCartLineKey, mergeCartLine, parseCartState, validateOptionSelection } from "./cart";
import type { CartLine, OptionGroupDTO } from "./types";

const line: CartLine = { key: "p:a", productId: "p", productName: "茶", imageUrl: null, basePriceFen: 1000, unitPriceFen: 1100, options: [], quantity: 1 };

describe("cart", () => {
  it("creates a stable key and merges equal variants", () => { expect(makeCartLineKey("p", ["b", "a"])).toBe("p:a,b"); expect(mergeCartLine([line], { ...line, quantity: 2 })[0].quantity).toBe(3); });
  it("falls back for broken storage and removes unavailable products", () => {
    expect(parseCartState("broken").lines).toEqual([]);
    expect(parseCartState(JSON.stringify({ version: 1, lines: [line], updatedAt: "x" }), new Set(["other"])).lines).toEqual([]);
  });
  it("validates single and multi option limits", () => {
    const group: OptionGroupDTO = { id: "g", name: "甜度", required: true, selectionType: "SINGLE", minSelect: 1, maxSelect: 1, sortOrder: 0, items: [{ id: "i", name: "半糖", priceDeltaFen: 0, isDefault: false, enabled: true, sortOrder: 0 }] };
    expect(validateOptionSelection([group], {})).toContain("甜度");
    expect(validateOptionSelection([group], { g: ["i"] })).toBeNull();
  });
});
