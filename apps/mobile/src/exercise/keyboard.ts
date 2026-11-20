/**
 * A tap on Check while the keyboard is open. The default swallows that tap to
 * dismiss the keyboard, so "মিলিয়ে দেখো" needed a second press. `handled`
 * gives the button the tap and still dismisses the keyboard.
 */
export const ANSWER_SCROLL_TAPS = 'handled' as const;
