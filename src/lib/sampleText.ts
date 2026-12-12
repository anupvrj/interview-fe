/** Labels and lines the editor and the starter resume put in ("Sample Project", "Sample bullet 1 — describe …"). Same rule as the server's. */
const SAMPLE_LINE = /^Sample(?: [A-Z][a-z]+){0,2}$|^Sample(?: [a-z]+)?(?: \d+)? [—–] (?:add|describe|mention|write) /;

export const isSampleLine = (line: string): boolean => SAMPLE_LINE.test(line.replace(/\s+/g, " ").trim());
