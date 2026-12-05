import type { LocalisedText } from '@boro/schemas';

/**
 * The instruction line of each generated item. Learner-visible, so bilingual (I1) and in
 * the তুমি register (`21 §6`). No doc fixes this copy: it follows the one precedent, the
 * seeded `mcq_text` item in `packages/db/src/seed/mvp.ts`, and like everything the
 * generator writes it is a draft a human reviews (I6, `09 §5.2`).
 * TODO(spec): the founder's wording for each instruction (`09 §11` NQ7).
 */
export const PROMPTS = {
  mcqText: (gloss: string): LocalisedText => ({
    bn: `"${gloss}"-এর ইংরেজি কোনটি?`,
    en: `Which English word means "${gloss}"?`,
  }),
  mcqAudio: { bn: 'শুনে সঠিক অর্থটি বেছে নাও', en: 'Listen and choose the meaning' },
  matchPairs: { bn: 'জোড়া মেলাও', en: 'Match the pairs' },
  tapBuild: { bn: 'বাক্যটি ইংরেজিতে সাজাও', en: 'Build the sentence in English' },
  typeTranslateEn: { bn: 'ইংরেজিতে লেখো', en: 'Write this in English' },
  fillBlank: { bn: 'খালি জায়গায় সঠিক শব্দটি বসাও', en: 'Fill in the blank' },
  /** The showcase seed's wording (`packages/db/src/seed/showcase.ts`), the one precedent. */
  wordForm: { bn: 'বন্ধনীর শব্দটির সঠিক রূপ লেখো', en: 'Write the correct form of the word' },
  dictation: { bn: 'যা শুনছ তা লেখো', en: 'Type what you hear' },
  errorCorrect: { bn: 'ভুলটি খুঁজে ঠিক করো', en: 'Find and fix the mistake' },
  mnemonicRecall: {
    bn: 'মনে রাখার কৌশলটি দেখে শব্দটি লেখো',
    en: 'Write the word this memory trick is for',
  },
} as const satisfies Record<string, LocalisedText | ((gloss: string) => LocalisedText)>;
