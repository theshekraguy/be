#!/usr/bin/env node
/**
 * Splits the single schema file `drizzle-kit pull` produces into one file per
 * `06-DATABASE.md` section, which is where CLAUDE.md §5 says schema files live
 * (`packages/db/src/schema/<domain>.ts`).
 *
 * This is a codegen step, not a hand-edit: re-running it after a re-pull reproduces
 * the same output, so the SQL stays the source of truth (`06 §0`).
 *
 * Usage: node tools/split-schema.mjs <pulled-schema.ts>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'packages/db/src/schema');
const DOC = join(ROOT, 'docs/06-DATABASE.md');

/** Each `06` section becomes a file, with a one-line note on what it holds and why. */
const DOMAINS = {
  '2. Identity, accounts, devices': ['identity', 'Identity, accounts and devices — `06 §2`.'],
  '3. Translations (multi-L1 foundation)': [
    'translations',
    'Translations — `06 §3`. Learner-facing text lives HERE, never in a `*_bn`\n * column, which is what keeps multi-L1 possible (`05 §6`, and a CLAUDE.md §7 trap).',
  ],
  '4. Curriculum graph': [
    'curriculum',
    'The curriculum graph — `06 §4`. The Path, the Labs and Journeys are three views\n * over this one graph, not three curricula (`PLAN.md §4`).',
  ],
  '5. Journeys': ['journeys', 'Journeys — `06 §5`. Deferred to v0.2; the tables exist as the hook (`20 §4`).'],
  '6. Assessment: exams and attempts': [
    'assessment',
    'Exams and attempts — `06 §6`. Deferred to v0.3; kept as the hook (`20 §4`).',
  ],
  '7. Learning state': [
    'learning',
    'Learning state — `06 §7`, including the SRS card store that I3 makes the single\n * memory engine behind every feature.',
  ],
  '8. Gamification, the Forest & Tournaments': [
    'gamification',
    'Gamification, the Underwater Forest and Tournaments — `06 §8`.\n *\n * The Forest ships in full in v0.1 (`20 §3.3`); tournaments and leagues are v0.2\n * with their schema already in place (`20 §4`).',
  ],
  '9. Social': ['social', 'Social — `06 §9`. Deferred to v0.2; `follows`/`blocks`/`user_reports` are the hook.'],
  '10. Certificates': [
    'certificates',
    'Certificates — `06 §10`. Deferred to v0.3 (I9 makes them expensive to do honestly).',
  ],
  '11. Billing': [
    'billing',
    'Billing — `06 §11`. v0.1 has no payments (`20 §2`), but `entitlements` is written\n * (free tier only) and `ad_events` carries the SSV-verified rewarded-ad records that\n * I8 requires before granting anything.',
  ],
  '12. Notifications, analytics, admin': ['ops', 'Notifications, analytics and admin — `06 §12`.'],
};

/** Postgres types drizzle-kit cannot parse; declared properly in `schema/types.ts`. */
const CUSTOM_TYPES = { citext: 'citext', bytea: 'bytea', int4range: 'int4range', tsvector: 'tsvector' };

/** Which `06` section each table is defined in. */
function tableSections() {
  const doc = readFileSync(DOC, 'utf8');
  const map = {};
  let section = null;
  let inSql = false;
  for (const line of doc.split('\n')) {
    if (line.startsWith('## ')) section = line.slice(3).trim();
    if (line.startsWith('```sql')) { inSql = true; continue; }
    if (line.startsWith('```')) { inSql = false; continue; }
    if (!inSql) continue;
    const m = /^\s*CREATE TABLE (?:IF NOT EXISTS )?([a-z0-9_]+)/.exec(line);
    if (m) map[m[1]] = section;
  }
  return map;
}

/**
 * Only the names actually CALLED as `name(`, never `.name(` and never a bare mention.
 *
 * Matching `name<` too would be wrong: `check('…', sql`tier <= 3`)` makes the `tier`
 * enum import look used when the `tier` there is an unrelated smallint column.
 */
function usedFrom(names, body) {
  return names.filter((n) => new RegExp(`(?<![.\\w])${n}\\s*\\(`).test(body));
}

function repairCodegen(body) {
  const used = new Set();
  const lines = [];
  let pendingType = null;
  for (const line of body.split('\n')) {
    const todo = /\/\/ TODO: failed to parse database type '(\w+)'/.exec(line);
    if (todo) { pendingType = todo[1]; continue; }
    if (pendingType && line.includes('unknown(')) {
      const target = CUSTOM_TYPES[pendingType];
      if (!target) throw new Error(`unmapped Postgres type ${pendingType}`);
      lines.push(line.replace('unknown(', `${target}(`));
      used.add(target);
      pendingType = null;
      continue;
    }
    lines.push(line);
  }
  let text = lines.join('\n');
  // drizzle-kit emits `DEFAULT ''` as `.default(')`, an unterminated string literal.
  text = text.replaceAll(".default(')", ".default('')");
  // The dimension is lost when introspecting a box without pgvector, where `06 §0`'s
  // `vector` DOMAIN shim stands in. `06 §4.3` declares vector(768) on both columns.
  text = text.replaceAll('embedding: vector(),', 'embedding: vector({ dimensions: 768 }),');
  return { text, used };
}

function main() {
  const pulled = process.argv[2];
  if (!pulled) throw new Error('usage: node tools/split-schema.mjs <pulled-schema.ts>');
  const src = readFileSync(pulled, 'utf8');
  const sections = tableSections();

  // Split into prelude (imports + enums) and one chunk per table.
  const prelude = [];
  const chunks = [];
  let cur = null;
  for (const line of src.split('\n')) {
    const m = /^export const (\w+) = pgTable\("([a-z0-9_]+)"/.exec(line);
    if (m) {
      if (cur) chunks.push(cur);
      cur = { varName: m[1], table: m[2], lines: [line] };
    } else if (cur) cur.lines.push(line);
    else prelude.push(line);
  }
  if (cur) chunks.push(cur);

  const preludeText = prelude.join('\n');
  const coreNames = /import \{([^}]*)\} from "drizzle-orm\/pg-core"/
    .exec(preludeText)[1].split(',').map((s) => s.trim()).filter(Boolean);
  const enumLines = prelude.filter((l) => l.startsWith('export const') && l.includes('pgEnum('));
  const enumNames = enumLines.map((l) => /^export const (\w+)/.exec(l)[1]);

  writeFileSync(join(OUT, 'enums.ts'), `/**
 * Postgres ENUM types — \`06 §0\`: enums for closed, stable sets; \`text\` + CHECK for
 * sets likely to grow. GENERATED by \`drizzle-kit pull\` from the schema that
 * \`migrations/0001_initial.sql\` applies, so these cannot disagree with the database.
 *
 * Adding a value is a migration, not an edit here. For \`exercises.type\` in
 * particular, the DB CHECK, the Zod enum in \`@boro/schemas\` and the table in
 * \`02 §5.2\` move together or not at all (CLAUDE.md §3.5).
 */

import { pgEnum } from 'drizzle-orm/pg-core';

${enumLines.join('\n')}
`);

  const varDomain = {};
  for (const c of chunks) varDomain[c.varName] = DOMAINS[sections[c.table]][0];
  // The three partitioned parents drizzle-kit omits are hand-written in their own file.
  Object.assign(varDomain, {
    exerciseAttempts: 'partitioned',
    analyticsEvents: 'partitioned',
    notificationSends: 'partitioned',
  });

  const byDomain = new Map();
  for (const c of chunks) {
    const dom = DOMAINS[sections[c.table]][0];
    if (!byDomain.has(dom)) byDomain.set(dom, []);
    byDomain.get(dom).push(c);
  }

  for (const [dom, items] of byDomain) {
    const desc = DOMAINS[sections[items[0].table]][1];
    const { text: body, used: customUsed } = repairCodegen(
      items.map((c) => c.lines.join('\n').trimEnd()).join('\n'),
    );

    const defined = new Set([...body.matchAll(/^export const (\w+) = pgTable/gm)].map((m) => m[1]));
    // `table` is the callback parameter of a self-referencing FK, not another table.
    const referenced = new Set(
      [...body.matchAll(/foreignColumns: \[(\w+)\./g)].map((m) => m[1]).filter((v) => v !== 'table'),
    );
    const external = new Map();
    for (const v of [...referenced].filter((v) => !defined.has(v)).sort()) {
      const owner = varDomain[v];
      if (!owner) throw new Error(`${dom}: unknown table variable ${v}`);
      if (owner === dom) continue;
      if (!external.has(owner)) external.set(owner, []);
      external.get(owner).push(v);
    }

    let imports = `import { ${usedFrom(coreNames, body).join(', ')} } from 'drizzle-orm/pg-core';\n`;
    if (/\bsql`/.test(body)) imports += "import { sql } from 'drizzle-orm';\n";
    const usedEnums = usedFrom(enumNames, body);
    if (usedEnums.length) imports += `import { ${usedEnums.join(', ')} } from './enums.js';\n`;
    if (customUsed.size) imports += `import { ${[...customUsed].sort().join(', ')} } from './types.js';\n`;
    for (const [owner, vs] of [...external].sort()) {
      imports += `import { ${vs.sort().join(', ')} } from './${owner}.js';\n`;
    }

    writeFileSync(join(OUT, `${dom}.ts`), `/**
 * ${desc}
 *
 * GENERATED by \`drizzle-kit pull\` from the schema \`migrations/0001_initial.sql\`
 * applies, then split by \`tools/split-schema.mjs\`. Do not hand-edit a column:
 * change \`docs/06-DATABASE.md\`, re-run \`node tools/extract-schema.mjs\`, apply, and
 * re-pull. The SQL leads and the TypeScript follows, so the two cannot drift (\`06 §0\`).
 */

${imports}
${body}
`);
    console.log(`${dom.padEnd(14)} ${String(items.length).padStart(3)} tables`);
  }
}

main();
