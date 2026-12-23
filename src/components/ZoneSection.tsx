import { useState, type DragEvent } from 'react';
import { BookOpen, CircleCheck, CloudUpload, Plus, SearchX } from 'lucide-react';
import { STATUS_META, type Book, type BookStatus } from '../types';
import { BookCard } from './BookCard';
import { cx } from './ui';

interface ZoneSectionProps {
  status: BookStatus;
  books: Book[];
  totalCount: number;
  queryActive: boolean;
  canManage?: boolean;
  onOpenCreate: (status: BookStatus, files?: File[]) => void;
  onOpenBook: (bookId: string) => void;
  onMoveBook: (book: Book) => Promise<void>;
  onClearQuery: () => void;
}

function carriesFiles(event: DragEvent<HTMLElement>): boolean {
  return Array.from(event.dataTransfer.types || []).includes('Files');
}

export function ZoneSection({
  status,
  books,
  totalCount,
  queryActive,
  canManage = true,
  onOpenCreate,
  onOpenBook,
  onMoveBook,
  onClearQuery,
}: ZoneSectionProps) {
  const [dragActive, setDragActive] = useState(false);
  const meta = STATUS_META[status];
  const isEmpty = books.length === 0;
  const EmptyIcon = status === 'todo' ? BookOpen : CircleCheck;

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    if (!canManage) {
      event.dataTransfer.dropEffect = 'none';
      return;
    }
    event.dataTransfer.dropEffect = 'copy';
    if (!dragActive) setDragActive(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    const nextTarget = event.relatedTarget as Node | null;
    if (nextTarget && event.currentTarget.contains(nextTarget)) return;
    setDragActive(false);
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    setDragActive(false);
    if (!canManage) return;
    const dropped = Array.from(event.dataTransfer.files || []);
    if (dropped.length > 0) onOpenCreate(status, dropped);
  };

  const emptyContent = (
    <>
      <span className="empty-stack" aria-hidden="true">
        <span className="empty-sheet sheet-back" />
        <span className="empty-sheet sheet-mid" />
        <span className="empty-sheet sheet-front">
          <EmptyIcon size={28} strokeWidth={1.5} />
        </span>
      </span>
      <span className="zone-empty-title">{meta.emptyTitle}</span>
      <span className="zone-empty-hint">
        {canManage
          ? meta.emptyHint
          : status === 'todo'
            ? '还没开始的本子会放在这里。'
            : '做完的本子会收在这里。'}
      </span>
      {canManage && (
        <>
          <span className="zone-empty-cta">
            <Plus size={14} strokeWidth={2.3} aria-hidden="true" />
            上传第一本
          </span>
          <span className="zone-empty-formats">也可以把图片和文件直接拖进这一格</span>
        </>
      )}
    </>
  );

  return (
    <section
      className={cx('zone', dragActive && 'is-dragging')}
      data-status={status}
      aria-labelledby={`zone-${status}-title`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <header className="zone-head">
        <div className="zone-heading">
          <span className="zone-index" aria-hidden="true">
            {status === 'todo' ? '01' : '02'}
          </span>
          <div>
            <h2 id={`zone-${status}-title`} className="zone-title">
              {meta.label}
            </h2>
            <p className="zone-description">{meta.description}</p>
          </div>
        </div>

        <div className="zone-meta">
          <span className="zone-count" title={`${totalCount} 本`}>
            <strong>{books.length}</strong> 本
          </span>
          {canManage && (
            <button type="button" className="zone-upload-btn" onClick={() => onOpenCreate(status)}>
              <Plus size={15} strokeWidth={2.4} aria-hidden="true" />
              上传本子
            </button>
          )}
        </div>
      </header>

      <div className="zone-body">
        {isEmpty && queryActive ? (
          <div className="zone-no-results">
            <span className="no-results-icon">
              <SearchX size={25} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <h3>没有找到匹配的本子</h3>
            <p>{canManage ? '换个关键词试试，或者把新本子直接放进这一格。' : '换个关键词试试。'}</p>
            <div className="no-results-actions">
              <button type="button" className="ghost-btn" onClick={onClearQuery}>
                清除搜索
              </button>
              {canManage && (
                <button type="button" className="zone-soft-btn" onClick={() => onOpenCreate(status)}>
                  <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
                  上传新本子
                </button>
              )}
            </div>
          </div>
        ) : isEmpty ? (
          canManage ? (
            <button type="button" className="zone-empty" onClick={() => onOpenCreate(status)}>
              {emptyContent}
            </button>
          ) : (
            <div className="zone-empty zone-empty-readonly">{emptyContent}</div>
          )
        ) : (
          <div className="book-grid">
            {books.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                onOpen={onOpenBook}
                onMove={onMoveBook}
                canManage={canManage}
              />
            ))}
            {canManage && (
              <button
                type="button"
                className="add-book-tile"
                onClick={() => onOpenCreate(status)}
                aria-label={`上传一本新的${meta.label}`}
              >
                <span className="add-tile-plus">
                  <Plus size={22} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <span className="add-tile-title">上传新本子</span>
                <span className="add-tile-hint">拖进来也行</span>
              </button>
            )}
          </div>
        )}
      </div>

      {dragActive && (
        <div className="zone-drop-overlay" aria-hidden="true">
          <CloudUpload size={34} strokeWidth={1.5} />
          <strong>松手，放进「{meta.label}」</strong>
          <span>图片和文件会成为一本新本子</span>
        </div>
      )}
    </section>
  );
}
