import { getStorefront } from "@/lib/data";
import { getBusinessState } from "@/lib/business";
import { CheckoutClient } from "./checkout-client";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const data = await getStorefront();
  if (!data) return <CheckoutClient data={null} business={{ open: false, message: "店铺未开始营业" }} />;
  const hasProducts = data.categories.some((category) => category.enabled && category.products.some((product) => product.enabled));
  const business = getBusinessState({ initialized: true, manualClosed: data.shop.manualClosed, closedMessage: data.shop.closedMessage, hasProducts, hours: data.hours });
  return <CheckoutClient data={data} business={business} />;
}
