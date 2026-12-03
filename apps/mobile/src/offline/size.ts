/**
 * The pack size a learner sees before downloading (`03 PA-6`). Whole kilobytes under
 * a megabyte, one decimal above, always rounded UP, so the label never promises less
 * data than the download costs. The number goes to the catalogue as a number, so
 * Bangla digits apply (`04 §4.3`).
 */
const KB = 1024;
const MB = KB * KB;

export interface SizeLabel {
  readonly key: 'offline.sizeKb' | 'offline.sizeMb';
  readonly n: number;
}

export function packSizeLabel(bytes: number): SizeLabel {
  if (bytes < MB) return { key: 'offline.sizeKb', n: Math.max(1, Math.ceil(bytes / KB)) };
  return { key: 'offline.sizeMb', n: Math.ceil((bytes / MB) * 10) / 10 };
}
