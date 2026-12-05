#!/usr/bin/env node
// Builds a release zip from files that git TRACKS, never from the working directory, so local
// secrets (.env), databases, caches and node_modules cannot end up in a deliverable.
//
//   npm --prefix frontend run package            # zips the committed HEAD
//   npm --prefix frontend run package -- --allow-dirty
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const fail = (message) => {
  console.error(`package: ${message}`);
  process.exit(1);
};

// Anything matching these must never be shipped, even if someone tracked it by mistake.
// `.env.example` is the one allowed env file.
const FORBIDDEN = [
  [/(^|\/)\.env(\.(?!example$)[^/]*)?$/, 'environment file'],
  [/\.(sqlite3?|db)(-shm|-wal)?$/, 'database file'],
  [/(^|\/)__pycache__\//, 'Python cache'],
  [/\.py[co]$/, 'compiled Python'],
  [/(^|\/)node_modules\//, 'node_modules'],
  [/\.(pem|key)$/, 'key material'],
];

try {
  git('rev-parse', '--is-inside-work-tree');
} catch {
  fail('this is not a git repository, so there is no list of tracked files to package.');
}

const dirty = git('status', '--porcelain', '--untracked-files=no');
if (dirty && !process.argv.includes('--allow-dirty')) {
  fail(
    'tracked files have uncommitted changes. Commit them, or pass --allow-dirty to ' +
      'package the last commit without them.\n' +
      dirty,
  );
}

const tracked = git('ls-tree', '-r', '--name-only', '-z', 'HEAD').split('\0').filter(Boolean);
const offenders = tracked.flatMap((file) =>
  FORBIDDEN.filter(([pattern]) => pattern.test(file)).map(([, label]) => `${file} (${label})`),
);
if (offenders.length)
  fail(`refusing to package; these tracked files must not ship:\n  ${offenders.join('\n  ')}`);

const sha = git('rev-parse', '--short', 'HEAD');
const outDir = path.join(root, 'dist');
const output = path.join(outDir, `finora-bank-ui-${sha}.zip`);
mkdirSync(outDir, { recursive: true });
git('archive', '--format=zip', '--prefix=finora-bank-ui/', '-o', output, 'HEAD');

const kb = (statSync(output).size / 1024).toFixed(0);
console.log(
  `package: wrote ${path.relative(root, output)} (${tracked.length} tracked files, ${kb} KB)`,
);
