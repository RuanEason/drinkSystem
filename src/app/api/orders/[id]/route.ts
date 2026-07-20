import { NextResponse } from "next/server";
import { findOrder } from "@/lib/order-service";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "订单不存在" }, { status: 404 });
  const order = await findOrder(id);
  return order ? NextResponse.json({ order }) : NextResponse.json({ error: "订单不存在" }, { status: 404 });
}
