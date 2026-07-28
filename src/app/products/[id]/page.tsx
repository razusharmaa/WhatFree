import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/session";
import { requireCommercePage } from "@/server/config/features";
import { ProductEditor } from "@/components/commerce/product-editor";

export const dynamic = "force-dynamic";

// Edit a product (#42) — editors and admins only; the API enforces it too.
export default async function EditProduct({ params }: { params: Promise<{ id: string }> }) {
  await requireCommercePage();
  if (!(await requireRole("editor"))) redirect("/products");
  const { id } = await params;
  return <ProductEditor productId={id} />;
}
