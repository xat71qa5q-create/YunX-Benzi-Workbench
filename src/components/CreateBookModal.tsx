import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { BookOpen, CircleCheck, CloudUpload, LoaderCircle, Upload, X } from 'lucide-react';
import { api } from '../api';
import { baseName, errorMessageFrom, formatBytes, isImageFileName } from '../format';
import { STATUS_META, type Book, type BookStatus } from '../types';
import { FileGlyph } from './FileGlyph';
import { cx } from './ui';
import { useModalBehavior } from '../useModalBehavior';

interface DraftFile {
  id: string;
  file: File;
  kind: 'image' | 'file';
  previewUrl?: string;
}

let draftSequence = 0;

function nextDraftId(): string {
  draftSequence += 1;
  return `draft-${Date.now()}-${draftSequence}`;
}

function makeDraft(file: File): DraftFile {
  const kind = isImageFileName(file.name) ? 'image' : 'file';
  return {
    id: nextDraftId(),
    file,
    kind,
    previewUrl: kind === 'image' ? URL.createObjectURL(file) : undefined,
  };
}

interface CreateBookModalProps {
  initialStatus: BookStatus;
  initialFiles?: File[];
  onClose: () => void;
  onCreated: (book: Book) => void;
}

export function CreateBookModal({ initialStatus, initialFiles, onClose, onCreated }: CreateBookModalProps) {
  const firstInitialFile = initialFiles?.[0];
  const initialDraftsRef = useRef<DraftFile[] | null>(null);
  if (initialDraftsRef.current === null) initialDraftsRef.current = (initialFiles ?? []).map(makeDraft);
  const initialDrafts = initialDraftsRef.current ?? [];
  const [drafts, setDrafts] = useState<DraftFile[]>(initialDrafts);
  const [title, setTitle] = useState(() => (firstInitialFile ? baseName(firstInitialFile.name) : ''));
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<BookStatus>(initialStatus);
  const [coverId, setCoverId] = useState<string | null>(
    () => drafts.find((draft) => draft.kind === 'image')?.id ?? null,
  );
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const inputRef = useRef<HTMLInputElement>(null);
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;

  const requestClose = () => {
    if (submitting) return;
    onClose();
  };
  useModalBehavior(requestClose);

  useEffect(
    () => () => {
      for (const draft of draftsRef.current) {
        if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
      }
    },
    [],
  );

  const addFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;
    const added = incoming.map(makeDraft);
    const next = [...drafts, ...added];
    setDrafts(next);
    if (!title.trim()) setTitle(baseName(incoming[0].name));
    if (!coverId || !next.some((draft) => draft.id === coverId && draft.kind === 'image')) {
      const firstImage = next.find((draft) => draft.kind === 'image');
      if (firstImage) setCoverId(firstImage.id);
    }
    setError('');
  };

  const removeDraft = (id: string) => {
    const target = drafts.find((draft) => draft.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    const next = drafts.filter((draft) => draft.id !== id);
    setDrafts(next);
    if (coverId === id) {
      setCoverId(next.find((draft) => draft.kind === 'image')?.id ?? null);
    }
  };

  const clearDrafts = () => {
    for (const draft of drafts) {
      if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
    }
    setDrafts([]);
    setCoverId(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    if (event.dataTransfer.files.length > 0) addFiles(event.dataTransfer.files);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('先给本子起个名字吧');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const coverIndex = coverId ? drafts.findIndex((draft) => draft.id === coverId) : -1;
      const created = await api.createBook({
        title: trimmedTitle,
        note: note.trim(),
        status,
        files: drafts.map((draft) => draft.file),
        coverIndex: coverIndex >= 0 ? coverIndex : null,
      });
      onCreated(created);
    } catch (submitError) {
      setError(errorMessageFrom(submitError));
      setSubmitting(false);
    }
  };

  const imageDrafts = drafts.filter((draft) => draft.kind === 'image');
  const otherDrafts = drafts.filter((draft) => draft.kind !== 'image');
  const totalSize = drafts.reduce((sum, draft) => sum + draft.file.size, 0);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <section className="modal create-modal" role="dialog" aria-modal="true" aria-labelledby="create-modal-title">
        <header className="modal-head">
          <div>
            <div className="modal-eyebrow">UPLOAD A NEW BOOK</div>
            <h2 id="create-modal-title" className="modal-title">
              上传一本新本子
            </h2>
          </div>
          <button type="button" className="modal-x" onClick={requestClose} aria-label="关闭" disabled={submitting}>
            <X size={20} />
          </button>
        </header>

        <form className="create-form" onSubmit={handleSubmit}>
          <div className="create-body">
            <div className="create-left">
              <label className="field">
                <span className="field-label">
                  本子名称 <i className="required-mark">*</i>
                </span>
                <input
                  className="title-input"
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="给这本本子起个名字…"
                  maxLength={120}
                  autoFocus
                  disabled={submitting}
                />
              </label>

              <label className="field">
                <span className="field-label">
                  备注 <span className="field-optional">可选</span>
                </span>
                <textarea
                  className="note-input"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="想记下的话：进度、来源、下一步要做的事…"
                  rows={3}
                  maxLength={2000}
                  disabled={submitting}
                />
              </label>

              <div className="field">
                <span className="field-label">放到哪个分区？</span>
                <div className="target-row" role="radiogroup" aria-label="放到哪个分区">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={status === 'todo'}
                    className={cx('target-option target-todo', status === 'todo' && 'is-active')}
                    onClick={() => setStatus('todo')}
                    disabled={submitting}
                  >
                    <span className="target-icon">
                      <BookOpen size={21} strokeWidth={1.6} aria-hidden="true" />
                    </span>
                    <span className="target-copy">
                      <strong>{STATUS_META.todo.label}</strong>
                      <small>还没开始 / 正在排队</small>
                    </span>
                    <span className="target-radio" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={status === 'done'}
                    className={cx('target-option target-done', status === 'done' && 'is-active')}
                    onClick={() => setStatus('done')}
                    disabled={submitting}
                  >
                    <span className="target-icon">
                      <CircleCheck size={21} strokeWidth={1.6} aria-hidden="true" />
                    </span>
                    <span className="target-copy">
                      <strong>{STATUS_META.done.label}</strong>
                      <small>已经做完，归档收好</small>
                    </span>
                    <span className="target-radio" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            <div className="create-right">
              <div className="field-label">
                封面图片与文件 <span className="field-optional">可多选</span>
              </div>

              <button
                type="button"
                className={cx('file-dropzone', dragActive && 'is-drag', drafts.length > 0 && 'has-files')}
                onClick={() => inputRef.current?.click()}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  event.dataTransfer.dropEffect = 'copy';
                  if (!dragActive) setDragActive(true);
                }}
                onDragLeave={(event) => {
                  event.stopPropagation();
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false);
                }}
                onDrop={handleDrop}
                disabled={submitting}
              >
                <span className="dropzone-icon">
                  <CloudUpload size={26} strokeWidth={1.6} aria-hidden="true" />
                </span>
                <span className="dropzone-title">
                  {dragActive
                    ? '松手，就放这里'
                    : drafts.length > 0
                      ? '继续添加图片或文件'
                      : '把图片和文件拖到这里'}
                </span>
                <span className="dropzone-sub">或点击选择 · 支持一次选多个</span>
                <span className="dropzone-hint">图片会成为封面候选 · 单个文件最大 50MB（Supabase Free）</span>
              </button>
              <input
                ref={inputRef}
                type="file"
                multiple
                hidden
                onChange={(event) => {
                  if (event.target.files) addFiles(event.target.files);
                  event.target.value = '';
                }}
              />

              {drafts.length > 0 && (
                <div className="draft-panel">
                  <div className="draft-head">
                    <span>
                      已选 <b>{drafts.length}</b> 项
                      <span className="draft-total-size">{formatBytes(totalSize)}</span>
                    </span>
                    <button type="button" className="text-btn" onClick={clearDrafts} disabled={submitting}>
                      清空
                    </button>
                  </div>

                  {imageDrafts.length > 0 && (
                    <div className="draft-block">
                      <div className="draft-block-title">
                        图片 <span>点选图片设为封面</span>
                      </div>
                      <div className="draft-image-grid">
                        {imageDrafts.map((draft) => {
                          const isCover = coverId === draft.id;
                          return (
                            <div className="draft-image-card" key={draft.id}>
                              <div className={cx('draft-image-wrap', isCover && 'is-cover')}>
                                <button
                                  type="button"
                                  className="draft-thumb-btn"
                                  onClick={() => setCoverId(draft.id)}
                                  title={isCover ? '当前封面' : '设为封面'}
                                  aria-label={`${isCover ? '当前封面' : '设为封面'}：${draft.file.name}`}
                                  aria-pressed={isCover}
                                  disabled={submitting}
                                >
                                  <img src={draft.previewUrl} alt="" />
                                  {isCover && <span className="draft-cover-flag">封面</span>}
                                </button>
                                <button
                                  type="button"
                                  className="draft-remove"
                                  onClick={() => removeDraft(draft.id)}
                                  aria-label={`移除 ${draft.file.name}`}
                                  disabled={submitting}
                                >
                                  <X size={12} strokeWidth={2.4} />
                                </button>
                              </div>
                              <div className="draft-name" title={draft.file.name}>
                                {draft.file.name}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {otherDrafts.length > 0 && (
                    <div className="draft-block">
                      <div className="draft-block-title">
                        文件 <span>{otherDrafts.length} 个</span>
                      </div>
                      <div className="draft-file-list">
                        {otherDrafts.map((draft) => {
                          const ext = draft.file.name.includes('.')
                            ? `.${draft.file.name.split('.').pop()?.toLowerCase() ?? ''}`
                            : '';
                          return (
                            <div className="draft-file-row" key={draft.id}>
                              <span className="draft-file-icon">
                                <FileGlyph ext={ext} size={18} />
                              </span>
                              <span className="draft-file-name" title={draft.file.name}>
                                {draft.file.name}
                              </span>
                              <span className="draft-file-size">{formatBytes(draft.file.size)}</span>
                              <button
                                type="button"
                                className="draft-remove draft-remove-inline"
                                onClick={() => removeDraft(draft.id)}
                                aria-label={`移除 ${draft.file.name}`}
                                disabled={submitting}
                              >
                                <X size={13} strokeWidth={2.2} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <footer className="modal-foot create-foot">
            <span className="modal-foot-note">
              {drafts.length > 0 ? '点击上传后，图片和文件会保存到这台电脑。' : '也可以先建立一个空本子，之后再添加文件。'}
            </span>
            <div className="modal-foot-actions">
              <button type="button" className="ghost-btn" onClick={requestClose} disabled={submitting}>
                取消
              </button>
              <button type="submit" className="primary-btn" disabled={submitting}>
                {submitting ? (
                  <>
                    <LoaderCircle size={15} className="spin" aria-hidden="true" />
                    正在上传…
                  </>
                ) : (
                  <>
                    <Upload size={15} strokeWidth={2.2} aria-hidden="true" />
                    上传并保存
                  </>
                )}
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  );
}
