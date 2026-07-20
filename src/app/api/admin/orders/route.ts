import { NextResponse } from "next/server";
import { listAdminOrders } from "@/lib/order-service";

export const dynamic = "force-dynamic";
export async function GET() { return NextResponse.json(await listAdminOrders()); }
