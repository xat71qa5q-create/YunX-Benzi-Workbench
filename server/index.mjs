import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createServer as createHttpServer } from 'node:http';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.BENZI_DATA_DIR ? path.resolve(process.env.BENZI_DATA_DIR) : path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const IS_DEV = process.argv.includes('--dev');
const PORT = Number(process.env.PORT || 5180);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_FILE_SIZE = 500 * 1024 * 1024;
const MAX_FILES_PER_REQUEST = 50;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ------------------------------------------------------------------ */
/*  Tiny JSON database (local-first, persisted to disk)                */
/* ------------------------------------------------------------------ */

function emptyDb() {
  return { books: [], tagLibrary: { custom: [], deleted: [] }, submissions: [] };
}

/**
 * Cover images live in their own `cover` slot and are deliberately kept out
 * of `files` (the "图片与文件" list). Older records stored the cover inside
 * `files` with only a `coverId` pointer, so move that one file out on read.
 */
function normalizeBook(book) {
  if (!book || typeof book !== 'object') return book;
  if (!Array.isArray(book.files)) book.files = [];
  book.tags = cleanTags(book.tags);
  if (book.cover === undefined) book.cover = null;

  if (!book.cover && book.coverId) {
    const index = book.files.findIndex((file) => file && file.id === book.coverId);
    if (index !== -1) {
      const candidate = book.files[index];
      if (candidate.kind === 'image') {
        book.files.splice(index, 1);
        book.cover = candidate;
      }
    }
  }
  if (book.cover && book.cover.kind !== 'image') book.cover = null;
  book.coverId = book.cover?.id ?? null;
  return book;
}

function normalizeTagLibrary(library, books) {
  const source = library && typeof library === 'object' ? library : {};
  const custom = cleanTags(source.custom);
  const deleted = cleanTags(source.deleted);
  for (const book of books) {
    for (const tag of book.tags) {
      if (!custom.includes(tag)) custom.push(tag);
    }
  }
  return { custom, deleted };
}

function readDb() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    if (parsed && Array.isArray(parsed.books)) {
      parsed.books = parsed.books.map(normalizeBook);
      parsed.tagLibrary = normalizeTagLibrary(parsed.tagLibrary, parsed.books);
      if (!Array.isArray(parsed.submissions)) parsed.submissions = [];
      return parsed;
    }
  } catch {
    /* Missing or unreadable db starts as an empty shelf. */
  }
  return emptyDb();
}

function writeDb(db) {
  const tempFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tempFile, DB_FILE);
}

if (!fs.existsSync(DB_FILE)) writeDb(emptyDb());

/* ------------------------------------------------------------------ */
/*  Admin authentication (password hash on disk + HttpOnly session)     */
/* ------------------------------------------------------------------ */

const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const ADMIN_COOKIE = 'benzi_admin_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function makeAdminRecord(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyAdminPassword(password, record = adminRecord) {
  const expected = Buffer.from(record.hash, 'hex');
  const actual = crypto.scryptSync(password, record.salt, expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function readAdminRecord() {
  try {
    const parsed = JSON.parse(fs.readFileSync(ADMIN_FILE, 'utf8'));
    if (typeof parsed?.salt === 'string' && typeof parsed?.hash === 'string') return parsed;
  } catch {
    /* not configured yet */
  }
  return null;
}

let adminRecord = readAdminRecord();
let generatedAdminPassword = null;
{
  const envPassword = process.env.BENZI_ADMIN_PASSWORD;
  if (!adminRecord) {
    const initialPassword = envPassword || crypto.randomBytes(15).toString('base64url');
    adminRecord = makeAdminRecord(initialPassword);
    fs.writeFileSync(ADMIN_FILE, JSON.stringify(adminRecord, null, 2), 'utf8');
    if (!envPassword) generatedAdminPassword = initialPassword;
  } else if (envPassword && !verifyAdminPassword(envPassword, adminRecord)) {
    // Setting BENZI_ADMIN_PASSWORD on startup rotates the admin password too.
    adminRecord = makeAdminRecord(envPassword);
    fs.writeFileSync(ADMIN_FILE, JSON.stringify(adminRecord, null, 2), 'utf8');
  }
}

const adminSessions = new Map();

function readCookie(req, name) {
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function currentAdminToken(req) {
  const token = readCookie(req, ADMIN_COOKIE);
  if (!token) return null;
  const expiresAt = adminSessions.get(token);
  if (!expiresAt) return null;
  if (expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return null;
  }
  return token;
}

function isAdminRequest(req) {
  return currentAdminToken(req) !== null;
}

function requireAdmin(req, res, next) {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: '仅管理员可以执行此操作，请先登录管理员后台' });
  }
  next();
}

function setAdminCookie(res, token, maxAgeSeconds) {
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`,
  );
}

/* ------------------------------------------------------------------ */
/*  File helpers                                                       */
/* ------------------------------------------------------------------ */

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.epub': 'application/epub+zip',
  '.psd': 'application/vnd.adobe.photoshop',
  '.sai': 'application/octet-stream',
  '.sai2': 'application/octet-stream',
  '.clip': 'application/octet-stream',
  '.csp': 'application/octet-stream',
};

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.bmp']);

function safeExt(name) {
  const raw = path.extname(name || '').toLowerCase();
  return /^\.[a-z0-9]{1,10}$/.test(raw) ? raw : '';
}

function mimeForExt(ext) {
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

/** Multer decodes multipart filenames as latin1; recover UTF-8 Chinese names. */
function decodeOriginalName(raw) {
  if (!raw) return '未命名文件';
  let name = raw;
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (!decoded.includes('\uFFFD')) name = decoded;
  } catch {
    /* keep raw */
  }
  name = name
    .replace(/[\\/]/g, '_')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 160);
  return name || '未命名文件';
}

function toStoredFile(multerFile) {
  const ext = safeExt(multerFile.filename);
  const id = ext ? multerFile.filename.slice(0, -ext.length) : multerFile.filename;
  const kind = IMAGE_EXTS.has(ext) ? 'image' : 'file';
  return {
    id,
    name: decodeOriginalName(multerFile.originalname),
    storedName: multerFile.filename,
    ext,
    mime: mimeForExt(ext),
    size: multerFile.size,
    kind,
    createdAt: new Date().toISOString(),
  };
}

function removeStoredMeta(files) {
  for (const file of files || []) {
    if (!file?.storedName) continue;
    try {
      fs.rmSync(path.join(UPLOAD_DIR, path.basename(file.storedName)), { force: true });
    } catch {
      /* best effort cleanup */
    }
  }
}

function cleanText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

const MAX_TAGS_PER_BOOK = 48;
const MAX_TAG_LENGTH = 24;

function cleanTags(value) {
  if (!Array.isArray(value)) return [];
  const result = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const tag = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH);
    if (!tag || result.includes(tag)) continue;
    result.push(tag);
    if (result.length >= MAX_TAGS_PER_BOOK) break;
  }
  return result;
}

/** Multipart sends `tags` as a JSON string, JSON requests send an array. */
function parseTagsInput(value) {
  if (Array.isArray(value)) return cleanTags(value);
  if (typeof value !== 'string') return null;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? cleanTags(parsed) : null;
  } catch {
    return null;
  }
}

/** New or re-added tags stay available even when no book currently uses them. */
function rememberCustomTags(db, tags) {
  const library = db.tagLibrary ?? (db.tagLibrary = { custom: [], deleted: [] });
  for (const tag of tags) {
    library.deleted = library.deleted.filter((item) => item !== tag);
    if (!library.custom.includes(tag)) library.custom.push(tag);
  }
}

const MAX_SUBMISSION_LINKS = 10;
const MAX_SUBMISSION_FILES = 20;

/** Accepts a JSON array (from the form) or one URL per line. */
function parseSubmissionLinks(value) {
  let items = [];
  if (Array.isArray(value)) {
    items = value;
  } else if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      items = Array.isArray(parsed) ? parsed : value.split(/\r?\n/);
    } catch {
      items = value.split(/\r?\n/);
    }
  } else if (typeof value === 'string') {
    items = [];
  } else if (value !== undefined) {
    return { error: '链接格式不正确' };
  }

  const links = [];
  for (const raw of items) {
    if (typeof raw !== 'string') return { error: '链接格式不正确' };
    let candidate = raw.trim();
    if (!candidate) continue;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) candidate = `https://${candidate}`;
    if (candidate.length > 2048) return { error: '单个链接太长了，请缩短后再试' };
    let url;
    try {
      url = new URL(candidate);
    } catch {
      return { error: `链接格式不正确：${raw.trim().slice(0, 40)}` };
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { error: '只支持 http / https 开头的链接' };
    }
    links.push(url.href);
    if (links.length > MAX_SUBMISSION_LINKS) {
      return { error: `一次最多添加 ${MAX_SUBMISSION_LINKS} 个链接` };
    }
  }
  return { links };
}

/* ------------------------------------------------------------------ */
/*  Upload middleware                                                  */
/* ------------------------------------------------------------------ */

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, UPLOAD_DIR),
  filename: (_req, file, callback) => {
    const ext = safeExt(file.originalname);
    callback(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES_PER_REQUEST },
});

function multerErrorMessage(error) {
  switch (error.code) {
    case 'LIMIT_FILE_SIZE':
      return `单个文件不能超过 ${Math.round(MAX_FILE_SIZE / 1024 / 1024)}MB`;
    case 'LIMIT_FILE_COUNT':
    case 'LIMIT_UNEXPECTED_FILE':
      return `一次最多上传 ${MAX_FILES_PER_REQUEST} 个文件`;
    default:
      return '上传失败，请重试';
  }
}

function requestFiles(req) {
  if (req.file) return [req.file];
  if (!req.files || Array.isArray(req.files)) return Array.isArray(req.files) ? req.files : [];
  return Object.values(req.files).flat();
}

function uploadFiles(req, res, next) {
  upload.fields([{ name: 'files', maxCount: MAX_FILES_PER_REQUEST }])(req, res, (error) => {
    if (!error) return next();
    removeUploadedRawFiles(requestFiles(req));
    res.status(error instanceof multer.MulterError ? 400 : 500).json({ error: multerErrorMessage(error) });
  });
}

function printFirstRunPassword() {
  if (!generatedAdminPassword) return;
  console.log(`首次启动：管理员初始密码 → ${generatedAdminPassword}`);
  console.log('请保存好这个密码；可用环境变量 BENZI_ADMIN_PASSWORD 重新设定管理员密码。');
}

function uploadCoverFile(req, res, next) {
  upload.single('cover')(req, res, (error) => {
    if (!error) return next();
    removeUploadedRawFiles(requestFiles(req));
    res.status(error instanceof multer.MulterError ? 400 : 500).json({ error: multerErrorMessage(error) });
  });
}

/* ------------------------------------------------------------------ */
/*  Express app + API                                                  */
/* ------------------------------------------------------------------ */

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.get('/api/auth/status', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ authenticated: isAdminRequest(req), username: 'admin' });
});

app.post('/api/auth/login', (req, res) => {
  const password = req.body?.password;
  if (typeof password !== 'string' || !password) {
    return res.status(400).json({ error: '请输入管理员密码' });
  }
  if (!verifyAdminPassword(password)) {
    return res.status(401).json({ error: '管理员密码不正确' });
  }
  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, Date.now() + SESSION_TTL_MS);
  setAdminCookie(res, token, Math.floor(SESSION_TTL_MS / 1000));
  res.json({ authenticated: true, username: 'admin' });
});

app.post('/api/auth/logout', (req, res) => {
  const token = readCookie(req, ADMIN_COOKIE);
  if (token) adminSessions.delete(token);
  setAdminCookie(res, '', 0);
  res.json({ ok: true });
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, name: 'benzi-shelf' });
});

app.get('/api/books', (_req, res) => {
  const db = readDb();
  res.json({ books: db.books, tagLibrary: db.tagLibrary });
});

app.get('/api/tags', (_req, res) => {
  res.json({ tagLibrary: readDb().tagLibrary });
});

app.delete('/api/tags/:tag', requireAdmin, (req, res) => {
  const db = readDb();
  const tag = cleanTags([req.params.tag])[0];
  if (!tag) return res.status(400).json({ error: 'Tag 不能为空' });
  const now = new Date().toISOString();
  for (const book of db.books) {
    if (!book.tags.includes(tag)) continue;
    book.tags = book.tags.filter((item) => item !== tag);
    book.updatedAt = now;
  }
  db.tagLibrary.custom = db.tagLibrary.custom.filter((item) => item !== tag);
  if (!db.tagLibrary.deleted.includes(tag)) db.tagLibrary.deleted.push(tag);
  writeDb(db);
  res.json({ books: db.books, tagLibrary: db.tagLibrary });
});

/* ------------------------------------------------------------------ */
/*  Public submission box + admin inbox                               */
/* ------------------------------------------------------------------ */

// Intentionally public: anyone may submit links, images and files.
app.post('/api/submissions', uploadFiles, (req, res) => {
  const rawFiles = requestFiles(req);
  const fail = (status, error) => {
    removeUploadedRawFiles(rawFiles);
    return res.status(status).json({ error });
  };
  try {
    const title = cleanText(req.body?.title, 120) || '未命名投稿';
    const message = cleanText(req.body?.message, 2000);
    const parsedLinks = parseSubmissionLinks(req.body?.links);
    if (parsedLinks.error) return fail(400, parsedLinks.error);
    if (rawFiles.length > MAX_SUBMISSION_FILES) {
      return fail(400, `一次最多投稿 ${MAX_SUBMISSION_FILES} 个文件`);
    }
    const { links } = parsedLinks;
    if (!message && links.length === 0 && rawFiles.length === 0) {
      return fail(400, '请至少留下留言、贴一个链接，或者上传一张图片 / 一个文件');
    }
    const files = rawFiles.map(toStoredFile);
    const now = new Date().toISOString();
    const submission = {
      id: crypto.randomUUID(),
      title,
      message,
      links,
      files,
      status: 'new',
      createdAt: now,
      updatedAt: now,
      handledAt: null,
    };
    const db = readDb();
    db.submissions.unshift(submission);
    writeDb(db);
    res.status(201).json({ submission });
  } catch (error) {
    removeUploadedRawFiles(rawFiles);
    console.error('[create submission]', error);
    res.status(500).json({ error: '投稿失败，请稍后重试' });
  }
});

app.get('/api/submissions', requireAdmin, (_req, res) => {
  res.json({ submissions: readDb().submissions });
});

app.get('/api/submissions/:submissionId/files/:fileId', requireAdmin, (req, res) => {
  const db = readDb();
  const submission = db.submissions.find((item) => item.id === req.params.submissionId);
  if (!submission) return res.status(404).json({ error: '找不到这条投稿' });
  const file = submission.files.find((item) => item.id === req.params.fileId);
  if (!file) return res.status(404).json({ error: '找不到这个文件' });
  sendStoredFile(res, file);
});

app.patch('/api/submissions/:id', requireAdmin, (req, res) => {
  const db = readDb();
  const submission = db.submissions.find((item) => item.id === req.params.id);
  if (!submission) return res.status(404).json({ error: '找不到这条投稿' });
  if (req.body?.status !== 'new' && req.body?.status !== 'handled') {
    return res.status(400).json({ error: '投稿状态不正确' });
  }
  const now = new Date().toISOString();
  submission.status = req.body.status;
  submission.handledAt = submission.status === 'handled' ? now : null;
  submission.updatedAt = now;
  writeDb(db);
  res.json({ submission });
});

app.delete('/api/submissions/:id', requireAdmin, (req, res) => {
  const db = readDb();
  const index = db.submissions.findIndex((item) => item.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: '找不到这条投稿' });
  const [removed] = db.submissions.splice(index, 1);
  writeDb(db);
  removeStoredMeta(removed.files || []);
  res.json({ ok: true });
});

app.post('/api/books', requireAdmin, uploadFiles, (req, res) => {
  const rawFiles = requestFiles(req);
  try {
    const title = cleanText(req.body?.title, 120);
    if (!title) {
      removeUploadedRawFiles(rawFiles);
      return res.status(400).json({ error: '请先给本子起个名字' });
    }
    const note = cleanText(req.body?.note, 2000);
    const status = req.body?.status === 'done' ? 'done' : 'todo';
    const tags = req.body?.tags === undefined ? [] : parseTagsInput(req.body.tags);
    if (tags === null) {
      removeUploadedRawFiles(rawFiles);
      return res.status(400).json({ error: 'Tag 格式不正确' });
    }
    const files = rawFiles.map(toStoredFile);

    let cover = null;
    const coverIndex = Number(req.body?.coverIndex);
    if (Number.isInteger(coverIndex) && files[coverIndex]?.kind === 'image') {
      cover = files.splice(coverIndex, 1)[0];
    } else {
      const firstImageIndex = files.findIndex((file) => file.kind === 'image');
      if (firstImageIndex !== -1) cover = files.splice(firstImageIndex, 1)[0];
    }
    const coverId = cover?.id ?? null;

    const now = new Date().toISOString();
    const book = {
      id: crypto.randomUUID(),
      title,
      note,
      status,
      tags,
      files,
      cover,
      coverId,
      createdAt: now,
      updatedAt: now,
      completedAt: status === 'done' ? now : null,
    };
    const db = readDb();
    db.books.unshift(book);
    rememberCustomTags(db, tags);
    writeDb(db);
    res.status(201).json({ book });
  } catch (error) {
    removeUploadedRawFiles(rawFiles);
    console.error('[create book]', error);
    res.status(500).json({ error: '创建失败，请稍后重试' });
  }
});

app.patch('/api/books/:id', requireAdmin, (req, res) => {
  const db = readDb();
  const book = db.books.find((item) => item.id === req.params.id);
  if (!book) return res.status(404).json({ error: '找不到这本本子' });
  const input = req.body ?? {};

  if (input.title !== undefined) {
    const title = cleanText(input.title, 120);
    if (!title) return res.status(400).json({ error: '本子名称不能为空' });
    book.title = title;
  }
  if (input.note !== undefined) {
    if (typeof input.note !== 'string') return res.status(400).json({ error: '备注格式不正确' });
    book.note = cleanText(input.note, 2000);
  }
  if (input.status !== undefined) {
    if (input.status !== 'todo' && input.status !== 'done') {
      return res.status(400).json({ error: '未知的分区' });
    }
    if (book.status !== input.status) {
      book.status = input.status;
      book.completedAt = input.status === 'done' ? new Date().toISOString() : null;
    }
  }
  if (input.tags !== undefined) {
    const tags = parseTagsInput(input.tags);
    if (tags === null) return res.status(400).json({ error: 'Tag 格式不正确' });
    book.tags = tags;
    rememberCustomTags(db, tags);
  }
  const discardedCovers = [];
  if (input.coverId !== undefined) {
    if (input.coverId === null) {
      // Cancelling the cover keeps the picture: move it back into 图片与文件.
      if (book.cover) book.files.push(book.cover);
      book.cover = null;
      book.coverId = null;
    } else if (typeof input.coverId === 'string') {
      if (book.cover?.id !== input.coverId) {
        const index = book.files.findIndex((file) => file.id === input.coverId && file.kind === 'image');
        if (index === -1) return res.status(400).json({ error: '封面只能从本子里的图片中选择' });
        const [nextCover] = book.files.splice(index, 1);
        if (book.cover) discardedCovers.push(book.cover);
        book.cover = nextCover;
        book.coverId = nextCover.id;
      }
    } else {
      return res.status(400).json({ error: '封面格式不正确' });
    }
  }

  book.updatedAt = new Date().toISOString();
  writeDb(db);
  removeStoredMeta(discardedCovers);
  res.json({ book });
});

app.post('/api/books/:id/files', requireAdmin, uploadFiles, (req, res) => {
  const rawFiles = requestFiles(req);
  try {
    if (rawFiles.length === 0) {
      return res.status(400).json({ error: '请选择要添加的图片或文件' });
    }
    const db = readDb();
    const book = db.books.find((item) => item.id === req.params.id);
    if (!book) {
      removeUploadedRawFiles(rawFiles);
      return res.status(404).json({ error: '找不到这本本子' });
    }
    const newFiles = rawFiles.map(toStoredFile);
    book.files.push(...newFiles);
    book.updatedAt = new Date().toISOString();
    writeDb(db);
    res.json({ book });
  } catch (error) {
    removeUploadedRawFiles(rawFiles);
    console.error('[add files]', error);
    res.status(500).json({ error: '文件添加失败，请稍后重试' });
  }
});

/**
 * Upload one new image and make it the cover right away.
 * The cover lives in its own slot and never shows up in the files list.
 */
app.post('/api/books/:id/cover', requireAdmin, uploadCoverFile, (req, res) => {
  const uploaded = req.file;
  if (!uploaded) return res.status(400).json({ error: '请选择一张图片作为封面' });
  try {
    const ext = safeExt(uploaded.filename);
    if (!IMAGE_EXTS.has(ext)) {
      fs.rmSync(uploaded.path, { force: true });
      return res.status(400).json({ error: '封面只支持 JPG、PNG、WebP、GIF、AVIF、BMP 图片' });
    }
    const db = readDb();
    const book = db.books.find((item) => item.id === req.params.id);
    if (!book) {
      fs.rmSync(uploaded.path, { force: true });
      return res.status(404).json({ error: '找不到这本本子' });
    }
    const coverFile = toStoredFile(uploaded);
    const previousCover = book.cover;
    book.cover = coverFile;
    book.coverId = coverFile.id;
    book.updatedAt = new Date().toISOString();
    writeDb(db);
    if (previousCover) removeStoredMeta([previousCover]);
    res.status(201).json({ book });
  } catch (error) {
    removeUploadedRawFiles([uploaded]);
    console.error('[upload cover]', error);
    res.status(500).json({ error: '封面上传失败，请稍后重试' });
  }
});

app.delete('/api/books/:bookId/files/:fileId', requireAdmin, (req, res) => {
  const db = readDb();
  const book = db.books.find((item) => item.id === req.params.bookId);
  if (!book) return res.status(404).json({ error: '找不到这本本子' });
  const fileIndex = book.files.findIndex((file) => file.id === req.params.fileId);
  if (fileIndex === -1) return res.status(404).json({ error: '找不到这个文件' });

  const [removed] = book.files.splice(fileIndex, 1);
  book.updatedAt = new Date().toISOString();
  writeDb(db);
  removeStoredMeta([removed]);
  res.json({ book });
});

app.delete('/api/books/:id', requireAdmin, (req, res) => {
  const db = readDb();
  const index = db.books.findIndex((item) => item.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: '找不到这本本子' });
  const [removed] = db.books.splice(index, 1);
  writeDb(db);
  removeStoredMeta([...(removed.files || []), ...(removed.cover ? [removed.cover] : [])]);
  res.json({ ok: true });
});

function findFile(db, fileId) {
  for (const book of db.books) {
    if (book.cover?.id === fileId) return book.cover;
    const file = book.files.find((entry) => entry.id === fileId);
    if (file) return file;
  }
  return null;
}

function sendStoredFile(res, file) {
  const fullPath = path.join(UPLOAD_DIR, path.basename(file.storedName));
  if (!fs.existsSync(fullPath)) return res.status(404).json({ error: '文件已不在磁盘上' });

  const inline = file.kind === 'image' || file.ext === '.pdf';
  const asciiFallback = file.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'file';
  res.setHeader('Content-Type', file.mime);
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.sendFile(fullPath);
}

app.get('/api/files/:fileId', (req, res) => {
  const file = findFile(readDb(), req.params.fileId);
  if (!file) return res.status(404).json({ error: '找不到这个文件' });
  sendStoredFile(res, file);
});

function removeUploadedRawFiles(rawFiles) {
  for (const file of rawFiles) {
    try {
      fs.rmSync(file.path, { force: true });
    } catch {
      /* ignore */
    }
  }
}

app.use('/api', (_req, res) => {
  res.status(404).json({ error: '接口不存在' });
});

/* ------------------------------------------------------------------ */
/*  Frontend: Vite middleware in dev, built files in production        */
/* ------------------------------------------------------------------ */

if (IS_DEV) {
  const { createServer: createViteServer } = await import('vite');
  const httpServer = createHttpServer(app);
  const vite = await createViteServer({
    server: {
      middlewareMode: true,
      hmr: { server: httpServer },
    },
    appType: 'spa',
  });
  app.use(vite.middlewares);
  httpServer.listen(PORT, HOST, () => {
    console.log(`本子柜 dev server → http://${HOST}:${PORT}`);
    console.log(`管理员后台 → http://${HOST}:${PORT}/admin`);
    console.log(`数据目录 → ${DATA_DIR}`);
    printFirstRunPassword();
  });
} else {
  const distDir = path.join(ROOT, 'dist');
  const indexHtml = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexHtml)) {
    console.error('还没有构建前端：请先运行 pnpm build，再运行 pnpm start。');
    process.exit(1);
  }
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    res.sendFile(indexHtml);
  });
  app.listen(PORT, HOST, () => {
    console.log(`本子柜 → http://${HOST}:${PORT}`);
    console.log(`管理员后台 → http://${HOST}:${PORT}/admin`);
    console.log(`数据目录 → ${DATA_DIR}`);
    printFirstRunPassword();
  });
}
