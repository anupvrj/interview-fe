/** Password rules shown live on invite and password screens (same as the server's). */
export function passwordChecks(pw: string): { label: string; ok: boolean }[] {
  return [
    { label: "At least 10 characters", ok: pw.length >= 10 },
    { label: "Letters and numbers", ok: /[A-Za-z]/.test(pw) && /\d/.test(pw) },
  ];
}
