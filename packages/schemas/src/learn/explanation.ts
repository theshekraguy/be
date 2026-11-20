import { z } from 'zod';
import { LocalisedText, Uuid } from '../common/primitives.js';

/**
 * "বুঝিয়ে দাও" — `02 §5.3`, AQ28.
 *
 * `rule` is both locales or the read is 404 (I1). `examples` is the jsonb the
 * author stored, after invalid entries are dropped. `bdErrorWarning` is null when
 * either locale is missing: the sheet still opens on the rule.
 */
export const ExplanationExample = z.object({
  bn: z.string().min(1),
  en: z.string().min(1),
});
export type ExplanationExample = z.infer<typeof ExplanationExample>;

export const Explanation = z.object({
  id: Uuid,
  skillId: Uuid,
  tier: z.union([z.literal(1), z.literal(2)]),
  rule: LocalisedText,
  examples: z.array(ExplanationExample),
  bdErrorWarning: LocalisedText.nullable(),
});
export type Explanation = z.infer<typeof Explanation>;
