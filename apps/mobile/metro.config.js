/**
 * Metro in a pnpm workspace.
 *
 * pnpm's isolated store means a package's dependencies are not in a parent
 * `node_modules`, so Metro has to be told to watch the repo root and to resolve
 * from both the app's and the root's `node_modules`. Without this, a workspace
 * import resolves in TypeScript and then fails at bundle time.
 */
const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');
const fs = require('node:fs');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];
// Hierarchical lookup stays ON. It is the usual thing to disable in a monorepo, to
// stop Metro walking up into a hoisted tree — but with pnpm's isolated store every
// package's own dependencies live in ITS `node_modules`, and walking up from the
// importing file is exactly how Metro finds them. Disabling it makes `react-native`
// fail to resolve its own `invariant`.

/**
 * `packages/*` import their own files with a `.js` suffix — the specifier style
 * TypeScript's `Bundler`/NodeNext resolution and Node's ESM loader both want. Metro
 * resolves extensionless specifiers and will NOT rewrite `./x.js` to the `x.ts`
 * beside it, so every workspace package would fail to bundle.
 *
 * This rewrites exactly that case: a relative specifier ending in `.js` whose `.ts`
 * or `.tsx` sibling exists. A real `.js` file on disk is left alone, so nothing in
 * `node_modules` changes behaviour.
 */
const upstream = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName.startsWith('.') && moduleName.endsWith('.js')) {
    const from = path.dirname(context.originModulePath);
    const stem = path.resolve(from, moduleName.slice(0, -3));
    if (!fs.existsSync(`${stem}.js`)) {
      for (const ext of ['.ts', '.tsx']) {
        if (fs.existsSync(`${stem}${ext}`)) {
          return context.resolveRequest(context, moduleName.slice(0, -3), platform);
        }
      }
    }
  }
  return (upstream ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;

// Note on import style inside `apps/mobile`: local imports are EXTENSIONLESS
// (`../src/fonts/fonts`), unlike `packages/*` which use the `.js` suffix the
// TypeScript `Bundler` resolution expects. Metro resolves extensionless specifiers
// and will not rewrite a `.js` suffix to the `.ts` file beside it.
