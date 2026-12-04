import { sql } from 'drizzle-orm';
import { exercises } from '../schema/curriculum.js';

/**
 * How many characters the expected answer has, when the key's `correct` is one
 * string (a typed gap); null otherwise. Only the length is selected, so a learner
 * read that does not grade still never loads the answer itself. The API sends it as
 * `gapLength` for a typed `fill_blank`/`word_form`, so the gap is drawn that wide
 * (`24 §5` P112).
 */
export const answerLengthColumn = sql<
  number | null
>`case when jsonb_typeof(${exercises.answerKey}->'correct') = 'string' then char_length(${exercises.answerKey}->>'correct') end`;
