import type { CartLine, CartStateV1, OptionGroupDTO } from "@/lib/types";

export function makeCartLineKey(productId: string, optionIds: string[]) {
  return `${productId}:${[...optionIds].sort().join(",")}`;
}

export function mergeCartLine(lines: CartLine[], next: CartLine) {
  const existing = lines.find((line) => line.key === next.key);
  return existing
    ? lines.map((line) => line.key === next.key ? { ...line, quantity: line.quantity + next.quantity } : line)
    : [...lines, next];
}

export function parseCartState(raw: string | null, validProductIds?: Set<string>): CartStateV1 {
  if (!raw) return { version: 1, lines: [], updatedAt: new Date(0).toISOString() };
  try {
    const parsed = JSON.parse(raw) as Partial<CartStateV1>;
    if (parsed.version !== 1 || !Array.isArray(parsed.lines)) throw new Error("invalid cart");
    const lines = parsed.lines.filter((line) => line && typeof line.key === "string" && Number.isInteger(line.quantity) && line.quantity > 0 && (!validProductIds || validProductIds.has(line.productId)));
    return { version: 1, lines, updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString() };
  } catch {
    return { version: 1, lines: [], updatedAt: new Date(0).toISOString() };
  }
}

export function validateOptionSelection(groups: OptionGroupDTO[], selection: Record<string, string[]>) {
  for (const group of groups) {
    const selected = selection[group.id] ?? [];
    if (selected.length < group.minSelect || selected.length > group.maxSelect) {
      return `${group.name}请选择 ${group.minSelect}${group.minSelect !== group.maxSelect ? `-${group.maxSelect}` : ""} 项`;
    }
    if (group.selectionType === "SINGLE" && selected.length > 1) return `${group.name}只能选择 1 项`;
    const enabledIds = new Set(group.items.filter((item) => item.enabled).map((item) => item.id));
    if (selected.some((id) => !enabledIds.has(id))) return `${group.name}包含无效选项`;
  }
  return null;
}
