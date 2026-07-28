// Admin route → documentation slug.
//
// Kept separate from server/docs/docs-content.ts on purpose: the admin shell is
// a client component, and importing the full docs module there would ship every
// word of the documentation in the admin bundle. This map is the few hundred
// bytes the header actually needs.
//
// The two are kept in step by a check — every entry here must match the
// `adminHref` on the doc page it names.
export const DOC_FOR_ADMIN: Record<string, string> = {
  "/admin/whatsapp": "whatsapp",
  "/admin/cloudinary": "image-hosting",
  "/admin/branding": "branding",
  "/admin/features": "features",
  "/admin/users": "users",
  "/admin/routing": "routing",
  "/admin/templates": "templates",
  "/admin/automation": "automation",
  "/admin/ai-provider": "ai-provider",
  "/admin/forms": "forms",
  "/admin/booking": "booking",
  "/admin/links": "links",
  "/admin/widget": "widget",
  "/admin/analytics": "analytics",
  "/admin/notifications": "notifications",
  "/admin/audit": "audit-log",
};

/** The doc page explaining a given admin screen, if one exists. */
export function docHrefFor(pathname: string): string | null {
  const slug = DOC_FOR_ADMIN[pathname];
  return slug ? `/docs/${slug}` : null;
}
