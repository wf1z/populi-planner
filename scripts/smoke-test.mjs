#!/usr/bin/env node
/**
 * ============================================================================
 * Populi Planner Consolidated Real-Browser Smoke Test
 * ============================================================================
 * Spins up an ephemeral local HTTP server, launches headless Chrome via CDP
 * (zero external npm dependencies), seeds sample data, and verifies:
 *   1. No console errors / uncaught exceptions from our files
 *   2. Switching across all 5 tabs (Planner, Schedule, Courses, Archive, Guide)
 *   3. Add, check off, archive, and restore an assignment
 *   4. Theme picker opens and closes cleanly
 *   5. Welcome and Import Guide dialogs open and close cleanly
 *
 * Usage:
 *   node scripts/smoke-test.mjs
 * ============================================================================
 */

import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appDir = path.resolve(__dirname, '..');

function findChromeBinary() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const candidates = process.platform === 'win32'
    ? [
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
        path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe')
      ]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  throw new Error('Google Chrome binary not found. Set CHROME_PATH environment variable.');
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

console.log('==================================================');
console.log('POPULI PLANNER REAL-BROWSER SMOKE TEST');
console.log('==================================================');

const server = http.createServer((req, res) => {
  let reqPath = (req.url || '/').split('?')[0];
  if (reqPath === '/') reqPath = '/index.html';
  const filePath = path.join(appDir, reqPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
  res.end(fs.readFileSync(filePath));
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const serverPort = server.address().port;
const chromePort = 9400 + Math.floor(Math.random() * 400);
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'populi-smoke-'));
const chromePath = findChromeBinary();

console.log(`Static Server : http://127.0.0.1:${serverPort}`);
console.log(`Chrome Binary : ${chromePath}`);

const chromeProc = spawn(chromePath, [
  '--headless=new',
  `--remote-debugging-port=${chromePort}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-gpu',
  `--user-data-dir=${profileDir}`
]);

function cleanup() {
  try { chromeProc.kill(); } catch (e) {}
  try { server.close(); } catch (e) {}
  try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (e) {}
}

process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(1); });

async function waitForDevTools() {
  for (let i = 0; i < 40; i++) {
    try {
      const data = await new Promise((resolve, reject) => {
        const req = http.get(`http://127.0.0.1:${chromePort}/json/version`, res => {
          let body = '';
          res.on('data', chunk => body += chunk);
          res.on('end', () => resolve(body));
        });
        req.on('error', reject);
        req.setTimeout(500, () => req.destroy());
      });
      return JSON.parse(data);
    } catch (e) {
      await new Promise(r => setTimeout(r, 200));
    }
  }
  throw new Error('Timeout waiting for Chrome DevTools');
}

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERTION FAILED: ' + msg);
}

function getDateKey(offsetDays = 0) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

try {
  const versionInfo = await waitForDevTools();
  console.log(`Connected to  : ${versionInfo.Browser}`);

  const targets = JSON.parse(await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${chromePort}/json/list`, res => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => resolve(body));
    }).on('error', reject);
  }));
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl);

  const errors = [];
  let msgId = 1;
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise(resolve => {
      const id = msgId++;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  ws.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const resolve = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      const text = d.exception?.description || d.text || 'Unknown exception';
      errors.push({ type: 'EXCEPTION', url: d.url || 'inline', text });
      console.log(`❌ [EXCEPTION] ${d.url || 'inline'}: ${text}`);
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      const args = (msg.params.args || []).map(a => a.value || a.description || '').join(' ');
      if (!args.includes('gstatic') && !args.includes('ERR_FAILED') && !args.includes('ERR_NAME_NOT_RESOLVED')) {
        errors.push({ type: 'CONSOLE_ERROR', text: args });
        console.log(`❌ [CONSOLE ERROR] ${args}`);
      }
    }
  };

  await new Promise(r => ws.onopen = r);
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }]
  });

  const todayKey = getDateKey(0);
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      localStorage.clear();
      localStorage.setItem('populi_data_version', '3');
      localStorage.setItem('populi_welcome_disabled', 'true');
      localStorage.setItem('populi_onboarded', 'true');
      localStorage.setItem('populi_courses', JSON.stringify([
        { id: 'c1', code: 'CS 101', name: 'Intro to CS', colorNumber: 1 },
        { id: 'c2', code: 'HIST 201', name: 'World History', colorNumber: 4 }
      ]));
      localStorage.setItem('populi_assignments', JSON.stringify([
        { id: 'seed-1', courseId: 'c1', title: 'Initial Reading', dueDate: '${todayKey}', completed: false, planned: false, archived: false }
      ]));
    `
  });

  await send('Page.navigate', { url: `http://127.0.0.1:${serverPort}/index.html` });
  await new Promise(r => setTimeout(r, 800));

  // 1. Verify all 5 tabs switch
  const tabsRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const tabs = ['planner', 'schedule', 'courses', 'archive', 'guide'];
      const results = {};
      for (const t of tabs) {
        document.getElementById('tab-btn-' + t).click();
        results[t] = document.getElementById('panel-' + t).style.display !== 'none' &&
          document.getElementById('tab-btn-' + t).getAttribute('aria-selected') === 'true';
      }
      document.getElementById('tab-btn-planner').click();
      return results;
    })()`,
    returnByValue: true
  });
  console.log('1. All 5 tabs switch:', tabsRes.result.value);
  assert(Object.values(tabsRes.result.value).every(Boolean), 'One or more tabs failed to switch');

  // 2. Add -> Check off -> Archive -> Restore assignment
  const addAndCheckRes = await send('Runtime.evaluate', {
    expression: `(() => {
      document.getElementById('top-action-btn').click();
      document.getElementById('form-course').value = 'c1';
      document.getElementById('form-due-date').value = '${todayKey}';
      document.getElementById('form-title').value = 'Smoke Test Quest';
      document.getElementById('assignment-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

      const cards = Array.from(document.querySelectorAll('.assignment-card'));
      const addedCard = cards.find(c => c.textContent.includes('Smoke Test Quest'));
      if (!addedCard) return { added: false };

      const chk = addedCard.querySelector('.planned-checkbox');
      chk.click();
      const checkedState = addedCard.classList.contains('is-planned');
      return { added: true, checkedState, addedId: addedCard.id };
    })()`,
    returnByValue: true
  });
  console.log('2a. Add & check off assignment:', addAndCheckRes.result.value);
  assert(addAndCheckRes.result.value.added && addAndCheckRes.result.value.checkedState, 'Failed to add or check off assignment');

  await new Promise(r => setTimeout(r, 300));
  await send('Runtime.evaluate', {
    expression: `(() => {
      document.getElementById('btn-archive-completed').click();
    })()`
  });
  await new Promise(r => setTimeout(r, 300));

  const archiveRestoreRes = await send('Runtime.evaluate', {
    expression: `(() => {
      document.getElementById('tab-btn-archive').click();
      const archCountBefore = document.querySelectorAll('#archive-list .archive-card').length;
      const restoreBtn = document.querySelector('#archive-list .btn-restore-assignment');
      if (restoreBtn) restoreBtn.click();
      return { archCountBefore, clickedRestore: Boolean(restoreBtn) };
    })()`,
    returnByValue: true
  });
  await new Promise(r => setTimeout(r, 300));
  const restoredCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      document.getElementById('tab-btn-planner').click();
      const inPlanner = Array.from(document.querySelectorAll('.assignment-card')).some(c => c.textContent.includes('Smoke Test Quest'));
      return { inPlanner };
    })()`,
    returnByValue: true
  });
  console.log('2b. Archive & restore assignment:', { ...archiveRestoreRes.result.value, ...restoredCheck.result.value });
  assert(archiveRestoreRes.result.value.archCountBefore >= 1 && restoredCheck.result.value.inPlanner, 'Archive/Restore cycle failed');

  // 3. Theme picker opens and closes cleanly
  const themePickerRes = await send('Runtime.evaluate', {
    expression: `(() => {
      document.getElementById('btn-theme-picker').click();
      const dlg = document.getElementById('theme-picker-dialog');
      const opened = dlg.hasAttribute('open');
      document.getElementById('btn-theme-cancel').click();
      const closed = !dlg.hasAttribute('open');
      return { opened, closed };
    })()`,
    returnByValue: true
  });
  console.log('3. Theme picker open/close:', themePickerRes.result.value);
  assert(themePickerRes.result.value.opened && themePickerRes.result.value.closed, 'Theme picker open/close failed');

  // 4. Welcome and Import Guide dialogs open and close cleanly
  const dialogsRes = await send('Runtime.evaluate', {
    expression: `(() => {
      document.getElementById('tab-btn-guide').click();
      document.getElementById('btn-show-welcome-again').click();
      const welcomeDlg = document.getElementById('welcome-dialog');
      const welcomeOpened = welcomeDlg.hasAttribute('open');
      document.getElementById('welcome-begin-btn').click();
      const welcomeClosed = !welcomeDlg.hasAttribute('open');

      document.getElementById('btn-guide-tab-open-import').click();
      const guideDlg = document.getElementById('import-guide-dialog');
      const guideOpened = guideDlg.hasAttribute('open');
      document.getElementById('import-guide-close-btn').click();
      const guideClosed = !guideDlg.hasAttribute('open');

      return { welcomeOpened, welcomeClosed, guideOpened, guideClosed };
    })()`,
    returnByValue: true
  });
  console.log('4. Welcome & Import Guide open/close:', dialogsRes.result.value);
  assert(
    dialogsRes.result.value.welcomeOpened && dialogsRes.result.value.welcomeClosed &&
    dialogsRes.result.value.guideOpened && dialogsRes.result.value.guideClosed,
    'Welcome or Import Guide dialog open/close failed'
  );

  // 5. Verify favicon check + version footer presence
  const metaCheck = await send('Runtime.evaluate', {
    expression: `({
      hasFavicon: Boolean(document.querySelector('link[rel="icon"]')),
      footerVersion: document.getElementById('app-version-footer')?.textContent,
      guideVersion: document.getElementById('guide-version-about')?.textContent
    })`,
    returnByValue: true
  });
  console.log('5. Favicon & version indicator:', metaCheck.result.value);
  assert(metaCheck.result.value.hasFavicon, 'Favicon link missing');

  // 6. Report an Issue dialog opens, renders sanitized preview, and closes cleanly
  const reportRes = await send('Runtime.evaluate', {
    expression: `(() => {
      document.getElementById('btn-footer-report-issue').click();
      const dlg = document.getElementById('report-issue-dialog');
      const opened = dlg.hasAttribute('open');
      const preview = document.getElementById('report-preview')?.textContent || '';
      const hasMeta = preview.includes('Diagnostics') && preview.includes('Signed in:');
      const leaksCourseOrTitle = preview.includes('Smoke Test Quest') || preview.includes('CS 101') || preview.includes('Initial Reading');
      document.getElementById('report-cancel-btn').click();
      const closed = !dlg.hasAttribute('open');
      return { opened, closed, hasMeta, leaksCourseOrTitle };
    })()`,
    returnByValue: true
  });
  console.log('6. Report Issue dialog & privacy check:', reportRes.result.value);
  assert(
    reportRes.result.value.opened && reportRes.result.value.closed &&
    reportRes.result.value.hasMeta && !reportRes.result.value.leaksCourseOrTitle,
    'Report Issue dialog check or privacy sanitization failed'
  );

  console.log('--------------------------------------------------');
  console.log(`Console Errors from our files: ${errors.length}`);
  assert(errors.length === 0, 'Smoke test caught console errors or exceptions');
  console.log('✅ PASS: All smoke checks succeeded with zero errors!');
  console.log('==================================================');

  ws.close();
  cleanup();
  process.exit(0);
} catch (err) {
  console.error('❌ SMOKE TEST FAILED:', err);
  cleanup();
  process.exit(1);
}
