// Shared surface tokens for the admin dashboard — themed to match the WhatsApp
// inbox: green accents, WhatsApp surface colors, rounded cards. Keeps every
// form/card/input consistent across the config forms & users-manager.

/** Card surface — white / WhatsApp-dark, subtle border, rounded. */
export const CARD =
  "rounded-2xl border border-black/6 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-[#222d34] dark:bg-[#111b21] dark:shadow-none";

/** Text/password input — WhatsApp fill, green focus ring. */
export const FIELD =
  "h-11 rounded-xl border-black/10 bg-[#f0f2f5] px-3.5 text-[15px] transition focus-visible:border-[#00a884] focus-visible:ring-[#00a884]/25 dark:border-[#222d34] dark:bg-[#202c33]";

/**
 * Select / popover triggers that sit BESIDE a FIELD input.
 *
 * shadcn's stock trigger is rounded-lg on a transparent fill at 14px, while
 * FIELD is rounded-xl on a grey fill at 15px — side by side they read as two
 * different design systems. This gives them one shape, one fill, one type size
 * and one focus treatment.
 */
export const FIELD_TRIGGER =
  "rounded-xl border-black/10 bg-[#f0f2f5] px-3.5 text-[15px] font-normal transition hover:bg-black/4 focus-visible:border-[#00a884] focus-visible:ring-[#00a884]/25 data-popup-open:border-[#00a884]/60 dark:border-[#222d34] dark:bg-[#202c33] dark:hover:bg-[#2a3942]";

/** Leading unit/currency addon fused onto a field (e.g. "Rs." before a price). */
export const FIELD_ADDON =
  "flex h-full shrink-0 items-center border-r border-black/10 px-3.5 text-[13.5px] font-medium text-muted-foreground dark:border-[#222d34]";

/** Primary action button — WhatsApp green. */
export const PRIMARY_BTN =
  "h-11 rounded-xl bg-[#00a884] px-5 text-[15px] font-medium text-white hover:bg-[#008f72]";

/** Segmented control container. */
export const SEGMENT = "gap-1 rounded-xl bg-[#f0f2f5] p-1 dark:bg-[#202c33]";

/** Segmented control button (base). */
export const SEGMENT_BTN =
  "rounded-lg py-2 text-[13.5px] font-medium text-muted-foreground transition";

/** Segmented control button (selected state). */
export const SEGMENT_BTN_ACTIVE =
  "bg-white text-[#008069] shadow-sm dark:bg-[#2a3942] dark:text-[#25d366]";
