import { NextResponse } from "next/server";
import webpush from "web-push";
import { requireRole } from "@/server/auth/session";
import { getAppConfig, getAppConfigMasked, saveAppConfig } from "@/server/config/app-config";
import { getCloudinary } from "@/server/media/cloudinary";
import { callDirectLlm, type AiProvider, clampMemoryTurns } from "@/server/config/ai-provider";
import { logAudit } from "@/server/audit/audit";

export const dynamic = "force-dynamic";

// Secrets are returned as booleans ("set" / "not set"); non-secrets in the clear.
export async function GET() {
  if (!(await requireRole("admin")))
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json({ config: await getAppConfigMasked() });
}

export async function POST(req: Request) {
  if (!(await requireRole("admin")))
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown> & {
    action?: string;
  };

  // ---- test / helper actions (don't save) ----
  if (body.action === "gen-vapid") {
    const keys = webpush.generateVAPIDKeys();
    return NextResponse.json({
      ok: true,
      vapidPublicKey: keys.publicKey,
      vapidPrivateKey: keys.privateKey,
    });
  }
  if (body.action === "test-whatsapp") {
    const cfg = await getAppConfig();
    const token = (body.whatsappToken as string) || cfg.whatsappToken;
    const phoneId = (body.whatsappPhoneId as string) || cfg.whatsappPhoneId;
    if (!token || !phoneId)
      return NextResponse.json({ ok: false, error: "Enter both the token and phone number ID" });
    try {
      const r = await fetch(
        `https://graph.facebook.com/v21.0/${phoneId}?fields=display_phone_number,verified_name`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const d = await r.json().catch(() => ({}));
      return r.ok
        ? NextResponse.json({
            ok: true,
            info: d.display_phone_number || d.verified_name || "connected",
          })
        : NextResponse.json({
            ok: false,
            error: d?.error?.message || "WhatsApp rejected the token/phone id",
          });
    } catch {
      return NextResponse.json({ ok: false, error: "Could not reach WhatsApp" });
    }
  }
  if (body.action === "test-cloudinary") {
    // temporarily save so getCloudinary picks up new values, then ping
    const patch: Record<string, string> = {};
    for (const k of ["cloudinaryCloudName", "cloudinaryApiKey", "cloudinaryApiSecret"]) {
      if (typeof body[k] === "string" && body[k]) patch[k] = body[k] as string;
    }
    if (Object.keys(patch).length) await saveAppConfig(patch);
    try {
      const cld = await getCloudinary();
      await cld.api.ping();
      return NextResponse.json({ ok: true, info: "Cloudinary connected" });
    } catch (e) {
      return NextResponse.json({
        ok: false,
        error: (e as Error)?.message || "Cloudinary rejected the credentials",
      });
    }
  }
  if (body.action === "test-ai") {
    const cfg = await getAppConfig();
    const provider = ((body.aiProvider as string) || cfg.aiProvider || "openai") as AiProvider;
    const apiKey = (typeof body.aiApiKey === "string" && body.aiApiKey) || cfg.aiApiKey;
    const model =
      (typeof body.aiModel === "string" && body.aiModel) ||
      cfg.aiModel ||
      (
        {
          openai: "gpt-4o-mini",
          anthropic: "claude-3-5-haiku-20241022",
          google: "gemini-1.5-flash",
        } as Record<AiProvider, string>
      )[provider];
    if (!apiKey) return NextResponse.json({ ok: false, error: "Enter an API key first" });
    const r = await callDirectLlm(
      {
        provider,
        apiKey,
        model,
        knowledgeBaseOn: false,
        copilotOn: false,
        translateOn: false,
        templatesOn: false,
        memoryOn: false,
        memoryTurns: 0,
      },
      "You are a test assistant. Reply with a short friendly confirmation.",
      "Say hello in one short sentence.",
    );
    return r.ok
      ? NextResponse.json({ ok: true, info: r.text.slice(0, 120) })
      : NextResponse.json({ ok: false, error: r.error });
  }

  // ---- save ----
  delete body.action;

  // Guard: Google login can't be switched on without BOTH a Client ID and secret.
  // Check the incoming patch first, then fall back to what's already stored.
  if (body.googleAuthOn === "true") {
    const cfg = await getAppConfig();
    const clientId =
      (typeof body.googleClientId === "string" && body.googleClientId.trim()) || cfg.googleClientId;
    const clientSecret =
      (typeof body.googleClientSecret === "string" && body.googleClientSecret.trim()) ||
      cfg.googleClientSecret;
    if (!clientId || !clientSecret) {
      return NextResponse.json(
        { error: "Add both a Google Client ID and Client secret before enabling Google login." },
        { status: 400 },
      );
    }
  }

  // Clamp the memory turn-count server-side too (defense in depth — the read
  // path in ai-provider.ts already clamps, this just keeps garbage out of storage).
  if (typeof body.aiMemoryTurns === "string" && body.aiMemoryTurns !== "") {
    body.aiMemoryTurns = String(clampMemoryTurns(body.aiMemoryTurns));
  }

  // Guard: none of the AI features can switch on without the shared API key set —
  // avoids a "feature is on but silently does nothing" support headache.
  const aiToggles: (keyof typeof body)[] = [
    "aiKnowledgeBaseOn",
    "aiCopilotOn",
    "aiTranslateOn",
    "aiTemplatesOn",
    "aiMemoryOn",
  ];
  if (aiToggles.some((k) => body[k] === "true")) {
    const cfg = await getAppConfig();
    const apiKey = (typeof body.aiApiKey === "string" && body.aiApiKey.trim()) || cfg.aiApiKey;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Add your AI API key before enabling any AI feature." },
        { status: 400 },
      );
    }
  }

  await saveAppConfig(body as Record<string, string>);

  // Record WHICH settings changed, never their values — this config holds the
  // WhatsApp token, Cloudinary secret, AI key and VAPID private key, and an
  // audit log is exactly the wrong place for any of them.
  const keys = Object.keys(body);
  const moduleToggles = keys.filter((k) =>
    /^(commerce|forms|growth|booking|aiAutoReply|chargeGuard)On$/.test(k),
  );
  if (moduleToggles.length) {
    await logAudit("feature.toggle", {
      target: moduleToggles.map((k) => k.replace(/On$/, "")).join(", "),
      detail: moduleToggles
        .map((k) => `${k.replace(/On$/, "")} ${body[k] === "false" ? "off" : "on"}`)
        .join(", "),
    });
  }
  const rest = keys.filter((k) => !moduleToggles.includes(k));
  if (rest.length) {
    await logAudit("settings.update", {
      target: `${rest.length} setting${rest.length === 1 ? "" : "s"}`,
      detail: rest.slice(0, 12).join(", ") + (rest.length > 12 ? ` +${rest.length - 12} more` : ""),
    });
  }
  return NextResponse.json({ ok: true });
}
