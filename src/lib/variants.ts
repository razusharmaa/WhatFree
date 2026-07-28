// Pure variant maths shared by the server (which is authoritative) and the
// catalog form (which previews the same grid while you type). Keeping it in one
// dependency-free module is what guarantees the ids match on both sides — the
// admin form edits "m-red" and the server stores "m-red".

export type OptionDef = { name: string; values: string[] };
export type VariantKey = { id: string; label: string; options: Record<string, string> };

export const MAX_OPTIONS = 3;
export const MAX_OPTION_VALUES = 20;
export const MAX_VARIANTS = 60;

/** URL/id-safe slug. Non-latin input collapses to "" — callers supply a fallback. */
export function slugify(s: string): string {
  return String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

/** Every combination of option values, capped so a 5×5×5 grid can't explode. */
export function buildCombos(options: OptionDef[]): Record<string, string>[] {
  if (options.length === 0) return [];
  let acc: Record<string, string>[] = [{}];
  for (const o of options) {
    const next: Record<string, string>[] = [];
    for (const c of acc) for (const v of o.values) next.push({ ...c, [o.name]: v });
    acc = next.slice(0, MAX_VARIANTS);
  }
  return acc;
}

/**
 * The identity of every variant a set of options implies: a stable id, the
 * human label ("M / Red"), and the option map. Order is deterministic.
 */
export function variantKeys(options: OptionDef[]): VariantKey[] {
  const used = new Set<string>();
  return buildCombos(options).map((opts, i) => {
    const label = options.map((o) => opts[o.name]).join(" / ");
    let id = slugify(label) || `v${i + 1}`;
    if (used.has(id)) id = `${id}-${i + 1}`;
    used.add(id);
    return { id, label, options: opts };
  });
}
