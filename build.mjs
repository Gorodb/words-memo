#!/usr/bin/env node
/**
 * Builds the projects one by one: backend (backend/dist), web (web/dist) and
 * mobile (release APKs in mobile/dist). Stops at the first failure.
 *
 * Backend and web are then packed for upload into backend.zip and web.zip in
 * the repo root (gitignored), with the files their README's deploy steps
 * list. Extract them in the cPanel application root.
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
  backend: {
    dir: 'backend',
    script: 'build',
    output: 'backend/dist',
    // backend/README.md → Deploy: no node_modules (cPanel installs them).
    deploy: { zip: 'backend.zip', files: ['app.cjs', 'dist', 'package.json', 'package-lock.json'] },
  },
  web: {
    dir: 'web',
    script: 'build',
    output: 'web/dist',
    // web/README.md → Upload: the server has no dependencies.
    deploy: { zip: 'web.zip', files: ['dist', 'server.cjs', 'package.json'] },
  },
  mobile: { dir: 'mobile', script: 'android:release', output: 'mobile/dist' },
};

/** Build leftovers that the server doesn't need. */
const ZIP_EXCLUDES = ['*.tsbuildinfo', '.DS_Store'];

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

/**
 * Packs `files` (relative to `cwd`) into ROOT/<zip>. Uses tar, which writes
 * zips (`-a` picks the format from the extension) on macOS, Linux and
 * Windows 10+ alike. Built in a temp name first, so a failure never leaves a
 * half-written archive under the real name.
 */
function pack(cwd, { zip, files }) {
  const missing = files.filter(file => !fs.existsSync(path.join(cwd, file)));
  if (missing.length > 0) {
    console.error(`Missing for ${zip}: ${missing.join(', ')}`);
    return false;
  }
  const target = path.join(ROOT, zip);
  const temp = `${target}.tmp.zip`;
  fs.rmSync(temp, { force: true });
  const result = spawnSync(
    'tar',
    ['-a', '-c', '-f', temp, ...ZIP_EXCLUDES.flatMap(p => ['--exclude', p]), ...files],
    // COPYFILE_DISABLE: macOS tar would add ._* resource-fork files.
    { cwd, stdio: 'inherit', env: { ...process.env, COPYFILE_DISABLE: '1' } },
  );
  if (result.status !== 0) {
    fs.rmSync(temp, { force: true });
    return false;
  }
  fs.rmSync(target, { force: true });
  fs.renameSync(temp, target);
  return true;
}

const done = [];
for (const name of selected) {
  const { dir, script, output, deploy } = PROJECTS[name];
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
  if (deploy && !pack(cwd, deploy)) {
    console.error(`\n${name}: could not create ${deploy.zip}.`);
    process.exit(1);
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  const archive = deploy ? ` → ${deploy.zip}` : '';
  done.push(`  ${name.padEnd(8)} ${output}${archive}  (${seconds} s)`);
}

console.log(`\nBuilt:\n${done.join('\n')}`);
