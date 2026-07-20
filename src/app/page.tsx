import { getStorefront } from "@/lib/data";
import { getBusinessState } from "@/lib/business";
import { Storefront } from "@/components/storefront";

export const dynamic = "force-dynamic";

export default async function Home() {
  const data = await getStorefront();
  if (!data) return <Storefront data={null} business={{ open: false, message: "店铺未开始营业" }} />;
  const visibleCategories = data.categories.filter((category) => category.enabled);
  const hasProducts = visibleCategories.some((category) => category.products.some((product) => product.enabled));
  const business = getBusinessState({ initialized: true, manualClosed: data.shop.manualClosed, closedMessage: data.shop.closedMessage, hasProducts, hours: data.hours });
  return <Storefront data={data} business={business} />;
}
