import { NextResponse } from "next/server";
import { deleteCompletedOrder, OrderRequestError } from "@/lib/order-service";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = Number((await params).id);
    if (!Number.isInteger(id)) throw new OrderRequestError("INVALID_REQUEST", "订单编号无效");
    await deleteCompletedOrder(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof OrderRequestError) return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
    console.error(error); return NextResponse.json({ error: "删除失败" }, { status: 500 });
  }
}
