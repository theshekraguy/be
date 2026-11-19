/**
 * Test fixture: a live placement exam (AQ19). Each call makes a NEW exam with its own
 * slug, so test files cannot see each other's forms. Items are live, exam-only
 * `mcq_text`, answered correctly by option `a`.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Database } from '../client.js';
import { examSectionPool, examSections, exams } from '../schema/assessment.js';
import { exercises } from '../schema/curriculum.js';

export async function seedPlacementExam(
  db: Database,
  opts: { readonly itemCount: number; readonly status?: 'live' | 'draft' },
): Promise<{ examId: string; exerciseIds: string[] }> {
  const examId = randomUUID();
  const sectionId = randomUUID();
  await db.insert(exams).values({
    id: examId,
    slug: `placement-test-${examId}`,
    kind: 'placement',
    band: 'beginner',
    titleKey: 'exam.placement',
    status: opts.status ?? 'live',
  });
  await db.insert(examSections).values({
    id: sectionId,
    examId,
    ordinal: 1,
    skillKey: 'vocabulary',
    itemCount: opts.itemCount,
  });
  const exerciseIds: string[] = [];
  // Inserted in REVERSE so the form order must come from `ordinal`, not insertion.
  for (let i = opts.itemCount; i >= 1; i--) {
    const id = randomUUID();
    await db.insert(exercises).values({
      id,
      type: 'mcq_text',
      ordinal: i,
      payload: {
        skillKey: 'vocabulary',
        prompt: { bn: `প্রশ্ন ${i}`, en: `Question ${i}` },
        options: [
          { id: 'a', text: 'right' },
          { id: 'b', text: 'wrong' },
          { id: 'c', text: 'also wrong' },
        ],
      },
      answerKey: { exerciseId: id, type: 'mcq_text', correct: 'a', alternates: [] },
      isExamOnly: true,
      status: 'live',
    });
    await db.insert(examSectionPool).values({ examSectionId: sectionId, exerciseId: id });
    exerciseIds.unshift(id);
  }
  return { examId, exerciseIds };
}

/** Archives every placement exam, so a test can start from "none live". */
export async function retirePlacementExams(db: Database): Promise<void> {
  await db.update(exams).set({ status: 'archived' }).where(eq(exams.kind, 'placement'));
}
