import { supabase } from './supabase';
import { isImageFileName } from './format';
import type { Book, BookStatus, StoredFile, Submission, SubmissionStatus, TagLibrary } from './types';

const ADMIN_EMAIL = (import.meta.env.VITE_ADMIN_EMAIL as string | undefined) || 'xat71qa5q-create@users.noreply.github.com';
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const LIBRARY_BUCKET = 'library';
const SUBMISSION_BUCKET = 'submissions';

function messageOf(error: unknown, fallback = '操作失败，请稍后重试'): string {
  const raw = error && typeof error === 'object' && 'message' in error ? String((error as { message?: unknown }).message ?? '') : '';
  if (!raw) return fallback;
  if (/exceeded maximum allowed size|maximum allowed size|Payload too large/i.test(raw)) {
    return '单个文件不能超过 50MB（Supabase Free 限制）';
  }
  if (/row-level security|permission denied/i.test(raw)) {
    return '没有管理员权限，或管理员登录已过期';
  }
  if (/Bucket not found/i.test(raw)) return 'Supabase Storage 存储桶尚未创建';
  return raw;
}

function assertOk(error: unknown, fallback?: string): void {
  if (error) throw new Error(messageOf(error, fallback));
}

function nextId(): string {
  return crypto.randomUUID();
}

function extensionOf(name: string): string {
  const match = /\.([a-zA-Z0-9]{1,10})$/.exec(name);
  return match ? `.${match[1].toLowerCase()}` : '';
}

function cleanTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const result: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const tag = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (tag && !result.includes(tag)) result.push(tag);
    if (result.length >= 48) break;
  }
  return result;
}

async function uploadFile(bucket: 'library' | 'submissions', file: File): Promise<StoredFile> {
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`「${file.name}」超过 50MB，当前 Supabase Free 方案无法上传`);
  }
  const id = nextId();
  const ext = extensionOf(file.name);
  const storedName = `${id}${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(storedName, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  assertOk(error, '文件上传失败');
  return {
    id,
    name: file.name,
    storedName,
    ext,
    mime: file.type || 'application/octet-stream',
    size: file.size,
    kind: isImageFileName(file.name) ? 'image' : 'file',
    createdAt: new Date().toISOString(),
  };
}

async function removeStorageFiles(bucket: 'library' | 'submissions', files: StoredFile[]): Promise<void> {
  if (files.length === 0) return;
  await supabase.storage.from(bucket).remove(files.map((file) => file.storedName));
}

async function fetchBook(id: string): Promise<Book> {
  const { data, error } = await supabase.from('books').select('data').eq('id', id).maybeSingle();
  assertOk(error, '读取本子失败');
  if (!data) throw new Error('找不到这本本子');
  return data.data as Book;
}

async function saveBook(book: Book): Promise<void> {
  const { error } = await supabase.from('books').update({ data: book, updated_at: book.updatedAt }).eq('id', book.id);
  assertOk(error, '保存本子失败');
}

async function readTagLibrary(): Promise<TagLibrary> {
  const { data, error } = await supabase.from('tag_library').select('custom,deleted').eq('id', 1).single();
  assertOk(error, '读取标签库失败');
  return { custom: Array.isArray(data?.custom) ? data.custom : [], deleted: Array.isArray(data?.deleted) ? data.deleted : [] };
}

async function saveTagLibrary(library: TagLibrary): Promise<void> {
  const { error } = await supabase
    .from('tag_library')
    .update({ custom: cleanTags(library.custom), deleted: cleanTags(library.deleted), updated_at: new Date().toISOString() })
    .eq('id', 1);
  assertOk(error, '保存标签库失败');
}

async function rememberTags(tags: string[]): Promise<void> {
  if (tags.length === 0) return;
  const library = await readTagLibrary();
  for (const tag of cleanTags(tags)) {
    library.deleted = library.deleted.filter((item) => item !== tag);
    if (!library.custom.includes(tag)) library.custom.push(tag);
  }
  await saveTagLibrary(library);
}

async function signSubmission(submission: Submission): Promise<Submission> {
  const files: StoredFile[] = [];
  for (const file of submission.files) {
    const { data: inline, error: inlineError } = await supabase.storage
      .from(SUBMISSION_BUCKET)
      .createSignedUrl(file.storedName, 3600);
    assertOk(inlineError, '生成投稿附件链接失败');
    const { data: download, error: downloadError } = await supabase.storage
      .from(SUBMISSION_BUCKET)
      .createSignedUrl(file.storedName, 3600, { download: file.name });
    assertOk(downloadError, '生成投稿附件下载链接失败');
    if (!inline?.signedUrl || !download?.signedUrl) throw new Error('生成投稿附件链接失败');
    files.push({ ...file, signedUrl: inline.signedUrl, downloadUrl: download.signedUrl });
  }
  return { ...submission, files };
}

function normalizeSubmissionRow(data: unknown): Submission {
  return data as Submission;
}

async function fetchSubmission(id: string): Promise<Submission> {
  const { data, error } = await supabase.from('submissions').select('data').eq('id', id).maybeSingle();
  assertOk(error, '读取投稿失败');
  if (!data) throw new Error('找不到这条投稿');
  return normalizeSubmissionRow(data.data);
}

export const api = {
  async authStatus(): Promise<{ authenticated: boolean; username?: string }> {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) return { authenticated: false };
    const { data, error } = await supabase.rpc('is_admin');
    if (error || !data) return { authenticated: false };
    return { authenticated: true, username: 'admin' };
  },

  async login(password: string): Promise<{ authenticated: boolean; username?: string }> {
    const { error } = await supabase.auth.signInWithPassword({ email: ADMIN_EMAIL, password });
    if (error) throw new Error('管理员密码不正确');
    const { data, error: adminError } = await supabase.rpc('is_admin');
    if (adminError || !data) {
      await supabase.auth.signOut();
      throw new Error('该账号不是管理员');
    }
    return { authenticated: true, username: 'admin' };
  },

  async logout(): Promise<void> {
    await supabase.auth.signOut();
  },

  async listBooks(): Promise<{ books: Book[]; tagLibrary: TagLibrary }> {
    const [booksRes, tagLibrary] = await Promise.all([
      supabase.from('books').select('data').order('created_at', { ascending: false }),
      readTagLibrary(),
    ]);
    assertOk(booksRes.error, '读取书架失败');
    const books = (booksRes.data ?? []).map((row) => row.data as Book);
    return { books, tagLibrary };
  },

  async listTagLibrary(): Promise<TagLibrary> {
    return readTagLibrary();
  },

  async createBook(input: {
    title: string;
    note: string;
    status: BookStatus;
    files: File[];
    coverIndex: number | null;
  }): Promise<Book> {
    const uploaded: StoredFile[] = [];
    try {
      for (const file of input.files) uploaded.push(await uploadFile(LIBRARY_BUCKET, file));
      let cover: StoredFile | null = null;
      const candidate = input.coverIndex === null ? undefined : uploaded[input.coverIndex];
      if (candidate?.kind === 'image') cover = candidate;
      else cover = uploaded.find((file) => file.kind === 'image') ?? null;
      const files = uploaded.filter((file) => file.id !== cover?.id);
      const now = new Date().toISOString();
      const book: Book = {
        id: nextId(),
        title: input.title,
        note: input.note,
        status: input.status,
        tags: [],
        files,
        cover,
        coverId: cover?.id ?? null,
        createdAt: now,
        updatedAt: now,
        completedAt: input.status === 'done' ? now : null,
      };
      const { error } = await supabase.from('books').insert({ id: book.id, data: book, created_at: now, updated_at: now });
      assertOk(error, '创建本子失败');
      return book;
    } catch (error) {
      await removeStorageFiles(LIBRARY_BUCKET, uploaded);
      throw error instanceof Error ? error : new Error(messageOf(error));
    }
  },

  async updateBook(
    id: string,
    patch: Partial<Pick<Book, 'title' | 'note' | 'status' | 'coverId' | 'tags'>>,
  ): Promise<Book> {
    const book = await fetchBook(id);
    const now = new Date().toISOString();
    if (patch.title !== undefined) {
      if (!patch.title.trim()) throw new Error('本子名称不能为空');
      book.title = patch.title.trim();
    }
    if (patch.note !== undefined) book.note = patch.note.trim();
    if (patch.status !== undefined && patch.status !== book.status) {
      book.status = patch.status;
      book.completedAt = patch.status === 'done' ? now : null;
    }
    if (patch.tags !== undefined) {
      book.tags = cleanTags(patch.tags);
      await rememberTags(book.tags);
    }
    let discardedCover: StoredFile | null = null;
    if (patch.coverId !== undefined) {
      if (patch.coverId === null) {
        if (book.cover) book.files.push(book.cover);
        book.cover = null;
        book.coverId = null;
      } else if (book.cover?.id !== patch.coverId) {
        const index = book.files.findIndex((file) => file.id === patch.coverId && file.kind === 'image');
        if (index === -1) throw new Error('封面只能从本子里的图片中选择');
        const [nextCover] = book.files.splice(index, 1);
        discardedCover = book.cover;
        book.cover = nextCover;
        book.coverId = nextCover.id;
      }
    }
    book.updatedAt = now;
    await saveBook(book);
    if (discardedCover) await removeStorageFiles(LIBRARY_BUCKET, [discardedCover]);
    return book;
  },

  async addFiles(id: string, files: File[]): Promise<Book> {
    const uploaded: StoredFile[] = [];
    try {
      for (const file of files) uploaded.push(await uploadFile(LIBRARY_BUCKET, file));
      const book = await fetchBook(id);
      book.files.push(...uploaded);
      book.updatedAt = new Date().toISOString();
      await saveBook(book);
      return book;
    } catch (error) {
      await removeStorageFiles(LIBRARY_BUCKET, uploaded);
      throw error instanceof Error ? error : new Error(messageOf(error));
    }
  },

  async uploadCover(id: string, file: File): Promise<Book> {
    const newCover = await uploadFile(LIBRARY_BUCKET, file);
    try {
      const book = await fetchBook(id);
      const previous = book.cover;
      book.cover = newCover;
      book.coverId = newCover.id;
      book.updatedAt = new Date().toISOString();
      await saveBook(book);
      if (previous) await removeStorageFiles(LIBRARY_BUCKET, [previous]);
      return book;
    } catch (error) {
      await removeStorageFiles(LIBRARY_BUCKET, [newCover]);
      throw error instanceof Error ? error : new Error(messageOf(error));
    }
  },

  async deleteFile(bookId: string, fileId: string): Promise<Book> {
    const book = await fetchBook(bookId);
    const index = book.files.findIndex((file) => file.id === fileId);
    if (index === -1) throw new Error('找不到这个文件');
    const [removed] = book.files.splice(index, 1);
    book.updatedAt = new Date().toISOString();
    await saveBook(book);
    await removeStorageFiles(LIBRARY_BUCKET, [removed]);
    return book;
  },

  async deleteBook(id: string): Promise<void> {
    const book = await fetchBook(id);
    const { error } = await supabase.from('books').delete().eq('id', id);
    assertOk(error, '删除本子失败');
    await removeStorageFiles(LIBRARY_BUCKET, [...book.files, ...(book.cover ? [book.cover] : [])]);
  },

  async deleteTag(tag: string): Promise<{ books: Book[]; tagLibrary: TagLibrary }> {
    const { data, error } = await supabase.from('books').select('data').order('created_at', { ascending: false });
    assertOk(error, '读取书架失败');
    const now = new Date().toISOString();
    const books: Book[] = [];
    for (const row of data ?? []) {
      const book = row.data as Book;
      if ((book.tags ?? []).includes(tag)) {
        book.tags = book.tags.filter((item) => item !== tag);
        book.updatedAt = now;
        await saveBook(book);
      }
      books.push(book);
    }
    const library = await readTagLibrary();
    library.custom = library.custom.filter((item) => item !== tag);
    if (!library.deleted.includes(tag)) library.deleted.push(tag);
    await saveTagLibrary(library);
    return { books, tagLibrary: library };
  },

  async createSubmission(input: {
    title: string;
    message: string;
    links: string[];
    files: File[];
  }): Promise<Submission> {
    const uploaded: StoredFile[] = [];
    try {
      for (const file of input.files) uploaded.push(await uploadFile(SUBMISSION_BUCKET, file));
      const now = new Date().toISOString();
      const submission: Submission = {
        id: nextId(),
        title: input.title.trim().slice(0, 120) || '未命名投稿',
        message: input.message.trim().slice(0, 2000),
        links: input.links,
        files: uploaded,
        status: 'new',
        createdAt: now,
        updatedAt: now,
        handledAt: null,
      };
      const { error } = await supabase
        .from('submissions')
        .insert({ id: submission.id, data: submission, created_at: now, updated_at: now });
      assertOk(error, '投稿失败');
      return submission;
    } catch (error) {
      await removeStorageFiles(SUBMISSION_BUCKET, uploaded);
      throw error instanceof Error ? error : new Error(messageOf(error));
    }
  },

  async listSubmissions(): Promise<Submission[]> {
    const { data, error } = await supabase.from('submissions').select('data').order('created_at', { ascending: false });
    assertOk(error, '读取投稿箱失败');
    const submissions: Submission[] = [];
    for (const row of data ?? []) submissions.push(await signSubmission(normalizeSubmissionRow(row.data)));
    return submissions;
  },

  async updateSubmission(id: string, status: SubmissionStatus): Promise<Submission> {
    const submission = await fetchSubmission(id);
    const now = new Date().toISOString();
    submission.status = status;
    submission.updatedAt = now;
    submission.handledAt = status === 'handled' ? now : null;
    const { error } = await supabase.from('submissions').update({ data: submission, updated_at: now }).eq('id', id);
    assertOk(error, '更新投稿状态失败');
    return signSubmission(submission);
  },

  async deleteSubmission(id: string): Promise<void> {
    const submission = await fetchSubmission(id);
    const { error } = await supabase.from('submissions').delete().eq('id', id);
    assertOk(error, '删除投稿失败');
    await removeStorageFiles(SUBMISSION_BUCKET, submission.files);
  },
};

export function fileUrl(file: StoredFile): string {
  const publicUrl = supabase.storage.from(LIBRARY_BUCKET).getPublicUrl(file.storedName).data.publicUrl;
  if (file.kind === 'image' || file.ext === '.pdf') return publicUrl;
  return `${publicUrl}?download=${encodeURIComponent(file.name)}`;
}

export function submissionFileUrl(file: StoredFile, download = false): string {
  return (download ? file.downloadUrl : file.signedUrl) ?? '';
}

export function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '操作失败，请稍后重试';
}
