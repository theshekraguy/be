# 06 — Database Design

← back to [`PLAN.md`](../PLAN.md) · architecture in [`05-ARCHITECTURE.md`](05-ARCHITECTURE.md)

PostgreSQL 18 (16+ supported — see §0).  Drizzle ORM. Schema source of truth: `packages/db/src/schema/*.ts`. **This document is the
design spec; the Drizzle schema is the implementation. They must not diverge — a schema change requires a
PR that updates both.**

---

## 0. Conventions

| Convention | Rule |
|---|---|
| Table names | `snake_case`, plural (`lesson_sessions`) |
| Primary keys | `id uuid PRIMARY KEY DEFAULT uuidv7()` — **UUIDv7**: time-ordered (so B-tree inserts stay at the right edge), index-friendly, and no enumeration leak. ⚠️ **`uuidv7()` is built in only from PostgreSQL 18.** Verified: it does **not** exist in PG 16 (`ERROR: function uuidv7() does not exist`). On PG 16/17, either install the `pg_uuidv7` extension or define a shim and generate IDs in the application:<br>`CREATE FUNCTION uuidv7() RETURNS uuid LANGUAGE sql VOLATILE AS $$ SELECT gen_random_uuid() $$;` (a stopgap that loses time-ordering — prefer `pg_uuidv7` or app-side generation via the `uuid` npm package). |
| Timestamps | `timestamptz` always. `created_at`, `updated_at` on every mutable table. UTC only. |
| Soft delete | `deleted_at timestamptz` only where recovery matters (users, notes, content). Everything else hard-deletes. |
| Enums | Postgres `ENUM` types for closed, stable sets; `text` + CHECK for sets likely to grow |
| Money | `amount_minor bigint` + `currency char(3)`. Never `float`/`numeric` for money in transit. |
| JSON | `jsonb` for genuinely open shapes (exercise payloads, cosmetics, provider blobs). **Never** for anything we filter or join on at scale. |
| Append-only ledgers | `xp_events`, `gp_events`, `srs_reviews`, `wallet_transactions`, `audit_log`, `tree_word_journal` — INSERT only, no UPDATE/DELETE (the six `CLAUDE.md §5` names; `0002` enforces all six). Enforced by a trigger + a revoked UPDATE grant. |
| Idempotency | Any table written by an idempotent endpoint carries `idempotency_key text` with a partial unique index. |
| Multi-L1 | Learner-facing text is in `translations`, never in a `*_bn` column (see `05 §6`). Exception: `words.lemma` (always English) and admin-only fields. |
| Naming of FKs | `<referenced_table_singular>_id` |
| Indexes | Every FK whose parent delete CASCADEs or SETs NULL gets an index (`migrations/0006_fk_indexes.sql` added the 73 the SQL below lacks). A NO ACTION FK gets one only where a real query makes the reverse lookup, with a `§16` row (DBQ1). Every list query documented here has a matching composite index. |
| Partitioning | `exercise_attempts`, `analytics_events`, `notification_sends` are **range-partitioned by month** from day one (cheap now, impossible to retrofit cheaply). |
| **Execution order** | The SQL in this document is written to execute **top to bottom** in one pass — that is what makes it machine-verifiable (`PLAN.md §10`). Where a table legitimately needs to reference one defined later (`tournaments.host_ad_event_id` → `ad_events`), declare the column without the FK and add the constraint by `ALTER TABLE` at the later definition site. **Do not reorder sections to fix a forward reference**, and do not silently drop the FK. |

### Extensions required

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;     -- gen_random_bytes for codes
CREATE EXTENSION IF NOT EXISTS pg_trgm;      -- fuzzy word/note search
CREATE EXTENSION IF NOT EXISTS vector;       -- pgvector: mnemonic dedupe, similarity
CREATE EXTENSION IF NOT EXISTS btree_gin;
CREATE EXTENSION IF NOT EXISTS citext;       -- case-insensitive email/username
```

---

## 1. Entity map

```
                            ┌──────────┐
                            │  users   │
                            └────┬─────┘
    ┌────────────┬───────────────┼───────────────┬──────────────┬─────────────┐
    │            │               │               │              │             │
┌───▼────┐ ┌─────▼──────┐ ┌──────▼───────┐ ┌─────▼──────┐ ┌─────▼─────┐ ┌────▼─────┐
│ auth_  │ │ user_      │ │ enrollments  │ │ srs_cards  │ │ streaks   │ │subscrip- │
│identit.│ │ profiles   │ │ lesson_prog  │ │ srs_reviews│ │ xp_events │ │ tions    │
│devices │ │ settings   │ │ unit_prog    │ │ user_words │ │ gp_events │ │ payments │
│sessions│ │ ability_   │ │ journey_enr  │ │ mistakes   │ │ hearts    │ │entitlem. │
│        │ │ estimates  │ │ exam_attempts│ │ phoneme_m. │ │ wallet    │ │          │
└────────┘ └────────────┘ └──────┬───────┘ └────────────┘ └─────┬─────┘ └──────────┘
                                 │                              │
                    ┌────────────▼────────────┐    ┌────────────▼────────────┐
                    │   CURRICULUM GRAPH      │    │   FOREST                │
                    │ courses → units →       │    │ user_forests → trees →  │
                    │ lessons → exercises     │    │ tree_word_journal       │
                    │ skills  words→senses    │    └─────────────────────────┘
                    │ stories passages tracks │
                    │ prompts rubrics         │    ┌─────────────────────────┐
                    │ exams → exam_items      │    │   SOCIAL                │
                    │ journeys → journey_items│    │ follows blocks reports  │
                    └─────────────────────────┘    │ leagues league_members  │
                                                   │ duels buddies           │
                                                   └─────────────────────────┘
```

---

## 2. Identity, accounts, devices

```sql
CREATE TYPE user_status AS ENUM ('active','suspended','deleted');
CREATE TYPE band        AS ENUM ('beginner','medium','advanced');
CREATE TYPE cefr_level  AS ENUM ('pre_A1','A1','A2','B1','B2','C1','C2');
CREATE TYPE tier        AS ENUM ('free','super');

CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  username        citext UNIQUE,                   -- nullable until chosen
  phone_e164      text   UNIQUE,                   -- '+8801XXXXXXXXX'
  phone_verified_at timestamptz,
  email           citext UNIQUE,
  email_verified_at timestamptz,
  password_hash   text,                            -- argon2id; null for OTP/social-only
  status          user_status NOT NULL DEFAULT 'active',
  token_version   integer NOT NULL DEFAULT 1,      -- bump to invalidate all access tokens
  birth_year      smallint,                        -- age gate; year only (less PII)
  is_minor        boolean NOT NULL DEFAULT false,  -- derived at signup, re-evaluated yearly
  country_code    char(2) NOT NULL DEFAULT 'BD',
  ui_locale       text    NOT NULL DEFAULT 'bn-BD',
  timezone        text    NOT NULL DEFAULT 'Asia/Dhaka',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  last_active_at  timestamptz,
  deleted_at      timestamptz,
  CONSTRAINT users_identity_present CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL)
);
CREATE INDEX users_last_active_idx ON users (last_active_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX users_username_trgm   ON users USING gin (username gin_trgm_ops);

CREATE TABLE user_profiles (
  user_id        uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name   text NOT NULL,
  -- Ilu customiser: {fin, pattern, accessory, colorway}. Cosmetics only, and the
  -- avatar is IDENTITY, not progress — it does not change with level.
  -- The learner's hilsha RANK is deliberately NOT stored anywhere: it is derived
  -- from `band` + `sub_level` by hilshaRank() (07 §4.7) so it can never drift out
  -- of sync. Do not add a `rank` or `ilu_stage` column (04 §1.2.2).
  avatar_config  jsonb NOT NULL DEFAULT '{}',
  avatar_url     text,                         -- optional uploaded photo (moderated)
  bio            text,
  learning_goal  text,                         -- 'exam'|'job'|'ielts'|'travel'|'general'
  band           band       NOT NULL DEFAULT 'beginner',
  sub_level      smallint   NOT NULL DEFAULT 1 CHECK (sub_level BETWEEN 1 AND 5),
  cefr_estimate  cefr_level NOT NULL DEFAULT 'pre_A1',
  theta_overall  real       NOT NULL DEFAULT -1.5,
  daily_goal_xp  integer    NOT NULL DEFAULT 50,
  profile_visibility text   NOT NULL DEFAULT 'friends'
                     CHECK (profile_visibility IN ('public','friends','private')),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_settings (
  user_id          uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  audio_variety    text NOT NULL DEFAULT 'en-GB',
  numerals         text NOT NULL DEFAULT 'latin' CHECK (numerals IN ('latin','bengali')),
  data_saver       text NOT NULL DEFAULT 'on'    CHECK (data_saver IN ('off','on','wifi_only')),
  audio_quality    text NOT NULL DEFAULT 'standard' CHECK (audio_quality IN ('low','standard','high')),
  lite_mode        text NOT NULL DEFAULT 'auto'  CHECK (lite_mode IN ('auto','on','off')),
  theme            text NOT NULL DEFAULT 'system',
  sound_effects    boolean NOT NULL DEFAULT true,
  haptics          boolean NOT NULL DEFAULT true,
  reminder_time    time,                          -- null = smart send-time
  quiet_hours      int4range,                     -- [23,7) local hours
  contact_matching boolean NOT NULL DEFAULT false,
  leaderboard_opt_in boolean NOT NULL DEFAULT true,
  vacation_until   date,                          -- Super: suspends streak & wilt
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TYPE auth_provider AS ENUM ('phone','email','google','apple','guest');

CREATE TABLE auth_identities (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      auth_provider NOT NULL,
  provider_uid  text NOT NULL,            -- phone, email, sub claim, or device install id
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_uid)
);
CREATE INDEX auth_identities_user_idx ON auth_identities (user_id);

CREATE TABLE devices (
  id                uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id           uuid REFERENCES users(id) ON DELETE CASCADE,
  install_id        text NOT NULL UNIQUE,  -- client-generated, stable across logouts
  platform          text NOT NULL CHECK (platform IN ('ios','android','web')),
  app_version       text,
  os_version        text,
  model             text,
  total_memory_mb   integer,               -- drives lite-mode detection
  push_token        text,
  push_token_valid  boolean NOT NULL DEFAULT true,
  locale            text,
  timezone          text,
  tz_offset_minutes smallint,
  last_seen_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX devices_user_idx  ON devices (user_id);
CREATE INDEX devices_push_idx  ON devices (user_id) WHERE push_token IS NOT NULL AND push_token_valid;

CREATE TABLE refresh_tokens (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id     uuid NOT NULL,              -- rotation family; reuse detection revokes the family
  token_hash    bytea NOT NULL UNIQUE,      -- sha256 of the opaque token
  device_id     uuid REFERENCES devices(id) ON DELETE SET NULL,
  issued_at     timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  rotated_at    timestamptz,
  revoked_at    timestamptz,
  revoke_reason text
);
CREATE INDEX refresh_tokens_user_idx   ON refresh_tokens (user_id) WHERE revoked_at IS NULL;
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);

CREATE TABLE otp_challenges (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  phone_e164   text NOT NULL,
  code_hash    bytea NOT NULL,
  attempts     smallint NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  consumed_at  timestamptz,
  request_ip   inet
);
CREATE INDEX otp_phone_idx ON otp_challenges (phone_e164, created_at DESC);
```

> **Guests — `users.is_guest boolean NOT NULL DEFAULT false`** and a changed `users_identity_present`
> are added by `migrations/0005_guest_users.sql`, not by the SQL above (DBQ6, `§17`). A guest is the
> one user allowed neither an email nor a phone (`CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL
> OR is_guest)`), and a second CHECK, `users_guest_has_no_identity`, forbids a guest that has either —
> so the UPDATE that gives a guest an email must clear the flag in the same statement. A guest is
> upgraded IN PLACE on sign-up (`03 ON-6`): its `users.id` never changes, so nothing it earned moves.
> It lives in its own migration because `0001` is extracted from this document and checksum-locked.

---

## 3. Translations (multi-L1 foundation)

```sql
-- Every learner-facing string that belongs to a CONTENT entity lives here.
-- UI chrome strings live in packages/i18n, not in the database.
CREATE TABLE translations (
  entity_type text NOT NULL,        -- 'word_sense','skill','lesson','unit','exercise','prompt',...
  entity_id   uuid NOT NULL,
  locale      text NOT NULL,        -- 'bn-BD','en','hi-IN',...
  field       text NOT NULL,        -- 'gloss','title','explanation','instruction','hint',...
  value       text NOT NULL,
  status      text NOT NULL DEFAULT 'live' CHECK (status IN ('draft','review','live')),
  updated_by  uuid REFERENCES users(id),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id, locale, field)
);
CREATE INDEX translations_entity_idx ON translations (entity_type, entity_id);
CREATE INDEX translations_value_trgm ON translations USING gin (value gin_trgm_ops);
```

> **Agent note:** read paths must hydrate translations in a single batched query per request
> (`WHERE (entity_type, entity_id) IN (...) AND locale = ANY($locales)`), with a Redis cache keyed by
> `tr:{entity_type}:{entity_id}:{locale}:{content_version}`. Never N+1 this.

---

## 4. Curriculum graph

### 4.1 Courses, units, lessons

```sql
CREATE TYPE content_status AS ENUM ('draft','in_review','live','archived');

CREATE TABLE courses (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  slug          text UNIQUE NOT NULL,            -- 'bn-en-main'
  source_locale text NOT NULL DEFAULT 'bn-BD',
  target_locale text NOT NULL DEFAULT 'en',
  title_key     text NOT NULL,
  status        content_status NOT NULL DEFAULT 'draft',
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE units (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  course_id    uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  slug         text NOT NULL,
  ordinal      integer NOT NULL,                 -- position on the Path
  band         band NOT NULL,
  cefr         cefr_level NOT NULL,
  theme_key    text,                             -- 'bazaar','family',...
  icon         text,
  color_token  text,
  status       content_status NOT NULL DEFAULT 'draft',
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_id, slug),
  UNIQUE (course_id, ordinal)
);
CREATE INDEX units_course_band_idx ON units (course_id, band, ordinal);

CREATE TYPE lesson_kind AS ENUM ('lesson','story','speaking_spot','checkpoint','review');

CREATE TABLE lessons (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  unit_id         uuid NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  slug            text NOT NULL,
  ordinal         integer NOT NULL,
  kind            lesson_kind NOT NULL DEFAULT 'lesson',
  estimated_minutes smallint NOT NULL DEFAULT 6,
  new_item_ratio  real NOT NULL DEFAULT 0.7 CHECK (new_item_ratio BETWEEN 0 AND 1),
  hearts_enabled  boolean NOT NULL DEFAULT true,
  current_version integer NOT NULL DEFAULT 1,
  status          content_status NOT NULL DEFAULT 'draft',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (unit_id, slug),
  UNIQUE (unit_id, ordinal)
);

-- Immutable published snapshots. A learner's progress always points at a VERSION,
-- so editing content never corrupts or invalidates history (05 §8.3).
CREATE TABLE lesson_versions (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  lesson_id   uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  version     integer NOT NULL,
  payload     jsonb NOT NULL,          -- fully resolved lesson: exercises, words, explanations
  checksum    bytea NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid REFERENCES users(id),
  UNIQUE (lesson_id, version)
);
CREATE INDEX lesson_versions_lesson_idx ON lesson_versions (lesson_id, version DESC);

-- Objectives are rows (not jsonb) because the admin UI edits and reorders them.
CREATE TABLE lesson_objectives (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  lesson_id  uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  ordinal    smallint NOT NULL,
  key        text NOT NULL            -- translated via translations('lesson_objective', id, …)
);
```

### 4.2 Skills (grammar topics)

```sql
CREATE TABLE skills (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  course_id      uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  slug           text NOT NULL,                  -- 'articles-a-an-the'
  skill_group    text NOT NULL,                  -- 'grammar'|'pronunciation'|'discourse'
  band           band NOT NULL,
  cefr           cefr_level NOT NULL,
  -- BD-specific pedagogy (02 §7.2): priority ranks the teaching order by L1 damage,
  -- NOT by textbook order.
  l1_priority    smallint,                       -- 1 = highest damage for Bangla speakers
  cefrj_ref      text,                           -- CEFR-J Grammar Profile item id, for traceability
  prerequisites  uuid[] NOT NULL DEFAULT '{}',   -- other skill ids
  status         content_status NOT NULL DEFAULT 'draft',
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_id, slug)
);
CREATE INDEX skills_priority_idx ON skills (course_id, l1_priority NULLS LAST);

-- The "বুঝিয়ে দাও" content. Tiered so a second mistake gets a SIMPLER explanation (02 §5.3).
CREATE TABLE skill_explanations (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  skill_id   uuid NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  tier       smallint NOT NULL CHECK (tier IN (1,2)),  -- 1 = standard, 2 = simpler
  rule_key   text NOT NULL,
  examples   jsonb NOT NULL DEFAULT '[]',   -- [{en, bn, audioId}]
  bd_error_warning_key text,                -- the common BD mistake for this topic
  status     content_status NOT NULL DEFAULT 'draft',
  UNIQUE (skill_id, tier)
);

CREATE TABLE lesson_skills (
  lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  skill_id  uuid NOT NULL REFERENCES skills(id)  ON DELETE CASCADE,
  role      text NOT NULL DEFAULT 'teaches' CHECK (role IN ('teaches','reviews')),
  PRIMARY KEY (lesson_id, skill_id)
);
```

### 4.3 Lexicon: words, senses, examples, mnemonics

```sql
CREATE TABLE words (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  lemma           text NOT NULL,                      -- always English
  pos             text[] NOT NULL DEFAULT '{}',       -- ['noun','verb']
  cefr            cefr_level,
  band            band,
  frequency_rank  integer,                            -- derived from NGSL + corpus
  ngsl_rank       integer,                            -- provenance: NGSL 1.2 (CC BY-SA 4.0)
  cefrj_level     text,                               -- provenance: CEFR-J Vocabulary Profile v1.5
  ipa_gb          text,
  ipa_us          text,
  syllabification text,                               -- 're·luc·tant'
  stress_pattern  text,                               -- '0100' (CMUdict-derived)
  audio_gb_id     uuid,
  audio_us_id     uuid,
  word_family     text[] NOT NULL DEFAULT '{}',
  embedding       vector(768),                        -- similarity & dedupe
  status          content_status NOT NULL DEFAULT 'draft',
  source          text NOT NULL DEFAULT 'curated'
                    CHECK (source IN ('curated','user_generated','imported')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lemma)
);
CREATE INDEX words_lemma_trgm  ON words USING gin (lemma gin_trgm_ops);
CREATE INDEX words_band_freq   ON words (band, frequency_rank NULLS LAST) WHERE status = 'live';
CREATE INDEX words_embedding   ON words USING hnsw (embedding vector_cosine_ops);

CREATE TABLE word_senses (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  word_id        uuid NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  ordinal        smallint NOT NULL,
  pos            text NOT NULL,
  def_simple_en  text NOT NULL,              -- OUR OWN simple definition (never copied)
  register       text DEFAULT 'neutral',     -- 'formal'|'neutral'|'informal'|'slang'
  synonyms       text[] NOT NULL DEFAULT '{}',
  antonyms       text[] NOT NULL DEFAULT '{}',
  collocations   text[] NOT NULL DEFAULT '{}',
  wordnet_ref    text,                       -- provenance (WordNet licence permits commercial use)
  status         content_status NOT NULL DEFAULT 'draft',
  UNIQUE (word_id, ordinal)
);
-- Bangla gloss lives in translations('word_sense', id, 'bn-BD', 'gloss')

CREATE TABLE word_examples (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  sense_id   uuid NOT NULL REFERENCES word_senses(id) ON DELETE CASCADE,
  ordinal    smallint NOT NULL,
  text_en    text NOT NULL,
  audio_id   uuid,
  cefr       cefr_level,
  status     content_status NOT NULL DEFAULT 'draft',
  UNIQUE (sense_id, ordinal)
);
-- Bangla translation in translations('word_example', id, 'bn-BD', 'text')

CREATE TYPE mnemonic_technique AS ENUM
  ('sound_alike','story','image','etymology','word_family','direct_map','contrast');

CREATE TABLE mnemonics (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  sense_id        uuid NOT NULL REFERENCES word_senses(id) ON DELETE CASCADE,
  locale          text NOT NULL DEFAULT 'bn-BD',   -- multi-L1 ready
  technique       mnemonic_technique NOT NULL,
  body            text NOT NULL,                   -- the Bangla mnemonic text
  bridge          text,                            -- the sound bridge: 'কন-সাইজ → কম সাইজ'
  hook_image_desc text,                            -- brief for the illustrator
  illustration_id uuid,
  embedding       vector(768),                     -- near-duplicate detection at authoring time
  quality_score   real,                            -- derived from votes, see §13
  helpful_votes   integer NOT NULL DEFAULT 0,
  not_helpful_votes integer NOT NULL DEFAULT 0,
  status          content_status NOT NULL DEFAULT 'draft',
  authored_by     uuid REFERENCES users(id),
  reviewed_by     uuid REFERENCES users(id),
  reviewed_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  -- One LIVE mnemonic per sense per locale; drafts may coexist.
  CONSTRAINT mnemonics_one_live EXCLUDE (sense_id WITH =, locale WITH =)
             WHERE (status = 'live')
);
CREATE INDEX mnemonics_quality_idx   ON mnemonics (quality_score NULLS LAST);
CREATE INDEX mnemonics_embedding_idx ON mnemonics USING hnsw (embedding vector_cosine_ops);
CREATE INDEX mnemonics_flagged_idx   ON mnemonics (sense_id)
  WHERE not_helpful_votes > 0;

-- Vocabulary packs: frequency / function / BD-context / exam (02 §6.2)
CREATE TABLE word_packs (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  slug       text UNIQUE NOT NULL,
  pack_type  text NOT NULL CHECK (pack_type IN ('frequency','function','bd_context','exam','collocation','phrasal')),
  band       band,
  title_key  text NOT NULL,
  icon       text,
  ordinal    integer NOT NULL DEFAULT 0,
  status     content_status NOT NULL DEFAULT 'draft'
);

CREATE TABLE word_pack_items (
  pack_id  uuid NOT NULL REFERENCES word_packs(id) ON DELETE CASCADE,
  word_id  uuid NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  ordinal  integer NOT NULL,
  PRIMARY KEY (pack_id, word_id)
);
CREATE INDEX word_pack_items_word_idx ON word_pack_items (word_id);

CREATE TABLE lesson_words (
  lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  word_id   uuid NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  sense_id  uuid REFERENCES word_senses(id) ON DELETE SET NULL,
  role      text NOT NULL DEFAULT 'teaches' CHECK (role IN ('teaches','reviews')),
  PRIMARY KEY (lesson_id, word_id)
);
```

### 4.4 Exercises

A live exercise always targets a sense or a skill (DBQ11 / EXT-1); drafts may omit both.
`skill_id` / `sense_id` stay nullable (`ON DELETE SET NULL`) — the rule is enforced at the
publish gate and the answer path, not by a table CHECK.

```sql
-- exercise_type is text + CHECK (not ENUM) because the catalogue grows (02 §5.2).
-- The authoritative list lives in packages/schemas/src/exerciseTypes.ts and MUST match this CHECK.
CREATE TABLE exercises (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  lesson_id     uuid REFERENCES lessons(id) ON DELETE CASCADE,  -- null = generated/lab-only pool
  type          text NOT NULL CHECK (type IN (
                  'mcq_text','mcq_image','mcq_audio','match_pairs','tap_build',
                  'type_translate_en','type_translate_bn','dictation','fill_blank',
                  'fill_blank_multi','word_form','error_correct','sentence_transform',
                  'order_paragraph','speak_repeat','speak_minimal_pair','speak_answer',
                  'speak_describe','speak_monologue','write_sentence','write_paragraph',
                  'write_essay','read_passage_q','listen_track_q','story_tap','shadow',
                  'label_image','mnemonic_recall','collocation_pick','adda_turn')),
  ordinal       integer,
  payload       jsonb NOT NULL,     -- type-specific; validated by Zod in packages/schemas
  answer_key    jsonb NOT NULL,     -- {correct, alternates[], tolerance, rubricId?}
  skill_id      uuid REFERENCES skills(id)      ON DELETE SET NULL,
  word_id       uuid REFERENCES words(id)       ON DELETE SET NULL,
  sense_id      uuid REFERENCES word_senses(id) ON DELETE SET NULL,
  target_phoneme text,              -- for speak_minimal_pair / pronunciation drills
  cefr          cefr_level,
  -- IRT parameters, calibrated from real response data (07 §4)
  irt_difficulty    real,           -- b
  irt_discrimination real DEFAULT 1.0, -- a
  -- Live quality telemetry, refreshed nightly (see §13)
  attempts_count    integer NOT NULL DEFAULT 0,
  correct_rate      real,
  abandon_rate      real,
  median_elapsed_ms integer,
  is_exam_only      boolean NOT NULL DEFAULT false,  -- exam bank is SEPARATE (02 §8.3)
  status        content_status NOT NULL DEFAULT 'draft',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exercises_lesson_idx  ON exercises (lesson_id, ordinal);
CREATE INDEX exercises_skill_idx   ON exercises (skill_id) WHERE status = 'live';
CREATE INDEX exercises_word_idx    ON exercises (word_id)  WHERE status = 'live';
CREATE INDEX exercises_phoneme_idx ON exercises (target_phoneme) WHERE target_phoneme IS NOT NULL;
-- Pool query for adaptive selection: by type+difficulty among live, non-exam items
CREATE INDEX exercises_pool_idx    ON exercises (type, irt_difficulty)
  WHERE status = 'live' AND is_exam_only = false;
-- Content-quality dashboard query (03 AD-6)
CREATE INDEX exercises_quality_idx ON exercises (correct_rate)
  WHERE status = 'live' AND attempts_count > 50;
```

### 4.5 Stories, passages, tracks, prompts, rubrics

```sql
CREATE TABLE stories (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  unit_id    uuid REFERENCES units(id) ON DELETE CASCADE,
  slug       text UNIQUE NOT NULL,
  band       band NOT NULL,
  cefr       cefr_level NOT NULL,
  setting_key text,                -- 'cng_ride','eid_shopping','bank','airport','call_center'
  cover_image_id uuid,
  status     content_status NOT NULL DEFAULT 'draft'
);

CREATE TABLE story_lines (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  story_id   uuid NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  ordinal    integer NOT NULL,
  speaker    text,
  text_en    text NOT NULL,
  audio_id   uuid,
  -- An inline comprehension question attached to this line (story_tap exercise)
  exercise_id uuid REFERENCES exercises(id) ON DELETE SET NULL,
  UNIQUE (story_id, ordinal)
);

CREATE TABLE reading_passages (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  slug        text UNIQUE NOT NULL,
  title_key   text NOT NULL,
  body_en     text NOT NULL,
  word_count  integer NOT NULL,
  band        band NOT NULL,
  cefr        cefr_level NOT NULL,
  genre       text,              -- 'news','notice','email','story','academic','ielts_academic','ielts_gt'
  topic_tags  text[] NOT NULL DEFAULT '{}',
  flesch_kincaid real,
  -- Licensing provenance is MANDATORY (invariant I5)
  source_kind text NOT NULL CHECK (source_kind IN ('original','public_domain','cc_by_sa','gov_public')),
  source_ref  text,              -- URL or citation when not original
  source_license text,
  status      content_status NOT NULL DEFAULT 'draft'
);

CREATE TABLE listening_tracks (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  slug        text UNIQUE NOT NULL,
  audio_id    uuid NOT NULL,
  transcript_en text NOT NULL,
  duration_ms integer NOT NULL,
  accent      text NOT NULL,     -- 'en-GB','en-US','en-AU','en-NZ','en-IN'
  speakers    smallint NOT NULL DEFAULT 1,
  speech_rate_wpm integer,
  band        band NOT NULL,
  cefr        cefr_level NOT NULL,
  ielts_part  smallint,          -- 1..4 when used in the IELTS Lab
  source_kind text NOT NULL CHECK (source_kind IN ('original_tts','original_human','public_domain','gov_public')),
  source_ref  text,
  status      content_status NOT NULL DEFAULT 'draft'
);

CREATE TABLE prompts (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  slug        text UNIQUE NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('speaking','writing')),
  sub_kind    text NOT NULL,     -- 'ielts_p1','ielts_p2','ielts_p3','ielts_task1','ielts_task2',
                                 -- 'email','paragraph','picture_describe','interview','free'
  body_key    text NOT NULL,
  support_image_id uuid,         -- chart for IELTS Task 1, picture for describe
  time_limit_s integer,
  min_words    integer,
  rubric_id    uuid,
  band        band NOT NULL,
  topic_tags  text[] NOT NULL DEFAULT '{}',
  model_answer_id uuid,
  status      content_status NOT NULL DEFAULT 'draft'
);

CREATE TABLE rubrics (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  slug        text UNIQUE NOT NULL,
  kind        text NOT NULL,     -- 'ielts_writing','ielts_speaking','general_writing','general_speaking'
  scale_min   smallint NOT NULL DEFAULT 0,
  scale_max   smallint NOT NULL DEFAULT 9,
  criteria    jsonb NOT NULL,    -- [{key, labelKey, weight, anchors:{0:'',3:'',6:'',9:''}}]
  status      content_status NOT NULL DEFAULT 'draft'
);

CREATE TABLE model_answers (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  prompt_id  uuid NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  target_band real,              -- e.g. 7.0
  body_en    text NOT NULL,
  annotations jsonb NOT NULL DEFAULT '[]',  -- [{start,end,noteKey}] — "why this is good"
  status     content_status NOT NULL DEFAULT 'draft'
);
```

### 4.6 Media assets

```sql
CREATE TABLE media_assets (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  kind         text NOT NULL CHECK (kind IN ('audio','image','video','lottie','pdf','atlas')),
  r2_key       text NOT NULL UNIQUE,
  mime         text NOT NULL,
  bytes        bigint NOT NULL,
  duration_ms  integer,
  width        integer,
  height       integer,
  checksum     bytea NOT NULL,
  -- audio-specific
  tts_voice    text,                 -- e.g. 'en-GB-SoniaNeural'
  tts_text     text,                 -- the exact text synthesised (dedupe key)
  quality_tier text CHECK (quality_tier IN ('low','standard','high')),
  variant_of   uuid REFERENCES media_assets(id) ON DELETE CASCADE,  -- quality variants
  source_kind  text NOT NULL DEFAULT 'generated'
                 CHECK (source_kind IN ('generated','human_recorded','licensed','public_domain','user_upload')),
  source_ref   text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
-- TTS dedupe: never synthesise the same text+voice+tier twice
CREATE UNIQUE INDEX media_tts_dedupe ON media_assets (tts_voice, quality_tier, md5(tts_text))
  WHERE kind = 'audio' AND tts_text IS NOT NULL;
```

### 4.7 L1 interference data (multi-L1, data-driven)

```sql
-- 02 §7.1 — the pronunciation moat, as DATA not hardcoded logic
CREATE TABLE l1_phoneme_interference (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  l1_locale     text NOT NULL DEFAULT 'bn-BD',
  target_ipa    text NOT NULL,          -- '/v/'
  substitute_ipa text NOT NULL,         -- '/b/'
  description_key text NOT NULL,
  articulation_tip_key text NOT NULL,   -- Bangla mouth-position guidance
  priority      smallint NOT NULL,      -- 0 = P0
  minimal_pairs jsonb NOT NULL DEFAULT '[]',   -- [{a:'van',b:'ban',audioA,audioB}]
  UNIQUE (l1_locale, target_ipa, substitute_ipa)
);

-- 02 §7.3 — the BD-English error corpus, used for error_correct generation,
-- cheap deterministic writing feedback, and the "ভুল ধরো" daily quest
CREATE TABLE l1_error_patterns (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  l1_locale     text NOT NULL DEFAULT 'bn-BD',
  category      text NOT NULL,          -- 'article','pronoun','agreement','preposition',...
  skill_id      uuid REFERENCES skills(id) ON DELETE SET NULL,
  wrong_form    text NOT NULL,          -- 'I am agree'
  correct_form  text NOT NULL,          -- 'I agree'
  match_regex   text,                   -- optional regex for the deterministic writing pass
  explanation_key text NOT NULL,
  frequency_rank integer,
  status        content_status NOT NULL DEFAULT 'draft'
);
CREATE INDEX l1_error_patterns_cat_idx ON l1_error_patterns (l1_locale, category);
```

---

## 5. Journeys

```sql
CREATE TABLE journeys (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  slug         text UNIQUE NOT NULL,     -- '3-months-to-pro','ielts-90','interview-30'
  title_key    text NOT NULL,
  duration_days integer NOT NULL,
  band_from    band NOT NULL,
  band_to      band,
  goal_tag     text,                     -- matches user_profiles.learning_goal
  is_premium   boolean NOT NULL DEFAULT false,
  hero_image_id uuid,
  ordinal      integer NOT NULL DEFAULT 0,
  status       content_status NOT NULL DEFAULT 'draft'
);

CREATE TABLE journey_days (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  journey_id  uuid NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
  day_number  integer NOT NULL,
  week_number integer NOT NULL,
  title_key   text,
  target_minutes smallint NOT NULL DEFAULT 15,
  UNIQUE (journey_id, day_number)
);

-- A journey day is a PLAYLIST over existing content (02 §4)
CREATE TABLE journey_items (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  journey_day_id uuid NOT NULL REFERENCES journey_days(id) ON DELETE CASCADE,
  ordinal       smallint NOT NULL,
  item_type     text NOT NULL CHECK (item_type IN
                  ('lesson','story','review','lab_session','prompt','exam','passage','track')),
  lesson_id     uuid REFERENCES lessons(id)          ON DELETE CASCADE,
  prompt_id     uuid REFERENCES prompts(id)          ON DELETE CASCADE,
  exam_id       uuid,
  passage_id    uuid REFERENCES reading_passages(id) ON DELETE CASCADE,
  track_id      uuid REFERENCES listening_tracks(id) ON DELETE CASCADE,
  lab_key       text,                 -- 'speaking','vocabulary',... for lab_session items
  target_count  smallint,             -- e.g. "20 reviews"
  is_optional   boolean NOT NULL DEFAULT false,
  UNIQUE (journey_day_id, ordinal),
  CONSTRAINT journey_item_target_present CHECK (
    lesson_id IS NOT NULL OR prompt_id IS NOT NULL OR exam_id IS NOT NULL
    OR passage_id IS NOT NULL OR track_id IS NOT NULL OR lab_key IS NOT NULL
  )
);
```

---

## 6. Assessment: exams and attempts

```sql
CREATE TABLE exams (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  slug          text UNIQUE NOT NULL,
  kind          text NOT NULL CHECK (kind IN
                  ('placement','unit_checkpoint','lab_quiz','band_exit','journey_milestone',
                   'ielts_mock','ielts_section')),
  band          band,
  title_key     text NOT NULL,
  time_limit_s  integer,
  pass_threshold real,                 -- 0.70 etc.; null for placement (adaptive)
  is_adaptive   boolean NOT NULL DEFAULT false,
  max_items     smallint,
  se_stop       real,                  -- adaptive stop: stop when SE(θ) < this
  resit_cooldown_days smallint NOT NULL DEFAULT 7,
  resit_cooldown_after_pass_days smallint NOT NULL DEFAULT 30,
  grants_certificate_type text,        -- 'beginner'|'medium'|'advanced'|null
  status        content_status NOT NULL DEFAULT 'draft'
);

CREATE TABLE exam_sections (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  exam_id     uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  ordinal     smallint NOT NULL,
  skill_key   text NOT NULL,           -- 'vocabulary','grammar','listening','reading','speaking','writing'
  item_count  smallint NOT NULL,
  weight      real NOT NULL DEFAULT 1.0,
  time_limit_s integer,
  UNIQUE (exam_id, ordinal)
);

-- Exam item bank: drawn ONLY from exercises where is_exam_only = true (02 §8.3)
CREATE TABLE exam_section_pool (
  exam_section_id uuid NOT NULL REFERENCES exam_sections(id) ON DELETE CASCADE,
  exercise_id     uuid NOT NULL REFERENCES exercises(id)     ON DELETE CASCADE,
  exposure_count  integer NOT NULL DEFAULT 0,   -- rate-limited rotation
  PRIMARY KEY (exam_section_id, exercise_id)
);
CREATE INDEX exam_pool_exposure_idx ON exam_section_pool (exam_section_id, exposure_count);

CREATE TYPE attempt_status AS ENUM
  ('in_progress','submitted','scoring','scored','expired','voided');

CREATE TABLE exam_attempts (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exam_id         uuid NOT NULL REFERENCES exams(id),
  form_seed       bigint NOT NULL,          -- deterministic item selection; reproducible
  status          attempt_status NOT NULL DEFAULT 'in_progress',
  started_at      timestamptz NOT NULL DEFAULT now(),
  submitted_at    timestamptz,
  scored_at       timestamptz,
  expires_at      timestamptz NOT NULL,
  raw_score       real,
  max_score       real,
  percent         real,
  passed          boolean,
  theta_estimate  real,
  theta_se        real,
  cefr_result     cefr_level,
  section_scores  jsonb NOT NULL DEFAULT '{}',   -- {vocabulary:0.82, listening:0.71, ...}
  ielts_bands     jsonb,                          -- {listening:7.0, reading:6.5, ...,overall:6.5}
  pause_count     smallint NOT NULL DEFAULT 0,
  device_id       uuid REFERENCES devices(id) ON DELETE SET NULL,
  idempotency_key text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exam_attempts_user_idx ON exam_attempts (user_id, exam_id, started_at DESC);
CREATE UNIQUE INDEX exam_attempts_idem ON exam_attempts (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
-- Enforce one live attempt per exam per user
CREATE UNIQUE INDEX exam_attempts_one_active ON exam_attempts (user_id, exam_id)
  WHERE status = 'in_progress';

CREATE TABLE exam_attempt_items (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  attempt_id  uuid NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  ordinal     smallint NOT NULL,
  answer      jsonb,
  correct     boolean,
  score       real,
  elapsed_ms  integer,
  answered_at timestamptz,
  UNIQUE (attempt_id, ordinal)
);
CREATE INDEX exam_attempt_items_ex_idx ON exam_attempt_items (exercise_id);

-- 02 §9.4 anti-cheat. NEVER auto-ban; these feed a human review queue.
CREATE TABLE exam_attempt_flags (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  attempt_id  uuid NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
  signal      text NOT NULL CHECK (signal IN
                ('backgrounded','paste','fast_responses','answer_similarity',
                 'audio_fingerprint_match','text_match','device_multi_account','score_anomaly')),
  severity    smallint NOT NULL CHECK (severity BETWEEN 1 AND 5),
  detail      jsonb NOT NULL DEFAULT '{}',
  detected_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  resolution  text CHECK (resolution IN ('dismissed','warned','voided','revoked'))
);
CREATE INDEX exam_flags_open_idx ON exam_attempt_flags (detected_at DESC)
  WHERE reviewed_at IS NULL;
```

---

## 7. Learning state

```sql
CREATE TABLE enrollments (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id     uuid NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
  course_id   uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  group_id    uuid,                 -- reserved for the teacher/classroom persona (01 P5)
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, course_id)
);

CREATE TYPE progress_state AS ENUM ('locked','available','in_progress','complete','legendary');

CREATE TABLE unit_progress (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  unit_id        uuid NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  state          progress_state NOT NULL DEFAULT 'locked',
  lessons_done   smallint NOT NULL DEFAULT 0,
  checkpoint_passed boolean NOT NULL DEFAULT false,
  first_started_at timestamptz,
  completed_at   timestamptz,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, unit_id)
);
CREATE INDEX unit_progress_user_state_idx ON unit_progress (user_id, state);

CREATE TABLE lesson_progress (
  user_id          uuid NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
  lesson_id        uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  state            progress_state NOT NULL DEFAULT 'locked',
  times_completed  smallint NOT NULL DEFAULT 0,
  best_accuracy    real,
  last_version     integer,          -- lesson_versions.version used on last completion
  first_completed_at timestamptz,
  last_completed_at  timestamptz,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);

CREATE TYPE session_mode AS ENUM ('normal','practice','legendary','lab','review','journey');

CREATE TABLE lesson_sessions (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id      uuid REFERENCES lessons(id) ON DELETE SET NULL,  -- null for pure lab/review
  lesson_version integer,
  mode           session_mode NOT NULL DEFAULT 'normal',
  lab_key        text,
  journey_enrollment_id uuid,
  item_count     smallint NOT NULL DEFAULT 0,
  correct_count  smallint NOT NULL DEFAULT 0,
  srs_injected   smallint NOT NULL DEFAULT 0,
  hearts_lost    smallint NOT NULL DEFAULT 0,
  xp_awarded     integer  NOT NULL DEFAULT 0,
  gp_awarded     integer  NOT NULL DEFAULT 0,
  max_combo      smallint NOT NULL DEFAULT 0,
  started_at     timestamptz NOT NULL DEFAULT now(),
  completed_at   timestamptz,
  abandoned_at   timestamptz,
  client_tz_offset_minutes smallint,       -- for streak day resolution (07 §9.3)
  device_id      uuid REFERENCES devices(id) ON DELETE SET NULL,
  idempotency_key text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lesson_sessions_user_idx ON lesson_sessions (user_id, started_at DESC);
CREATE UNIQUE INDEX lesson_sessions_idem ON lesson_sessions (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- PARTITIONED BY MONTH — this is the highest-volume table in the system.
CREATE TABLE exercise_attempts (
  id            uuid NOT NULL DEFAULT uuidv7(),
  user_id       uuid NOT NULL,
  session_id    uuid,
  exercise_id   uuid NOT NULL,
  attempt_no    smallint NOT NULL DEFAULT 1,
  answer        jsonb,
  correct       boolean NOT NULL,
  partial_score real,
  elapsed_ms    integer,
  used_hint     boolean NOT NULL DEFAULT false,
  used_explain  boolean NOT NULL DEFAULT false,
  skill_id      uuid,
  word_id       uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);
-- tools/db/create-partitions.ts creates 3 months ahead, nightly; drops > 25 months
CREATE INDEX exercise_attempts_user_idx  ON exercise_attempts (user_id, created_at DESC);
CREATE INDEX exercise_attempts_ex_idx    ON exercise_attempts (exercise_id, created_at DESC);
CREATE INDEX exercise_attempts_skill_idx ON exercise_attempts (user_id, skill_id, created_at DESC);

-- Per-skill ability estimate (07 §4). One row per user per skill key.
CREATE TABLE ability_estimates (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_key   text NOT NULL,     -- 'grammar','vocabulary','listening','speaking','reading','writing'
  theta       real NOT NULL DEFAULT -1.5,
  theta_se    real NOT NULL DEFAULT 1.0,
  observations integer NOT NULL DEFAULT 0,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, skill_key)
);

-- Per-grammar-topic mastery, used by the Grammar Lab and pathway gates
CREATE TABLE skill_mastery (
  user_id     uuid NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  skill_id    uuid NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  mastery     real NOT NULL DEFAULT 0 CHECK (mastery BETWEEN 0 AND 1),
  attempts    integer NOT NULL DEFAULT 0,
  correct     integer NOT NULL DEFAULT 0,
  last_seen_at timestamptz,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, skill_id)
);
CREATE INDEX skill_mastery_weak_idx ON skill_mastery (user_id, mastery);
```

> **`lesson_sessions.item_ids uuid[]`** is added by `migrations/0009_lesson_session_items.sql`, not by the
> SQL above (DBQ9, `§17`): the session's item queue, exercise ids in order, fixed at `create`.

### 7.1 SRS — the memory engine (invariant I3)

```sql
CREATE TYPE srs_state AS ENUM ('new','learning','review','relearning','suspended');

CREATE TABLE srs_cards (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- A card is about a (word_sense | skill | phoneme | collocation). Exactly one target.
  target_type   text NOT NULL CHECK (target_type IN ('word_sense','skill','phoneme','collocation')),
  word_sense_id uuid REFERENCES word_senses(id) ON DELETE CASCADE,
  skill_id      uuid REFERENCES skills(id)      ON DELETE CASCADE,
  phoneme       text,
  collocation   text,
  direction     text NOT NULL DEFAULT 'recognition'
                  CHECK (direction IN ('recognition','production','listening','speaking')),
  -- FSRS-5 state (07 §2)
  state         srs_state NOT NULL DEFAULT 'new',
  stability     real,                 -- S
  difficulty    real,                 -- D
  due_at        timestamptz,
  last_review_at timestamptz,
  reps          integer NOT NULL DEFAULT 0,
  lapses        integer NOT NULL DEFAULT 0,
  elapsed_days  real,
  scheduled_days real,
  -- Lifecycle
  introduced_at timestamptz,
  matured_at    timestamptz,          -- first time interval >= 21 days → feeds GP + word journal
  suspended_at  timestamptz,
  source        text NOT NULL DEFAULT 'curriculum'
                  CHECK (source IN ('curriculum','user_capture','mistake','placement','lab')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT srs_card_target_exactly_one CHECK (
    (word_sense_id IS NOT NULL)::int + (skill_id IS NOT NULL)::int +
    (phoneme IS NOT NULL)::int + (collocation IS NOT NULL)::int = 1
  )
);
-- THE hot query: "what is due for this user?"
CREATE INDEX srs_cards_due_idx ON srs_cards (user_id, due_at)
  WHERE state IN ('learning','review','relearning');
CREATE INDEX srs_cards_new_idx ON srs_cards (user_id, created_at) WHERE state = 'new';
CREATE UNIQUE INDEX srs_cards_unique_ws ON srs_cards (user_id, word_sense_id, direction)
  WHERE word_sense_id IS NOT NULL;
CREATE UNIQUE INDEX srs_cards_unique_sk ON srs_cards (user_id, skill_id, direction)
  WHERE skill_id IS NOT NULL;
CREATE UNIQUE INDEX srs_cards_unique_ph ON srs_cards (user_id, phoneme, direction)
  WHERE phoneme IS NOT NULL;
CREATE INDEX srs_cards_matured_idx ON srs_cards (user_id, matured_at)
  WHERE matured_at IS NOT NULL;

-- APPEND-ONLY. srs_cards is a materialised view of this log (05 §8.3).
-- Replaying this log must reproduce the card exactly — that is how offline
-- out-of-order grading reconciles.
CREATE TABLE srs_reviews (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  card_id        uuid NOT NULL REFERENCES srs_cards(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL,
  rating         smallint NOT NULL CHECK (rating BETWEEN 1 AND 4),  -- again/hard/good/easy
  state_before   srs_state NOT NULL,
  stability_before real,
  difficulty_before real,
  stability_after  real,
  difficulty_after real,
  elapsed_days   real,
  scheduled_days real,
  due_after      timestamptz,
  elapsed_ms     integer,
  exercise_id    uuid,
  session_id     uuid,
  reviewed_at    timestamptz NOT NULL,            -- client event time, authoritative for ORDER
  recorded_at    timestamptz NOT NULL DEFAULT now(),
  idempotency_key text
);
CREATE INDEX srs_reviews_card_idx ON srs_reviews (card_id, reviewed_at);
CREATE INDEX srs_reviews_user_idx ON srs_reviews (user_id, reviewed_at DESC);
CREATE UNIQUE INDEX srs_reviews_idem ON srs_reviews (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- FSRS parameters, optionally personalised per user once they have ≥ 400 reviews (07 §2.4)
CREATE TABLE srs_parameters (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  weights     real[] NOT NULL,                  -- FSRS-5 w vector
  request_retention real NOT NULL DEFAULT 0.90,
  maximum_interval integer NOT NULL DEFAULT 365,
  optimised_at timestamptz,
  review_count_at_optimise integer
);
```

> **`srs_cards.learning_steps smallint NOT NULL DEFAULT 0`** is added by
> `migrations/0004_srs_learning_steps.sql`, not by the SQL above (DBQ4, `§17`). It is FSRS-6's
> position in the learning-steps sequence, and it must be persisted: a card reloaded at step 0
> never graduates out of `learning`, so it never matures and never reaches the Forest. It lives in
> its own migration because `0001` is extracted from this document and checksum-locked, and `§15`
> is forward-only. The "FSRS-5 state" comment above predates the move to `ts-fsrs@6`.

### 7.2 Vocabulary knowledge & personal words

```sql
-- The learner's relationship with a word, independent of the SRS card mechanics.
CREATE TABLE user_words (
  user_id       uuid NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  word_id       uuid NOT NULL REFERENCES words(id)  ON DELETE CASCADE,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  times_seen    integer NOT NULL DEFAULT 0,
  times_correct integer NOT NULL DEFAULT 0,
  is_favourite  boolean NOT NULL DEFAULT false,
  is_known      boolean NOT NULL DEFAULT false,   -- learner self-marked "I already know this"
  personal_note text,
  capture_source text CHECK (capture_source IN
                  ('lesson','tap_gloss','typed','paste','share_sheet','camera','voice','import')),
  captured_at   timestamptz,
  PRIMARY KEY (user_id, word_id)
);
CREATE INDEX user_words_user_fav_idx ON user_words (user_id) WHERE is_favourite;
CREATE INDEX user_words_captured_idx ON user_words (user_id, captured_at DESC)
  WHERE captured_at IS NOT NULL;

-- My Words enrichment queue (02 §6.6). Also the content-priority signal (03 AD-6).
CREATE TABLE word_capture_requests (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  raw_input   text NOT NULL,
  context_sentence text,
  lemma_guess text,
  source      text NOT NULL,
  status      text NOT NULL DEFAULT 'queued'
                CHECK (status IN ('queued','matched','drafted','approved','rejected','failed')),
  word_id     uuid REFERENCES words(id) ON DELETE SET NULL,
  ai_draft    jsonb,
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX wcr_status_idx ON word_capture_requests (status, created_at);
-- Aggregate view powering "most-captured unknown words → author these next"
CREATE INDEX wcr_lemma_idx  ON word_capture_requests (lemma_guess)
  WHERE status IN ('drafted','failed');
```

### 7.3 Mistake ledger (ভুল খাতা)

```sql
CREATE TABLE mistakes (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id   uuid NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  skill_id      uuid REFERENCES skills(id) ON DELETE SET NULL,
  word_id       uuid REFERENCES words(id)  ON DELETE SET NULL,
  error_pattern_id uuid REFERENCES l1_error_patterns(id) ON DELETE SET NULL,
  given_answer  jsonb NOT NULL,
  correct_answer jsonb NOT NULL,
  occurrences   integer NOT NULL DEFAULT 1,
  consecutive_corrects smallint NOT NULL DEFAULT 0,  -- leaves ledger at 2 (02 §8.2)
  first_at      timestamptz NOT NULL DEFAULT now(),
  last_at       timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz,
  UNIQUE (user_id, exercise_id)
);
CREATE INDEX mistakes_open_idx  ON mistakes (user_id, last_at DESC) WHERE resolved_at IS NULL;
CREATE INDEX mistakes_skill_idx ON mistakes (user_id, skill_id)     WHERE resolved_at IS NULL;
```

> **`mistakes.last_event_on date`** is added by `migrations/0012_mistake_last_event_on.sql`, not by the
> SQL above (DBQ10, `§17`): the learner-local day of the last counted event, which the `03 RV-2` "≥ 1-day
> spacing" needs.

### 7.4 Speech & pronunciation

```sql
CREATE TABLE speech_attempts (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id   uuid REFERENCES exercises(id) ON DELETE SET NULL,
  prompt_id     uuid REFERENCES prompts(id)   ON DELETE SET NULL,
  reference_text text,
  audio_id      uuid REFERENCES media_assets(id) ON DELETE SET NULL,
  duration_ms   integer,
  status        attempt_status NOT NULL DEFAULT 'scoring',
  provider      text NOT NULL DEFAULT 'azure',
  -- Azure Pronunciation Assessment sub-scores (0..100)
  score_overall real, score_accuracy real, score_fluency real,
  score_completeness real, score_prosody real,
  word_scores   jsonb,     -- [{word, score, errorType, phonemes:[{ipa,score}]}]
  provider_raw  jsonb,
  cost_seconds  real,      -- for cost tracking (05 §9.3)
  error         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  scored_at     timestamptz,
  audio_delete_after timestamptz   -- retention policy (05 §10)
);
CREATE INDEX speech_attempts_user_idx ON speech_attempts (user_id, created_at DESC);
CREATE INDEX speech_attempts_purge_idx ON speech_attempts (audio_delete_after)
  WHERE audio_id IS NOT NULL;

-- The "accent map" — the screenshot people share (02 §7.1)
CREATE TABLE user_phoneme_mastery (
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phoneme_ipa  text NOT NULL,
  score        real NOT NULL DEFAULT 0,          -- 0..100, EWMA of attempt scores
  attempts     integer NOT NULL DEFAULT 0,
  best_score   real,
  trend_7d     real,
  is_priority  boolean NOT NULL DEFAULT false,   -- from l1_phoneme_interference
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, phoneme_ipa)
);
CREATE INDEX phoneme_weak_idx ON user_phoneme_mastery (user_id, score)
  WHERE is_priority;
```

### 7.5 Writing

```sql
CREATE TABLE writing_submissions (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  prompt_id     uuid REFERENCES prompts(id) ON DELETE SET NULL,
  exercise_id   uuid REFERENCES exercises(id) ON DELETE SET NULL,
  exam_attempt_id uuid REFERENCES exam_attempts(id) ON DELETE SET NULL,
  body          text NOT NULL,
  word_count    integer NOT NULL,
  elapsed_ms    integer,
  paste_detected boolean NOT NULL DEFAULT false,
  status        attempt_status NOT NULL DEFAULT 'scoring',
  rubric_id     uuid REFERENCES rubrics(id),
  criteria_scores jsonb,    -- {task:6.5, coherence:6.0, lexical:6.5, grammar:6.0}
  band_estimate real,
  annotations   jsonb NOT NULL DEFAULT '[]',  -- [{start,end,type,messageKey,suggestion}]
  deterministic_hits jsonb NOT NULL DEFAULT '[]',  -- l1_error_patterns matches (cheap pass)
  ai_model      text,
  ai_tokens_in  integer, ai_tokens_out integer,
  created_at    timestamptz NOT NULL DEFAULT now(),
  scored_at     timestamptz
);
CREATE INDEX writing_user_idx ON writing_submissions (user_id, created_at DESC);
```

### 7.6 Notebook (খাতা)

```sql
CREATE TABLE note_folders (
  id        uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name      text NOT NULL,
  ordinal   integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notes (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_id   uuid REFERENCES note_folders(id) ON DELETE SET NULL,
  title       text,
  body_rich   jsonb NOT NULL DEFAULT '{}',     -- portable rich-text doc model
  body_plain  text NOT NULL DEFAULT '',        -- denormalised for FTS
  search_tsv  tsvector GENERATED ALWAYS AS (
                to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(body_plain,''))
              ) STORED,
  pinned      boolean NOT NULL DEFAULT false,
  client_updated_at timestamptz NOT NULL,       -- for LWW sync (05 §8.3)
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);
CREATE INDEX notes_user_idx    ON notes (user_id, updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX notes_search_idx  ON notes USING gin (search_tsv);
CREATE INDEX notes_plain_trgm  ON notes USING gin (body_plain gin_trgm_ops);

CREATE TABLE note_links (
  note_id     uuid NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('word','word_sense','skill','lesson','mnemonic')),
  entity_id   uuid NOT NULL,
  PRIMARY KEY (note_id, entity_type, entity_id)
);

CREATE TABLE note_revisions (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  note_id    uuid NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  body_rich  jsonb NOT NULL,
  reason     text NOT NULL,       -- 'sync_conflict','manual_save'
  created_at timestamptz NOT NULL DEFAULT now()
);
```

### 7.7 Journey enrolment

```sql
CREATE TABLE journey_enrollments (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id       uuid NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  journey_id    uuid NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','paused','completed','abandoned')),
  started_on    date NOT NULL,
  scheduled_end_on date NOT NULL,
  current_day   integer NOT NULL DEFAULT 1,
  days_completed integer NOT NULL DEFAULT 0,
  debt_days     smallint NOT NULL DEFAULT 0 CHECK (debt_days <= 7),  -- 02 §4.3 re-plan rule
  replans       smallint NOT NULL DEFAULT 0,
  completed_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
-- Max 1 active journey free / 2 Super: enforced in the service layer (tier-dependent),
-- with this index making the check cheap.
CREATE INDEX journey_enr_active_idx ON journey_enrollments (user_id)
  WHERE status = 'active';

CREATE TABLE journey_day_progress (
  enrollment_id uuid NOT NULL REFERENCES journey_enrollments(id) ON DELETE CASCADE,
  journey_day_id uuid NOT NULL REFERENCES journey_days(id)       ON DELETE CASCADE,
  state         text NOT NULL DEFAULT 'pending'
                  CHECK (state IN ('pending','partial','complete','skipped','made_up')),
  items_done    smallint NOT NULL DEFAULT 0,
  items_total   smallint NOT NULL,
  due_on        date NOT NULL,
  completed_at  timestamptz,
  PRIMARY KEY (enrollment_id, journey_day_id)
);
CREATE INDEX jdp_due_idx ON journey_day_progress (enrollment_id, due_on);
```

---

## 8. Gamification, the Forest & Tournaments

```sql
-- APPEND-ONLY ledger. The single source of truth for XP.
CREATE TABLE xp_events (
  id        uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount    integer NOT NULL CHECK (amount >= 0),
  source    text NOT NULL,         -- 'lesson','review','quest','exam','perfect','combo','league','ad'
  ref_type  text, ref_id uuid,
  local_date date NOT NULL,        -- the learner's local day, resolved server-side (07 §9.3)
  tz_offset_minutes smallint NOT NULL,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX xp_events_user_day_idx ON xp_events (user_id, local_date);
CREATE UNIQUE INDEX xp_events_idem   ON xp_events (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Denormalised rollups (recomputable from xp_events; kept for cheap reads)
CREATE TABLE user_xp_daily (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  xp         integer NOT NULL DEFAULT 0,
  goal_xp    integer NOT NULL,
  goal_met   boolean NOT NULL DEFAULT false,
  minutes    integer NOT NULL DEFAULT 0,
  lessons    smallint NOT NULL DEFAULT 0,
  reviews    smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, local_date)
);
CREATE INDEX user_xp_daily_date_idx ON user_xp_daily (local_date, xp DESC);

CREATE TABLE user_xp_totals (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  total_xp   bigint NOT NULL DEFAULT 0,
  week_xp    integer NOT NULL DEFAULT 0,       -- reset at league rollover
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE streaks (
  user_id          uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  current_length   integer NOT NULL DEFAULT 0,
  longest_length   integer NOT NULL DEFAULT 0,
  last_active_date date,
  freezes_held     smallint NOT NULL DEFAULT 0,
  freezes_used_total integer NOT NULL DEFAULT 0,
  last_repair_at   timestamptz,                -- 03 GM-4: free repair once / 30 days
  broken_at        timestamptz,
  repair_available_until timestamptz,          -- 48 h window after a break
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE streak_events (
  id        uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind      text NOT NULL CHECK (kind IN
              ('extended','frozen','broken','repaired','milestone','vacation')),
  local_date date NOT NULL,
  length_after integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX streak_events_user_idx ON streak_events (user_id, created_at DESC);

CREATE TABLE hearts_state (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hearts       smallint NOT NULL DEFAULT 5 CHECK (hearts BETWEEN 0 AND 5),
  last_refill_at timestamptz NOT NULL DEFAULT now(),
  unlimited_until timestamptz,                  -- Super or a timed boost
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE wallets (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pearls      integer NOT NULL DEFAULT 0 CHECK (pearls >= 0),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- APPEND-ONLY
CREATE TABLE wallet_transactions (
  id        uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta     integer NOT NULL,
  balance_after integer NOT NULL,
  reason    text NOT NULL,     -- 'lesson','quest','chest','purchase','heart_refill','freeze','cosmetic'
  ref_type  text, ref_id uuid,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX wallet_tx_idem ON wallet_transactions (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE quests (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  slug        text UNIQUE NOT NULL,
  scope       text NOT NULL CHECK (scope IN ('daily','weekly')),
  metric      text NOT NULL,     -- 'lessons','xp','reviews','speaking_attempts','accuracy','friend_beat'
  target      integer NOT NULL,
  reward_pearls smallint NOT NULL DEFAULT 0,
  reward_xp   smallint NOT NULL DEFAULT 0,
  reward_gp   smallint NOT NULL DEFAULT 0,
  min_band    band,
  weight      smallint NOT NULL DEFAULT 1,     -- selection weight in the daily draw
  status      content_status NOT NULL DEFAULT 'live'
);

CREATE TABLE user_quests (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id     uuid NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  quest_id    uuid NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
  local_date  date NOT NULL,                     -- the day/week key
  progress    integer NOT NULL DEFAULT 0,
  target      integer NOT NULL,
  completed_at timestamptz,
  claimed_at  timestamptz,
  UNIQUE (user_id, quest_id, local_date)
);
CREATE INDEX user_quests_today_idx ON user_quests (user_id, local_date);

CREATE TABLE achievements (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  slug        text UNIQUE NOT NULL,
  category    text NOT NULL,     -- 'learning','streak','social','forest','exam','exploration'
  tier        smallint NOT NULL DEFAULT 1 CHECK (tier BETWEEN 1 AND 3),
  title_key   text NOT NULL,
  badge_asset_id uuid,           -- rickshaw-art badge (04 §1.3)
  criteria    jsonb NOT NULL,    -- {metric, threshold, window?}
  reward_pearls smallint NOT NULL DEFAULT 0,
  is_secret   boolean NOT NULL DEFAULT false,
  ordinal     integer NOT NULL DEFAULT 0,
  status      content_status NOT NULL DEFAULT 'live'
);

CREATE TABLE user_achievements (
  user_id        uuid NOT NULL REFERENCES users(id)         ON DELETE CASCADE,
  achievement_id uuid NOT NULL REFERENCES achievements(id)  ON DELETE CASCADE,
  progress       integer NOT NULL DEFAULT 0,
  unlocked_at    timestamptz,
  seen_at        timestamptz,
  PRIMARY KEY (user_id, achievement_id)
);
CREATE INDEX user_ach_unlocked_idx ON user_achievements (user_id, unlocked_at DESC)
  WHERE unlocked_at IS NOT NULL;
```

> **`quests_metric_check`** is added by `migrations/0007_quest_metric_check.sql`, not by the SQL above
> (GQ10, `07 §15`). `quests.metric` is one of eleven values — `lessons`, `xp`, `minutes`,
> `speaking_attempts`, `listening_attempts`, `writing_attempts`, `reviews`, `accuracy`, `perfect_lesson`,
> `mistake_ledger_clear`, `friend_beat` — not the six in the column comment. The list moves together with
> `QuestMetric` (`packages/schemas`) and `QUEST_METRICS` (`packages/learning-engine`), like exercise types.

### 8.1 Leagues

```sql
CREATE TABLE league_tiers (
  id        smallint PRIMARY KEY,         -- 1..8
  slug      text UNIQUE NOT NULL,         -- 'buriganga','turag','padma','jamuna','meghna',
                                          -- 'karnaphuli','shangu','bay_of_bengal'
  name_key  text NOT NULL,
  promote_count  smallint NOT NULL DEFAULT 7,
  demote_count   smallint NOT NULL DEFAULT 5,
  reward_pearls_top smallint NOT NULL DEFAULT 50
);

CREATE TABLE league_seasons (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  week_start date NOT NULL UNIQUE,        -- Monday 00:00 Asia/Dhaka
  week_end   date NOT NULL,
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closing','closed'))
);

CREATE TABLE league_divisions (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  season_id  uuid NOT NULL REFERENCES league_seasons(id) ON DELETE CASCADE,
  tier_id    smallint NOT NULL REFERENCES league_tiers(id),
  division_no integer NOT NULL,
  member_count smallint NOT NULL DEFAULT 0,
  UNIQUE (season_id, tier_id, division_no)
);
CREATE INDEX league_div_fill_idx ON league_divisions (season_id, tier_id, member_count);

CREATE TABLE league_members (
  division_id uuid NOT NULL REFERENCES league_divisions(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id)            ON DELETE CASCADE,
  week_xp     integer NOT NULL DEFAULT 0,
  final_rank  smallint,
  outcome     text CHECK (outcome IN ('promoted','stayed','demoted')),
  joined_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (division_id, user_id)
);
CREATE INDEX league_members_user_idx ON league_members (user_id);
CREATE INDEX league_members_rank_idx ON league_members (division_id, week_xp DESC);
-- Live standings are a Redis ZSET; this table is the durable snapshot (05 §5).

CREATE TABLE user_league_state (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tier_id     smallint NOT NULL REFERENCES league_tiers(id) DEFAULT 1,
  seasons_played integer NOT NULL DEFAULT 0,
  best_tier_id smallint,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
```

### 8.2 ⭐ The Underwater Forest

```sql
CREATE TYPE tree_species AS ENUM ('hijol','koroch','sundari','bot');

CREATE TABLE user_forests (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  forest_score integer NOT NULL DEFAULT 0,
  tree_count   smallint NOT NULL DEFAULT 0,
  total_matured_words integer NOT NULL DEFAULT 0,
  active_tree_id uuid,
  cosmetics    jsonb NOT NULL DEFAULT '{}',   -- {waterTint, lanterns[], fishSkins[]}
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE trees (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  species       tree_species NOT NULL,
  variant       text,                 -- seasonal colourway for post-Bot trees
  ordinal       smallint NOT NULL,    -- planting order, 1-based
  gp            integer NOT NULL DEFAULT 0 CHECK (gp >= 0),
  stage         smallint NOT NULL DEFAULT 0 CHECK (stage BETWEEN 0 AND 5),
  vigour        smallint NOT NULL DEFAULT 100 CHECK (vigour BETWEEN 40 AND 100),  -- floor 40 (I4)
  word_count    integer NOT NULL DEFAULT 0,
  started_at    timestamptz NOT NULL DEFAULT now(),
  completed_at  timestamptz,          -- set when stage reaches 5
  sealed        boolean NOT NULL DEFAULT false,
  last_growth_at timestamptz,
  cosmetics     jsonb NOT NULL DEFAULT '{}',  -- {pot, coral[], lantern}
  summary_key   text,                 -- generated Bangla one-liner (03 §7.5)
  UNIQUE (user_id, ordinal)
);
CREATE INDEX trees_user_idx ON trees (user_id, ordinal);
-- Exactly one unsealed (actively growing) tree per user
CREATE UNIQUE INDEX trees_one_active ON trees (user_id) WHERE sealed = false;

-- APPEND-ONLY ledger: the tree's GP is always re-derivable (03 §7.9)
CREATE TABLE gp_events (
  id        uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tree_id   uuid REFERENCES trees(id) ON DELETE SET NULL,
  amount    integer NOT NULL CHECK (amount >= 0),     -- GP is NEVER negative (I4)
  source    text NOT NULL CHECK (source IN
              ('lesson','perfect_lesson','review','word_matured','speaking','writing',
               'daily_goal','all_quests','streak','milestone_exam','checkpoint','quest_reward')),
  ref_type  text, ref_id uuid,
  local_date date NOT NULL,
  capped_from integer,          -- original amount before the 110/day cap, for transparency
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gp_events_user_day_idx ON gp_events (user_id, local_date);
CREATE INDEX gp_events_tree_idx     ON gp_events (tree_id, created_at);
CREATE UNIQUE INDEX gp_events_idem  ON gp_events (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- APPEND-ONLY. The emotional payload of the whole feature (03 §7.5).
-- A word joins the tree that was active when its SRS card first matured.
CREATE TABLE tree_word_journal (
  tree_id      uuid NOT NULL REFERENCES trees(id)       ON DELETE CASCADE,
  word_id      uuid NOT NULL REFERENCES words(id)       ON DELETE CASCADE,
  sense_id     uuid REFERENCES word_senses(id)          ON DELETE SET NULL,
  srs_card_id  uuid REFERENCES srs_cards(id)            ON DELETE SET NULL,
  matured_at   timestamptz NOT NULL,
  leaf_position jsonb,            -- {x, y, angle} — stable placement on the tree render
  PRIMARY KEY (tree_id, word_id)
);
CREATE INDEX twj_word_idx    ON tree_word_journal (word_id);
CREATE INDEX twj_matured_idx ON tree_word_journal (tree_id, matured_at);
-- A word belongs to exactly ONE tree per user, forever:
-- enforced by the service (check before insert) + this guard view in tests.

CREATE TABLE tree_stage_events (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  tree_id    uuid NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  stage      smallint NOT NULL,
  gp_at_stage integer NOT NULL,
  reached_at timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz
);
```

> **`streaks.previous_length_for_repair integer`** is added by
> `migrations/0008_streak_repair_length.sql`, not by the SQL above (DBQ8, `§17`): the length a repair
> restores (`07 §9.3`), null when no repair window is open.

> **The 20 v0.1 achievements** (`03 GM-10`) are inserted by `migrations/0010_achievements_v01.sql` as
> reference data; `criteria.metric` uses `ACHIEVEMENT_METRICS` (`07 §15` GQ22) and titles are i18n keys.

> **`users_identity_present`** is relaxed again by `migrations/0011_deleted_user_tombstone.sql` so a deleted
> account's tombstone (DBQ5) may have no email and no phone.

### 8.3 ⭐ Tournaments (Nouka Baich)

Feature spec: [`03 §8`](03-FEATURES.md). Algorithms: [`07 §12`](07-ALGORITHMS.md).

The old `duels` table (`§9`) is **superseded** by these tables — a duel is a 2-player Open Window
tournament. Keep `duels` out of new migrations; it is retained in `§9` only as a historical note.

```sql
CREATE TYPE tournament_mode   AS ENUM ('live_race','open_window');
-- what the race is ABOUT (03 §8.2.1). Each value is a filter over the existing
-- item pool, so adding a topic never requires new content.
CREATE TYPE tournament_topic  AS ENUM
  ('mixed','vocabulary','grammar','spot_the_mistake','listening',
   'spelling_forms','word_pairs','bd_life','ielts_words','pack','unit');
CREATE TYPE tournament_format AS ENUM ('fixed_items','timed');
CREATE TYPE tournament_status AS ENUM
  ('lobby','countdown','live','settling','settled','cancelled','voided','expired');
CREATE TYPE participant_state AS ENUM
  ('invited','joined','ready','racing','finished','dnf','dns','kicked','left');

CREATE TABLE tournaments (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  host_user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id       uuid NOT NULL REFERENCES courses(id),
  mode            tournament_mode   NOT NULL DEFAULT 'live_race',
  format          tournament_format NOT NULL DEFAULT 'fixed_items',
  topic           tournament_topic  NOT NULL DEFAULT 'mixed',
  -- only for the 'pack' / 'unit' topics
  topic_pack_id   uuid REFERENCES word_packs(id) ON DELETE SET NULL,
  topic_unit_id   uuid REFERENCES units(id)      ON DELETE SET NULL,
  -- set when the pool-health check forced a shorter race (07 §12.1.2)
  item_count_reduced_from smallint,
  -- exactly one of these is meaningful, per `format`
  item_count      smallint CHECK (item_count IN (10,15,20,30)),
  duration_s      integer  CHECK (duration_s IN (120,180,300)),
  -- fair-draw basis, resolved at START from the joined roster (07 §12.1)
  band_basis      band,
  theta_basis     real,
  handicap_enabled boolean NOT NULL DEFAULT false,
  item_seed       bigint,                     -- set at start; makes the draw reproducible
  -- the key that unlocks the pre-delivered encrypted item payload (03 TN-6)
  reveal_key      bytea,                      -- generated at start, served only at/after started_at
  join_code       text UNIQUE,                -- 6 chars, Crockford base32, profanity-filtered
  visibility      text NOT NULL DEFAULT 'code'
                    CHECK (visibility IN ('code','followers_only')),
  max_players     smallint NOT NULL,
  title           text,
  -- lifecycle
  status          tournament_status NOT NULL DEFAULT 'lobby',
  lobby_expires_at timestamptz NOT NULL,      -- +15 min from creation
  starts_at       timestamptz,                -- countdown target (live_race)
  started_at      timestamptz,
  window_ends_at  timestamptz,                -- open_window only, ≤ 24 h
  settled_at      timestamptz,
  -- provenance / integrity
  is_return_race  boolean NOT NULL DEFAULT false,
  parent_tournament_id uuid REFERENCES tournaments(id) ON DELETE SET NULL,
  quota_consumed  boolean NOT NULL DEFAULT false,   -- consumed at START, refunded if voided
  -- how the host paid for this race (03 TN-18, 08 §3.4)
  host_funding    text NOT NULL DEFAULT 'allowance'
                    CHECK (host_funding IN ('allowance','rewarded_ad','subscription')),
  -- FK added in §11 by ALTER, because ad_events is defined later in this document
  -- and the DDL here is meant to execute top-to-bottom (see §0 and §15).
  host_ad_event_id uuid,                            -- the SSV-verified grant that paid for this race
  rewards_eligible boolean NOT NULL DEFAULT true,   -- false when integrity-flagged (07 §12.6)
  idempotency_key text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT tournament_format_payload CHECK (
    (format = 'fixed_items' AND item_count IS NOT NULL AND duration_s IS NULL) OR
    (format = 'timed'       AND duration_s IS NOT NULL AND item_count IS NULL)
  ),
  CONSTRAINT tournament_players_bounds CHECK (
    (mode = 'live_race'   AND max_players BETWEEN 2 AND 10) OR
    (mode = 'open_window' AND max_players BETWEEN 2 AND 30)
  ),
  CONSTRAINT tournament_window_only_open CHECK (
    (mode = 'open_window' AND window_ends_at IS NOT NULL) OR
    (mode = 'live_race'   AND window_ends_at IS NULL)
  ),
  -- the reveal key must never exist before the race starts (03 TN-6)
  CONSTRAINT tournament_reveal_after_start CHECK (
    reveal_key IS NULL OR started_at IS NOT NULL
  ),
  -- the pack/unit topics require their target, and no other topic may set one
  CONSTRAINT tournament_topic_target CHECK (
    (topic = 'pack' AND topic_pack_id IS NOT NULL AND topic_unit_id IS NULL) OR
    (topic = 'unit' AND topic_unit_id IS NOT NULL AND topic_pack_id IS NULL) OR
    (topic NOT IN ('pack','unit') AND topic_pack_id IS NULL AND topic_unit_id IS NULL)
  ),
  -- an ad-funded host must carry the verified ad event that paid for it
  CONSTRAINT tournament_ad_funding CHECK (
    host_funding <> 'rewarded_ad' OR host_ad_event_id IS NOT NULL
  )
);
CREATE INDEX tournaments_host_idx   ON tournaments (host_user_id, created_at DESC);
-- topic repeat-rate analytics (03 FQ9) and the per-window ad-grant cap (07 §12.7)
CREATE INDEX tournaments_topic_idx  ON tournaments (topic, started_at DESC)
  WHERE status = 'settled';
CREATE INDEX tournaments_adgrant_idx ON tournaments (host_user_id, started_at DESC)
  WHERE host_funding = 'rewarded_ad';
-- host quota: count started, quota-consuming tournaments in a rolling 7-day window (07 §12.7)
CREATE INDEX tournaments_quota_idx  ON tournaments (host_user_id, started_at DESC)
  WHERE quota_consumed = true;
CREATE INDEX tournaments_live_idx   ON tournaments (status, starts_at)
  WHERE status IN ('lobby','countdown','live');
CREATE INDEX tournaments_settle_idx ON tournaments (window_ends_at)
  WHERE status = 'live';
CREATE UNIQUE INDEX tournaments_idem ON tournaments (host_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
-- join codes are only resolvable while the lobby is open
CREATE INDEX tournaments_code_open_idx ON tournaments (join_code)
  WHERE status IN ('lobby','countdown') AND join_code IS NOT NULL;

CREATE TABLE tournament_participants (
  tournament_id   uuid NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_host         boolean NOT NULL DEFAULT false,
  crew_id         smallint,                   -- reserved for v1.5 team mode (03 §8.6)
  state           participant_state NOT NULL DEFAULT 'joined',
  band_at_join    band,
  theta_at_join   real,
  time_budget_multiplier real NOT NULL DEFAULT 1.0,  -- 1.25 under handicap (03 TN-9)
  -- live + final tallies (server-authoritative; the client's numbers are cosmetic)
  score           integer  NOT NULL DEFAULT 0,
  correct_count   smallint NOT NULL DEFAULT 0,
  answered_count  smallint NOT NULL DEFAULT 0,
  max_streak      smallint NOT NULL DEFAULT 0,
  total_elapsed_ms integer NOT NULL DEFAULT 0,
  -- results
  final_rank      smallint,
  outcome         text CHECK (outcome IN ('won','placed','finished','dnf','dns')),
  finished_at     timestamptz,
  pearls_awarded  smallint NOT NULL DEFAULT 0,
  xp_awarded      integer  NOT NULL DEFAULT 0,
  joined_at       timestamptz NOT NULL DEFAULT now(),
  left_at         timestamptz,
  PRIMARY KEY (tournament_id, user_id)
);
CREATE INDEX tp_user_idx  ON tournament_participants (user_id, joined_at DESC);
CREATE INDEX tp_rank_idx  ON tournament_participants (tournament_id, final_rank);
-- live standings read path (also mirrored in a Redis ZSET, 05 §15)
CREATE INDEX tp_live_idx  ON tournament_participants (tournament_id, score DESC, total_elapsed_ms);
-- exactly one host per tournament
CREATE UNIQUE INDEX tp_one_host ON tournament_participants (tournament_id)
  WHERE is_host = true;

-- The shared item set. IDENTICAL for every player (fairness is non-negotiable, 07 §12.1).
CREATE TABLE tournament_items (
  tournament_id  uuid NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  ordinal        smallint NOT NULL,
  exercise_id    uuid NOT NULL REFERENCES exercises(id),
  time_budget_ms integer NOT NULL,            -- per-type; ×multiplier per participant
  -- provenance of the draw, for debugging unfair-feeling matches
  draw_bucket    text NOT NULL CHECK (draw_bucket IN ('shared_review','stretch')),
  PRIMARY KEY (tournament_id, ordinal)
);
CREATE INDEX ti_exercise_idx ON tournament_items (exercise_id);

-- APPEND-ONLY. The authoritative record; participant tallies are derived from this.
CREATE TABLE tournament_answers (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  tournament_id  uuid NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ordinal        smallint NOT NULL,
  exercise_id    uuid NOT NULL REFERENCES exercises(id),
  answer         jsonb,
  correct        boolean NOT NULL,
  timed_out      boolean NOT NULL DEFAULT false,
  -- client monotonic-clock measurement, capped server-side at time_budget_ms (07 §12.6)
  elapsed_ms     integer NOT NULL,
  elapsed_ms_raw integer,                     -- pre-cap, kept for integrity analysis
  item_score     smallint NOT NULL DEFAULT 0,
  client_seq     smallint NOT NULL,           -- client's own ordering within an offline batch
  received_at    timestamptz NOT NULL DEFAULT now(),
  idempotency_key text,
  UNIQUE (tournament_id, user_id, ordinal)    -- one answer per item per player, ever
);
CREATE INDEX ta_player_idx ON tournament_answers (tournament_id, user_id, ordinal);
-- powers the group-miss line in the report ("6 of 8 got this wrong", 03 TN-11)
CREATE INDEX ta_item_idx   ON tournament_answers (tournament_id, ordinal, correct);
CREATE UNIQUE INDEX ta_idem ON tournament_answers (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE tournament_invites (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  tournament_id  uuid NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  inviter_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invitee_id     uuid REFERENCES users(id) ON DELETE CASCADE,   -- null = code/link only
  channel        text NOT NULL CHECK (channel IN ('in_app','push','link','code')),
  status         text NOT NULL DEFAULT 'sent'
                   CHECK (status IN ('sent','viewed','accepted','declined','expired')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  responded_at   timestamptz,
  UNIQUE (tournament_id, invitee_id)
);
CREATE INDEX tinv_invitee_idx ON tournament_invites (invitee_id, created_at DESC)
  WHERE status IN ('sent','viewed');

-- Per-item aggregate, computed once at settle. Denormalised because the report
-- reads it on every player's screen and it never changes afterwards.
CREATE TABLE tournament_item_stats (
  tournament_id  uuid NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  ordinal        smallint NOT NULL,
  attempts       smallint NOT NULL,
  correct_count  smallint NOT NULL,
  median_elapsed_ms integer,
  is_group_miss  boolean NOT NULL DEFAULT false,   -- ≥50% of finishers got it wrong
  PRIMARY KEY (tournament_id, ordinal)
);

-- Head-to-head record, maintained at settle. Drives rematches (03 TN-14).
CREATE TABLE tournament_head_to_head (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  wins        integer NOT NULL DEFAULT 0,
  losses      integer NOT NULL DEFAULT 0,
  draws       integer NOT NULL DEFAULT 0,
  last_met_at timestamptz,
  PRIMARY KEY (user_id, opponent_id),
  CONSTRAINT h2h_distinct CHECK (user_id <> opponent_id)
);
```

#### 8.3.1 Why these shapes

| Choice | Reason |
|---|---|
| `tournament_answers` is **append-only** with `UNIQUE (tournament_id, user_id, ordinal)` | Offline batches can arrive late, duplicated and out of order. The unique key makes replay idempotent at the database level, not just in application code, and participant tallies stay re-derivable. |
| `reveal_key` guarded by a CHECK against `started_at` | Makes the fair-reveal rule (`03 TN-6`) a database invariant rather than a convention a future agent can accidentally break. |
| `elapsed_ms` **and** `elapsed_ms_raw` | The capped value scores the match; the raw value feeds integrity analysis. Keeping both means we never have to choose between fair scoring and good forensics. |
| `theta_basis` stored on the tournament | The draw must be reproducible from `item_seed` + `theta_basis` long after the players' θ has moved on — otherwise a disputed match cannot be re-derived. |
| `time_budget_multiplier` per participant | Handicap levels the clock, not the content, so items stay identical and scores stay comparable (`03 TN-9`). |
| `tournament_item_stats` denormalised | Every player's report screen reads the group-miss line; computing it per request is a needless fan-out over `tournament_answers`, and it is immutable after settle. |
| `crew_id` nullable from day one | v1.5 team mode is then additive, with no migration to a live table (`03 §8.6`). |
| `topic` as an **enum** plus two nullable targets, guarded by a CHECK | Topics are a closed, stable set; the `pack`/`unit` variants need a target, and the CHECK makes "a pack race without a pack" unrepresentable rather than merely discouraged. |
| `host_funding` + `host_ad_event_id`, guarded by a CHECK | Makes the ad-funded hosting model auditable: every race records how it was paid for, and an ad-funded race cannot exist without the SSV-verified `ad_events` row that granted it. Without this, the per-window grant cap is unenforceable after the fact. |
| `item_count_reduced_from` | When a thin pool shortens a race (`07 §12.1.2`), the original intent is preserved, so "why was my race only 12 questions?" is answerable. |
| No partitioning yet | At 15 answers × 10 players, a tournament writes ~150 rows. Even 10k tournaments/day is ~1.5M rows/month — comfortable. **Revisit partitioning by `received_at` at ~50k tournaments/day**, and note it in `§16`. |
---

## 9. Social

```sql
CREATE TABLE follows (
  follower_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followee_id),
  CONSTRAINT no_self_follow CHECK (follower_id <> followee_id)
);
CREATE INDEX follows_followee_idx ON follows (followee_id);

CREATE TABLE blocks (
  blocker_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE user_reports (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      text NOT NULL,
  detail      text,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','actioned','dismissed')),
  reviewed_by uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE INDEX user_reports_open_idx ON user_reports (created_at DESC) WHERE status = 'open';

CREATE TABLE duels (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  challenger_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id  uuid REFERENCES users(id) ON DELETE CASCADE,   -- null until matched
  item_seed    bigint NOT NULL,                               -- same 10 items for both
  band         band NOT NULL,
  status       text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','active','complete','expired','declined')),
  challenger_score smallint, challenger_ms integer, challenger_done_at timestamptz,
  opponent_score   smallint, opponent_ms   integer, opponent_done_at   timestamptz,
  winner_id    uuid REFERENCES users(id),
  expires_at   timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX duels_user_idx ON duels (challenger_id, created_at DESC);
CREATE INDEX duels_opp_idx  ON duels (opponent_id,  created_at DESC);

-- 03 SO-5: both-or-neither weekly goal. Sticker-only chat ⇒ no moderation surface.
CREATE TABLE study_buddies (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  week_start  date NOT NULL,
  user_a_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_metric text NOT NULL DEFAULT 'xp',
  goal_target integer NOT NULL,
  a_progress  integer NOT NULL DEFAULT 0,
  b_progress  integer NOT NULL DEFAULT 0,
  both_met    boolean NOT NULL DEFAULT false,
  reward_claimed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT buddy_distinct CHECK (user_a_id <> user_b_id),
  UNIQUE (week_start, user_a_id),
  UNIQUE (week_start, user_b_id)
);

CREATE TABLE buddy_stickers (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  buddy_id   uuid NOT NULL REFERENCES study_buddies(id) ON DELETE CASCADE,
  sender_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sticker_key text NOT NULL,     -- from a fixed set of ~20
  created_at timestamptz NOT NULL DEFAULT now()
);
```

---

## 10. Certificates

```sql
CREATE TABLE certificate_types (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  slug          text UNIQUE NOT NULL,   -- 'beginner','medium','advanced','journey','skill_badge'
  title_key     text NOT NULL,
  cefr_claim    cefr_level,
  validity_months smallint,             -- null = no expiry (journey/skill)
  is_proficiency_claim boolean NOT NULL DEFAULT true,  -- journey certs = false (02 §9.2)
  template_key  text NOT NULL,
  criteria      jsonb NOT NULL          -- machine-checkable eligibility (07 §11)
);

CREATE TABLE certificates (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type_id       uuid NOT NULL REFERENCES certificate_types(id),
  exam_attempt_id uuid REFERENCES exam_attempts(id) ON DELETE SET NULL,
  journey_enrollment_id uuid REFERENCES journey_enrollments(id) ON DELETE SET NULL,
  verify_code   text NOT NULL UNIQUE,   -- 12-char Crockford base32, checksummed
  holder_name   text NOT NULL,          -- snapshot at issue time
  cefr_level    cefr_level,
  overall_percent real,
  skill_scores  jsonb NOT NULL DEFAULT '{}',
  issued_at     timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz,
  png_asset_id  uuid REFERENCES media_assets(id),
  pdf_asset_id  uuid REFERENCES media_assets(id),
  open_badge    jsonb,                  -- Open Badges 3.0 / W3C VC assertion (02 §9.3)
  revoked_at    timestamptz,
  revoke_reason text
);
CREATE INDEX certificates_user_idx ON certificates (user_id, issued_at DESC);
-- One live certificate per type per user (re-issue supersedes)
CREATE UNIQUE INDEX certificates_one_live ON certificates (user_id, type_id)
  WHERE revoked_at IS NULL;
```

---

## 11. Billing

```sql
CREATE TABLE plans (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  slug        text UNIQUE NOT NULL,     -- 'super','super_family','super_student'
  tier        tier NOT NULL DEFAULT 'super',
  seats       smallint NOT NULL DEFAULT 1,
  features    jsonb NOT NULL,           -- the entitlement set this plan grants
  status      text NOT NULL DEFAULT 'active'
);

CREATE TABLE prices (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  plan_id     uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  interval    text NOT NULL CHECK (interval IN ('month','quarter','year','lifetime')),
  amount_minor bigint NOT NULL,         -- 14900 = ৳149.00
  currency    char(3) NOT NULL DEFAULT 'BDT',
  rail        text,                     -- null = all web rails; 'play'/'appstore' for store SKUs
  store_product_id text,                -- Play/App Store product identifier
  trial_days  smallint NOT NULL DEFAULT 0,
  active      boolean NOT NULL DEFAULT true,
  UNIQUE (plan_id, interval, currency, rail)
);

CREATE TYPE sub_status AS ENUM
  ('trialing','active','past_due','grace','paused','canceled','expired');

CREATE TABLE subscriptions (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id         uuid NOT NULL REFERENCES plans(id),
  price_id        uuid NOT NULL REFERENCES prices(id),
  status          sub_status NOT NULL,
  rail            text NOT NULL CHECK (rail IN
                    ('bkash','nagad','card','bank','play','appstore','manual','promo')),
  provider_ref    text,                 -- provider subscription/transaction id
  current_period_start timestamptz NOT NULL,
  current_period_end   timestamptz NOT NULL,
  trial_end       timestamptz,
  grace_until     timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  canceled_at     timestamptz,
  cancel_reason   text,
  auto_renew      boolean NOT NULL DEFAULT true,
  owner_user_id   uuid REFERENCES users(id),   -- family plan payer
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscriptions_user_idx ON subscriptions (user_id, created_at DESC);
CREATE INDEX subscriptions_renew_idx ON subscriptions (current_period_end)
  WHERE status IN ('active','trialing','grace');
CREATE UNIQUE INDEX subscriptions_one_active ON subscriptions (user_id)
  WHERE status IN ('trialing','active','past_due','grace');

CREATE TABLE subscription_members (     -- family plan seats
  subscription_id uuid NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at       timestamptz NOT NULL DEFAULT now(),
  removed_at      timestamptz,
  PRIMARY KEY (subscription_id, user_id)
);

-- THE source of truth the clients read (invariant I8). Recomputed on every
-- subscription/payment event; never written by a client.
CREATE TABLE entitlements (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tier         tier NOT NULL DEFAULT 'free',
  features     jsonb NOT NULL DEFAULT '{}',
  source       text NOT NULL DEFAULT 'none',   -- 'subscription','promo','comp','family','trial'
  subscription_id uuid REFERENCES subscriptions(id) ON DELETE SET NULL,
  expires_at   timestamptz,
  grace_until  timestamptz,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX entitlements_expiry_idx ON entitlements (expires_at) WHERE tier <> 'free';

CREATE TYPE payment_status AS ENUM
  ('created','pending','authorized','succeeded','failed','canceled','refunded','partially_refunded');

CREATE TABLE payments (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES subscriptions(id) ON DELETE SET NULL,
  price_id        uuid REFERENCES prices(id),
  rail            text NOT NULL,
  provider        text NOT NULL,          -- 'sslcommerz','bkash','nagad','play','appstore'
  provider_ref    text,                   -- provider txn id
  merchant_ref    text NOT NULL UNIQUE,   -- OUR order id, sent to the provider
  amount_minor    bigint NOT NULL,
  currency        char(3) NOT NULL DEFAULT 'BDT',
  fee_minor       bigint,
  net_minor       bigint,
  vat_minor       bigint,
  status          payment_status NOT NULL DEFAULT 'created',
  failure_code    text,
  failure_message text,
  promo_code_id   uuid,
  idempotency_key text,
  provider_raw    jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  settled_at      timestamptz,
  reconciled_at   timestamptz             -- set by the daily reconciliation job (08 §4.4)
);
CREATE INDEX payments_user_idx     ON payments (user_id, created_at DESC);
CREATE INDEX payments_status_idx   ON payments (status, created_at);
CREATE INDEX payments_unrecon_idx  ON payments (created_at)
  WHERE status IN ('pending','authorized') AND reconciled_at IS NULL;
CREATE UNIQUE INDEX payments_idem  ON payments (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE refunds (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  payment_id  uuid NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  amount_minor bigint NOT NULL,
  reason      text NOT NULL,
  provider_ref text,
  status      text NOT NULL DEFAULT 'pending',
  requested_by uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

-- Every inbound webhook, stored before processing. Replay-safe.
CREATE TABLE provider_webhooks (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  provider      text NOT NULL,
  event_id      text NOT NULL,
  event_type    text,
  signature_ok  boolean NOT NULL,
  payload       jsonb NOT NULL,
  received_at   timestamptz NOT NULL DEFAULT now(),
  processed_at  timestamptz,
  process_error text,
  attempts      smallint NOT NULL DEFAULT 0,
  UNIQUE (provider, event_id)
);
CREATE INDEX webhooks_unprocessed_idx ON provider_webhooks (received_at)
  WHERE processed_at IS NULL;

CREATE TABLE promo_codes (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  code        citext UNIQUE NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('percent_off','amount_off','free_days','referral')),
  value       integer NOT NULL,
  plan_id     uuid REFERENCES plans(id),
  max_redemptions integer,
  redeemed_count  integer NOT NULL DEFAULT 0,
  per_user_limit  smallint NOT NULL DEFAULT 1,
  starts_at   timestamptz,
  expires_at  timestamptz,
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE promo_redemptions (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  promo_code_id uuid NOT NULL REFERENCES promo_codes(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  payment_id    uuid REFERENCES payments(id) ON DELETE SET NULL,
  redeemed_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (promo_code_id, user_id)
);

CREATE TABLE referrals (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  referrer_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referee_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code          text NOT NULL,
  qualified_at  timestamptz,       -- set after the referee completes 5 lessons (03 SO-8)
  reward_granted_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (referee_id)
);

-- Rewarded-ad verification + frequency state (03 MN-4/MN-5)
CREATE TABLE ad_events (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('rewarded','interstitial','native')),
  placement  text NOT NULL,
  network    text NOT NULL DEFAULT 'admob',
  ssv_verified boolean NOT NULL DEFAULT false,   -- server-side verification for rewarded
  reward_kind text, reward_amount integer,
  local_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ad_events_user_day_idx ON ad_events (user_id, local_date, kind);

-- Deferred foreign key: `tournaments` (§8.3) is defined before `ad_events`, so the
-- link from an ad-funded race to the rewarded-ad grant that paid for it is added here.
-- Keeping it as a real FK is what makes the per-window ad-grant cap auditable (07 §12.7).
ALTER TABLE tournaments
  ADD CONSTRAINT tournaments_host_ad_event_fk
  FOREIGN KEY (host_ad_event_id) REFERENCES ad_events(id) ON DELETE SET NULL;
```

---

## 12. Notifications, analytics, admin

```sql
CREATE TABLE notification_preferences (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category   text NOT NULL,     -- 'practice','streak','reviews','tree','league','social',
                                -- 'report','product','billing'
  push       boolean NOT NULL DEFAULT true,
  email      boolean NOT NULL DEFAULT true,
  PRIMARY KEY (user_id, category)
);

-- PARTITIONED BY MONTH
CREATE TABLE notification_sends (
  id          uuid NOT NULL DEFAULT uuidv7(),
  user_id     uuid NOT NULL,
  channel     text NOT NULL CHECK (channel IN ('push','email','inapp')),
  category    text NOT NULL,
  template_key text NOT NULL,
  variant     text,                 -- A/B copy variant
  dedupe_key  text,
  payload     jsonb,
  provider_ref text,
  status      text NOT NULL DEFAULT 'queued'
                CHECK (status IN ('queued','sent','delivered','opened','failed','suppressed')),
  suppress_reason text,             -- 'preference','quiet_hours','cap','dedupe'
  scheduled_for timestamptz,
  sent_at     timestamptz,
  opened_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);
CREATE INDEX notif_user_idx   ON notification_sends (user_id, created_at DESC);
CREATE UNIQUE INDEX notif_dedupe_idx ON notification_sends (user_id, dedupe_key, created_at)
  WHERE dedupe_key IS NOT NULL;

-- Learner's best hour, learned from behaviour (07 §10)
CREATE TABLE user_send_time_model (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hour_weights real[] NOT NULL,     -- 24 values, local hours
  best_hour   smallint,
  confidence  real,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- PARTITIONED BY MONTH. Mirror of the analytics sink; Postgres is NOT the
-- source of truth for product analytics, but we keep a copy for SQL joins.
CREATE TABLE analytics_events (
  id          uuid NOT NULL DEFAULT uuidv7(),
  event_uuid  uuid NOT NULL,            -- client-generated, for idempotency
  user_id     uuid,
  session_id  uuid,
  name        text NOT NULL,            -- 'learn.lesson_completed' (05 §11.1)
  props       jsonb NOT NULL DEFAULT '{}',
  platform    text, app_version text, locale text,
  experiments jsonb NOT NULL DEFAULT '{}',
  ts_client   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);
CREATE UNIQUE INDEX analytics_dedupe_idx ON analytics_events (event_uuid, created_at);
CREATE INDEX analytics_name_idx ON analytics_events (name, created_at DESC);
CREATE INDEX analytics_user_idx ON analytics_events (user_id, created_at DESC);

CREATE TABLE experiments (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  key        text UNIQUE NOT NULL,
  status     text NOT NULL DEFAULT 'draft'
               CHECK (status IN ('draft','running','paused','concluded')),
  variants   jsonb NOT NULL,           -- [{key, weight}]
  primary_metric text,
  started_at timestamptz, ended_at timestamptz
);

CREATE TABLE experiment_assignments (
  experiment_id uuid NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  variant       text NOT NULL,
  assigned_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (experiment_id, user_id)
);

CREATE TABLE admin_roles (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role    text NOT NULL CHECK (role IN
            ('owner','admin','content_editor','content_reviewer','support','analyst','readonly')),
  granted_by uuid REFERENCES users(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

-- APPEND-ONLY. Every CMS/admin mutation.
CREATE TABLE audit_log (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  actor_id    uuid REFERENCES users(id),
  action      text NOT NULL,       -- 'content.publish','user.comp_super','payment.refund'
  entity_type text, entity_id uuid,
  before      jsonb, after jsonb,
  ip          inet, user_agent text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_actor_idx  ON audit_log (actor_id, created_at DESC);
CREATE INDEX audit_entity_idx ON audit_log (entity_type, entity_id, created_at DESC);

-- 09 §5: everything AI-drafted or learner-flagged lands here
CREATE TABLE content_review_queue (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  entity_type text NOT NULL,       -- 'word','word_sense','mnemonic','exercise','passage',...
  entity_id   uuid NOT NULL,
  reason      text NOT NULL,       -- 'ai_draft','user_flag','quality_metric','licence_check'
  priority    smallint NOT NULL DEFAULT 3 CHECK (priority BETWEEN 1 AND 5),
  detail      jsonb NOT NULL DEFAULT '{}',
  assigned_to uuid REFERENCES users(id),
  status      text NOT NULL DEFAULT 'open'
                CHECK (status IN ('open','in_review','approved','rejected','deferred')),
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  notes       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crq_open_idx ON content_review_queue (status, priority, created_at)
  WHERE status IN ('open','in_review');

-- Learner feedback on a mnemonic (02 §6.5 feedback loop)
CREATE TABLE mnemonic_votes (
  mnemonic_id uuid NOT NULL REFERENCES mnemonics(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  helpful     boolean NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mnemonic_id, user_id)
);

CREATE TABLE share_cards (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL,       -- 'streak','forest','level_up','certificate','weekly','ielts'
  short_code  text UNIQUE NOT NULL,
  stats_hash  text NOT NULL,       -- deterministic cache key component (04 §9)
  size        text NOT NULL,
  asset_id    uuid REFERENCES media_assets(id),
  view_count  integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, stats_hash, size)
);
CREATE INDEX share_cards_code_idx ON share_cards (short_code);
```

---

## 13. Derived / scheduled jobs that write to these tables

| Job | Cadence | Writes |
|---|---|---|
| `partition-maintenance` | daily 01:00 UTC | creates next-3-month partitions, drops > 25 months |
| `streak-rollover` | hourly (per-timezone sweep) | `streaks`, `streak_events`, consumes freezes |
| `tree-wilt` | daily per timezone | `trees.vigour` (never below 40) |
| `league-rollover` | Mondays 00:00 Asia/Dhaka | `league_members.final_rank/outcome`, `user_league_state`, snapshots Redis ZSETs |
| `daily-quests-assign` | daily per timezone | `user_quests` (3 weighted draws) |
| `srs-due-cache` | every 5 min | Redis due counts |
| `exercise-quality-refresh` | nightly | `exercises.correct_rate / abandon_rate / median_elapsed_ms / attempts_count` |
| `irt-calibration` | weekly | `exercises.irt_difficulty / irt_discrimination` (07 §4.4) |
| `fsrs-optimise` | weekly, users with ≥ 400 reviews | `srs_parameters` |
| `mnemonic-quality` | nightly | `mnemonics.quality_score`; enqueues `content_review_queue` at > 10% negative |
| `word-capture-enrich` | queue-driven | `word_capture_requests`, `words`, `content_review_queue` |
| `payment-reconcile` | hourly | `payments.reconciled_at`, repairs `entitlements` |
| `entitlement-sweep` | every 15 min | `entitlements` for expiries/grace |
| `speech-audio-purge` | daily | deletes R2 audio past `audio_delete_after` |
| `weekly-report` | Sundays, per timezone | `notification_sends`, share cards |
| `winback-series` | daily | `notification_sends` at inactivity day 3/7/14/30 |
| `send-time-model` | weekly | `user_send_time_model` |
| `forest-score-refresh` | on gp_event + nightly full | `user_forests.forest_score` |

---

## 14. Seed data strategy

`packages/db/seed/` with idempotent, ordered seeds (re-running must be safe):

| Order | Seed | Contents |
|---|---|---|
| 01 | `reference` | `league_tiers` (8 rivers), `certificate_types`, `rubrics` (IELTS writing/speaking), `quests` (~25), `achievements` (~45) |
| 02 | `l1-data` | `l1_phoneme_interference` (18 rows, `02 §7.1`), `l1_error_patterns` (~250 rows, `13 §5`) |
| 03 | `course` | 1 course, `units` (36), `skills` (62 with `l1_priority`) |
| 04 | `wordlists` | NGSL 1.2 + CEFR-J tags → `words` (level/frequency/IPA skeletons). **Script records provenance in `words.ngsl_rank` / `cefrj_level` and writes an attribution manifest.** |
| 05 | `packs` | `word_packs` (~66) + membership |
| 06 | `content-sample` | Unit 1–4 fully authored (lessons, exercises, senses, examples, mnemonics, story) — enough for a complete demo and for E2E tests |
| 07 | `journeys` | 5 journeys with days + items |
| 08 | `exams` | placement + unit checkpoints + Beginner Exit, with `is_exam_only` items |
| 09 | `plans` | plans, prices (BDT), promo codes |
| 10 | `dev-users` | **dev/staging only**: 12 synthetic learners at varied bands, streaks, forests and tree journals, for UI work without manual grinding |

**Rule:** seeds 01–09 run in production once. Seed 10 is gated on `NODE_ENV !== 'production'`.

---

## 15. Migration policy

| Rule | Detail |
|---|---|
| Forward-only | No down migrations in production. A mistake is fixed by a new migration. |
| Expand → migrate → contract | Add a nullable column → backfill in batches → make it NOT NULL in a later migration → drop the old column after clients have shipped. **Never** rename or drop a column in the same release that stops writing it. |
| Locks | `CREATE INDEX CONCURRENTLY`; `ALTER TABLE ... ADD COLUMN` without a volatile default; `SET lock_timeout = '3s'` + retry on every DDL |
| Backfills | Batched (≤ 10 k rows), rate-limited, resumable, run as a worker job — never inside the migration |
| Enums | `ALTER TYPE ... ADD VALUE` only (never remove). Prefer `text` + CHECK when a set may shrink |
| Partitions | Created by the maintenance job, not by migrations |
| Review | Every migration PR includes: the generated SQL, an estimated row count touched, and a rollback note |
| Testing | CI runs migrations against a restored anonymised staging snapshot and asserts no statement exceeds 5 s |

---

## 16. Query patterns to get right (with their indexes)

| Query | Index relied on |
|---|---|
| SRS due queue for a user | `srs_cards_due_idx (user_id, due_at) WHERE state IN (...)` |
| Adaptive item pool by type + difficulty | `exercises_pool_idx (type, irt_difficulty) WHERE live AND NOT exam_only` |
| Today's XP and goal state | `user_xp_daily` PK |
| League standings | Redis ZSET; fallback `league_members_rank_idx` |
| Friends leaderboard | `follows_followee_idx` + `user_xp_totals` PK |
| Forest render | `trees_user_idx`; journal counts denormalised on `trees.word_count` |
| Tree word journal page | `twj_matured_idx (tree_id, matured_at)` |
| Weak phonemes | `phoneme_weak_idx (user_id, score) WHERE is_priority` |
| Open mistakes grouped by skill | `mistakes_skill_idx` |
| My Words list and capture (T-046) | `word_capture_requests WHERE user_id = $1 ORDER BY created_at DESC, id DESC` (keyset), and the repeat check `user_id = $1 AND (word_id = $2 OR (word_id IS NULL AND lemma_guess = $3))`: `word_capture_requests_user_id_fk_idx`; a learner holds tens of captures, so the per-user sort is cheap. The fast-path lookup is `words.lemma = ANY($candidates) AND status = 'live'` on `words_lemma_key`. Off the lesson path |
| Note search (T-047a) | `user_id = $1 AND deleted_at IS NULL AND (search_tsv @@ websearch_to_tsquery('simple', q) OR body_plain ILIKE '%q%' OR title ILIKE '%q%')`, newest-updated first: `notes_search_idx` (GIN tsvector) + `notes_plain_trgm` serve the two match arms; at v0.1 volume a learner's handful of notes is read through `notes_user_idx`, which also serves the list `(user_id, updated_at DESC)` keyset |
| Checkpoint completion (GQ25, only when the lesson is a `checkpoint`): "checkpoint GP paid before" and the unit's teaching lessons | `gp_events_user_day_idx (user_id, local_date)` narrows to the learner, then `lesson_sessions` PK on `ref_id`; `exercises_lesson_id_fk_idx` for the checkpoint's items; `lessons` by `unit_id` + `lesson_words` PK. No new index: a learner's GP rows are a few per day and the query runs once per checkpoint, not per answer |
| Per-answer explanation count (T-029a, every answer): wrongs in this session for the item and its skill | `srs_reviews_user_idx (user_id, reviewed_at DESC)` with `reviewed_at >= lesson_sessions.started_at`, plus `session_id` and `rating = 1`, then join `exercises` on `exercise_id`. The time bound is what the index can range, so a learner's older reviews stay out of the scan. `srs_reviews` is not one of the monthly-partitioned tables, so this is an index range. No `(session_id)` index in v0.1: a session is a few minutes of rows. Add `srs_reviews (session_id)` if sessions ever get long |
| `exercise-quality-refresh` (nightly, 03:00 Dhaka) | one grouped pass over `srs_reviews` by `exercise_id` — a full scan, no index on `exercise_id`; fine at v0.1 volume and off the request path. Add `srs_reviews (exercise_id)` when the nightly run passes ~1 min |
| Offline lesson floor (AQ30, P131 (2)): an offline `session.create`'s version, its lesson's unit and this learner's first pack download; and the pack body route's write of that download | `lesson_versions` PK, `lessons` PK, `unit_progress` PK `(user_id, unit_id)` — read and upsert by primary key only, no new index (`0014`) |
| Entitlement check (every request) | `entitlements` PK — **cache in Redis for 60 s**, invalidate on billing events |
| Content quality dashboard | `exercises_quality_idx` |
| Unreconciled payments | `payments_unrecon_idx` |
| Parent deletes that cascade or null a child (account deletion `T-058`, content archival) | the 73 `*_fk_idx` in `migrations/0006_fk_indexes.sql` (DBQ1). Three are on the lesson path and cost a btree per insert there: `srs_cards_skill_id_fk_idx`, `srs_cards_word_sense_id_fk_idx`, `exercises_sense_id_fk_idx`. The last also serves the review queue's exercise lookup by sense, and `lesson_words_sense_id_fk_idx` / `lesson_words_word_id_fk_idx` serve its unit grouping (GQ11) |

**The three queries that will break first at scale** — budget load tests for these:
1. SRS due queue at 1 M users (mitigation: Redis due-count cache + per-user partition-friendly index).
2. League rollover (mitigation: Redis ZSET + batched snapshot write, not a giant SQL ranking query).
3. `exercise_attempts` writes during peak hours (mitigation: monthly partitions, async non-critical fields).

---

## 17. Open questions

Raised by `pnpm --filter @boro/db verify`, which applies this document's SQL to a real
PostgreSQL and then asserts the structural claims `§0` makes about the result. `PLAN.md §10`
verified the schema once by hand; this turns that into something CI re-runs, and it immediately
found two things `§0` asserts that the DDL does not actually do.

| # | Question | Status |
|---|---|---|
| **DBQ1** ⚠️ | **`§0` says "Every FK gets an index". 100 of the 198 foreign keys have no index whose leading columns match them** — 43 `ON DELETE CASCADE`, 30 `ON DELETE SET NULL`, 27 `NO ACTION`. For the 73 cascading ones Postgres sequentially scans the child table on **every parent delete**, and **28 of them point at `users`**, so one account deletion — a Play policy requirement (`T-058`) — scans all 28 tables in full. Two concrete examples: `blocks.blocked_id` is only the *second* column of the PK `(blocker_id, blocked_id)`, so "who has blocked me?" is a full scan; `enrollments.course_id` is the second column of `(user_id, course_id)`, so deleting a course scans every enrolment. **The fix is written and verified but deliberately not applied**: `packages/db/migrations/0003_fk_indexes.sql.proposed`, staged into three groups by urgency. 100 indexes cost real write throughput and `§16` asks for a note on any new index on the lesson path, so **which subset to add is a founder call**, not an agent's. Applying all of it takes `verify --strict` to 14/14. | ✅ **Decided 2026-11-17 (founder):** apply **groups 1 + 2** of `0003_fk_indexes.sql.proposed` — every `CASCADE` / `SET NULL` FK gets an index. Group 3 only where a real query needs it, with a `§16` note. **Done (FU-5):** `migrations/0006_fk_indexes.sql`; group 3 kept as `fk_indexes_no_action.sql.proposed`; `verify` now fails on an unindexed CASCADE / SET NULL FK and reports NO ACTION ones |
| ~~DBQ2~~ | ~~`§0` says the append-only ledgers are "Enforced by a trigger + a revoked UPDATE grant".~~ **Neither existed anywhere in this document** — `UPDATE gp_events SET amount = amount - 100` was accepted without error, so the rule `CLAUDE.md §5` and the `§7` trap table both rely on, and which invariant **I4** rests on, was documentation only. | ✅ **Fixed** in `0002_append_only_enforcement.sql`, which implements the behaviour `§0` already specifies: a statement-level `BEFORE UPDATE OR DELETE` trigger raising `restrict_violation` with a hint pointing at the correcting-row pattern, plus the conditional `REVOKE` for the day the API stops connecting as the database owner. The trigger is statement-level so a 10,000-row `UPDATE` fails once rather than per row, and it stands down under `session_replication_role = replica` so a logical restore still works. **One scope question remains:** `§0` names five ledgers, `CLAUDE.md §5` names six (adding `tree_word_journal`). The migration covers all six, since `CLAUDE.md` takes precedence and a journal word is exactly the earned thing I4 protects — but `§0` should be corrected to list six. |
| **DBQ3** | `PLAN.md §10`'s recorded object counts no longer match this document. Measured on a clean apply: **125 tables** (not 118), **306 indexes** (not 279), **198 foreign keys** (not 179), **82 CHECK constraints** (not 69), **20 enum types** (not 15), 3 range-partitioned tables and 1 generated column. The two load-bearing claims **do** still hold — the DDL applies with zero errors, and every table has a primary key. The counts most likely date from before tournaments were added in `PLAN.md` v2.1–v2.2. Replace them with the figures `verify` prints, so they cannot go stale again. | ✅ **Decided 2026-11-17 (founder):** replace the counts. **Done** — `PLAN.md §10` now carries the measured figures |
| **DBQ5** ⚠️ | **The append-only trigger makes deletion impossible anywhere it cascades — including account deletion, which `T-058` needs for Play policy.** Verified on a real database: `DELETE FROM users WHERE id = …` fails with `DELETE on xp_events is not allowed`, because `xp_events.user_id` is `ON DELETE CASCADE` and the trigger fires on the cascade. The same happens for content: deleting a `words` row cascades into `tree_word_journal` and is rejected, so a word can never be removed once a single learner has matured it. This is not an argument against the trigger — `0002` implements exactly what `§0` specifies, and I4 is the reason it exists — but it means **there is currently no way to delete a learner's account**, and Google Play requires one. Three options, and the choice is legal as much as technical (`CLAUDE.md §12`): **(a)** run erasure in a maintenance path under `session_replication_role = replica`, where the trigger already stands down — simple, but it disables every other trigger and FK check for that session; **(b)** anonymise instead of erase — sever `user_id` on the ledgers and scrub the PII in `users`, keeping the rows that disputes and formula replays depend on, which is the usual answer where a ledger is load-bearing; **(c)** exempt cascades from the trigger — the weakest, since a cascade is still a delete and the hole would be reachable by adding an FK. Nothing can be built against account deletion until this is settled. | ✅ **Decided 2026-11-17 (founder):** **(b) anonymise.** Keep the `users` row as a tombstone with every personal field scrubbed and identities/devices/sessions removed; ledger rows keep their `user_id`, which then points at a row with no personal data, so nothing append-only is updated or deleted. The exact field list is `T-058`'s, which is now unblocked. **Built (T-058, delegated to Claude 2026-11-18):** `users` — `username`, `phone_e164`, `phone_verified_at`, `email`, `email_verified_at`, `password_hash`, `birth_year`, `last_active_at` cleared, `status = 'deleted'`, `deleted_at` set, `token_version` bumped; `user_profiles` — `display_name = ''`, `avatar_config = {}`, `avatar_url`, `bio`, `learning_goal` cleared, `profile_visibility = 'private'`; `auth_identities`, `refresh_tokens`, `devices` deleted. `0011_deleted_user_tombstone.sql` lets a tombstone have no email or phone. **Any table added later that holds personal data must be added to `anonymiseUser`.** |
| **DBQ6** | **A guest account cannot be stored, and the schema does not say what guest mode is.** `auth_provider` has a `guest` value whose `provider_uid` is "the device install id", and `packages/schemas` already has `GuestStartRequest`, `MergeGuestRequest { guestUserId }` and `SessionUser.isGuest` — so the contracts assume a server-side guest user. But `users_identity_present CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL)` rejects a `users` row with neither, so that row cannot exist. `03 ON-6` ("local progress merges server-side without duplication, idempotent on `device_install_id`") does not settle which model is meant. Two constraints shape the answer: (1) **merging by re-pointing rows is impossible** — `xp_events`, `gp_events`, `srs_reviews` and `tree_word_journal` are append-only (`0002`), so `UPDATE … SET user_id` is rejected; (2) **a device-only guest** (no server row; progress replayed from the outbox at sign-up) depends on T-031/T-032 offline sync, which does not exist, and needs the content endpoints to be reachable without a token. The model T-020 is waiting on: a server-side guest `users` row (needs this CHECK relaxed, e.g. an `is_guest` column and `CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL OR is_guest)`), **upgraded in place** on register/Google so nothing moves and nothing can duplicate. **Still open even then:** a guest who signs into an account that ALREADY exists — copy the guest's progress in as new rows (and how SRS cards for the same word reconcile), or keep the account's progress and tell the learner the guest's will not carry over. Raised by T-020. | ✅ **Decided 2026-11-17.** (1) **A server-side guest, upgraded in place**: `0005_guest_users.sql` adds `users.is_guest` and the two CHECKs; `POST /v1/auth/guest` creates or resumes the guest for an install; `register` and `google` called WITH a guest's access token turn that row into the account. (2) **A guest signing into an account that already exists keeps that account**; the guest row is left untouched (I4), and the app warns first that guest progress will not carry over. `upgradeGuest` deletes the `guest` identity, so an install id stops being a credential once its guest has an email. |
| **DBQ4** ⚠️ | **`srs_cards` has no column for FSRS-6's `learning_steps`, and losing it stops cards graduating.** `ts-fsrs@6` added a `learning_steps` field to its card — the position in the learning-steps sequence. Verified by replaying two `GOOD` ratings with and without it persisted: with it, the card graduates to `review` with a 2-day interval; without it, the card stays in `learning` on a 20-minute interval **forever**. A card that never graduates never matures, so it never fires a `word_matured` GP event and never reaches `tree_word_journal` — the Forest would simply stop filling. `Card.learningSteps` in the engine already round-trips the value, so the fix is one `smallint` column; it is held as a proposal rather than applied because a `srs_cards` migration is a schema change (`CLAUDE.md §12`). See AQ7 in `07 §15.1` for the wider FSRS-5 vs FSRS-6 question this came from. | ✅ **Decided 2026-11-12: apply.** `0004_srs_learning_steps.sql` is live, ring 2 round-trips the value, and `apps/api` `learn.spec.ts` asserts a card graduates to `review` across two answers. Keeping the column means staying on FSRS-6; AQ7's scheduler-API half is still open. |
| **DBQ7** | **The Drizzle schema and the migration disagree on `skills.prerequisites`' default.** `0001_initial.sql` and `§4` above say `DEFAULT '{}'`; `packages/db/src/schema/curriculum.ts:197` says `.default([''])` — an array holding one empty string, which is not a uuid. Inserts through the migrated DB get the right default today, but anything that generates SQL from the Drizzle schema (a future `drizzle-kit generate`) would emit the wrong one. Found by T-030a's fixture, which now sets `prerequisites: []` explicitly. One-line fix; not made here (R3). | ✅ **Decided 2026-11-17 (founder):** fix it. **Done** — the Drizzle default is now `[]` |
| **DBQ8** | **`streaks` has no column for the length a repair restores.** `07 §9.3` and `03 GM-4` restore `previousLengthForRepair + 1` within 48 h of a break, and the engine returns that value, but `§8` gave it nowhere to live — the first break would lose it and no repair could ever work. Found while building T-026's `complete`. | ✅ **Decided 2026-11-18 (founder): add it.** `0008_streak_repair_length.sql`, nullable `integer` with a `>= 0` CHECK. |
| **DBQ9** | **A lesson session does not record its item queue.** Once `create` mixes due SRS cards into the lesson (`07 §5.2`), `answers` cannot check an item belongs to the session and `complete` cannot check every queued item was answered (P37). | ✅ **Decided 2026-11-18 — delegated to Claude (recommended default):** `0009_lesson_session_items.sql` adds `lesson_sessions.item_ids uuid[]`, written once at `create`. |
| **DBQ10** | **The Mistake Ledger cannot check its exit spacing.** `03 RV-2`: an item leaves after "2 consecutive corrects at ≥ 1-day spacing"; `§7.3` stores the count but not when the last correct was. | ✅ **Decided 2026-11-19 — delegated to Claude (recommended default):** `0012_mistake_last_event_on.sql` adds `mistakes.last_event_on date`, the learner-local day of the last counted event (`24 §5` P58). |
| **DBQ11** | **An exercise can go live (and be answered) with neither `sense_id` nor `skill_id`.** I3 requires every graded outcome to write exactly one SRS card; `srs_card_target_exactly_one` then rejects the insert and the learner sees a 500 / retry loop. A table CHECK is wrong: both FKs are `ON DELETE SET NULL`, and drafts are legitimately incomplete. | ✅ **Decided 2026-11-21 — delegated to Claude:** no table CHECK. Engine `cardTargetOf` (sense wins; null when neither). Publish gate refuses lesson → `live` with 422 `exercise_target_missing` (offending ids in `fields`). Answer / mistakes-retry throw `EXERCISE_TARGET_MISSING` (422) before any write. No migration, no backfill, no mobile change. |
| **DBQ12** | **The word record has nowhere to keep what T-071's review writes, nor two fields the editor is meant to edit.** (a) `22` T-071 "writes `reviewedAt` + reviewer" and `21 §7` tracks a `reviewerNote`, and `02 §6.3`'s word JSON has `reviewedBy`/`reviewedAt`, but `words` has none of the three; `mnemonics` has `reviewed_by`/`reviewed_at` only for the mnemonic. (b) `09 §4.1`'s "reviewed by a `content_reviewer` who is **not the author**" cannot be checked: `words` has no author column. (c) The **BD-error note** (`21 §6` `bdErrorNote`, `02 §6.3`, `09 §2.2`) has no column and no `translations` field defined. (d) `21 §6` drafts **two** Bangla glosses per sense (`glossBn: [..., ...]`) and `09 §4.1` requires ≥ 2, but `translations`' key (`entity_type, entity_id, locale, field`) holds one `gloss` per sense. `content_review_queue` has `reviewed_by`, `reviewed_at` and `notes` but `20 §7` lists it as unused in v0.1. Found building T-071, 2026-12-04. | ✅ **Decided 2026-12-05 by the founder** (Claude's recommendation), for (a): the word record gets a reviewer, a review time and a reviewer note, added by a migration in a later PR. Until then the review record stays the `word.approve`/`word.reject` audit row, read back as `lastReview` (P101). **Still open:** (b) is not enforced. **(c), (d) ✅ Delegated to Claude (recommended default), 2026-12-05 (`24 §5` P138):** (d) a sense's second Bangla gloss is a second `translations` row on the same `word_sense`, `field = 'gloss_2'` (`bn-BD`, the same status semantics as `gloss`); (c) the BD-error note is a `translations` row on the `word_sense`, `field = 'bd_error_note'` (`bn-BD`). No migration — `translations` is keyed by field — and every reader of `gloss` is unchanged. NQ5's gate counts `gloss` + `gloss_2`; the editor shows and edits both texts; `05b-export` round-trips them. Implementation (c), (d): PR #250. **(a) built:** `0015_word_review_record.sql` adds `words.reviewed_by uuid REFERENCES users(id)` (NO ACTION, like `mnemonics.reviewed_by`, so no FK index — DBQ1), `reviewed_at timestamptz`, `reviewer_note text`; nullable, no backfill. The editor's approve and reject set them in the transaction that writes the audit row, which stays the history and the only record of approve-vs-reject (`lastReview`, `05b-export` read it) (`24 §5` P135). Implementation: PR #249. |
| **DBQ15** | **`user_settings.quiet_hours` cannot hold the example its own comment gives.** `§2` declares `quiet_hours int4range -- [23,7) local hours`, but PostgreSQL refuses a range whose lower bound exceeds its upper (`range lower bound must be less than or equal to range upper bound`), and quiet hours that cross midnight are the usual case. Found building T-055a, 2026-12-04. | ✅ **Decided 2026-12-05 by the founder** (Claude's recommendation): keep the P119 encoding — a window that crosses midnight is stored with its end pushed past midnight, so 23:00–07:00 is `[23,31)`; `packages/db` `quietHoursToRange`/`quietHoursFromRange` stay the only readers and writers. The `§2` comment's `[23,7)` example is corrected in a later code PR only if the generated-migration test allows it; the SQL blocks in this doc are not edited, because a test keeps them identical to the migration. Implementation: not started. |
| **DBQ13** | **A note has one `client_updated_at`, but `05 §8.3` resolves two devices' edits "at the **field** level".** One timestamp says which device wrote last, not which wrote each field last, so an older title edit could not survive a newer body edit, and the loser of a body conflict could not be told from an ordinary later save. Found building T-047a, 2026-12-04. | ✅ **Decided 2026-12-04 — delegated to Claude (recommended default), `24 §5` P115:** `0013_note_field_clocks.sql` adds `notes.field_clocks jsonb NOT NULL DEFAULT '{}'` (CHECK: an object) — field → ISO client time of the edit that set it (`title`, `body`, `folderId`, `pinned`, `links`, `deleted`). `client_updated_at` stays, as the newest of them. Nothing filters or joins on it (`§0` JSON rule). |
| **DBQ14** | **`notes.body_rich` is a "portable rich-text doc model", but no doc says which.** `03 RV-7` lists bold, italic, list and highlight; the format (ProseMirror/TipTap JSON, Lexical, a Markdown subset, Quill Delta…) decides the mobile editor (T-047b), what a revision restores, the PDF/Markdown export (`03 RV-7`; whether it is in v0.1 is not said by `20`), and whether the server could ever derive `body_plain` itself. Found building T-047a, 2026-12-04. | ✅ **Decided 2026-12-05 by the founder:** `notes.body_rich` uses **a small block-and-mark JSON format of our own that is a strict subset of ProseMirror's document JSON**: a `doc` with block nodes `paragraph` and `bullet_list` → `list_item` → `paragraph`, text nodes with marks `bold`, `italic`, `highlight` only. Defined once as the Zod schema `NoteDoc` in `packages/schemas` (`learn/noteDoc.ts`; no `attrs`, no extra keys, no nested lists, bounded counts and 100 000 characters serialised), with pure helpers beside it: `noteDocPlainText` (the `body_plain` the client sends), `noteDocToMarkdown` (export), `normaliseNoteDoc`, `parseNoteDoc`. The API refuses any other body (T-047b, `24 §5` P125). No migration: the column stays `jsonb DEFAULT '{}'`, and a note never given a body reads as empty. |
| **DBQ17** | **My Words has no table of its own: is `word_capture_requests` the learner's list, or only the enrichment queue?** `§7.2` gives `user_words` (one row per learner and *known* word, so it cannot hold a word we do not have) and `word_capture_requests` (one row per capture, with no unique key and no `(user_id, created_at)` index). Found building T-046, 2026-12-04. | ✅ **Delegated to Claude (recommended default), 2026-12-04 — `24 §5` P121, P122.** No migration. `word_capture_requests` is the list: one row per learner and word, the repeat check made under the learner lock (a capture of a word the learner already has returns the first row); `lemma_guess` holds the normalised text; `status` `matched` with `word_id` for a fast-path hit, `queued` otherwise. A matched capture also sets `user_words.capture_source` / `captured_at`. Removing deletes the row and clears those two columns. Revisit (a unique index, a `(user_id, created_at)` index, or a separate list table) if the list grows past hundreds per learner or a second writer appears. |
| **DBQ18** | **Nothing recorded when a learner downloaded a unit's offline pack**, so a lesson replayed from it (`session.create` through `/v1/sync/batch`) had no server-side lower bound on when it was played, and a clock set back could place it on a missed day (`05 §16` AQ30). `path/pack.service.ts` keeps no table, and a new table would be a change to this document's SQL (`§0`). Found building P131, 2026-12-05. | ✅ **Decided 2026-12-05 — founder decision AQ30; details delegated to Claude (`24 §5` P131 (2)):** `0014_unit_pack_first_served.sql` adds `unit_progress.pack_first_served_at timestamptz` (nullable, no default, no backfill). The pack body route sets it once per (learner, unit) — the first download wins (`COALESCE`); an offline session's start is clamped to no earlier than the later of it and the played version's `published_at` (the engine's `offlinePlayFloor`). `unit_progress` had no writer before, so a row the route creates keeps every other column's default; nothing reads `state` from it in v0.1. |

> **`uuidv7()` note, re-confirmed.** `§0`'s warning is correct: `select uuidv7()` still fails on
> PostgreSQL 16.15 with `function uuidv7() does not exist`. The verification above was run on
> 16.15 with the `§0` shim plus a `vector` `DOMAIN` stand-in, exactly as `PLAN.md §10` describes,
> because PostgreSQL 18 with pgvector was not reachable from the build environment. **The DDL has
> therefore not been executed against its real target.** `pgvector`'s two `hnsw` indexes on
> `words.embedding` and `mnemonics.embedding` are the only statements not exercised at all.
