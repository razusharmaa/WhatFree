import { redirect } from "next/navigation";
import { isAuthed } from "@/server/auth/session";
import { requireCommercePage } from "@/server/config/features";
import { OrdersPage } from "@/components/commerce/orders-page";

export const dynamic = "force-dynamic";

// Order dashboard (#44/#45) — the whole team works orders.
export default async function Orders() {
  if (!(await isAuthed())) redirect("/login");
  await requireCommercePage();
  return <OrdersPage />;
}
