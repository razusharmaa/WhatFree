import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";

// Downloads the whole conversation as a WhatsApp-style .txt export.
export async function GET(_req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return new Response("unauthorized", { status: 401 });
  const { phone } = await ctx.params;
  const db = await getDb();
  const msgs = await db
    .collection("wachats")
    .find({ phone })
    .sort({ createdAt: 1 })
    .limit(5000)
    .toArray();

  const lines = msgs.map((m) => {
    const d = new Date(m.createdAt);
    const stamp = `${d.toLocaleDateString("en-GB")}, ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    // Private team notes are exported clearly labeled — they were never sent to the customer.
    if (m.type === "note") return `${stamp} - [Private note · ${m.author || "team"}]: ${m.text}`;
    const who =
      m.direction === "in" ? m.name || "+" + phone : m.by === "admin" ? "You" : "Flow Assistant";
    const body =
      m.type === "image"
        ? `<image attached>${m.text && m.text !== "📷 Photo" ? " " + m.text : ""}`
        : m.text;
    return `${stamp} - ${who}: ${body}`;
  });

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="WhatsApp chat +${phone}.txt"`,
    },
  });
}
