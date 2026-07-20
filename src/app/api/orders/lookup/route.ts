import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeOrder } from "@/lib/orders";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.filter((id: unknown) => Number.isInteger(id) && Number(id) > 0))].slice(0, 50) as number[] : [];
  if (!ids.length) return NextResponse.json({ orders: [] });
  const orders = await prisma.order.findMany({ where: { id: { in: ids } }, include: { items: { orderBy: { id: "asc" } } } });
  return NextResponse.json({ orders: orders.map(serializeOrder) });
}
