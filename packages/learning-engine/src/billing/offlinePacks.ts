/**
 * May this learner download a unit for offline play? — `08 §6` `offline_packs`, I8,
 * founder decision AQ32 (2026-12-05): **offline download is a Super feature.** Free
 * learners have an allowance of 0; Super's 9999 is `08 §6`'s "unlimited".
 *
 * Only the two values `08 §6` now has are honoured exactly: none, or unlimited. A
 * finite allowance above 0 would need the server to count the units a learner holds,
 * which nothing records (`24 §5` P142), so it is read as "allowed" — a tier that ever
 * gets one must build the count first.
 *
 * A pack already on the device is not this function's business: it keeps working
 * offline whatever the learner's tier (`24 §5` P143).
 */
export function offlineDownloadAllowed(offlinePacks: number): boolean {
  return offlinePacks > 0;
}
