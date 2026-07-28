import { NextResponse } from "next/server";
import { isAuthed, requireRole } from "@/server/auth/session";
import {
  listProducts,
  listCategories,
  createProduct,
  type ProductInput,
} from "@/server/commerce/products";
import { getBaseUrl } from "@/server/config/base-url";
import { commerceOffResponse } from "@/server/config/features";

export const dynamic = "force-dynamic";

// Product catalog (#42). Any team member can view/send products; only
// editors and admins can change the catalog itself.
export async function GET(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await commerceOffResponse();
  if (off) return off;
  const params = new URL(req.url).searchParams;
  const activeOnly = params.get("active") === "1";
  const category = params.get("category") || "";
  const [products, categories, baseUrl] = await Promise.all([
    listProducts(activeOnly, category ? { category } : {}),
    listCategories(activeOnly),
    getBaseUrl(), // so the catalog UI can show/copy each product's public link
  ]);
  return NextResponse.json({ products, categories, baseUrl });
}

export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json(
      { error: "Only editors and admins can manage products" },
      { status: 403 },
    );
  const off = await commerceOffResponse();
  if (off) return off;
  const body = (await req.json().catch(() => ({}))) as ProductInput;
  const result = await createProduct(body);
  if (typeof result === "string") return NextResponse.json({ error: result }, { status: 400 });
  return NextResponse.json({ ok: true, product: result });
}
