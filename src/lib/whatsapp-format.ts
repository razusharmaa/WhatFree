// WhatsApp-flavoured rich text — the one formatting language that works on BOTH
// surfaces a product description lands on:
//
//   • the chat card, where WhatsApp itself renders *bold*, _italic_, ~strike~
//     and ```mono``` natively, and
//   • the public /p/<slug> page, where this module turns the same markers into
//     real HTML.
//
// So the shop owner types once and it looks right in both places. Storing HTML
// instead would have meant sending raw tags to WhatsApp.

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Always runs FIRST — the description is admin-authored, but never trusted. */
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c]);

/**
 * Inline markers. WhatsApp requires them to hug non-space characters, which the
 * boundary lookarounds approximate. Code spans run first so their contents
 * aren't re-processed.
 */
function inline(s: string): string {
  return s
    .replace(/```([^`\n]+)```/g, "<code>$1</code>")
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1<strong>$2</strong>")
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>")
    .replace(/(^|[\s(])~([^~\n]+)~(?=[\s).,!?:;]|$)/g, "$1<s>$2</s>");
}

// Only "-" and "•" start a bullet: "*" would collide with bold.
const BULLET = /^\s*[-•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

/**
 * Convert a stored description into safe HTML for the public product page.
 * Handles bold/italic/strike/code plus bullet and numbered lists; every other
 * run of lines becomes a paragraph with <br> between them.
 */
export function waToHtml(raw: string): string {
  if (!raw?.trim()) return "";
  const lines = escapeHtml(raw).split(/\r?\n/);
  const html: string[] = [];
  let list: { type: "ul" | "ol"; items: string[] } | null = null;
  let para: string[] = [];

  const flushList = () => {
    if (!list) return;
    html.push(
      `<${list.type}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.type}>`,
    );
    list = null;
  };
  const flushPara = () => {
    if (para.length === 0) return;
    html.push(`<p>${para.map(inline).join("<br>")}</p>`);
    para = [];
  };

  for (const line of lines) {
    const bullet = line.match(BULLET);
    const numbered = line.match(NUMBERED);
    if (bullet) {
      flushPara();
      if (list?.type !== "ul") {
        flushList();
        list = { type: "ul", items: [] };
      }
      list.items.push(bullet[1]);
    } else if (numbered) {
      flushPara();
      if (list?.type !== "ol") {
        flushList();
        list = { type: "ol", items: [] };
      }
      list.items.push(numbered[1]);
    } else if (line.trim() === "") {
      flushList();
      flushPara();
    } else {
      flushList();
      para.push(line);
    }
  }
  flushList();
  flushPara();
  return html.join("");
}

/** Strip markers for previews/meta descriptions where formatting can't render. */
export function waToPlain(raw: string): string {
  return String(raw || "")
    .replace(/```([^`\n]+)```/g, "$1")
    .replace(/[*_~`]/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}
