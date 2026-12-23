import type { Book, BookStatus, Submission, SubmissionStatus, TagLibrary } from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new Error('连接不上本地服务，请确认网站服务正在运行');
  }

  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const message = data && typeof data.error === 'string' ? data.error : `请求失败（${response.status}）`;
    if (response.status === 401 && !url.startsWith('/api/auth/login')) {
      window.dispatchEvent(new Event('benzi-admin-required'));
    }
    throw new Error(message);
  }
  return data as T;
}

function jsonInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export const api = {
  async authStatus(): Promise<{ authenticated: boolean; username?: string }> {
    return request<{ authenticated: boolean; username?: string }>('/api/auth/status');
  },

  async login(password: string): Promise<{ authenticated: boolean; username?: string }> {
    return request<{ authenticated: boolean; username?: string }>('/api/auth/login', jsonInit('POST', { password }));
  },

  async logout(): Promise<void> {
    await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  async listBooks(): Promise<{ books: Book[]; tagLibrary: TagLibrary }> {
    return request<{ books: Book[]; tagLibrary: TagLibrary }>('/api/books');
  },

  async listTagLibrary(): Promise<TagLibrary> {
    const data = await request<{ tagLibrary: TagLibrary }>('/api/tags');
    return data.tagLibrary;
  },

  async createBook(input: {
    title: string;
    note: string;
    status: BookStatus;
    files: File[];
    coverIndex: number | null;
  }): Promise<Book> {
    const form = new FormData();
    form.append('title', input.title);
    form.append('note', input.note);
    form.append('status', input.status);
    if (input.coverIndex !== null) form.append('coverIndex', String(input.coverIndex));
    for (const file of input.files) form.append('files', file, file.name);
    const data = await request<{ book: Book }>('/api/books', { method: 'POST', body: form });
    return data.book;
  },

  async updateBook(
    id: string,
    patch: Partial<Pick<Book, 'title' | 'note' | 'status' | 'coverId' | 'tags'>>,
  ): Promise<Book> {
    const data = await request<{ book: Book }>(`/api/books/${encodeURIComponent(id)}`, jsonInit('PATCH', patch));
    return data.book;
  },

  async addFiles(id: string, files: File[]): Promise<Book> {
    const form = new FormData();
    for (const file of files) form.append('files', file, file.name);
    const data = await request<{ book: Book }>(`/api/books/${encodeURIComponent(id)}/files`, {
      method: 'POST',
      body: form,
    });
    return data.book;
  },

  async uploadCover(id: string, file: File): Promise<Book> {
    const form = new FormData();
    form.append('cover', file, file.name);
    const data = await request<{ book: Book }>(`/api/books/${encodeURIComponent(id)}/cover`, {
      method: 'POST',
      body: form,
    });
    return data.book;
  },

  async deleteFile(bookId: string, fileId: string): Promise<Book> {
    const data = await request<{ book: Book }>(
      `/api/books/${encodeURIComponent(bookId)}/files/${encodeURIComponent(fileId)}`,
      { method: 'DELETE' },
    );
    return data.book;
  },

  async deleteBook(id: string): Promise<void> {
    await request<{ ok: boolean }>(`/api/books/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async deleteTag(tag: string): Promise<{ books: Book[]; tagLibrary: TagLibrary }> {
    return request<{ books: Book[]; tagLibrary: TagLibrary }>(`/api/tags/${encodeURIComponent(tag)}`, {
      method: 'DELETE',
    });
  },

  async createSubmission(input: {
    title: string;
    message: string;
    links: string[];
    files: File[];
  }): Promise<Submission> {
    const form = new FormData();
    form.append('title', input.title);
    form.append('message', input.message);
    form.append('links', JSON.stringify(input.links));
    for (const file of input.files) form.append('files', file, file.name);
    const data = await request<{ submission: Submission }>('/api/submissions', { method: 'POST', body: form });
    return data.submission;
  },

  async listSubmissions(): Promise<Submission[]> {
    const data = await request<{ submissions: Submission[] }>('/api/submissions');
    return data.submissions;
  },

  async updateSubmission(id: string, status: SubmissionStatus): Promise<Submission> {
    const data = await request<{ submission: Submission }>(
      `/api/submissions/${encodeURIComponent(id)}`,
      jsonInit('PATCH', { status }),
    );
    return data.submission;
  },

  async deleteSubmission(id: string): Promise<void> {
    await request<{ ok: boolean }>(`/api/submissions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};

export function fileUrl(fileId: string): string {
  return `/api/files/${encodeURIComponent(fileId)}`;
}

export function submissionFileUrl(submissionId: string, fileId: string): string {
  return `/api/submissions/${encodeURIComponent(submissionId)}/files/${encodeURIComponent(fileId)}`;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '操作失败，请稍后重试';
}
