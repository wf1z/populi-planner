#!/usr/bin/env node
/**
 * ============================================================================
 * Populi Planner Release Script
 * ============================================================================
 * Verifies repository cleanliness, syncs with origin/main, runs duplicate-global
 * checks + real-browser smoke tests, generates version.json and sw-version.js,
 * deploys to Firebase Hosting (and Firestore rules with --with-rules), and
 * validates the live hosted version.json against git HEAD.
 *
 * Usage:
 *   npm run release
 *   npm run release -- --with-rules
 * ============================================================================
 */

import { execSync, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const withRules = process.argv.includes('--with-rules');
const HOSTED_VERSION_URL = 'https://populiplanner.web.app/version.json';

function runGit(cmd) {
  return execSync(`git ${cmd}`, { cwd: rootDir, encoding: 'utf8' }).trim();
}

function runCommand(command, args) {
  const res = spawnSync(command, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32'
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${command} ${args.join(' ')}`);
  }
}

console.log('==================================================');
console.log('POPULI PLANNER RELEASE PIPELINE');
console.log('==================================================');

// 1. Verify working tree is clean
const status = runGit('status --porcelain');
if (status.length > 0) {
  console.error('❌ ABORT: Git working tree is not clean. Commit or stash changes first:\n' + status);
  process.exit(1);
}

// 2. Verify branch is main
const branch = runGit('rev-parse --abbrev-ref HEAD');
if (branch !== 'main') {
  console.error(`❌ ABORT: Releases must run from 'main' branch (current branch: '${branch}').`);
  process.exit(1);
}

// 3. Fetch remote and check ahead/behind
console.log('Fetching origin...');
runGit('fetch origin');

const countsRaw = runGit('rev-list --left-right --count HEAD...origin/main');
const [aheadCount, behindCount] = countsRaw.split(/\s+/).map(n => parseInt(n, 10) || 0);

if (behindCount > 0) {
  console.error(`❌ ABORT: Local 'main' is ${behindCount} commit(s) behind origin/main. Run 'git pull --rebase' first.`);
  process.exit(1);
}

if (aheadCount > 0) {
  console.log(`Local 'main' is ${aheadCount} commit(s) ahead of origin/main. Pushing...`);
  runCommand('git', ['push', 'origin', 'main']);
} else {
  console.log('Local main is up to date with origin/main.');
}

// 4. Run duplicate-global scanner and real-browser smoke test
console.log('\nRunning duplicate-global scanner...');
runCommand('node', ['scripts/check-globals.mjs']);

console.log('\nRunning real-browser smoke test...');
runCommand('node', ['scripts/smoke-test.mjs']);

// 5. Generate version.json and sw-version.js (gitignored build artifacts)
const commit = runGit('rev-parse HEAD');
const shortCommit = commit.slice(0, 7);
const date = new Date().toISOString().slice(0, 10);

const versionPayload = {
  commit,
  shortCommit,
  date,
  branch
};

fs.writeFileSync(path.join(rootDir, 'version.json'), JSON.stringify(versionPayload, null, 2) + '\n', 'utf8');
fs.writeFileSync(
  path.join(rootDir, 'sw-version.js'),
  `// Auto-generated at release time; do not commit.\nself.__POPULI_SW_VERSION = '${shortCommit}';\n`,
  'utf8'
);

console.log(`\nGenerated version artifacts: ${shortCommit} (${date})`);

// 6. Deploy via Firebase CLI
// On Windows, call firebase.cmd explicitly so cmd.exe never tries to run local firebase.js via Windows Script Host.
const deployTarget = withRules ? 'hosting,firestore:rules' : 'hosting';
const firebaseCli = process.platform === 'win32' ? 'firebase.cmd' : 'firebase';
console.log(`\nDeploying to Firebase (${deployTarget})...`);
runCommand(firebaseCli, ['deploy', '--only', deployTarget]);

// 7. Verify live hosted version.json matches git HEAD
console.log(`\nVerifying live site version at ${HOSTED_VERSION_URL}...`);
const verifyUrl = `${HOSTED_VERSION_URL}?t=${Date.now()}`;
const resp = await fetch(verifyUrl, { cache: 'no-store' });
if (!resp.ok) {
  console.error(`❌ FAIL: Live version.json returned HTTP ${resp.status}`);
  process.exit(1);
}

const remoteVersion = await resp.json();
console.log('Remote version:', remoteVersion);
console.log('Local HEAD    :', commit);

if (remoteVersion && remoteVersion.commit === commit) {
  console.log('\n==================================================');
  console.log(`✅ PASS: Live deployment verified at ${shortCommit} (${date})`);
  console.log('==================================================');
  process.exit(0);
} else {
  console.error('\n==================================================');
  console.error(`❌ FAIL: Live commit (${remoteVersion?.commit}) does not match HEAD (${commit})`);
  console.error('==================================================');
  process.exit(1);
}
