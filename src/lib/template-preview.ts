// Template variable preview (#39) — fills {{1}}, {{2}}… placeholders with real
// (or example) values so you can see what a template will actually look like
// before sending, instead of reading raw "{{1}}" markers. Pure + portable:
// no imports, safe to use from client or server code.

/** Replace each {{n}} in a template body with values[n-1] (1-based, like Meta's numbering). */
export function renderTemplatePreview(body: string, values: string[]): string {
  return body.replace(/{{\s*(\d+)\s*}}/g, (match, n: string) => {
    const v = values[parseInt(n, 10) - 1];
    return v && v.trim() ? v.trim() : match; // leave "{{1}}" visible until a value exists
  });
}

/**
 * How many example values a body needs = its HIGHEST {{n}} index (not the
 * occurrence count, not the unique count). Meta's variables are positional:
 * "{{1}} … {{1}}" needs ONE value, and "{{1}} … {{3}}" needs THREE (Meta
 * requires sequential numbering, so a gap surfaces as extra example fields —
 * nudging the author to fix the numbering before Meta rejects it).
 */
export function countTemplateVars(body: string): number {
  let max = 0;
  for (const m of body.matchAll(/{{\s*(\d+)\s*}}/g)) max = Math.max(max, parseInt(m[1], 10));
  return max;
}
