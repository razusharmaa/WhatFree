import { getDb } from "@/server/db/mongo";

// Website chat widget (#52) — a floating "Chat with us on WhatsApp" button any
// site can embed with one <script> tag. Config lives here so the served script
// needs no build step and can be changed without redeploying the customer's site.

export type WidgetConfig = {
  active: boolean;
  greeting: string; // bubble copy shown beside the button
  buttonText: string;
  message: string; // prefilled first message ({page} → the page title)
  color: string; // hex
  position: "right" | "left";
  delaySeconds: number; // before the greeting bubble pops
  showOnMobile: boolean;
  linkCode: string; // tracked-link code so widget chats are attributable
};

export const DEFAULT_WIDGET: WidgetConfig = {
  active: false,
  greeting: "Hi! 👋 Any questions? Message us on WhatsApp.",
  buttonText: "Chat with us",
  message: "Hi! I'm on {page} and have a question.",
  color: "#25d366",
  position: "right",
  delaySeconds: 3,
  showOnMobile: true,
  linkCode: "",
};

const HEX = /^#[0-9a-f]{6}$/i;

function docToWidget(d: Record<string, unknown> | null): WidgetConfig {
  if (!d) return { ...DEFAULT_WIDGET };
  const num = (v: unknown, fb: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), min), max) : fb;
  };
  return {
    active: d.active === true,
    greeting: String(d.greeting ?? DEFAULT_WIDGET.greeting).slice(0, 200),
    buttonText: String(d.buttonText ?? DEFAULT_WIDGET.buttonText).slice(0, 40),
    message: String(d.message ?? DEFAULT_WIDGET.message).slice(0, 300),
    color: HEX.test(String(d.color || "")) ? String(d.color) : DEFAULT_WIDGET.color,
    position: d.position === "left" ? "left" : "right",
    delaySeconds: num(d.delaySeconds, 3, 0, 60),
    showOnMobile: d.showOnMobile !== false,
    linkCode: String(d.linkCode || "")
      .trim()
      .toLowerCase()
      .slice(0, 12),
  };
}

export async function getWidget(): Promise<WidgetConfig> {
  const db = await getDb();
  return docToWidget(await db.collection("wa_config").findOne({ _id: "widget" as never }));
}

export async function saveWidget(patch: Partial<WidgetConfig>): Promise<WidgetConfig> {
  const merged = docToWidget({ ...(await getWidget()), ...patch } as Record<string, unknown>);
  const db = await getDb();
  await db
    .collection("wa_config")
    .updateOne(
      { _id: "widget" as never },
      { $set: { ...merged, updatedAt: new Date().toISOString() } },
      { upsert: true },
    );
  return merged;
}

/**
 * JSON-encode a config value for embedding in JS source.
 *
 * JSON.stringify escapes quotes but NOT `</script>` — if this script is ever
 * inlined into HTML, a button label containing that would close the tag and
 * everything after it becomes markup. U+2028/U+2029 are also escaped: they're
 * valid JSON but terminate a JavaScript string literal.
 */
const JS_UNSAFE: Record<string, string> = {
  "<": "\\u003c",
  ">": "\\u003e",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029",
};

const esc = (s: string) =>
  JSON.stringify(String(s ?? "")).replace(/[<>\u2028\u2029]/g, (c) => JS_UNSAFE[c]);

/**
 * The embeddable script. Plain ES5-ish DOM code with no dependencies: it runs
 * on whatever ancient site the customer pasted it into, renders in a shadow-free
 * but fully namespaced way, and never blocks their page.
 */
export function widgetScript(cfg: WidgetConfig, businessNumber: string, token: string): string {
  const digits = String(businessNumber || "").replace(/[^\d]/g, "");
  return `/* WhatsApp chat widget */
(function () {
  "use strict";
  // Idempotent: a second load (SPA remount, HMR, duplicate tag) replaces the
  // old button instead of stacking a second one on top of it.
  if (window.__waWidget && typeof window.__waWidget.unmount === "function") {
    window.__waWidget.unmount();
  }
  window.__waWidgetLoaded = true;

  var CFG = {
    number: ${esc(digits)},
    greeting: ${esc(cfg.greeting)},
    buttonText: ${esc(cfg.buttonText)},
    message: ${esc(cfg.message)},
    color: ${esc(cfg.color)},
    position: ${esc(cfg.position)},
    delay: ${cfg.delaySeconds},
    mobile: ${cfg.showOnMobile ? "true" : "false"},
    token: ${esc(token)}
  };
  if (!CFG.number) return;
  if (!CFG.mobile && window.matchMedia("(max-width: 640px)").matches) return;

  function href() {
    var msg = CFG.message.replace(/\\{page\\}/g, document.title || location.pathname);
    if (CFG.token) msg += "\\n\\n" + CFG.token;
    return "https://wa.me/" + CFG.number + "?text=" + encodeURIComponent(msg);
  }

  var side = CFG.position === "left" ? "left" : "right";
  var wrap = document.createElement("div");
  wrap.setAttribute("data-wa-widget", "");
  wrap.style.cssText = "position:fixed;bottom:20px;" + side + ":20px;z-index:2147483000;" +
    "display:flex;align-items:center;gap:10px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;" +
    (side === "left" ? "flex-direction:row-reverse;" : "");

  var bubble = document.createElement("div");
  bubble.style.cssText = "max-width:230px;background:#fff;color:#111;padding:10px 12px;border-radius:14px;" +
    "box-shadow:0 6px 24px rgba(0,0,0,.18);font-size:14px;line-height:1.4;opacity:0;transform:translateY(6px);" +
    "transition:opacity .25s ease,transform .25s ease;pointer-events:none;";
  bubble.textContent = CFG.greeting;

  var btn = document.createElement("a");
  btn.href = href();
  btn.target = "_blank";
  btn.rel = "noopener noreferrer";
  btn.setAttribute("aria-label", CFG.buttonText);
  btn.style.cssText = "display:inline-flex;align-items:center;gap:8px;background:" + CFG.color + ";color:#fff;" +
    "text-decoration:none;padding:12px 16px;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.22);" +
    "font-size:15px;font-weight:600;cursor:pointer;transition:transform .15s ease;";
  btn.onmouseenter = function () { btn.style.transform = "scale(1.04)"; };
  btn.onmouseleave = function () { btn.style.transform = "scale(1)"; };
  // Rebuild on click so single-page-app title changes are picked up.
  btn.addEventListener("click", function () { btn.href = href(); });

  var icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("width", "20");
  icon.setAttribute("height", "20");
  icon.setAttribute("fill", "currentColor");
  var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 004.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2zm5.8 14.16c-.24.68-1.2 1.26-1.97 1.42-.53.11-1.22.2-3.54-.76-2.97-1.23-4.88-4.24-5.03-4.44-.14-.2-1.2-1.6-1.2-3.05s.76-2.17 1.03-2.46c.27-.3.59-.37.79-.37.2 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.82 2.01.89 2.16.07.15.12.32.02.52-.1.2-.15.32-.3.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.61.17.3.75 1.24 1.61 2.01 1.11.99 2.04 1.3 2.34 1.45.3.15.47.13.65-.08.18-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.7.8 1.99.95.29.15.48.22.55.34.07.13.07.73-.17 1.41z");
  icon.appendChild(path);
  var label = document.createElement("span");
  label.textContent = CFG.buttonText;
  btn.appendChild(icon);
  btn.appendChild(label);

  wrap.appendChild(bubble);
  wrap.appendChild(btn);

  function mount() {
    document.body.appendChild(wrap);
    if (CFG.greeting) {
      setTimeout(function () {
        bubble.style.opacity = "1";
        bubble.style.transform = "translateY(0)";
      }, CFG.delay * 1000);
    }
  }
  function unmount() {
    var nodes = document.querySelectorAll("[data-wa-widget]");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].parentNode) nodes[i].parentNode.removeChild(nodes[i]);
    }
    window.__waWidgetLoaded = false;
  }
  // Exposed so React/Next teardown can clean up in a useEffect return.
  window.__waWidget = { unmount: unmount, href: href };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})();
`;
}
