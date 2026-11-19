/**
 * Git hygiene rules (CLAUDE.md §11): history and branch names read as a normal engineering
 * team's. AI tools may write code here, but they are tools — they are not credited as authors
 * in commits and they do not name branches.
 *
 * Shared by commitlint.config.mjs (commit messages) and check-branch-name.mjs (CI + delegate.ps1).
 */

/**
 * Names of AI assistants and their vendors, matched as whole tokens. Generic words that are also
 * product vocabulary (`ai`, `agent`, `cursor` as in cursor pagination) are deliberately absent.
 */
const AI_TOKENS = [
  'claude',
  'anthropic',
  'grok',
  'xai',
  'copilot',
  'chatgpt',
  'gpt',
  'openai',
  'gemini',
  'bard',
  'codex',
  'devin',
  'aider',
  'windsurf',
  'codeium',
  'llm',
  'cursoragent',
];

/** In an attribution line, "Cursor" can only mean the agent, so it is matched there too. */
const ATTRIBUTION_AI_PATTERN = new RegExp(`\\b(${[...AI_TOKENS, 'cursor'].join('|')})`, 'i');

/** Lines that credit an author or a generator; a leading emoji or bullet is allowed. */
const ATTRIBUTION_LINE =
  /^[^\p{L}]*(co-authored-by|assisted-by|generated[ -](by|with)|implemented by|written by|authored by|made with)\b/iu;

const ALLOWED_BRANCH =
  /^(feat|fix|chore|docs|content|refactor|perf|test|ci|build|revert)\/[a-z0-9]+(?:[-.][a-z0-9]+)*$/;
const BOT_BRANCH = /^(dependabot|renovate)\//;

/**
 * Every line of a commit message that credits an AI tool. Empty when the message is clean.
 * @param {string} message
 * @returns {string[]}
 */
export function aiAttributionLines(message) {
  return message
    .split(/\r?\n/)
    .filter((line) => ATTRIBUTION_LINE.test(line) && ATTRIBUTION_AI_PATTERN.test(line))
    .map((line) => line.trim());
}

/**
 * Why a branch name is not acceptable, or `null` when it is.
 * @param {string} name
 * @returns {string | null}
 */
export function branchNameProblem(name) {
  if (BOT_BRANCH.test(name)) return null;
  if (!ALLOWED_BRANCH.test(name)) {
    return (
      `"${name}" must be <type>/<kebab-case-summary>, type one of ` +
      'feat, fix, chore, docs, content, refactor, perf, test, ci, build, revert'
    );
  }
  const tokens = name.split(/[/.-]/);
  const hit = tokens.find((t) => AI_TOKENS.includes(t) || /^(gpt|claude|grok|gemini)\d/.test(t));
  return hit ? `"${name}" names an AI tool ("${hit}"); name the change, not who wrote it` : null;
}
