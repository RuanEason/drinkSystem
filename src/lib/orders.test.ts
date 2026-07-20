import { describe, expect, it } from "vitest";
import { nextOrderStatus, previousOrderStatus } from "./orders";

describe("order status flow", () => {
  it("waits for online payment before completing nonzero orders", () => {
    expect(nextOrderStatus("PENDING_CONFIRMATION", 1200)).toBe("PREPARING");
    expect(nextOrderStatus("PREPARING", 1200)).toBe("READY_PENDING_PAYMENT");
    expect(nextOrderStatus("READY_PENDING_PAYMENT", 1200)).toBeNull();
    expect(previousOrderStatus("COMPLETED", 1200)).toBe("READY_PENDING_PAYMENT");
  });

  it("skips payment state for free orders", () => {
    expect(nextOrderStatus("PREPARING", 0)).toBe("READY");
    expect(nextOrderStatus("READY", 0)).toBe("COMPLETED");
    expect(previousOrderStatus("COMPLETED", 0)).toBe("READY");
  });
});
