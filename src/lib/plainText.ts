/**
 * The words of a value that was saved with code in it ("<p>Won R&amp;D award</p>"), for a
 * place that shows plain words. Only formatting tags go: "under <50 ms" stays as typed.
 */
export function plainText(value: string): string {
  if (!/[<&]/.test(value)) return value;
  return value
    .replace(/<\/?(?:p|div|ul|ol|li|br|h[1-6])\b[^>]*>/gi, " ")
    .replace(/<\/?(?:b|strong|i|em|u|a|span)\b[^>]*>/gi, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
