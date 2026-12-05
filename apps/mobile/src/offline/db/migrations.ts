/**
 * The on-device migrations, in the shape `drizzle-orm/expo-sqlite/migrator` reads
 * (`journal` + `m0000`…). Written by hand rather than generated: drizzle-kit's Expo
 * output imports `.sql` files, which would need a Babel plugin and a Metro change for
 * one table.
 *
 * **Append only.** A migration a phone has run is never edited; a change is a new
 * entry. Statements are separated by `--> statement-breakpoint`.
 */
export const migrations = {
  journal: {
    entries: [
      { idx: 0, when: 1764770400000, tag: '0000_offline_packs', breakpoints: true },
      { idx: 1, when: 1764856800000, tag: '0001_outbox', breakpoints: true },
      { idx: 2, when: 1764943200000, tag: '0002_notebook', breakpoints: true },
      { idx: 3, when: 1765029600000, tag: '0003_read_cache', breakpoints: true },
    ],
  },
  migrations: {
    m0000: `CREATE TABLE \`offline_packs\` (
  \`unit_id\` text PRIMARY KEY NOT NULL,
  \`pack_id\` text NOT NULL,
  \`sha256\` text NOT NULL,
  \`version\` integer NOT NULL,
  \`size_bytes\` integer NOT NULL,
  \`body\` text NOT NULL,
  \`downloaded_at\` integer NOT NULL,
  \`last_opened_at\` integer,
  \`pinned\` integer DEFAULT false NOT NULL
);`,
    m0001: `CREATE TABLE \`outbox\` (
  \`key\` text PRIMARY KEY NOT NULL,
  \`operation\` text NOT NULL,
  \`client_ts\` text NOT NULL,
  \`client_ts_ms\` integer NOT NULL,
  \`tz_offset_minutes\` integer NOT NULL,
  \`device_install_id\` text NOT NULL,
  \`payload\` text NOT NULL,
  \`attempts\` integer DEFAULT 0 NOT NULL,
  \`next_attempt_at\` integer DEFAULT 0 NOT NULL,
  \`quarantined_code\` text,
  \`created_at\` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX \`outbox_pending_idx\` ON \`outbox\` (\`quarantined_code\`,\`client_ts_ms\`,\`key\`);`,
    m0002: `CREATE TABLE \`notebook_notes\` (
  \`id\` text PRIMARY KEY NOT NULL,
  \`folder_id\` text,
  \`title\` text,
  \`body_rich\` text,
  \`body_plain\` text DEFAULT '' NOT NULL,
  \`client_updated_at\` text NOT NULL,
  \`sort_at\` integer NOT NULL,
  \`deleted\` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX \`notebook_notes_list_idx\` ON \`notebook_notes\` (\`deleted\`,\`sort_at\`);
--> statement-breakpoint
CREATE TABLE \`notebook_folders\` (
  \`id\` text PRIMARY KEY NOT NULL,
  \`name\` text NOT NULL,
  \`ordinal\` integer DEFAULT 0 NOT NULL,
  \`created_at\` integer NOT NULL
);`,
    m0003: `CREATE TABLE \`read_cache\` (
  \`key\` text PRIMARY KEY NOT NULL,
  \`body\` text NOT NULL,
  \`saved_at\` integer NOT NULL
);`,
  },
};
