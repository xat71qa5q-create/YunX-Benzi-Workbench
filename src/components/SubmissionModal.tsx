import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { CloudUpload, Inbox, Link2, LoaderCircle, Send, X } from 'lucide-react';
import { api } from '../api';
import { errorMessageFrom, formatBytes, isImageFileName } from '../format';
import type { Submission } from '../types';
import { useModalBehavior } from '../useModalBehavior';
import { FileGlyph } from './FileGlyph';
import { cx } from './ui';

interface DraftFile {
  id: string;
  file: File;
  kind: 'image' | 'file';
  previewUrl?: string;
}

let submissionDraftSequence = 0;

function nextDraftId(): string {
  submissionDraftSequence += 1;
  return `submission-draft-${Date.now()}-${submissionDraftSequence}`;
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

const MAX_SUBMISSION_FILES = 20;
const MAX_SUBMISSION_LINKS = 10;

interface SubmissionModalProps {
  onClose: () => void;
  onSubmitted: (submission: Submission) => void;
}

export function SubmissionModal({ onClose, onSubmitted }: SubmissionModalProps) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [linksText, setLinksText] = useState('');
  const [drafts, setDrafts] = useState<DraftFile[]>([]);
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
    const remaining = MAX_SUBMISSION_FILES - drafts.length;
    if (remaining <= 0) {
      setError(`一次最多投稿 ${MAX_SUBMISSION_FILES} 个文件`);
      return;
    }
    const accepted = incoming.slice(0, remaining);
    setDrafts([...drafts, ...accepted.map(makeDraft)]);
    setError(incoming.length > remaining ? `一次最多投稿 ${MAX_SUBMISSION_FILES} 个文件，多余的没有添加` : '');
  };

  const removeDraft = (id: string) => {
    const target = drafts.find((draft) => draft.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    setDrafts(drafts.filter((draft) => draft.id !== id));
  };

  const clearDrafts = () => {
    for (const draft of drafts) {
      if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
    }
    setDrafts([]);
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
    setError('');

    const rawLines = linksText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (rawLines.length > MAX_SUBMISSION_LINKS) {
      setError(`一次最多添加 ${MAX_SUBMISSION_LINKS} 个链接`);
      return;
    }
    const links: string[] = [];
    for (const raw of rawLines) {
      let candidate = raw;
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) candidate = `https://${candidate}`;
      if (candidate.length > 2048) {
        setError('单个链接太长了，请缩短后再试');
        return;
      }
      let url: URL;
      try {
        url = new URL(candidate);
      } catch {
        setError(`链接格式不正确：${raw.slice(0, 40)}`);
        return;
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        setError('只支持 http / https 开头的链接');
        return;
      }
      links.push(url.href);
    }

    const trimmedMessage = message.trim();
    if (!trimmedMessage && links.length === 0 && drafts.length === 0) {
      setError('请至少填写留言、贴一个链接，或者上传一张图片 / 一个文件');
      return;
    }
    if (drafts.length > MAX_SUBMISSION_FILES) {
      setError(`一次最多投稿 ${MAX_SUBMISSION_FILES} 个文件`);
      return;
    }

    setSubmitting(true);
    try {
      const submission = await api.createSubmission({
        title: title.trim(),
        message: trimmedMessage,
        links,
        files: drafts.map((draft) => draft.file),
      });
      onSubmitted(submission);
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
      className="modal-backdrop submission-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <section
        className="modal submission-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="submission-modal-title"
      >
        <header className="modal-head">
          <div>
            <div className="modal-eyebrow">SUBMISSION BOX · 对所有人开放</div>
            <h2 id="submission-modal-title" className="modal-title">
              投稿箱
            </h2>
          </div>
          <button type="button" className="modal-x" onClick={requestClose} aria-label="关闭" disabled={submitting}>
            <X size={20} />
          </button>
        </header>

        <form className="submission-form" onSubmit={handleSubmit}>
          <div className="submission-scroll">
            <p className="submission-intro">
              <Inbox size={17} strokeWidth={1.8} aria-hidden="true" />
              <span>有想推荐的本子、资源链接、图片或文件？直接投进这里。无需登录，管理员会在后台查看。</span>
            </p>

            <div className="submission-body">
              <div className="submission-fields">
                <label className="field">
                  <span className="field-label">
                    投稿标题 <span className="field-optional">可选</span>
                  </span>
                  <input
                    className="title-input submission-title-input"
                    value={title}
                    onChange={(event) => {
                      setTitle(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="给这条投稿起个名字…"
                    maxLength={120}
                    autoFocus
                    disabled={submitting}
                  />
                </label>

                <label className="field">
                  <span className="field-label">
                    <Link2 size={13} strokeWidth={1.9} aria-hidden="true" />
                    相关链接 <span className="field-optional">可选 · 每行一个</span>
                  </span>
                  <textarea
                    className="note-input submission-links-input"
                    value={linksText}
                    onChange={(event) => {
                      setLinksText(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder={'https://example.com/page\n每行可以贴一个链接，最多 10 个'}
                    rows={3}
                    maxLength={5000}
                    spellCheck={false}
                    disabled={submitting}
                  />
                </label>

                <label className="field">
                  <span className="field-label">
                    想说的话 <span className="field-optional">可选</span>
                  </span>
                  <textarea
                    className="note-input submission-message-input"
                    value={message}
                    onChange={(event) => {
                      setMessage(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="想推荐什么、来源说明、给管理员的留言…"
                    rows={4}
                    maxLength={2000}
                    disabled={submitting}
                  />
                </label>
              </div>

              <div className="submission-upload-col">
                <div className="field-label">
                  图片或文件 <span className="field-optional">可选 · 可多选</span>
                </div>
                <button
                  type="button"
                  className={cx('file-dropzone submission-dropzone', dragActive && 'is-drag', drafts.length > 0 && 'has-files')}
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
                      ? '松手，把文件放进投稿箱'
                      : drafts.length > 0
                        ? '继续添加图片或文件'
                        : '把图片和文件拖到这里'}
                  </span>
                  <span className="dropzone-sub">或点击选择 · 支持一次选多个</span>
                  <span className="dropzone-hint">图片、TXT、ZIP、PDF…都可以 · 最多 20 个文件</span>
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
                  <div className="draft-panel submission-drafts">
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
                          图片 <span>{imageDrafts.length} 张</span>
                        </div>
                        <div className="draft-image-grid">
                          {imageDrafts.map((draft) => (
                            <div className="draft-image-card" key={draft.id}>
                              <div className="draft-image-wrap">
                                <div className="draft-thumb-btn">
                                  <img src={draft.previewUrl} alt="" />
                                </div>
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
                          ))}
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
              <div className="form-error submission-error" role="alert">
                {error}
              </div>
            )}
          </div>

          <footer className="modal-foot submission-foot">
            <span className="modal-foot-note">
              {drafts.length > 0
                ? `将投递 ${drafts.length} 个文件 · ${formatBytes(totalSize)} · 单个文件最大 50MB（Supabase Free）`
                : '链接、图片、文件，至少投一样就可以；也可以只给管理员留言。'}
            </span>
            <div className="modal-foot-actions">
              <button type="button" className="ghost-btn" onClick={requestClose} disabled={submitting}>
                取消
              </button>
              <button type="submit" className="primary-btn submission-submit-btn" disabled={submitting}>
                {submitting ? (
                  <>
                    <LoaderCircle size={15} className="spin" aria-hidden="true" />
                    正在投递…
                  </>
                ) : (
                  <>
                    <Send size={15} strokeWidth={2} aria-hidden="true" />
                    投入投稿箱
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
