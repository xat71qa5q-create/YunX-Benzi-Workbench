import { useState } from 'react';
import { Check, LoaderCircle, Paperclip, RotateCcw } from 'lucide-react';
import { fileUrl } from '../api';
import { formatShortDate, getCoverFile } from '../format';
import { tagTone } from '../tags';
import type { Book } from '../types';
import { CoverPlaceholder } from './CoverPlaceholder';
import { cx } from './ui';

interface BookCardProps {
  book: Book;
  onOpen: (bookId: string) => void;
  onMove?: (book: Book) => Promise<void>;
  canManage?: boolean;
}

export function BookCard({ book, onOpen, onMove, canManage = true }: BookCardProps) {
  const [moving, setMoving] = useState(false);
  const cover = getCoverFile(book);
  const tags = book.tags ?? [];
  const isDone = book.status === 'done';

  const handleMove = async () => {
    if (!canManage || !onMove) return;
    if (moving) return;
    setMoving(true);
    try {
      await onMove(book);
    } finally {
      setMoving(false);
    }
  };

  return (
    <article className={cx('book-card', `book-card-${book.status}`)}>
      <button
        type="button"
        className="book-cover-btn"
        onClick={() => onOpen(book.id)}
        aria-label={`查看《${book.title}》的详情`}
      >
        <span className="book-cover">
          {cover ? (
            <img src={fileUrl(cover.id)} alt={`${book.title} 封面`} loading="lazy" />
          ) : (
            <CoverPlaceholder title={book.title} />
          )}
          {book.files.length > 0 && (
            <span className="book-file-badge" title={`${book.files.length} 个图片或文件`}>
              <Paperclip size={11} strokeWidth={2} />
              {book.files.length}
            </span>
          )}
        </span>
      </button>

      <div className="book-info">
        <button type="button" className="book-title-btn" onClick={() => onOpen(book.id)} title={book.title}>
          {book.title}
        </button>

        {tags.length > 0 && (
          <div className="book-tags" aria-label="Tag">
            {tags.slice(0, 4).map((tag) => {
              const tone = tagTone(tag);
              return (
                <span key={tag} className="book-tag" style={{ backgroundColor: tone.bg, color: tone.fg }}>
                  {tag}
                </span>
              );
            })}
            {tags.length > 4 && <span className="book-tag-more">+{tags.length - 4}</span>}
          </div>
        )}

        {book.note && <p className="book-note">{book.note}</p>}

        <div className="book-foot">
          <span className="book-date">{formatShortDate(book.createdAt)}</span>
          {canManage && onMove && (
            <button
              type="button"
              className="move-btn"
              onClick={handleMove}
              disabled={moving}
              title={isDone ? '移回「未做本子」' : '标记为已做完，移到「已做本子」'}
            >
              {moving ? (
                <LoaderCircle size={13} className="spin" aria-hidden="true" />
              ) : isDone ? (
                <RotateCcw size={13} strokeWidth={2.1} aria-hidden="true" />
              ) : (
                <Check size={14} strokeWidth={2.4} aria-hidden="true" />
              )}
              {isDone ? '移回未做' : '做完了'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
