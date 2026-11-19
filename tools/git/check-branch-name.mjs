#!/usr/bin/env node
/**
 * Fails when a branch name breaks CLAUDE.md §11. Usage: `node tools/git/check-branch-name.mjs <name>`;
 * with no argument it checks the current branch.
 */
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { branchNameProblem } from './gitHygiene.mjs';

const name =
  process.argv[2] ??
  execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }).trim();

const problem = branchNameProblem(name);
if (problem) {
  process.stderr.write(`branch name: ${problem}\n`);
  process.exit(1);
}
