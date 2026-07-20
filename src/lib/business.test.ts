import { describe, expect, it } from "vitest";
import { getBusinessState, isWithinBusinessHours } from "./business";

const utcForShanghai = (value: string) => new Date(`${value}+08:00`);

describe("business hours", () => {
  it("opens inside a normal interval", () => { expect(isWithinBusinessHours([{ weekday: 1, enabled: true, startMinute: 540, endMinute: 1260 }], utcForShanghai("2026-07-13T10:00:00"))).toBe(true); });
  it("supports intervals across midnight", () => {
    const hours = [{ weekday: 1, enabled: true, startMinute: 1200, endMinute: 120 }];
    expect(isWithinBusinessHours(hours, utcForShanghai("2026-07-13T23:00:00"))).toBe(true);
    expect(isWithinBusinessHours(hours, utcForShanghai("2026-07-14T01:00:00"))).toBe(true);
  });
  it("manual close and no products override the schedule", () => {
    expect(getBusinessState({ initialized: true, manualClosed: false, hasProducts: false, hours: [] }).message).toBe("店铺尚未上架商品");
    expect(getBusinessState({ initialized: true, manualClosed: true, closedMessage: "临时休息", hasProducts: true, hours: [] }).message).toBe("临时休息");
  });
});
