import { useEffect, useState } from 'react';
import { Check, Download, Inbox, Link2, LoaderCircle, RotateCcw, RotateCw, Trash, X } from 'lucide-react';
import { api, submissionFileUrl } from '../api';
import { errorMessageFrom, extensionLabel, formatBytes, formatFullDate, totalFileSize } from '../format';
import type { Submission } from '../types';
import { useModalBehavior } from '../useModalBehavior';
import { FileGlyph } from './FileGlyph';
import { cx } from './ui';

interface AdminInboxModalProps {
  submissions: Submission[];
  onSubmissionsChange: (submissions: Submission[]) => void;
  onClose: () => void;
  onToast: (message: string, tone?: 'ok' | 'error') => void;
}

export function AdminInboxModal({
  submissions,
  onSubmissionsChange,
  onClose,
  onToast,
}: AdminInboxModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const latest = await api.listSubmissions();
      onSubmissionsChange(latest);
      setError('');
    } catch (refreshError) {
      setError(errorMessageFrom(refreshError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    // Run once when the inbox opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestClose = () => {
    if (busyId) return;
    onClose();
  };
  useModalBehavior(requestClose);

  const toggleStatus = async (submission: Submission) => {
    if (busyId) return;
    setBusyId(submission.id);
    setError('');
    const nextStatus = submission.status === 'new' ? 'handled' : 'new';
    try {
      const updated = await api.updateSubmission(submission.id, nextStatus);
      onSubmissionsChange(submissions.map((item) => (item.id === updated.id ? updated : item)));
      onToast(nextStatus === 'handled' ? '这条投稿已标为已处理' : '已重新标为待处理');
    } catch (updateError) {
      const message = errorMessageFrom(updateError);
      setError(message);
      onToast(message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const deleteSubmission = async (submission: Submission) => {
    if (busyId) return;
    const confirmed = window.confirm(
      `确定删除这条投稿「${submission.title}」吗？\n投稿里的图片和文件也会一起删除，无法恢复。`,
    );
    if (!confirmed) return;
    setBusyId(submission.id);
    setError('');
    try {
      await api.deleteSubmission(submission.id);
      onSubmissionsChange(submissions.filter((item) => item.id !== submission.id));
      onToast('已删除这条投稿');
    } catch (deleteError) {
      const message = errorMessageFrom(deleteError);
      setError(message);
      onToast(message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const newCount = submissions.filter((submission) => submission.status === 'new').length;

  return (
    <div
      className="modal-backdrop inbox-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <section className="modal inbox-modal" role="dialog" aria-modal="true" aria-labelledby="inbox-modal-title">
        <header className="modal-head">
          <div>
            <div className="modal-eyebrow">SUBMISSION INBOX · 管理员查看</div>
            <h2 id="inbox-modal-title" className="modal-title">
              投稿箱
            </h2>
          </div>
          <button type="button" className="modal-x" onClick={requestClose} aria-label="关闭" disabled={busyId !== null}>
            <X size={20} />
          </button>
        </header>

        <div className="inbox-toolbar">
          <span className="inbox-summary">
            <Inbox size={15} strokeWidth={1.8} aria-hidden="true" />
            共 <b>{submissions.length}</b> 条投稿 · <b>{newCount}</b> 条待处理
          </span>
          <button type="button" className="inbox-refresh-btn" onClick={() => void refresh()} disabled={loading || busyId !== null}>
            <RotateCw size={13} strokeWidth={2} className={loading ? 'spin' : undefined} aria-hidden="true" />
            刷新
          </button>
        </div>

        <div className="inbox-body">
          {error && submissions.length > 0 && (
            <div className="inbox-error" role="alert">
              {error}
            </div>
          )}

          {loading && submissions.length === 0 ? (
            <div className="inbox-empty" role="status">
              <LoaderCircle size={26} className="spin" aria-hidden="true" />
              <span>正在查看投稿箱…</span>
            </div>
          ) : error && submissions.length === 0 ? (
            <div className="inbox-empty inbox-empty-error" role="alert">
              <strong>投稿箱暂时打不开</strong>
              <span>{error}</span>
              <button type="button" className="ghost-btn" onClick={() => void refresh()}>
                再试一次
              </button>
            </div>
          ) : submissions.length === 0 ? (
            <div className="inbox-empty">
              <span className="inbox-empty-icon">
                <Inbox size={32} strokeWidth={1.4} aria-hidden="true" />
              </span>
              <strong>投稿箱还是空的</strong>
              <span>前台访客投来的链接、图片和文件，会出现在这里。</span>
            </div>
          ) : (
            submissions.map((submission) => {
              const busy = busyId === submission.id;
              const isNew = submission.status === 'new';
              return (
                <article className={cx('inbox-card', isNew && 'is-new')} key={submission.id}>
                  <header className="inbox-card-head">
                    <div className="inbox-card-heading">
                      <span className={cx('inbox-status', !isNew && 'is-handled')}>{isNew ? '待处理' : '已处理'}</span>
                      <h3 className="inbox-card-title">{submission.title}</h3>
                    </div>
                    <time className="inbox-time" dateTime={submission.createdAt}>
                      投递于 {formatFullDate(submission.createdAt)}
                    </time>
                  </header>

                  {submission.message && <p className="inbox-message">{submission.message}</p>}

                  {submission.links.length > 0 && (
                    <div className="inbox-links" aria-label="投稿链接">
                      {submission.links.map((link) => (
                        <a key={link} href={link} target="_blank" rel="noreferrer noopener" title={link}>
                          <Link2 size={13} strokeWidth={1.9} aria-hidden="true" />
                          <span>{link}</span>
                        </a>
                      ))}
                    </div>
                  )}

                  {submission.files.length > 0 && (
                    <div className="inbox-files" aria-label="投稿图片与文件">
                      <div className="inbox-files-head">
                        附件 <b>{submission.files.length}</b> 个
                        <span>· {formatBytes(totalFileSize(submission.files))}</span>
                      </div>
                      {submission.files.map((file) => (
                        <div className="inbox-file-row" key={file.id}>
                          {file.kind === 'image' ? (
                            <img
                              className="inbox-thumb"
                              src={submissionFileUrl(submission.id, file.id)}
                              alt={file.name}
                              loading="lazy"
                            />
                          ) : (
                            <span className="inbox-file-icon">
                              <FileGlyph ext={file.ext} size={20} />
                            </span>
                          )}
                          <div className="inbox-file-main">
                            <div className="inbox-file-name" title={file.name}>
                              {file.name}
                            </div>
                            <div className="inbox-file-sub">
                              {file.kind === 'image' ? '图片' : extensionLabel(file.ext)} · {formatBytes(file.size)}
                            </div>
                          </div>
                          <a
                            className="inbox-file-download"
                            href={submissionFileUrl(submission.id, file.id)}
                            target="_blank"
                            rel="noreferrer"
                            title={file.kind === 'image' ? '查看原图' : '下载原文件'}
                            aria-label={`查看或下载 ${file.name}`}
                          >
                            <Download size={16} strokeWidth={1.8} aria-hidden="true" />
                          </a>
                        </div>
                      ))}
                    </div>
                  )}

                  <footer className="inbox-card-foot">
                    <button type="button" className="inbox-toggle-btn" onClick={() => void toggleStatus(submission)} disabled={busyId !== null}>
                      {busy ? (
                        <LoaderCircle size={14} className="spin" aria-hidden="true" />
                      ) : isNew ? (
                        <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <RotateCcw size={13} strokeWidth={2} aria-hidden="true" />
                      )}
                      {isNew ? '标记已处理' : '重新标为待处理'}
                    </button>
                    <button type="button" className="inbox-delete-btn" onClick={() => void deleteSubmission(submission)} disabled={busyId !== null}>
                      <Trash size={14} strokeWidth={1.8} aria-hidden="true" />
                      删除投稿
                    </button>
                  </footer>
                </article>
              );
            })
          )}
        </div>

        <footer className="modal-foot inbox-foot">
          <span className="modal-foot-note">投稿箱对所有访客开放；查看、标记和删除仅限管理员。</span>
          <button type="button" className="ghost-btn" onClick={requestClose} disabled={busyId !== null}>
            关闭
          </button>
        </footer>
      </section>
    </div>
  );
}
