/** UTF-8 BOM. csv-parse also strips one; CMUdict is not CSV, so it needs this too. */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Join key. Not `toLocaleLowerCase` — a Turkish locale would turn `I` into `ı`. */
export function lemmaKey(raw: string): string {
  return raw.trim().toLowerCase();
}

export function compareLemmas(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}
