import { findOrder } from "@/lib/order-service";
import { OrderDetailClient } from "./order-detail-client";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const order = Number.isInteger(id) && id > 0 ? await findOrder(id) : null;
  return <OrderDetailClient id={id} initialOrder={order} />;
}
