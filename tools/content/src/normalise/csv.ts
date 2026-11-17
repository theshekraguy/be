import { parse } from 'csv-parse/sync';
import { stripBom } from '../text.js';

/** `bom` as well as our own strip: a doubled defence against `﻿Lemma`. */
export function parseCsv(text: string): string[][] {
  return parse(stripBom(text), {
    bom: true,
    relax_column_count: true,
    skip_empty_lines: true,
  });
}

export function columnIndex(header: readonly string[], name: string): number {
  const needle = name.toLowerCase();
  return header.findIndex((cell) => cell.trim().toLowerCase() === needle);
}

export function cellAt(row: readonly string[], index: number): string {
  if (index < 0) return '';
  return (row[index] ?? '').trim();
}
