import { useRef, useState } from 'react';
import {
  CloudUpload,
  Download,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  Star,
  Trash,
  X,
} from 'lucide-react';
import { api, fileUrl } from '../api';
import {
  errorMessageFrom,
  extensionLabel,
  formatBytes,
  formatFullDate,
  getCoverFile,
  isImageFileName,
  totalFileSize,
} from '../format';
import { tagTone } from '../tags';
import { STATUS_META, type Book, type BookStatus, type StoredFile } from '../types';
import { useModalBehavior } from '../useModalBehavior';
import { CoverPlaceholder } from './CoverPlaceholder';
import { FileGlyph } from './FileGlyph';
import { TagPicker } from './TagPicker';
import { cx } from './ui';

interface BookDetailModalProps {
  book: Book;
  availableTags: string[];
  canEdit?: boolean;
  onDeleteTag: (tag: string) => Promise<void>;
  onClose: () => void;
  onUpdated: (book: Book) => void;
  onDeleted: (bookId: string) => void;
  onToast: (message: string, tone?: 'ok' | 'error') => void;
}

export function BookDetailModal({
  book,
  availableTags,
  canEdit = true,
  onDeleteTag,
  onClose,
  onUpdated,
  onDeleted,
  onToast,
}: BookDetailModalProps) {
  const [title, setTitle] = useState(book.title);
  const [note, setNote] = useState(book.note);
  const [status, setStatus] = useState<BookStatus>(book.status);
  const [tags, setTags] = useState<string[]>(book.tags ?? []);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletingTag, setDeletingTag] = useState<string | null>(null);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const addInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const busy = saving || uploading || coverUploading || deleting || deletingTag !== null || busyFileId !== null;
  const dirty =
    title.trim() !== book.title ||
    note.trim() !== book.note ||
    status !== book.status ||
    JSON.stringify(tags) !== JSON.stringify(book.tags ?? []);
  const cover = getCoverFile(book);
  const imageFiles = book.files.filter((file) => file.kind === 'image');
  const otherFiles = book.files.filter((file) => file.kind !== 'image');

  const requestClose = () => {
    if (saving || uploading || coverUploading || deleting || deletingTag !== null) return;
    if (dirty && !window.confirm('还有未保存的修改，确定关闭吗？')) return;
    onClose();
  };
  useModalBehavior(requestClose);

  const handleSave = async () => {
    if (saving) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError('本子名称不能为空');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const updated = await api.updateBook(book.id, { title: trimmed, note: note.trim(), status, tags });
      onUpdated(updated);
      setTitle(updated.title);
      setNote(updated.note);
      setStatus(updated.status);
      setTags(updated.tags ?? []);
      onToast('修改已保存');
    } catch (saveError) {
      const message = errorMessageFrom(saveError);
      setError(message);
      onToast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTag = async (tag: string) => {
    if (busy) return;
    if (!window.confirm(`确定删除 Tag「${tag}」吗？\n它会从标签库和所有本子中移除。`)) return;
    setDeletingTag(tag);
    setError('');
    try {
      await onDeleteTag(tag);
      setTags((current) => current.filter((item) => item !== tag));
      onToast(`已删除 Tag「${tag}」`);
    } catch (deleteTagError) {
      const message = errorMessageFrom(deleteTagError);
      setError(message);
      onToast(message, 'error');
    } finally {
      setDeletingTag(null);
    }
  };

  const handleAddFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0 || uploading) return;
    setUploading(true);
    setError('');
    try {
      const updated = await api.addFiles(book.id, files);
      onUpdated(updated);
      onToast(`已添加 ${files.length} 个文件`);
    } catch (uploadError) {
      const message = errorMessageFrom(uploadError);
      setError(message);
      onToast(message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadCover = async (fileList: FileList | File[]) => {
    if (busy) return;
    const [file] = Array.from(fileList);
    if (!file) return;
    if (!isImageFileName(file.name)) {
      const message = '封面只支持 JPG、PNG、WebP、GIF、AVIF、BMP 图片';
      setError(message);
      onToast(message, 'error');
      if (coverInputRef.current) coverInputRef.current.value = '';
      return;
    }
    setCoverUploading(true);
    setError('');
    try {
      const updated = await api.uploadCover(book.id, file);
      onUpdated(updated);
      onToast(book.coverId ? '封面已更新' : '封面已上传');
    } catch (coverError) {
      const message = errorMessageFrom(coverError);
      setError(message);
      onToast(message, 'error');
    } finally {
      setCoverUploading(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleRemoveFile = async (file: StoredFile) => {
    if (busy) return;
    if (!window.confirm(`确定移除「${file.name}」吗？`)) return;
    setBusyFileId(file.id);
    setError('');
    try {
      const updated = await api.deleteFile(book.id, file.id);
      onUpdated(updated);
      onToast('已移除文件');
    } catch (removeError) {
      const message = errorMessageFrom(removeError);
      setError(message);
      onToast(message, 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleSetCover = async (fileId: string) => {
    if (busy || book.coverId === fileId) return;
    setBusyFileId(fileId);
    setError('');
    try {
      const updated = await api.updateBook(book.id, { coverId: fileId });
      onUpdated(updated);
      onToast('已设为封面');
    } catch (coverError) {
      const message = errorMessageFrom(coverError);
      setError(message);
      onToast(message, 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDeleteBook = async () => {
    if (busy) return;
    const assetText = book.cover ? `封面和 ${book.files.length} 个图片 / 文件` : `${book.files.length} 个图片 / 文件`;
    const confirmed = window.confirm(
      `确定删除《${book.title}》吗？\n本子里的${assetText}也会一起删除，无法恢复。`,
    );
    if (!confirmed) return;
    setDeleting(true);
    setError('');
    try {
      await api.deleteBook(book.id);
      onDeleted(book.id);
      onToast('已删除这本本子');
    } catch (deleteError) {
      const message = errorMessageFrom(deleteError);
      setError(message);
      onToast(message, 'error');
      setDeleting(false);
    }
  };

  return (
    <div
      className="modal-backdrop detail-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <section
        className="modal detail-modal"
        data-status={status}
        role="dialog"
        aria-modal="true"
        aria-label={`《${book.title}》详情`}
      >
        <div className="detail-visual">
          <div className="detail-cover">
            {cover ? (
              <img src={fileUrl(cover.id)} alt={`${book.title} 封面`} />
            ) : (
              <CoverPlaceholder title={title.trim() || book.title} className="detail-cover-placeholder" />
            )}
          </div>
          {canEdit && (
            <>
              <input
                ref={coverInputRef}
                type="file"
                hidden
                accept=".jpg,.jpeg,.png,.webp,.gif,.avif,.bmp,image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp"
                onChange={(event) => {
                  if (event.target.files) void handleUploadCover(event.target.files);
                }}
              />

              <button
                type="button"
                className="cover-upload-btn"
                onClick={() => coverInputRef.current?.click()}
                disabled={busy}
                title={cover ? '从电脑选择一张图片，替换当前封面' : '从电脑选择一张图片作为封面'}
              >
                {coverUploading ? (
                  <LoaderCircle size={15} className="spin" aria-hidden="true" />
                ) : (
                  <ImagePlus size={15} strokeWidth={1.9} aria-hidden="true" />
                )}
                {coverUploading ? '封面上传中…' : cover ? '更换封面图片' : '上传封面图片'}
              </button>
            </>
          )}

          <div className="detail-visual-meta">
            <span className={`detail-status-chip detail-status-${status}`}>
              <span className="detail-status-dot" aria-hidden="true" />
              {STATUS_META[status].label}
            </span>
            <span className="detail-file-summary">
              {book.files.length} 个文件 · {formatBytes(totalFileSize(book.files))}
            </span>
          </div>

          <div className="detail-created">收录于 {formatFullDate(book.createdAt)}</div>
        </div>

        <div className="detail-main">
          <header className="detail-head">
            <div>
              <div className="modal-eyebrow">BOOK CARD · {STATUS_META[status].english}</div>
              <div className="detail-head-title">本子详情</div>
            </div>
            <button type="button" className="modal-x" onClick={requestClose} aria-label="关闭" disabled={saving || uploading || coverUploading || deleting}>
              <X size={20} />
            </button>
          </header>

          <div className="detail-scroll">
            {canEdit ? (
              <>
            <label className="field">
              <span className="field-label">
                本子名称 <i className="required-mark">*</i>
              </span>
              <input
                className="title-input detail-title-input"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="给这本本子起个名字…"
                maxLength={120}
                disabled={deleting}
              />
            </label>

            <label className="field">
              <span className="field-label">
                备注 <span className="field-optional">可选</span>
              </span>
              <textarea
                className="note-input detail-note-input"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="写点备注，比如进度、来源或下一步…"
                rows={3}
                maxLength={2000}
                disabled={deleting}
              />
            </label>

            <TagPicker
              value={tags}
              options={availableTags}
              onChange={setTags}
              onDeleteTag={(tag) => void handleDeleteTag(tag)}
              disabled={deleting || deletingTag !== null}
            />

            <div className="field">
              <span className="field-label">所在分区</span>
              <div className="detail-status-toggle" role="radiogroup" aria-label="所在分区">
                <button
                  type="button"
                  role="radio"
                  aria-checked={status === 'todo'}
                  className={cx('status-choice status-choice-todo', status === 'todo' && 'is-active')}
                  onClick={() => setStatus('todo')}
                  disabled={deleting}
                >
                  <span className="status-choice-dot" aria-hidden="true" />
                  未做本子
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={status === 'done'}
                  className={cx('status-choice status-choice-done', status === 'done' && 'is-active')}
                  onClick={() => setStatus('done')}
                  disabled={deleting}
                >
                  <span className="status-choice-dot" aria-hidden="true" />
                  已做本子
                </button>
              </div>
            </div>
              </>
            ) : (
              <div className="detail-readonly-info">
                <h2 className="detail-read-title">{book.title}</h2>
                {book.note ? (
                  <p className="detail-read-note">{book.note}</p>
                ) : (
                  <p className="detail-read-note detail-read-note-empty">暂无备注</p>
                )}
                {tags.length > 0 && (
                  <div className="detail-readonly-tags" aria-label="Tag">
                    {tags.map((tag) => {
                      const tone = tagTone(tag);
                      return (
                        <span
                          key={tag}
                          className="detail-readonly-tag"
                          style={{ backgroundColor: tone.bg, color: tone.fg }}
                        >
                          {tag}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <section className="detail-files" aria-label="图片与文件">
              <div className="detail-files-head">
                <div className="detail-files-title">
                  <h3>图片与文件</h3>
                  <span className="files-count">{book.files.length}</span>
                </div>
                {canEdit && (
                  <div className="detail-files-actions">
                    <button
                      type="button"
                      className="add-files-btn"
                      onClick={() => addInputRef.current?.click()}
                      disabled={busy}
                    >
                      {uploading ? (
                        <LoaderCircle size={15} className="spin" aria-hidden="true" />
                      ) : (
                        <ImagePlus size={15} strokeWidth={1.9} aria-hidden="true" />
                      )}
                      {uploading ? '上传中…' : '添加图片 / 文件'}
                    </button>
                  </div>
                )}
              </div>
              {canEdit && (
                <input
                  ref={addInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={(event) => {
                    if (event.target.files) void handleAddFiles(event.target.files);
                    event.target.value = '';
                  }}
                />
              )}

              {error && (
                <div className="detail-error" role="alert">
                  {error}
                </div>
              )}

              {book.files.length === 0 ? (
                <div className="detail-files-empty">
                  <span className="detail-files-empty-icon">
                    <CloudUpload size={25} strokeWidth={1.5} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>这里还没有附件</strong>
                    <span>
                      {canEdit
                        ? '点右上角「添加图片 / 文件」，把内页、原稿和素材收进来。封面会单独显示在左侧。'
                        : '这本本子暂时没有其他图片或文件。'}
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  {imageFiles.length > 0 && (
                    <div className="detail-image-grid">
                      {imageFiles.map((file) => {
                        const isCover = file.id === book.coverId;
                        const fileBusy = busyFileId === file.id;
                        return (
                          <div className={cx('detail-image-tile', isCover && 'is-cover')} key={file.id}>
                            <a
                              className="detail-image-open"
                              href={fileUrl(file.id)}
                              target="_blank"
                              rel="noreferrer"
                              title="在新标签页查看原图"
                            >
                              <img src={fileUrl(file.id)} alt={file.name} loading="lazy" />
                            </a>
                            {isCover && <span className="detail-cover-ribbon">封面</span>}
                            {canEdit && <div className="detail-tile-actions">
                              <button
                                type="button"
                                className={cx('tile-action-btn', isCover && 'is-active')}
                                onClick={() => void handleSetCover(file.id)}
                                disabled={busy}
                                title={isCover ? '当前封面' : '设为封面'}
                                aria-label={isCover ? '当前封面' : `将 ${file.name} 设为封面`}
                                aria-pressed={isCover}
                              >
                                {fileBusy ? (
                                  <LoaderCircle size={13} className="spin" />
                                ) : (
                                  <Star size={13} fill={isCover ? 'currentColor' : 'none'} strokeWidth={1.8} />
                                )}
                              </button>
                              <button
                                type="button"
                                className="tile-action-btn tile-action-remove"
                                onClick={() => void handleRemoveFile(file)}
                                disabled={busy}
                                title="移除图片"
                                aria-label={`移除 ${file.name}`}
                              >
                                <X size={14} strokeWidth={2} />
                              </button>
                            </div>}
                            <div className="detail-image-caption" title={file.name}>
                              {file.name}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {otherFiles.length > 0 && (
                    <div className="detail-file-list">
                      {otherFiles.map((file) => {
                        const fileBusy = busyFileId === file.id;
                        return (
                          <div className="detail-file-row" key={file.id}>
                            <span className="detail-file-icon">
                              <FileGlyph ext={file.ext} size={21} />
                            </span>
                            <div className="detail-file-main">
                              <div className="detail-file-name" title={file.name}>
                                {file.name}
                              </div>
                              <div className="detail-file-sub">
                                <span className="ext-badge">{extensionLabel(file.ext)}</span>
                                {formatBytes(file.size)}
                              </div>
                            </div>
                            <a
                              className="detail-file-action"
                              href={fileUrl(file.id)}
                              download={file.name}
                              title="下载原文件"
                              aria-label={`下载 ${file.name}`}
                            >
                              <Download size={16} strokeWidth={1.8} />
                            </a>
                            {canEdit && (
                              <button
                                type="button"
                                className="detail-file-action detail-file-remove"
                                onClick={() => void handleRemoveFile(file)}
                                disabled={busy}
                                title="移除文件"
                                aria-label={`移除 ${file.name}`}
                              >
                                {fileBusy ? (
                                  <LoaderCircle size={15} className="spin" />
                                ) : (
                                  <Trash size={15} strokeWidth={1.8} />
                                )}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </section>
          </div>

          <footer className="detail-foot">
            <div className="detail-foot-left">
              {canEdit ? (
                <>
                  <button type="button" className="delete-book-btn" onClick={() => void handleDeleteBook()} disabled={busy}>
                    {deleting ? (
                      <LoaderCircle size={14} className="spin" aria-hidden="true" />
                    ) : (
                      <Trash size={14} strokeWidth={1.8} aria-hidden="true" />
                    )}
                    {deleting ? '删除中…' : '删除本子'}
                  </button>
                  {dirty && !saving && <span className="detail-dirty-note">有未保存的修改</span>}
                </>
              ) : (
                <span className="detail-readonly-note">
                  <LockKeyhole size={13} strokeWidth={1.9} aria-hidden="true" />
                  只读浏览 · 仅管理员可上传和编辑
                </span>
              )}
            </div>
            <div className="detail-foot-actions">
              <button type="button" className="ghost-btn" onClick={requestClose} disabled={saving || uploading || coverUploading || deleting}>
                关闭
              </button>
              {canEdit && (
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => void handleSave()}
                  disabled={!dirty || busy}
                >
                  {saving ? (
                    <>
                      <LoaderCircle size={15} className="spin" aria-hidden="true" />
                      保存中…
                    </>
                  ) : (
                    '保存修改'
                  )}
                </button>
              )}
            </div>
          </footer>
        </div>
      </section>
    </div>
  );
}
