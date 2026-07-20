export type BusinessHourLike = {
  weekday: number;
  enabled: boolean;
  startMinute: number;
  endMinute: number;
};

const weekdayMap: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

export function getShanghaiClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    weekday: weekdayMap[values.weekday] ?? 0,
    minute: Number(values.hour) * 60 + Number(values.minute),
  };
}

export function isWithinBusinessHours(hours: BusinessHourLike[], now = new Date()) {
  const clock = getShanghaiClock(now);
  const today = hours.find((item) => item.weekday === clock.weekday && item.enabled);
  const previousDay = hours.find(
    (item) => item.weekday === (clock.weekday + 6) % 7 && item.enabled,
  );
  if (today) {
    if (today.startMinute === today.endMinute) return true;
    if (today.startMinute < today.endMinute) {
      if (clock.minute >= today.startMinute && clock.minute < today.endMinute) return true;
    } else if (clock.minute >= today.startMinute) return true;
  }
  return Boolean(
    previousDay && previousDay.startMinute > previousDay.endMinute && clock.minute < previousDay.endMinute,
  );
}

export function getBusinessState(input: {
  initialized: boolean;
  manualClosed: boolean;
  closedMessage?: string;
  hasProducts: boolean;
  hours: BusinessHourLike[];
  now?: Date;
}) {
  if (!input.initialized) return { open: false, message: "店铺未开始营业" };
  if (!input.hasProducts) return { open: false, message: "店铺尚未上架商品" };
  if (input.manualClosed) return { open: false, message: input.closedMessage || "店铺休息中" };
  if (!isWithinBusinessHours(input.hours, input.now)) {
    return { open: false, message: input.closedMessage || "当前不在营业时间" };
  }
  return { open: true, message: "营业中" };
}
