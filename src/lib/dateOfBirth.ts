/**
 * Date of birth as stored (YYYY-MM-DD, what the classic editor's date input reads) from what was
 * typed on the page, which shows it as DD-MM-YYYY. "12-04-1999", "12/04/1999" and "12.04.1999"
 * become "1999-04-12"; anything else (a partial or free-text date) is kept as typed.
 */
export function dateOfBirthForStorage(typed: string): string {
  const value = typed.trim();
  const dmy = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    const day = Number(d);
    const month = Number(m);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  return value;
}
