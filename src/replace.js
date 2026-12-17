/**
 * Pure helpers — no network. Everything here is unit tested.
 */

/** Escape a string so it can be used literally inside a RegExp. */
export function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build a matcher from CLI options.
 * @param {{find: string, regex?: boolean, ignoreCase?: boolean}} opts
 */
export function buildPattern({ find, regex = false, ignoreCase = false }) {
  if (!find) throw new Error('--find is required');
  const source = regex ? find : escapeRegExp(find);
  return new RegExp(source, 'g' + (ignoreCase ? 'i' : ''));
}

/**
 * Replace text inside HTML **text nodes only** — tags, attributes, URLs and
 * image sources are never touched, so a replacement can't break markup.
 * Returns { html, count }.
 */
export function replaceInHtmlText(html, pattern, replacement) {
  if (!html) return { html: html ?? '', count: 0 };
  let count = 0;
  const out = html.replace(/(<[^>]*>)|([^<]+)/g, (whole, tag, text) => {
    if (tag) return tag;
    return text.replace(pattern, (...m) => {
      count++;
      // support $1, $2 … in the replacement when using --regex
      return replacement.replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? '');
    });
  });
  return { html: out, count };
}

/**
 * Plan the change for one resource without applying it.
 * @returns {null | {id, handle, locale, before, after, count}}
 */
export function planChange({ id, handle, locale, html }, pattern, replacement) {
  const { html: after, count } = replaceInHtmlText(html, pattern, replacement);
  if (!count || after === html) return null;
  return { id, handle, locale, before: html, after, count };
}

/** Short one-line preview around the first difference, for the terminal. */
export function previewDiff(before, after, width = 50) {
  const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const a = strip(before), b = strip(after);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const start = Math.max(0, i - 15);
  return { before: a.slice(start, start + width), after: b.slice(start, start + width) };
}
