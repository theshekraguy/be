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
    entries: [{ idx: 0, when: 1764770400000, tag: '0000_offline_packs', breakpoints: true }],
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
  },
};
