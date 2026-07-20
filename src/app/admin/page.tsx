import { getStorefront } from "@/lib/data";
import { AdminDashboard, ShopInitializer } from "./admin-client";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const data = await getStorefront();
  return data ? <AdminDashboard data={data} /> : <ShopInitializer />;
}
