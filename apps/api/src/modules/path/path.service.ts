import { pathStatuses } from '@boro/learning-engine';
import { PathResponse, type LocalisedText } from '@boro/schemas';
import { loadPath, type Database } from '@boro/db';
import { parseOwnResponse } from '../learn/learn.service.js';

/**
 * The unit map — ring 2. `03 PA-1`, AQ15. Node states come from the engine
 * (`pathStatuses`, P60) in the same order the home screen's next lesson uses.
 */
export class PathService {
  constructor(private readonly db: Database) {}

  async path(userId: string): Promise<PathResponse> {
    const { units, titles } = await loadPath(this.db, userId);
    const statuses = pathStatuses(
      units.flatMap((u) => u.lessons.map((l) => ({ id: l.id, completed: l.timesCompleted > 0 }))),
    );
    // A title shows only when both languages exist (I1: never one language alone).
    const title = (id: string): LocalisedText | null => {
      const t = titles.get(id);
      return t?.bn !== undefined && t.en !== undefined ? { bn: t.bn, en: t.en } : null;
    };
    let currentLessonId: string | null = null;
    for (const [id, s] of statuses) if (s === 'current') currentLessonId = id;
    return parseOwnResponse(PathResponse, {
      units: units.map((u) => ({
        id: u.id,
        ordinal: u.ordinal,
        cefr: u.cefr,
        icon: u.icon,
        colorToken: u.colorToken,
        title: title(u.id),
        lessons: u.lessons.map((l) => ({
          id: l.id,
          ordinal: l.ordinal,
          kind: l.kind,
          estimatedMinutes: l.estimatedMinutes,
          status: statuses.get(l.id) ?? 'locked',
          timesCompleted: l.timesCompleted,
          title: title(l.id),
        })),
      })),
      currentLessonId,
    });
  }
}
