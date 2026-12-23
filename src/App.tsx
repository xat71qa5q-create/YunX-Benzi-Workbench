import { useEffect, useMemo, useState } from 'react';
import { Inbox, LoaderCircle, LockKeyhole, LogOut, Plus, RotateCw, Search, Send, ShieldCheck, X } from 'lucide-react';
import { api } from './api';
import { errorMessageFrom, formatBytes, totalFileSize } from './format';
import { DEFAULT_TAGS } from './tags';
import type { Book, BookStatus, Submission, TagLibrary } from './types';
import { AdminInboxModal } from './components/AdminInboxModal';
import { BrandMark } from './components/BrandMark';
import { BookDetailModal } from './components/BookDetailModal';
import { CreateBookModal } from './components/CreateBookModal';
import { SubmissionModal } from './components/SubmissionModal';
import { ZoneSection } from './components/ZoneSection';
import { cx } from './components/ui';

type ModalState =
  | { kind: 'create'; initialStatus: BookStatus; initialFiles: File[]; key: string }
  | { kind: 'edit'; bookId: string }
  | null;

interface ToastState {
  id: number;
  message: string;
  tone: 'ok' | 'error';
}

function matchesQuery(book: Book, query: string): boolean {
  if (!query) return true;
  const needle = query.toLowerCase();
  return (
    book.title.toLowerCase().includes(needle) ||
    book.note.toLowerCase().includes(needle) ||
    book.files.some((file) => file.name.toLowerCase().includes(needle)) ||
    (book.tags ?? []).some((tag) => tag.toLowerCase().includes(needle))
  );
}

export default function App({ admin = false, onLogout }: { admin?: boolean; onLogout?: () => void }) {
  const [books, setBooks] = useState<Book[]>([]);
  const [tagLibrary, setTagLibrary] = useState<TagLibrary>({ custom: [], deleted: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState<ModalState>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [submissionOpen, setSubmissionOpen] = useState(false);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [inboxOpen, setInboxOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    api
      .listBooks()
      .then((data) => {
        if (cancelled) return;
        setBooks(data.books);
        setTagLibrary(data.tagLibrary ?? { custom: [], deleted: [] });
        setLoading(false);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(errorMessageFrom(error));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!admin) return;
    let cancelled = false;
    api
      .listSubmissions()
      .then((list) => {
        if (!cancelled) setSubmissions(list);
      })
      .catch(() => {
        /* An expired session is handled by AdminGate's auth event. */
      });
    return () => {
      cancelled = true;
    };
  }, [admin]);

  const showToast = (message: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ id: Date.now() + Math.random(), message, tone });
  };

  const sortedBooks = useMemo(
    () => [...books].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [books],
  );

  const visibleBooks = useMemo(() => sortedBooks.filter((book) => matchesQuery(book, query.trim())), [query, sortedBooks]);
  const availableTags = useMemo(() => {
    const deleted = new Set(tagLibrary.deleted);
    const seen = new Set<string>();
    const result: string[] = [];
    for (const tag of [...DEFAULT_TAGS, ...tagLibrary.custom, ...books.flatMap((book) => book.tags ?? [])]) {
      if (deleted.has(tag) || seen.has(tag)) continue;
      seen.add(tag);
      result.push(tag);
    }
    return result;
  }, [books, tagLibrary]);
  const todoBooks = visibleBooks.filter((book) => book.status === 'todo');
  const doneBooks = visibleBooks.filter((book) => book.status === 'done');
  const todoTotal = books.filter((book) => book.status === 'todo').length;
  const doneTotal = books.filter((book) => book.status === 'done').length;
  const totalFiles = books.reduce((sum, book) => sum + book.files.length, 0);
  const totalBytes = books.reduce((sum, book) => sum + totalFileSize(book.files), 0);
  const queryActive = query.trim().length > 0;

  const openCreate = (status: BookStatus, files?: File[]) => {
    if (!admin) return;
    setModal({
      kind: 'create',
      initialStatus: status,
      initialFiles: files ?? [],
      key: `create-${Date.now()}-${Math.random()}`,
    });
  };

  const openBook = (bookId: string) => setModal({ kind: 'edit', bookId });

  const handleCreated = (created: Book) => {
    setBooks((current) => [created, ...current.filter((book) => book.id !== created.id)]);
    setModal(null);
    showToast(created.status === 'done' ? '已上传到「已做本子」' : '已上传到「未做本子」');
  };

  const handleUpdated = (updated: Book) => {
    setBooks((current) => current.map((book) => (book.id === updated.id ? updated : book)));
    // A newly typed custom tag becomes permanent library state on the server.
    void api.listTagLibrary().then(setTagLibrary).catch(() => {});
  };

  const handleDeleteTag = async (tag: string) => {
    const result = await api.deleteTag(tag);
    setBooks(result.books);
    setTagLibrary(result.tagLibrary);
  };

  const handleDeleted = (bookId: string) => {
    setBooks((current) => current.filter((book) => book.id !== bookId));
    setModal(null);
  };

  const handleMoveBook = async (book: Book) => {
    const nextStatus: BookStatus = book.status === 'todo' ? 'done' : 'todo';
    try {
      const updated = await api.updateBook(book.id, { status: nextStatus });
      handleUpdated(updated);
      showToast(nextStatus === 'done' ? `《${book.title}》已移到「已做本子」` : `《${book.title}》已移回「未做本子」`);
    } catch (error) {
      showToast(errorMessageFrom(error), 'error');
    }
  };

  const openInbox = () => {
    setInboxOpen(true);
    void api
      .listSubmissions()
      .then(setSubmissions)
      .catch((error) => showToast(errorMessageFrom(error), 'error'));
  };

  const handleSubmissionSubmitted = (submission: Submission) => {
    setSubmissionOpen(false);
    if (admin) setSubmissions((current) => [submission, ...current.filter((item) => item.id !== submission.id)]);
    showToast('已投进投稿箱，谢谢你的分享！');
  };

  const editingBook = modal?.kind === 'edit' ? books.find((book) => book.id === modal.bookId) ?? null : null;
  const newSubmissionCount = submissions.filter((submission) => submission.status === 'new').length;

  return (
    <div className={cx('app', admin && 'app-admin')}>
      {admin && (
        <div className="admin-bar">
          <div className="admin-bar-inner">
            <span className="admin-bar-title">
              <ShieldCheck size={15} strokeWidth={1.9} aria-hidden="true" />
              管理员后台
            </span>
            <div className="admin-bar-actions">
              <button type="button" className="admin-inbox-btn" onClick={openInbox}>
                <Inbox size={14} strokeWidth={1.9} aria-hidden="true" />
                投稿箱
                <span className={cx('admin-inbox-count', newSubmissionCount > 0 && 'has-new')}>
                  {newSubmissionCount > 0 ? newSubmissionCount : submissions.length}
                </span>
              </button>
              <a className="admin-bar-link" href="/">
                查看前台
              </a>
              {onLogout && (
                <button type="button" className="admin-logout-btn" onClick={onLogout}>
                  <LogOut size={14} strokeWidth={1.9} aria-hidden="true" />
                  退出登录
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      <header className="site-header">
        <div className="header-inner">
          <div className="brand">
            <BrandMark size={40} />
            <div className="brand-copy">
              <div className="brand-name">本子柜</div>
              <div className="brand-en">BENZI SHELF</div>
            </div>
          </div>

          <label className="site-search">
            <Search size={16} strokeWidth={1.9} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索本子、备注、Tag 或文件名…"
              aria-label="搜索本子"
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清除搜索">
                <X size={14} />
              </button>
            )}
          </label>

          <div className="header-actions">
            {admin ? (
              <button type="button" className="new-book-btn" onClick={() => openCreate('todo')}>
                <Plus size={17} strokeWidth={2.4} aria-hidden="true" />
                新建本子
              </button>
            ) : (
              <>
                <button type="button" className="submit-entry-btn" onClick={() => setSubmissionOpen(true)}>
                  <Send size={15} strokeWidth={1.9} aria-hidden="true" />
                  投稿箱
                </button>
                <a className="admin-entry-link" href="/admin">
                  <LockKeyhole size={14} strokeWidth={1.9} aria-hidden="true" />
                  管理员入口
                </a>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="hero" aria-label="本子柜概览">
          <div className="hero-copy">
            <div className="hero-kicker">
              <span className="hero-kicker-line" aria-hidden="true" />
              {admin ? '管理员后台 · 上传与管理' : '你的图片与文件收纳柜'}
            </div>
            <h1 className="hero-title">
              把每一本，<em>放在该在的位置。</em>
            </h1>
            <p className="hero-sub">
              {admin
                ? '上传封面图片、原稿和附件。还没开始的放「未做本子」，做完的挪到「已做本子」，每一本都清清楚楚。'
                : '封面、原稿和附件都收在这里。还没开始的放「未做本子」，做完的挪到「已做本子」，每一本都清清楚楚。'}
            </p>
          </div>

          <div className="hero-stats" aria-label="统计">
            <div className="hero-stat">
              <span>全部本子</span>
              <strong>{books.length}</strong>
            </div>
            <div className="hero-stat hero-stat-todo">
              <span>未做本子</span>
              <strong>{todoTotal}</strong>
            </div>
            <div className="hero-stat hero-stat-done">
              <span>已做本子</span>
              <strong>{doneTotal}</strong>
            </div>
            <div className="hero-stat">
              <span>图片与文件</span>
              <strong>{totalFiles}</strong>
            </div>
          </div>
        </section>

        {loading ? (
          <div className="shelf-state" role="status">
            <LoaderCircle size={26} className="spin" aria-hidden="true" />
            <span>正在整理书架…</span>
          </div>
        ) : loadError ? (
          <div className="shelf-state shelf-error" role="alert">
            <span className="shelf-error-icon">
              <RotateCw size={22} strokeWidth={1.7} aria-hidden="true" />
            </span>
            <strong>书架还没打开</strong>
            <p>{loadError}</p>
            <button type="button" className="ghost-btn" onClick={() => setReloadToken((token) => token + 1)}>
              再试一次
            </button>
          </div>
        ) : (
          <div className="zones">
            <ZoneSection
              status="todo"
              books={todoBooks}
              totalCount={todoTotal}
              queryActive={queryActive}
              canManage={admin}
              onOpenCreate={openCreate}
              onOpenBook={openBook}
              onMoveBook={handleMoveBook}
              onClearQuery={() => setQuery('')}
            />
            <ZoneSection
              status="done"
              books={doneBooks}
              totalCount={doneTotal}
              queryActive={queryActive}
              canManage={admin}
              onOpenCreate={openCreate}
              onOpenBook={openBook}
              onMoveBook={handleMoveBook}
              onClearQuery={() => setQuery('')}
            />
          </div>
        )}
      </main>

      <footer className="site-footer">
        <span>本子柜 · 把每一本放好</span>
        <span>
          {admin ? '管理员模式 · 上传、编辑和删除仅限管理员' : '访客浏览模式 · 仅管理员可上传和编辑'}
          {totalBytes > 0 ? ` · 共 ${formatBytes(totalBytes)}` : ''}
        </span>
      </footer>

      {admin && modal?.kind === 'create' && (
        <CreateBookModal
          key={modal.key}
          initialStatus={modal.initialStatus}
          initialFiles={modal.initialFiles}
          onClose={() => setModal(null)}
          onCreated={handleCreated}
        />
      )}

      {modal?.kind === 'edit' && editingBook && (
        <BookDetailModal
          key={editingBook.id}
          book={editingBook}
          availableTags={availableTags}
          canEdit={admin}
          onDeleteTag={handleDeleteTag}
          onClose={() => setModal(null)}
          onUpdated={handleUpdated}
          onDeleted={handleDeleted}
          onToast={showToast}
        />
      )}

      {!admin && submissionOpen && (
        <SubmissionModal onClose={() => setSubmissionOpen(false)} onSubmitted={handleSubmissionSubmitted} />
      )}

      {admin && inboxOpen && (
        <AdminInboxModal
          submissions={submissions}
          onSubmissionsChange={setSubmissions}
          onClose={() => setInboxOpen(false)}
          onToast={showToast}
        />
      )}

      {toast && (
        <div className={cx('toast', toast.tone === 'error' && 'toast-error')} role="status" key={toast.id}>
          {toast.message}
        </div>
      )}
    </div>
  );
}
