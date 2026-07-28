import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/session";
import { requireCommercePage } from "@/server/config/features";
import { ProductEditor } from "@/components/commerce/product-editor";

export const dynamic = "force-dynamic";

// New product (#42) — editors and admins only; agents are bounced to the catalog.
export default async function NewProduct() {
  await requireCommercePage();
  if (!(await requireRole("editor"))) redirect("/products");
  return <ProductEditor />;
}
