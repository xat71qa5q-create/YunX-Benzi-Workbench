/**
 * End-to-end smoke test for 本子柜.
 *
 * It starts its own isolated server on a free port with a temporary data
 * directory, drives the real UI with Playwright, verifies uploads / downloads
 * on disk through the HTTP API, then tears everything down. Your real data in
 * ./data is never touched.
 *
 * Usage:  pnpm build && pnpm test:smoke
 *         SMOKE_DEV=1 pnpm test:smoke     # test through the Vite dev server
 *         CHROME_PATH=... pnpm test:smoke # custom Chrome / Edge location
 */
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const FIXTURES = path.join(__dirname, 'fixtures');

const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);
const executablePath = chromeCandidates.find((candidate) => fs.existsSync(candidate));
if (!executablePath) throw new Error('No Chrome / Edge found. Set CHROME_PATH to a Chromium browser executable.');

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

const dataDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'benzi-shelf-smoke-'));
const port = await freePort();
const BASE = `http://127.0.0.1:${port}`;
const smokeAdminPassword = randomBytes(18).toString('base64url');
const useDev = process.env.SMOKE_DEV === '1' || !fs.existsSync(path.join(ROOT, 'dist', 'index.html'));
const serverArgs = [path.join(ROOT, 'server', 'index.mjs')];
if (useDev) serverArgs.push('--dev');

const serverProcess = spawn(process.execPath, serverArgs, {
  cwd: ROOT,
  env: { ...process.env, PORT: String(port), BENZI_DATA_DIR: dataDir, BENZI_ADMIN_PASSWORD: smokeAdminPassword },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLogs = '';
serverProcess.stdout.on('data', (chunk) => (serverLogs += chunk));
serverProcess.stderr.on('data', (chunk) => (serverLogs += chunk));

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer() {
  const started = Date.now();
  while (Date.now() - started < 30000) {
    if (serverProcess.exitCode !== null) throw new Error(`Smoke server exited early:\n${serverLogs}`);
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) return;
    } catch {
      /* not ready yet */
    }
    await delay(160);
  }
  throw new Error(`Smoke server did not start in time:\n${serverLogs}`);
}

async function apiBooks() {
  const response = await fetch(`${BASE}/api/books`);
  assert.equal(response.status, 200);
  return (await response.json()).books;
}

async function apiTagLibrary() {
  const response = await fetch(`${BASE}/api/tags`);
  assert.equal(response.status, 200);
  return (await response.json()).tagLibrary;
}

let browser;
let page;
let consoleErrors = [];
let expectedLogin401s = 0;

async function waitUntil(check, message = 'condition not met', timeout = 4000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      if (await check()) return;
    } catch {
      /* retry */
    }
    await delay(100);
  }
  throw new Error(`Timed out: ${message}`);
}

const wait = (ms = 220) => page.waitForTimeout(ms);
const fixture = (name) => path.join(FIXTURES, name);
const zone = (status) => page.locator(`.zone[data-status="${status}"]`);
const todo = () => zone('todo');
const done = () => zone('done');

try {
  await waitForServer();
  browser = await chromium.launch({ executablePath, headless: true, args: ['--hide-scrollbars', '--disable-gpu'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    if (expectedLogin401s > 0 && msg.text().includes('status of 401')) {
      expectedLogin401s -= 1;
      return;
    }
    consoleErrors.push(`CONSOLE: ${msg.text()}`);
  });
  page.on('pageerror', (error) => consoleErrors.push(`PAGEERROR: ${error.message}`));

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await wait(500);

  /* ----------------------------- initial empty state ----------------------------- */
  assert.equal(await page.locator('.zone').count(), 2);
  assert.equal(await todo().locator('.zone-title').innerText(), '未做本子');
  assert.equal(await done().locator('.zone-title').innerText(), '已做本子');
  assert.equal(await todo().locator('.zone-empty').count(), 1);
  assert.equal(await done().locator('.zone-empty').count(), 1);
  assert.deepEqual(await page.locator('.hero-stat strong').allInnerTexts(), ['0', '0', '0', '0']);
  assert.equal(consoleErrors.length, 0);
  console.log('✓ empty shelf: exactly two zones, 未做本子 and 已做本子');

  /* ----------------------------- guest is read-only ----------------------------- */
  assert.equal(await page.locator('.new-book-btn').count(), 0);
  assert.equal(await page.locator('.zone-upload-btn').count(), 0);
  assert.equal(await page.locator('.add-book-tile').count(), 0);
  assert.equal(await page.locator('.move-btn').count(), 0);
  assert.equal(await page.locator('.zone-empty-cta').count(), 0);
  assert.equal(await page.locator('.zone-empty-readonly').count(), 2);
  assert.equal(await page.locator('input[type=file]').count(), 0);
  assert.equal(await page.locator('.admin-entry-link').count(), 1);
  assert.equal(await page.locator('.submit-entry-btn').count(), 1);
  const unauthCreateForm = new FormData();
  unauthCreateForm.append('title', '未授权本子');
  unauthCreateForm.append('files', new Blob([fs.readFileSync(fixture('sample-notes.txt'))], { type: 'text/plain' }), 'not-allowed.txt');
  let unauthResponse = await fetch(`${BASE}/api/books`, { method: 'POST', body: unauthCreateForm });
  assert.equal(unauthResponse.status, 401);
  assert.equal((await apiBooks()).length, 0);
  assert.equal((await fsp.readdir(path.join(dataDir, 'uploads'))).length, 0, 'rejected upload must not write a file');
  unauthResponse = await fetch(`${BASE}/api/tags/百合`, { method: 'DELETE' });
  assert.equal(unauthResponse.status, 401);
  assert.equal((await apiTagLibrary()).deleted.length, 0);
  console.log('✓ guest shelf is read-only: no upload/edit controls and unauthenticated writes are rejected with 401');

  /* ----------------------------- public submission box -------------------------- */
  await page.locator('.submit-entry-btn').click();
  await page.waitForSelector('.submission-modal');
  await wait(300);
  assert.equal(await page.locator('.submission-modal .modal-title').innerText(), '投稿箱');
  await page.locator('.submission-submit-btn').click();
  await wait(140);
  assert.match(await page.locator('.submission-error').innerText(), /请至少/);
  await page.locator('.submission-title-input').fill('访客投稿：想推荐一本同人本');
  await page.locator('.submission-links-input').fill('example.com/recommend\nhttps://example.org/notes?from=guest');
  await page.locator('.submission-message-input').fill('这是访客投进投稿箱的链接、图片和文件，请管理员看看。');
  await page.locator('.submission-modal input[type=file]').setInputFiles([
    { name: '投稿封面.png', mimeType: 'image/png', buffer: fs.readFileSync(fixture('cover-a.png')) },
    { name: '投稿说明.txt', mimeType: 'text/plain', buffer: Buffer.from('来自访客的投稿附件\n', 'utf8') },
  ]);
  await wait(300);
  assert.equal(await page.locator('.submission-modal .draft-image-card').count(), 1);
  assert.equal(await page.locator('.submission-modal .draft-file-row').count(), 1);
  assert.match(await page.locator('.submission-modal .draft-head').innerText(), /已选\s*2\s*项/);
  await page.locator('.submission-submit-btn').click();
  await page.waitForSelector('.submission-modal', { state: 'detached' });
  await wait(350);
  assert.ok((await page.locator('.toast').innerText()).includes('投稿箱'));
  const submissionDb = JSON.parse(await fsp.readFile(path.join(dataDir, 'db.json'), 'utf8'));
  assert.equal(submissionDb.submissions.length, 1);
  const createdSubmission = submissionDb.submissions[0];
  assert.equal(createdSubmission.title, '访客投稿：想推荐一本同人本');
  assert.equal(createdSubmission.status, 'new');
  assert.deepEqual(createdSubmission.links, ['https://example.com/recommend', 'https://example.org/notes?from=guest']);
  assert.equal(createdSubmission.message, '这是访客投进投稿箱的链接、图片和文件，请管理员看看。');
  assert.deepEqual(createdSubmission.files.map((file) => file.name).sort(), ['投稿封面.png', '投稿说明.txt'].sort());
  assert.equal((await fsp.readdir(path.join(dataDir, 'uploads'))).length, 2);
  assert.equal((await fetch(`${BASE}/api/submissions`)).status, 401, 'inbox listing must be admin-only');
  assert.equal(
    (await fetch(`${BASE}/api/submissions/${createdSubmission.id}/files/${createdSubmission.files[0].id}`)).status,
    401,
    'submitted files must not be public',
  );
  assert.equal((await fetch(`${BASE}/api/files/${createdSubmission.files[0].id}`)).status, 404, 'submission files are not served by the public file route');
  console.log('✓ public submission box: guests can submit title + links + message + image + file without logging in');

  /* ----------------------------- admin login gate ------------------------------- */
  await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.admin-login-card');
  assert.equal(await page.locator('.admin-login-title').innerText(), '管理员登录');
  await page.locator('#admin-password').fill('definitely-wrong');
  expectedLogin401s += 1;
  await page.locator('.admin-login-submit').click();
  await waitUntil(async () => (await page.locator('.admin-login-error').count()) === 1, 'wrong password should show an error');
  assert.match(await page.locator('.admin-login-error').innerText(), /管理员密码不正确/);
  assert.equal(await page.locator('.admin-bar').count(), 0);
  await page.locator('#admin-password').fill(smokeAdminPassword);
  await page.locator('.admin-login-submit').click();
  await page.waitForSelector('.admin-bar');
  await page.waitForSelector('.zone');
  await wait(350);
  await page.evaluate(() => document.fonts.ready);
  assert.match(await page.locator('.admin-bar-title').innerText(), /管理员后台/);
  assert.equal(await page.locator('.new-book-btn').count(), 1);
  assert.equal(await page.locator('.zone-upload-btn').count(), 2);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.admin-bar');
  await wait(350);
  assert.equal(await page.locator('.admin-login-card').count(), 0, 'admin session survives a page reload');
  console.log('✓ /admin login: wrong password rejected, correct password opens the console and survives reload');

  /* ----------------------------- admin inbox ----------------------------------- */
  await waitUntil(async () => (await page.locator('.admin-inbox-count.has-new').innerText()) === '1', 'admin bar should show one new submission');
  await page.locator('.admin-inbox-btn').click();
  await page.waitForSelector('.inbox-modal');
  await page.waitForSelector('.inbox-card');
  await wait(300);
  assert.equal(await page.locator('.inbox-card').count(), 1);
  assert.equal(await page.locator('.inbox-card-title').innerText(), '访客投稿：想推荐一本同人本');
  assert.equal(await page.locator('.inbox-status').innerText(), '待处理');
  assert.equal(await page.locator('.inbox-message').innerText(), '这是访客投进投稿箱的链接、图片和文件，请管理员看看。');
  assert.deepEqual(await page.locator('.inbox-links a').allInnerTexts(), ['https://example.com/recommend', 'https://example.org/notes?from=guest']);
  assert.equal(await page.locator('.inbox-file-row').count(), 2);
  assert.equal(await page.locator('.inbox-thumb').count(), 1);
  assert.equal(await page.locator('.inbox-file-icon').count(), 1);
  assert.ok((await page.locator('.inbox-time').innerText()).includes('投递于'));
  const inboxDownloadHref = await page.locator('.inbox-file-download').first().getAttribute('href');
  const inboxDownload = await context.request.get(`${BASE}${inboxDownloadHref}`);
  assert.equal(inboxDownload.status(), 200, 'admin can fetch a submitted file');
  assert.equal(inboxDownload.headers()['content-type'], 'image/png');
  await page.locator('.inbox-toggle-btn').click();
  await waitUntil(async () => (await page.locator('.inbox-status').innerText()) === '已处理', 'submission should become handled');
  assert.equal(await page.locator('.inbox-toggle-btn').innerText(), '重新标为待处理');
  assert.equal(await page.locator('.admin-inbox-count.has-new').count(), 0);
  const handledDb = JSON.parse(await fsp.readFile(path.join(dataDir, 'db.json'), 'utf8'));
  assert.equal(handledDb.submissions[0].status, 'handled');
  assert.ok(handledDb.submissions[0].handledAt);
  page.once('dialog', async (dialog) => {
    assert.match(dialog.message(), /确定删除这条投稿/);
    await dialog.accept();
  });
  await page.locator('.inbox-delete-btn').click();
  await waitUntil(async () => (await page.locator('.inbox-card').count()) === 0, 'deleted submission should leave the inbox');
  await wait(250);
  assert.equal(await page.locator('.inbox-empty').count(), 1);
  assert.equal(await page.locator('.admin-inbox-count').innerText(), '0');
  const afterInboxDb = JSON.parse(await fsp.readFile(path.join(dataDir, 'db.json'), 'utf8'));
  assert.equal(afterInboxDb.submissions.length, 0);
  assert.equal((await fsp.readdir(path.join(dataDir, 'uploads'))).length, 0, 'deleting a submission removes its files');
  await page.locator('.inbox-foot .ghost-btn').click();
  await waitUntil(async () => (await page.locator('.inbox-modal').count()) === 0, 'inbox should close');
  console.log('✓ admin inbox: private preview of links/image/file works, mark handled persists, delete removes submission and files');

  /* ----------------------------- drag & drop onto a zone ------------------------- */
  const droppedCoverBase64 = fs.readFileSync(fixture('cover-a.png')).toString('base64');
  const transfer = await page.evaluateHandle((base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([bytes], '拖进来的封面.png', { type: 'image/png' }));
    return dataTransfer;
  }, droppedCoverBase64);
  await todo().dispatchEvent('dragover', { dataTransfer: transfer });
  await waitUntil(async () => await todo().evaluate((el) => el.classList.contains('is-dragging')), 'dragover should highlight the zone');
  await todo().dispatchEvent('drop', { dataTransfer: transfer });
  await page.waitForSelector('.create-modal');
  await wait(300);
  assert.equal(await page.locator('.create-modal .title-input').inputValue(), '拖进来的封面');
  assert.equal(await page.locator('.create-modal .target-todo').getAttribute('aria-checked'), 'true');
  assert.equal(await page.locator('.draft-image-card').count(), 1);
  await page.locator('.create-modal .modal-x').click();
  await waitUntil(async () => (await page.locator('.create-modal').count()) === 0, 'drop-prefilled modal should close');
  console.log('✓ drag-and-drop image onto 未做本子 opens a prefilled upload dialog');

  /* ----------------------------- create validation ------------------------------ */
  await page.locator('.new-book-btn').click();
  await page.waitForSelector('.create-modal');
  await wait(350);
  assert.equal(await page.locator('.create-modal .target-todo').getAttribute('aria-checked'), 'true');
  await page.locator('.create-modal .primary-btn').click();
  await wait(120);
  assert.match(await page.locator('.create-modal .form-error').innerText(), /起个名字/);
  await wait(200);

  /* ----------------------------- upload a to-do book with images + files --------- */
  const notesContent = fs.readFileSync(fixture('sample-notes.txt'), 'utf8');
  const zipBuffer = fs.readFileSync(fixture('sample-pack.zip'));
  await page.locator('.create-modal .title-input').fill('橘子汽水与海');
  await page.locator('.create-modal .note-input').fill('夏天短篇，准备先做无料本。原稿和第一话分镜都在这里。');
  const createInput = page.locator('.create-modal input[type=file]');
  await createInput.setInputFiles([
    { name: 'cover-a.png', mimeType: 'image/png', buffer: fs.readFileSync(fixture('cover-a.png')) },
    { name: 'cover-b.png', mimeType: 'image/png', buffer: fs.readFileSync(fixture('cover-b.png')) },
    { name: '中文分镜.txt', mimeType: 'text/plain', buffer: Buffer.from(notesContent, 'utf8') },
    { name: 'sample-pack.zip', mimeType: 'application/zip', buffer: zipBuffer },
  ]);
  await wait(350);
  assert.equal(await page.locator('.draft-image-card').count(), 2, 'two image previews should be selected');
  assert.equal(await page.locator('.draft-file-row').count(), 2, 'two non-image files should be listed');
  assert.equal(await page.locator('.draft-image-wrap.is-cover').count(), 1);
  assert.match(await page.locator('.draft-head').innerText(), /已选\s*4\s*项/);
  assert.ok(await page.locator('.draft-thumb-btn img').first().evaluate((img) => img.complete && img.naturalWidth > 0));

  // Choose the second image as the cover, then submit.
  await page.locator('.draft-image-card').nth(1).locator('.draft-thumb-btn').click();
  await wait(120);
  assert.ok(await page.locator('.draft-image-card').nth(1).locator('.draft-image-wrap').evaluate((el) => el.classList.contains('is-cover')));
  await page.locator('.create-modal .primary-btn').click();
  await page.waitForSelector('.create-modal', { state: 'detached' });
  await wait(350);

  assert.equal(await todo().locator('.book-card').count(), 1);
  assert.equal(await done().locator('.book-card').count(), 0);
  assert.equal(await todo().locator('.book-title-btn').innerText(), '橘子汽水与海');
  assert.equal(await todo().locator('.book-file-badge').innerText(), '3');
  assert.ok((await page.locator('.toast').innerText()).includes('未做本子'));
  await page.waitForFunction(() => {
    const image = document.querySelector('.book-cover img');
    return image && image.complete && image.naturalWidth > 0;
  });

  let books = await apiBooks();
  assert.equal(books.length, 1);
  const firstBook = books[0];
  assert.equal(firstBook.status, 'todo');
  assert.equal(firstBook.note, '夏天短篇，准备先做无料本。原稿和第一话分镜都在这里。');
  assert.equal(firstBook.files.length, 3, 'the cover image must be stored outside the files list');
  assert.equal(firstBook.cover.name, 'cover-b.png');
  assert.equal(firstBook.cover.kind, 'image');
  assert.equal(firstBook.coverId, firstBook.cover.id, 'chosen cover index should be respected');
  assert.equal(firstBook.files.some((file) => file.id === firstBook.cover.id), false, 'cover must not appear in files');
  assert.deepEqual(firstBook.files.map((file) => file.name).sort(), ['cover-a.png', 'sample-pack.zip', '中文分镜.txt'].sort());
  const diskFiles = await fsp.readdir(path.join(dataDir, 'uploads'));
  assert.equal(diskFiles.length, 4);
  assert.equal((await fsp.readdir(path.join(dataDir, 'uploads'))).every((name) => !name.includes('..')), true);

  // Image is served inline; non-image is served as a real download with its Chinese name intact.
  const imageResponse = await fetch(`${BASE}/api/files/${firstBook.cover.id}`);
  assert.equal(imageResponse.status, 200);
  assert.equal(imageResponse.headers.get('content-type'), 'image/png');
  assert.match(imageResponse.headers.get('content-disposition') || '', /^inline;/);
  assert.equal((await imageResponse.arrayBuffer()).byteLength, fs.statSync(fixture('cover-b.png')).size);

  const chineseFile = firstBook.files.find((file) => file.name === '中文分镜.txt');
  const textResponse = await fetch(`${BASE}/api/files/${chineseFile.id}`);
  assert.equal(textResponse.status, 200);
  const disposition = textResponse.headers.get('content-disposition') || '';
  assert.match(disposition, /^attachment;/);
  assert.ok(disposition.includes(encodeURIComponent('中文分镜.txt')));
  assert.equal(await textResponse.text(), notesContent);

  const zipFile = firstBook.files.find((file) => file.name === 'sample-pack.zip');
  const zipResponse = await fetch(`${BASE}/api/files/${zipFile.id}`);
  assert.equal(zipResponse.status, 200);
  assert.equal(Buffer.compare(Buffer.from(await zipResponse.arrayBuffer()), zipBuffer), 0);
  console.log('✓ uploaded 2 PNG images + Chinese-named txt + zip, cover choice respected, downloads byte-identical');

  /* ----------------------------- guest sees read-only detail -------------------- */
  const guestContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const guestPage = await guestContext.newPage();
  guestPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`GUEST CONSOLE: ${msg.text()}`);
  });
  guestPage.on('pageerror', (error) => consoleErrors.push(`GUEST PAGEERROR: ${error.message}`));
  await guestPage.goto(BASE, { waitUntil: 'networkidle' });
  await guestPage.evaluate(() => document.fonts.ready);
  await guestPage.waitForTimeout(400);
  assert.equal(await guestPage.locator('.new-book-btn').count(), 0);
  assert.equal(await guestPage.locator('.zone-upload-btn').count(), 0);
  assert.equal(await guestPage.locator('.add-book-tile').count(), 0);
  assert.equal(await guestPage.locator('.move-btn').count(), 0);
  assert.equal(await guestPage.locator('.book-card').count(), 1);
  const guestTransfer = await guestPage.evaluateHandle((base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([bytes], '未授权拖入.png', { type: 'image/png' }));
    return dataTransfer;
  }, droppedCoverBase64);
  await guestPage.locator('.zone[data-status="todo"]').dispatchEvent('dragover', { dataTransfer: guestTransfer });
  assert.equal(
    await guestPage.locator('.zone[data-status="todo"]').evaluate((el) => el.classList.contains('is-dragging')),
    false,
    'guest drag-over must not activate the drop zone',
  );
  await guestPage.locator('.zone[data-status="todo"]').dispatchEvent('drop', { dataTransfer: guestTransfer });
  await guestPage.waitForTimeout(200);
  assert.equal(await guestPage.locator('.create-modal').count(), 0);
  await guestPage.locator('.book-card .book-cover-btn').click();
  await guestPage.waitForSelector('.detail-modal');
  await guestPage.waitForTimeout(350);
  assert.equal(await guestPage.locator('.detail-read-title').innerText(), '橘子汽水与海');
  assert.match(await guestPage.locator('.detail-read-note').innerText(), /夏天短篇/);
  assert.equal(await guestPage.locator('.detail-title-input').count(), 0);
  assert.equal(await guestPage.locator('.tag-editor').count(), 0);
  assert.equal(await guestPage.locator('.cover-upload-btn').count(), 0);
  assert.equal(await guestPage.locator('.add-files-btn').count(), 0);
  assert.equal(await guestPage.locator('.delete-book-btn').count(), 0);
  assert.equal(await guestPage.locator('input[type=file]').count(), 0);
  assert.equal(await guestPage.locator('.detail-readonly-note').count(), 1);
  assert.equal(await guestPage.locator('.detail-file-row').count(), 2);
  assert.equal(await guestPage.locator('.detail-file-remove').count(), 0);
  assert.equal(await guestPage.locator('.detail-tile-actions').count(), 0);
  assert.ok(await guestPage.locator('.detail-file-action[download]').first().getAttribute('href'));
  await guestContext.close();

  const uploadsBeforeGuestAttempts = (await fsp.readdir(path.join(dataDir, 'uploads'))).length;
  const guardStatuses = [];
  guardStatuses.push((await fetch(`${BASE}/api/books/${firstBook.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: '被篡改' }),
  })).status);
  const unauthFiles = new FormData();
  unauthFiles.append('files', new Blob([fs.readFileSync(fixture('sample-notes.txt'))], { type: 'text/plain' }), 'unauth.txt');
  guardStatuses.push((await fetch(`${BASE}/api/books/${firstBook.id}/files`, { method: 'POST', body: unauthFiles })).status);
  const unauthCover = new FormData();
  unauthCover.append('cover', new Blob([fs.readFileSync(fixture('cover-a.png'))], { type: 'image/png' }), 'cover.png');
  guardStatuses.push((await fetch(`${BASE}/api/books/${firstBook.id}/cover`, { method: 'POST', body: unauthCover })).status);
  guardStatuses.push((await fetch(`${BASE}/api/books/${firstBook.id}/files/${chineseFile.id}`, { method: 'DELETE' })).status);
  guardStatuses.push((await fetch(`${BASE}/api/books/${firstBook.id}`, { method: 'DELETE' })).status);
  guardStatuses.push((await fetch(`${BASE}/api/tags/百合`, { method: 'DELETE' })).status);
  assert.deepEqual(guardStatuses, [401, 401, 401, 401, 401, 401]);
  const stillThere = (await apiBooks()).find((book) => book.id === firstBook.id);
  assert.equal(stillThere.title, '橘子汽水与海');
  assert.equal(stillThere.files.length, 3);
  assert.equal(stillThere.cover.name, 'cover-b.png');
  assert.equal((await fsp.readdir(path.join(dataDir, 'uploads'))).length, uploadsBeforeGuestAttempts);
  assert.equal((await apiTagLibrary()).deleted.length, 0);
  console.log('✓ guest detail is read-only (downloads work, no file inputs) and all mutation APIs return 401 without admin');

  /* ----------------------------- create a done book ------------------------------ */
  await done().locator('.zone-upload-btn').click();
  await page.waitForSelector('.create-modal');
  await wait(300);
  assert.equal(await page.locator('.create-modal .target-done').getAttribute('aria-checked'), 'true');
  await page.locator('.create-modal .title-input').fill('月台末班车');
  await page.locator('.create-modal .note-input').fill('已经做完的短篇，终稿和封面都在这里。');
  await page.locator('.create-modal input[type=file]').setInputFiles([fixture('cover-b.png'), fixture('extra-page.md')]);
  await wait(250);
  assert.equal(await page.locator('.draft-image-card').count(), 1);
  assert.equal(await page.locator('.draft-file-row').count(), 1);
  await page.locator('.create-modal .primary-btn').click();
  await page.waitForSelector('.create-modal', { state: 'detached' });
  await wait(350);
  assert.equal(await todo().locator('.book-card').count(), 1);
  assert.equal(await done().locator('.book-card').count(), 1);
  assert.equal(await done().locator('.book-title-btn').innerText(), '月台末班车');
  assert.deepEqual(await page.locator('.hero-stat strong').allInnerTexts(), ['2', '1', '1', '4']);
  assert.equal(await done().locator('.book-file-badge').innerText(), '1', 'cover image is not counted as an attachment');
  console.log('✓ created a book directly inside 已做本子');

  /* ----------------------------- move between zones ------------------------------ */
  await todo().locator('.book-card .move-btn').click();
  await waitUntil(async () => (await todo().locator('.book-card').count()) === 0, 'book should leave 未做本子');
  assert.equal(await todo().locator('.zone-empty').count(), 1);
  assert.equal(await done().locator('.book-card').count(), 2);
  assert.ok((await page.locator('.toast').innerText()).includes('已做本子'));
  assert.ok((await done().locator('.book-title-btn').allInnerTexts()).includes('橘子汽水与海'));

  await done().locator('.book-card').filter({ hasText: '橘子汽水与海' }).locator('.move-btn').click();
  await waitUntil(async () => (await todo().locator('.book-card').count()) === 1, 'book should move back to 未做本子');
  assert.equal(await done().locator('.book-card').count(), 1);
  assert.ok((await page.locator('.toast').innerText()).includes('未做本子'));
  console.log('✓ one-click move: 未做本子 ⇄ 已做本子');

  /* ----------------------------- live search across both zones ------------------- */
  await page.locator('.site-search input').fill('月台');
  await wait(280);
  assert.equal(await todo().locator('.book-card').count(), 0);
  assert.equal(await todo().locator('.zone-no-results').count(), 1);
  assert.equal(await done().locator('.book-card').count(), 1);
  assert.match(await done().locator('.book-title-btn').innerText(), /月台末班车/);
  await page.locator('.search-clear').click();
  await wait(280);
  assert.equal(await todo().locator('.book-card').count(), 1);
  assert.equal(await done().locator('.book-card').count(), 1);
  console.log('✓ search filters the two zones and clear restores them');

  /* ----------------------------- detail: edit fields + status -------------------- */
  await todo().locator('.book-card .book-cover-btn').click();
  await page.waitForSelector('.detail-modal');
  await wait(450);
  assert.equal(await page.locator('.detail-title-input').inputValue(), '橘子汽水与海');
  assert.equal(await page.locator('.detail-image-tile').count(), 1);
  assert.deepEqual(await page.locator('.detail-image-tile img').evaluateAll((imgs) => imgs.map((img) => img.alt)), ['cover-a.png']);
  assert.equal(await page.locator('.detail-file-row').count(), 2);
  assert.equal(await page.locator('.detail-image-tile.is-cover').count(), 0, 'the cover must be hidden from the files grid');
  assert.match(await page.locator('.detail-modal .detail-file-summary').innerText(), /^3 个文件 · \d/);

  /* ----------------------------- detail: tag picker ------------------------------ */
  const tagEditor = page.locator('.tag-editor');
  const tagInput = page.locator('.tag-search-input');
  assert.equal(await tagEditor.locator('.tag-option').count(), 127, 'built-in tags should be exactly the 127 from the four reference images');
  assert.match(await tagEditor.locator('.tag-expand-btn').innerText(), /已选\s*0/);
  await tagInput.fill('百合');
  await wait(150);
  assert.deepEqual(await tagEditor.locator('.tag-option').allInnerTexts(), ['百合']);
  await tagEditor.locator('.tag-option').click();
  assert.equal(await tagEditor.locator('.tag-option.is-selected').count(), 1);
  assert.deepEqual(await tagEditor.locator('.tag-selected-chip').allInnerTexts(), ['百合']);
  await tagInput.fill('纯爱');
  await wait(160);
  await tagEditor.locator('.tag-option').filter({ hasText: /^纯爱$/ }).click();
  assert.equal(await tagEditor.locator('.tag-selected-chip').count(), 2);
  await tagEditor.locator('.tag-selected-chip').filter({ hasText: /^纯爱/ }).locator('button').click();
  assert.deepEqual(await tagEditor.locator('.tag-selected-chip').allInnerTexts(), ['百合']);
  await tagInput.fill('冷门佳作');
  await wait(160);
  assert.equal(await tagEditor.locator('.tag-option').count(), 0);
  assert.ok((await tagEditor.locator('.tag-no-match').innerText()).includes('冷门佳作'));
  await tagInput.press('Enter');
  await wait(160);
  assert.equal(await tagInput.inputValue(), '');
  assert.deepEqual(await tagEditor.locator('.tag-selected-chip').allInnerTexts(), ['百合', '冷门佳作']);
  assert.equal(await tagEditor.locator('.tag-option.is-selected').count(), 2);
  assert.match(await tagEditor.locator('.tag-expand-btn').innerText(), /已选\s*2/);
  await tagEditor.locator('.tag-expand-btn').click();
  assert.equal(await tagEditor.locator('.tag-editor-panel').count(), 0);
  assert.equal(await tagEditor.locator('.tag-selected-chip').count(), 2);
  await tagEditor.locator('.tag-expand-btn').click();
  assert.equal(await tagEditor.locator('.tag-editor-panel').count(), 1);
  console.log('✓ tag picker: select, deselect, filter, add a custom value with Enter, collapse and expand');

  /* ----------------------------- right-click deletes a tag --------------------- */
  assert.equal(await tagEditor.locator('.tag-option').count(), 128, 'the custom tag joins the built-in dictionary');
  page.once('dialog', async (dialog) => {
    assert.match(dialog.message(), /删除 Tag「全彩」/);
    await dialog.accept();
  });
  await tagEditor.locator('.tag-option').filter({ hasText: /^全彩$/ }).click({ button: 'right' });
  await waitUntil(async () => (await apiTagLibrary()).deleted.includes('全彩'), 'right-clicked tag should be stored as deleted');
  await wait(280);
  assert.equal(await tagEditor.locator('.tag-option').filter({ hasText: /^全彩$/ }).count(), 0);
  assert.equal(await tagEditor.locator('.tag-option').count(), 127);
  assert.deepEqual(await tagEditor.locator('.tag-selected-chip').allInnerTexts(), ['百合', '冷门佳作']);
  assert.ok((await page.locator('.toast').innerText()).includes('已删除 Tag「全彩」'));
  const libraryAfterDelete = await apiTagLibrary();
  assert.equal(libraryAfterDelete.custom.includes('全彩'), false);
  console.log('✓ right-click deleted a tag from the library (with confirm), without touching the selected tags');

  await page.locator('.detail-title-input').fill('橘子汽水与海 · 修订');
  await page.locator('.detail-note-input').fill('更新后的备注：准备开工。');
  await page.locator('.detail-status-toggle .status-choice-done').click();
  assert.equal(await page.locator('.detail-modal').getAttribute('data-status'), 'done');
  assert.ok(await page.locator('.detail-foot .primary-btn').isEnabled());
  await page.locator('.detail-foot .primary-btn').click();
  await wait(450);
  assert.ok((await page.locator('.toast').innerText()).includes('修改已保存'));
  assert.ok(await page.locator('.detail-foot .primary-btn').isDisabled());
  assert.equal(await todo().locator('.book-card').count(), 0);
  assert.equal(await done().locator('.book-card').count(), 2);

  books = await apiBooks();
  let edited = books.find((book) => book.id === firstBook.id);
  assert.equal(edited.title, '橘子汽水与海 · 修订');
  assert.equal(edited.note, '更新后的备注：准备开工。');
  assert.equal(edited.status, 'done');
  assert.deepEqual(edited.tags, ['百合', '冷门佳作']);
  const savedLibrary = await apiTagLibrary();
  assert.ok(savedLibrary.custom.includes('冷门佳作'), 'custom tags are remembered by the library itself');
  assert.ok(savedLibrary.deleted.includes('全彩'), 'deleted built-in tags stay hidden');
  assert.ok(edited.completedAt);
  const taggedCard = done().locator('.book-card').filter({ hasText: '橘子汽水与海 · 修订' });
  assert.deepEqual(await taggedCard.locator('.book-tag').allInnerTexts(), ['百合', '冷门佳作']);
  console.log('✓ saved tags along with title, note and status; tags show on the card and the book moves to 已做本子');

  /* ----------------------------- detail: add file --------------------------------- */
  await page.locator('.detail-files input[type=file]').setInputFiles(fixture('extra-page.md'));
  await waitUntil(
    async () => (await page.locator('.detail-file-row').count()) === 3,
    'new markdown file should appear in attachment list',
  );
  assert.equal(await page.locator('.detail-file-row').count(), 3);
  books = await apiBooks();
  edited = books.find((book) => book.id === firstBook.id);
  assert.equal(edited.files.length, 4);
  assert.ok(edited.files.some((file) => file.name === 'extra-page.md'));
  console.log('✓ added a markdown file from inside the detail modal');

  /* ----------------------------- detail: change cover ---------------------------- */
  const previousCoverId = edited.coverId;
  const nextCoverFile = edited.files.find((file) => file.name === 'cover-a.png');
  assert.ok(nextCoverFile, 'cover-a.png should still be an attachment before being chosen as cover');
  await page.locator('.detail-image-tile').nth(0).locator('.tile-action-btn').first().click();
  await waitUntil(async () => {
    const latest = (await apiBooks()).find((book) => book.id === firstBook.id);
    return latest?.coverId === nextCoverFile.id;
  }, 'chosen attachment should become the cover');
  await wait(280);
  assert.ok((await page.locator('.toast').innerText()).includes('已设为封面'));
  books = await apiBooks();
  edited = books.find((book) => book.id === firstBook.id);
  assert.equal(edited.coverId, nextCoverFile.id);
  assert.equal(edited.cover.name, 'cover-a.png');
  assert.equal(edited.files.length, 3);
  assert.equal(edited.files.some((file) => file.id === nextCoverFile.id), false, 'new cover must leave the files list');
  assert.equal((await fetch(`${BASE}/api/files/${previousCoverId}`)).status, 404, 'old cover file should be removed when replaced');
  assert.equal(await page.locator('.detail-image-tile').count(), 0, 'a cover must not be shown in the files grid');
  assert.ok((await page.locator('.detail-cover img').getAttribute('src')).endsWith(nextCoverFile.id));
  console.log('✓ picked an attachment as cover: it moved out of 图片与文件 and replaced the previous cover');

  /* ----------------------------- detail: upload a new cover image --------------- */
  const newCoverBuffer = fs.readFileSync(fixture('cover-a.png'));
  const coverBeforeUploadId = edited.coverId;
  const [coverChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('.detail-modal .cover-upload-btn').click(),
  ]);
  await coverChooser.setFiles({ name: '新封面.png', mimeType: 'image/png', buffer: newCoverBuffer });
  await waitUntil(async () => {
    const latest = (await apiBooks()).find((book) => book.id === firstBook.id);
    return latest?.cover?.name === '新封面.png';
  }, 'new image should become the cover');
  await wait(320);
  assert.ok((await page.locator('.toast').innerText()).includes('封面已更新'));
  books = await apiBooks();
  edited = books.find((book) => book.id === firstBook.id);
  const uploadedCover = edited.cover;
  assert.equal(edited.files.length, 3, 'an uploaded cover must not be added to 图片与文件');
  assert.equal(uploadedCover.name, '新封面.png');
  assert.equal(uploadedCover.kind, 'image');
  assert.equal(edited.coverId, uploadedCover.id);
  assert.ok((await page.locator('.detail-cover img').getAttribute('src')).endsWith(uploadedCover.id));
  assert.equal(await page.locator('.detail-image-tile').count(), 0, 'uploaded cover must stay out of the files grid');
  assert.equal(await page.locator('.detail-image-tile.is-cover').count(), 0);
  assert.equal((await fetch(`${BASE}/api/files/${coverBeforeUploadId}`)).status, 404);
  assert.equal(edited.coverId, uploadedCover.id);
  console.log('✓ uploaded a new image with the cover button: it becomes the cover only and is hidden from 图片与文件');

  /* ----------------------------- detail: delete file ----------------------------- */
  page.once('dialog', async (dialog) => {
    assert.match(dialog.message(), /sample-pack\.zip/);
    await dialog.accept();
  });
  await page.locator('.detail-file-row').filter({ hasText: 'sample-pack.zip' }).locator('.detail-file-remove').click();
  await wait(450);
  assert.equal(await page.locator('.detail-file-row').count(), 2);
  const removedResponse = await fetch(`${BASE}/api/files/${zipFile.id}`);
  assert.equal(removedResponse.status, 404, 'removed file should no longer be served');
  books = await apiBooks();
  edited = books.find((book) => book.id === firstBook.id);
  assert.equal(edited.files.length, 2);
  assert.ok(!edited.files.some((file) => file.id === zipFile.id));
  const diskAfterRemove = await fsp.readdir(path.join(dataDir, 'uploads'));
  assert.ok(!diskAfterRemove.includes(`${zipFile.id}${zipFile.ext}`), 'removed file should be deleted from disk');
  console.log('✓ removed one attachment; disk file and download URL are gone');

  // The old "取消封面" control is intentionally gone from the detail modal.
  assert.equal(await page.locator('.detail-files-actions .text-btn').count(), 0);
  assert.equal(await page.getByRole('button', { name: '取消封面' }).count(), 0);
  await page.locator('.detail-foot .ghost-btn').click();
  await wait(320);
  assert.equal(await page.locator('.detail-modal').count(), 0);
  console.log('✓ detail modal has no 取消封面 control; closed modal');

  /* ----------------------------- persistence after reload ------------------------ */
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await wait(450);
  assert.equal(await todo().locator('.book-card').count(), 0);
  assert.equal(await done().locator('.book-card').count(), 2);
  assert.ok((await done().locator('.book-title-btn').allInnerTexts()).includes('橘子汽水与海 · 修订'));
  await page.locator('.site-search input').fill('冷门佳作');
  await wait(260);
  assert.equal(await done().locator('.book-card').count(), 1);
  assert.equal(await todo().locator('.book-card').count(), 0);
  assert.equal(await done().locator('.book-title-btn').innerText(), '橘子汽水与海 · 修订');
  await page.locator('.search-clear').click();
  await wait(260);
  assert.equal(await done().locator('.book-card').count(), 2);
  await done().locator('.book-card').filter({ hasText: '橘子汽水与海 · 修订' }).locator('.book-cover-btn').click();
  await page.waitForSelector('.detail-modal');
  await wait(350);
  assert.equal(await page.locator('.detail-title-input').inputValue(), '橘子汽水与海 · 修订');
  assert.equal(await page.locator('.detail-note-input').inputValue(), '更新后的备注：准备开工。');
  assert.deepEqual(await page.locator('.tag-editor .tag-selected-chip').allInnerTexts(), ['百合', '冷门佳作']);
  assert.equal(await page.locator('.tag-editor .tag-option.is-selected').count(), 2);
  assert.equal(await page.locator('.tag-editor .tag-option').count(), 127);
  assert.equal(await page.locator('.tag-editor .tag-option').filter({ hasText: /^全彩$/ }).count(), 0, 'deleted tag stays gone');
  const persistedLibrary = await apiTagLibrary();
  assert.ok(persistedLibrary.custom.includes('冷门佳作'));
  assert.ok(persistedLibrary.deleted.includes('全彩'));
  assert.equal(await page.locator('.detail-file-row').count(), 2);
  assert.equal(await page.locator('.detail-image-tile').count(), 0);
  assert.equal(await page.locator('.detail-image-tile.is-cover').count(), 0);
  assert.ok((await page.locator('.detail-cover img').getAttribute('src')).endsWith(uploadedCover.id));
  console.log('✓ custom tags and right-click deletions persist, search by tag works, edits/move/cover survive reload');

  /* ----------------------------- right-click deletes a selected custom tag ----- */
  page.once('dialog', async (dialog) => {
    assert.match(dialog.message(), /删除 Tag「冷门佳作」/);
    await dialog.accept();
  });
  await page.locator('.tag-editor .tag-selected-chip').filter({ hasText: /^冷门佳作/ }).click({ button: 'right' });
  await waitUntil(async () => !(await apiTagLibrary()).custom.includes('冷门佳作'), 'custom tag should be removed from library');
  await wait(280);
  assert.deepEqual(await page.locator('.tag-editor .tag-selected-chip').allInnerTexts(), ['百合']);
  assert.equal(await page.locator('.tag-editor .tag-option').filter({ hasText: /^冷门佳作$/ }).count(), 0);
  assert.equal(await page.locator('.tag-editor .tag-option').count(), 126);
  assert.deepEqual((await apiBooks()).find((book) => book.id === firstBook.id).tags, ['百合']);
  assert.ok((await page.locator('.toast').innerText()).includes('已删除 Tag「冷门佳作」'));
  console.log('✓ right-click on a selected custom tag removes it from the library and from the saved book');

  /* ----------------------------- delete a whole book ----------------------------- */
  const deletedBook = (await apiBooks()).find((book) => book.id === firstBook.id);
  const fileToVanish = deletedBook.files[0];
  page.once('dialog', async (dialog) => {
    assert.match(dialog.message(), /确定删除/);
    await dialog.accept();
  });
  await page.locator('.delete-book-btn').click();
  await waitUntil(async () => (await page.locator('.detail-modal').count()) === 0, 'detail modal should close after delete');
  await wait(350);
  assert.equal(await done().locator('.book-card').count(), 1);
  assert.equal((await fetch(`${BASE}/api/files/${fileToVanish.id}`)).status, 404);
  const diskAfterBookDelete = await fsp.readdir(path.join(dataDir, 'uploads'));
  const assetsOfDeletedBook = [...deletedBook.files, ...(deletedBook.cover ? [deletedBook.cover] : [])];
  for (const file of assetsOfDeletedBook) {
    assert.ok(!diskAfterBookDelete.includes(`${file.id}${file.ext}`), `deleted book file should be gone: ${file.name}`);
  }
  assert.equal((await fetch(`${BASE}/api/files/${deletedBook.cover.id}`)).status, 404, 'cover URL should be gone after deleting the book');
  books = await apiBooks();
  assert.equal(books.length, 1);
  assert.equal(books[0].title, '月台末班车');
  assert.ok((await page.locator('.toast').innerText()).includes('已删除'));
  console.log('✓ deleting a book removes its record, attachments, cover on disk and the modal');

  /* ----------------------------- admin logout ----------------------------------- */
  await page.locator('.admin-logout-btn').click();
  await page.waitForSelector('.admin-login-card');
  assert.equal(await page.locator('.admin-bar').count(), 0);
  const statusAfterLogout = await page.evaluate(async () => (await fetch('/api/auth/status')).json());
  assert.equal(statusAfterLogout.authenticated, false);
  const afterLogoutDelete = await context.request.delete(`${BASE}/api/tags/${encodeURIComponent('百合')}`);
  assert.equal(afterLogoutDelete.status(), 401, 'session must be invalid after logout');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await wait(400);
  assert.equal(await page.locator('.book-card').count(), 1);
  assert.equal(await page.locator('.new-book-btn').count(), 0);
  assert.equal(await page.locator('.move-btn').count(), 0);
  await page.locator('.book-card .book-cover-btn').click();
  await page.waitForSelector('.detail-modal');
  await wait(300);
  assert.equal(await page.locator('.detail-read-title').innerText(), '月台末班车');
  assert.equal(await page.locator('.detail-title-input').count(), 0);
  assert.equal(await page.locator('.cover-upload-btn').count(), 0);
  assert.equal(await page.locator('.add-files-btn').count(), 0);
  assert.equal(await page.locator('.tag-editor').count(), 0);
  assert.ok((await page.locator('.detail-file-action[download]').count()) >= 1);
  await page.locator('.detail-foot .ghost-btn').click();
  console.log('✓ admin logout returns to login; public shelf shows the remaining book read-only with downloads');

  /* ----------------------------- final console check ---------------------------- */
  await wait(150);
  assert.deepEqual(consoleErrors, [], consoleErrors.join('\n'));
  console.log('CONSOLE ERRORS: none');
  console.log('SMOKE TEST OK');
} catch (error) {
  console.error('\nSMOKE TEST FAILED');
  console.error(error);
  console.error('\n--- server logs (tail) ---\n' + serverLogs.split('\n').slice(-40).join('\n'));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (serverProcess.exitCode === null) {
    serverProcess.kill();
    await Promise.race([once(serverProcess, 'exit'), delay(3000)]);
    if (serverProcess.exitCode === null) serverProcess.kill('SIGKILL');
  }
  await fsp.rm(dataDir, { recursive: true, force: true }).catch(() => {});
}
