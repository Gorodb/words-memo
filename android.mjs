#!/usr/bin/env node
/**
 * Builds the Android app: release APKs per ABI in mobile/dist
 * (`npm run android:release` in mobile/; signing and versions are described
 * in .claude/CLAUDE.md). Backend and web are built by build.mjs.
 *
 * Run from anywhere, on Windows or macOS:
 *   node android.mjs
 *
 * Installs the app's dependencies first when its node_modules is missing.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const cwd = path.join(import.meta.dirname, 'mobile');

/**
 * Runs npm in mobile/. Windows needs a shell to find npm.cmd, and with a
 * shell Node wants one command string (the args here are fixed, no quoting).
 */
function npm(args) {
  const result =
    process.platform === 'win32'
      ? spawnSync(['npm', ...args].join(' '), { cwd, stdio: 'inherit', shell: true })
      : spawnSync('npm', args, { cwd, stdio: 'inherit' });
  return result.status ?? 1;
}

const started = Date.now();
console.log('\n=== android: npm run android:release ===\n');

if (!fs.existsSync(path.join(cwd, 'node_modules'))) {
  console.log('Installing mobile dependencies…');
  if (npm(['install']) !== 0) {
    console.error('\nandroid: npm install failed.');
    process.exit(1);
  }
}
if (npm(['run', 'android:release']) !== 0) {
  console.error('\nandroid: build failed.');
  process.exit(1);
}
const seconds = ((Date.now() - started) / 1000).toFixed(0);
console.log(`\nBuilt: release APKs in mobile/dist  (${seconds} s)`);
