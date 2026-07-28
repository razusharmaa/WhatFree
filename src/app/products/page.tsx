import { redirect } from "next/navigation";
import { isAuthed } from "@/server/auth/session";
import { requireCommercePage } from "@/server/config/features";
import { ProductsPage } from "@/components/commerce/products-page";

export const dynamic = "force-dynamic";

// Product catalog (#42) — any signed-in team member (editing is editor+, enforced by the API).
export default async function Products() {
  if (!(await isAuthed())) redirect("/login");
  await requireCommercePage();
  return <ProductsPage />;
}
