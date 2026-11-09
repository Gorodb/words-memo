#!/usr/bin/env node
/**
 * Builds the projects one by one: backend (backend/dist), web (web/dist) and
 * mobile (release APKs in mobile/dist). Stops at the first failure.
 *
 * Run from anywhere, on Windows or macOS:
 *   node build.mjs                  # all three
 *   node build.mjs backend web      # only these, in the given order
 *
 * Installs a project's dependencies first when its node_modules is missing.
 * The mobile build is Android only (iOS needs an Xcode archive).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = import.meta.dirname;

const PROJECTS = {
  backend: { dir: 'backend', script: 'build', output: 'backend/dist' },
  web: { dir: 'web', script: 'build', output: 'web/dist' },
  mobile: { dir: 'mobile', script: 'android:release', output: 'mobile/dist' },
};

const names = process.argv.slice(2);
const unknown = names.filter(name => !(name in PROJECTS));
if (unknown.length > 0) {
  console.error(
    `Unknown project: ${unknown.join(', ')}. Choose from: ${Object.keys(PROJECTS).join(', ')}.`,
  );
  process.exit(1);
}
const selected = names.length > 0 ? names : Object.keys(PROJECTS);

/**
 * Runs npm in a folder. Windows needs a shell to find npm.cmd, and with a
 * shell Node wants one command string (the args here are fixed, no quoting).
 */
function npm(cwd, args) {
  const result =
    process.platform === 'win32'
      ? spawnSync(['npm', ...args].join(' '), { cwd, stdio: 'inherit', shell: true })
      : spawnSync('npm', args, { cwd, stdio: 'inherit' });
  return result.status ?? 1;
}

const done = [];
for (const name of selected) {
  const { dir, script, output } = PROJECTS[name];
  const cwd = path.join(ROOT, dir);
  const started = Date.now();
  console.log(`\n=== ${name}: npm run ${script} ===\n`);

  if (!fs.existsSync(path.join(cwd, 'node_modules'))) {
    console.log(`Installing ${name} dependencies…`);
    if (npm(cwd, ['install']) !== 0) {
      console.error(`\n${name}: npm install failed.`);
      process.exit(1);
    }
  }
  if (npm(cwd, ['run', script]) !== 0) {
    console.error(`\n${name}: build failed.`);
    process.exit(1);
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  done.push(`  ${name.padEnd(8)} ${output}  (${seconds} s)`);
}

console.log(`\nBuilt:\n${done.join('\n')}`);
