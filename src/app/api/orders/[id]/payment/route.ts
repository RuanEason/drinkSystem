import { NextResponse } from "next/server";
import { createV2PayRequest, PaymentRequestError } from "@/lib/payment-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = Number((await params).id);
    if (!Number.isInteger(id) || id < 1) throw new PaymentRequestError("NOT_FOUND", "订单不存在", 404);
    return NextResponse.json(await createV2PayRequest(id, request));
  } catch (error) {
    if (error instanceof PaymentRequestError) return NextResponse.json({ code: error.code, error: error.message }, { status: error.status });
    console.error(error);
    return NextResponse.json({ code: "PAYMENT_ERROR", error: "发起支付失败，请稍后重试" }, { status: 500 });
  }
}
