/**
 * Letters from a script that has no place in Bangla learner text.
 *
 * Bangla text here may hold Bengali, Latin (an English word in a mnemonic, "(bottle)"),
 * and the shared Common/Inherited characters (digits, punctuation, IPA stress marks like
 * ˈ and ː). Any other letter or mark is a model slip: the 2026-12-05 pilot returned
 * "படিয়া" — Tamil letters fused with a Bengali suffix — as a gloss for "boat", and it
 * passed every check because NFC and joiner checks look only at Bengali text.
 */
const FOREIGN_LETTER =
  /(?![\p{Script=Bengali}\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}])[\p{L}\p{M}]/u;

/** True when `text` contains a letter or mark from a script other than Bengali or Latin. */
export function hasForeignScript(text: string): boolean {
  return FOREIGN_LETTER.test(text);
}
