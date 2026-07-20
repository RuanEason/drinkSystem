import { NextResponse } from "next/server";
import { createOrder, OrderRequestError } from "@/lib/order-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const order = await createOrder(body.clientToken, body.lines);
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    if (error instanceof OrderRequestError) return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
    console.error(error);
    return NextResponse.json({ code: "INTERNAL_ERROR", error: "订单提交失败，请稍后重试" }, { status: 500 });
  }
}
