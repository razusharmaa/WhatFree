import { z } from "zod";
import {
  zPhone,
  zObjectId,
  zIsoDate,
  zRole,
  zText,
  zPage,
  zPer,
  zHttpUrl,
} from "@/server/validation/http";

// ---------------------------------------------------------------------------
// Request schemas, grouped by the route that uses them.
//
// These describe what a route ACCEPTS, which is not always the same as the
// domain model — a save may legitimately be partial. Where a limit already
// exists in the server module (name length, attribute count) it is repeated
// here so a bad request is rejected at the edge with a clear message, instead
// of being silently truncated deeper in.
// ---------------------------------------------------------------------------

// ---- team ----------------------------------------------------------------
export const CreateUserBody = z
  .object({
    username: zText(60).optional(),
    password: z.string().min(8, "must be at least 8 characters").max(200).optional(),
    email: z.string().email("must be a valid email").max(200).optional(),
    role: zRole,
    name: zText(60).optional(),
  })
  .refine((b) => !!b.email || (!!b.username && !!b.password), {
    message: "provide either a Google email, or a username and password",
  });

export const UpdateUserBody = z.object({
  id: zObjectId,
  role: zRole.optional(),
  password: z.string().min(8, "must be at least 8 characters").max(200).optional(),
  disabled: z.boolean().optional(),
  name: zText(60).optional(),
});

// ---- contacts ------------------------------------------------------------
export const UpdateContactBody = z.object({
  customName: zText(60).optional(),
  // Values are coerced to strings server-side; accept the primitives a form or
  // a CSV realistically produces, and reject objects/arrays outright.
  setAttrs: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  removeAttrs: z.array(z.string()).max(50).optional(),
});

export const ImportContactsBody = z.object({
  rows: z
    .array(
      z.object({
        phone: z.string(),
        name: z.string().optional(),
        attributes: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
      }),
    )
    .min(1, "no rows to import")
    .max(5000, "at most 5000 rows per import"),
  labelId: z.string().max(60).optional(),
});

export const ContactsQuery = z.object({
  q: z.string().max(120).optional(),
  label: z.string().max(60).optional(),
  sort: z.enum(["recent", "name", "messages"]).catch("recent"),
  page: zPage,
  per: zPer(50, 200),
});

// ---- campaigns -----------------------------------------------------------
export const CreateCampaignBody = z.object({
  templateName: z.string().min(1, "is required").max(200),
  language: z.string().min(1, "is required").max(20),
  varMode: z.enum(["none", "name", "custom"]).optional(),
  varText: zText(200).optional(),
  // "all" | "label:<id>" | an explicit list of numbers
  recipients: z
    .union([z.literal("all"), z.string().max(200), z.array(z.string()).max(5000)])
    .optional(),
  scheduledAt: zIsoDate.optional(),
});

// ---- booking -------------------------------------------------------------
export const BookManuallyBody = z.object({
  action: z.literal("book-manually"),
  phone: zPhone,
  serviceId: z.string().min(1, "is required").max(60),
  startsAt: zIsoDate,
  notify: z.boolean().optional(),
  force: z.boolean().optional(),
});

export const SetAppointmentStatusBody = z.object({
  action: z.literal("set-status"),
  appointmentId: z.string().min(1, "is required").max(60),
  status: z.enum(["cancelled", "completed"], { message: "must be cancelled or completed" }),
});

// ---- messaging -----------------------------------------------------------
export const SendToBody = z
  .object({
    to: zPhone,
    text: zText(4096).optional(),
    imageUrl: zHttpUrl.optional(),
    mediaId: zText(200).optional(),
    forwarded: z.boolean().optional(),
  })
  .refine((b) => !!b.text?.trim() || !!b.imageUrl || !!b.mediaId, {
    message: "nothing to send — provide text, an image URL or a media id",
  });

export const RewriteBody = z.object({
  text: z.string().trim().min(1, "nothing to rewrite").max(2000),
  action: z.enum(["translate_en", "translate_local", "formal", "casual", "fix"]),
});

export const ScheduleMessageBody = z.object({
  phone: zPhone,
  text: z.string().trim().min(1, "cannot be empty").max(4096),
  scheduledAt: zIsoDate,
});

// ---- audit ---------------------------------------------------------------
export const AuditQuery = z.object({
  category: z.string().max(40).catch("all"),
  actor: z.string().max(80).catch("all"),
  q: z.string().max(60).optional(),
  page: zPage,
  per: zPer(50, 200),
});
