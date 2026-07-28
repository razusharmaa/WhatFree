import "server-only";
import pino from "pino";

// ---------------------------------------------------------------------------
// Structured logging.
//
// `console.log` is fine until something breaks in production at 2am, at which
// point you need to answer "what happened, for which contact, and how often" —
// and unstructured text can't be queried. Pino emits one JSON object per line,
// which every log platform (and `jq`) can filter.
//
// DELIBERATELY LOCAL. This writes to stdout and nowhere else. There is no
// hosted collector, no DSN and no network call, because the project promises
// that nothing phones home. Your host already captures stdout; point it
// wherever you like.
//
// REDACTION IS NOT OPTIONAL. This app handles WhatsApp tokens, an app secret,
// Cloudinary keys and AI keys. `redact` scrubs those paths before serialisation,
// so an accidental `log.info({ config })` cannot leak a credential into a log
// file that is far less protected than the database it came from.
// ---------------------------------------------------------------------------

const isDev = process.env.NODE_ENV !== "production";

export const log = pino({
  level: process.env.LOG_LEVEL || (isDev ? "debug" : "info"),

  redact: {
    paths: [
      "*.whatsappToken",
      "*.waVerifyToken",
      "*.metaAppSecret",
      "*.cloudinaryApiSecret",
      "*.cloudinaryApiKey",
      "*.aiApiKey",
      "*.googleClientSecret",
      "*.vapidPrivateKey",
      "*.adminPassword",
      "*.password",
      "*.token",
      "*.secret",
      "*.authorization",
      "req.headers.authorization",
      "req.headers.cookie",
      "*.MONGODB_URI",
      "*.mongodbUri",
    ],
    censor: "[redacted]",
  },

  // Human-readable locally; one JSON line per event in production.
  ...(isDev
    ? {
        transport: {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname" },
        },
      }
    : {}),

  base: { service: "whatfree" },
});

/**
 * A logger tagged with a subsystem, so lines can be filtered by area:
 *
 *     const wlog = childLog("webhook");
 *     wlog.warn({ phone }, "unknown message type");
 *
 * Then in production:  ... | jq 'select(.area=="webhook")'
 */
export function childLog(area: string) {
  return log.child({ area });
}

/**
 * Log an error with its cause preserved.
 * Pass the thrown value directly — `unknown` is what a catch block gives you.
 */
export function logError(
  area: string,
  message: string,
  err: unknown,
  extra?: Record<string, unknown>,
) {
  const e =
    err instanceof Error
      ? { name: err.name, message: err.message, stack: err.stack }
      : { value: String(err) };
  log.error({ area, err: e, ...extra }, message);
}
