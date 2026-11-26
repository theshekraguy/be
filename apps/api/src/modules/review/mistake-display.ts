import { type LocalisedText, LocalisedText as LocalisedTextSchema } from '@boro/schemas';

/**
 * Display strings for one ledger row (`03 RV-2`).
 *
 * The stored jsonb is the learner's own answer and the item's own key — not copy
 * the server wrote (I1). Ids become the text on the exercise; an id the payload
 * does not know stays the id, so a stale option is still readable.
 *
 * A sequence joins token texts with a space. A pair is `left – right` (en dash),
 * and pairs join with `, `. An expected `string[]` joins the same way with `, `.
 */

const PAIR = '\u2013';

export function mistakeDisplay(
  given: unknown,
  expected: unknown,
  payload: unknown,
): { readonly givenAnswer: string; readonly expectedAnswer: string } {
  const labels = labelsOf(payload);
  return {
    givenAnswer: renderAnswer(given, labels),
    expectedAnswer: renderAnswer(expected, labels),
  };
}

/**
 * The exercise prompt on the payload, or `null` when missing or not bilingual.
 * Never trust the jsonb shape — `LocalisedTextSchema.safeParse` is the gate.
 */
export function mistakePromptOf(payload: unknown): LocalisedText | null {
  if (payload === null || typeof payload !== 'object' || !('prompt' in payload)) {
    return null;
  }
  const parsed = LocalisedTextSchema.safeParse((payload as { prompt?: unknown }).prompt);
  return parsed.success ? parsed.data : null;
}

function labelsOf(payload: unknown): Map<string, string> {
  const labels = new Map<string, string>();
  if (payload === null || typeof payload !== 'object') return labels;
  const source = payload as Record<string, unknown>;
  // `tiles` is what `tap_build` stores; `tokens` is the name the display rule uses.
  for (const key of ['options', 'left', 'right', 'tiles', 'tokens', 'chips']) {
    const list = source[key];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (item === null || typeof item !== 'object') continue;
      const row = item as { id?: unknown; text?: unknown; textBn?: unknown };
      if (typeof row.id !== 'string' || labels.has(row.id)) continue;
      const text = typeof row.text === 'string' ? row.text : undefined;
      const textBn = typeof row.textBn === 'string' ? row.textBn : undefined;
      const label = text ?? textBn;
      if (label !== undefined) labels.set(row.id, label);
    }
  }
  return labels;
}

function renderAnswer(value: unknown, labels: Map<string, string>): string {
  if (typeof value === 'string') return labels.get(value) ?? value;
  if (Array.isArray(value)) return joinIds(value, labels, ', ');
  if (value === null || typeof value !== 'object') return '';
  const answer = value as Record<string, unknown>;
  switch (answer.kind) {
    case 'option':
      return typeof answer.optionId === 'string'
        ? (labels.get(answer.optionId) ?? answer.optionId)
        : '';
    case 'chip': {
      const id =
        typeof answer.chipId === 'string'
          ? answer.chipId
          : typeof answer.optionId === 'string'
            ? answer.optionId
            : '';
      return id === '' ? '' : (labels.get(id) ?? id);
    }
    case 'text':
      return typeof answer.text === 'string' ? answer.text : '';
    case 'sequence':
      return Array.isArray(answer.tokenIds) ? joinIds(answer.tokenIds, labels, ' ') : '';
    case 'pairs':
      return answer.pairs !== null &&
        typeof answer.pairs === 'object' &&
        !Array.isArray(answer.pairs)
        ? renderPairs(answer.pairs, labels)
        : '';
    default:
      return '';
  }
}

function joinIds(ids: readonly unknown[], labels: Map<string, string>, sep: string): string {
  return ids
    .filter((id): id is string => typeof id === 'string')
    .map((id) => labels.get(id) ?? id)
    .join(sep);
}

function renderPairs(pairs: object, labels: Map<string, string>): string {
  return Object.entries(pairs)
    .map(([left, right]) => {
      const rightId = typeof right === 'string' ? right : '';
      const leftText = labels.get(left) ?? left;
      const rightText = rightId === '' ? '' : (labels.get(rightId) ?? rightId);
      return `${leftText} ${PAIR} ${rightText}`;
    })
    .join(', ');
}
