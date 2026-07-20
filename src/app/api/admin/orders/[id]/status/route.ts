import { NextResponse } from "next/server";
import { moveOrderStatus, OrderRequestError } from "@/lib/order-service";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = Number((await params).id);
    const body = await request.json();
    if (!Number.isInteger(id) || !["advance", "rollback"].includes(body.direction)) throw new OrderRequestError("INVALID_REQUEST", "请求无效");
    return NextResponse.json({ order: await moveOrderStatus(id, body.direction) });
  } catch (error) {
    if (error instanceof OrderRequestError) return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
    console.error(error); return NextResponse.json({ error: "操作失败" }, { status: 500 });
  }
}
