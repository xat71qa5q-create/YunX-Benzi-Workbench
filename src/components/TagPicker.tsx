import { useMemo, useState, type FormEvent, type MouseEvent } from 'react';
import { Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import { tagTone } from '../tags';
import { cx } from './ui';

interface TagPickerProps {
  value: string[];
  options: string[];
  onChange: (next: string[]) => void;
  onDeleteTag?: (tag: string) => void;
  disabled?: boolean;
}

const MAX_TAG_LENGTH = 24;

export function TagPicker({ value, options, onChange, onDeleteTag, disabled = false }: TagPickerProps) {
  const [expanded, setExpanded] = useState(true);
  const [query, setQuery] = useState('');

  const allOptions = useMemo(() => Array.from(new Set([...options, ...value])), [options, value]);
  const keyword = query.trim().toLocaleLowerCase();
  const filteredOptions = useMemo(
    () => allOptions.filter((tag) => !keyword || tag.toLocaleLowerCase().includes(keyword)),
    [allOptions, keyword],
  );

  const toggleTag = (tag: string) => {
    if (disabled) return;
    onChange(value.includes(tag) ? value.filter((item) => item !== tag) : [...value, tag]);
  };

  const addFromInput = (event: FormEvent) => {
    event.preventDefault();
    if (disabled) return;
    const raw = query.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH);
    if (!raw) return;
    const existing = allOptions.find((tag) => tag.toLocaleLowerCase() === raw.toLocaleLowerCase());
    const tag = existing ?? raw;
    if (!value.includes(tag)) onChange([...value, tag]);
    setQuery('');
    if (!expanded) setExpanded(true);
  };

  const requestDeleteTag = (event: MouseEvent, tag: string) => {
    event.preventDefault();
    if (disabled || !onDeleteTag) return;
    onDeleteTag(tag);
  };

  return (
    <section className={cx('tag-editor', expanded && 'is-expanded')} aria-label="Tag 标签">
      <div className="tag-editor-head">
        <span className="field-label tag-label">Tag</span>
        <div className="tag-selected">
          {value.length === 0 ? (
            <span className="tag-empty-hint">还没有 Tag</span>
          ) : (
            value.map((tag) => {
              const tone = tagTone(tag);
              return (
                <span
                  key={tag}
                  className="tag-selected-chip"
                  style={{ backgroundColor: tone.bg, color: tone.fg }}
                  title="右键删除这个 Tag"
                  onContextMenu={(event) => requestDeleteTag(event, tag)}
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => toggleTag(tag)}
                    aria-label={`移除 ${tag}`}
                    disabled={disabled}
                  >
                    <X size={11} strokeWidth={2.3} aria-hidden="true" />
                  </button>
                </span>
              );
            })
          )}
        </div>
        <button
          type="button"
          className="tag-expand-btn"
          onClick={() => setExpanded((current) => !current)}
          aria-expanded={expanded}
          aria-label={expanded ? '收起 Tag 选择器' : '展开 Tag 选择器'}
        >
          已选 {value.length}
          {expanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
      </div>

      {expanded && (
        <div className="tag-editor-panel">
          <form className="tag-add-form" onSubmit={addFromInput}>
            <input
              className="tag-search-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索或输入新值…"
              aria-label="搜索或输入新 Tag"
              maxLength={MAX_TAG_LENGTH}
              autoComplete="off"
              disabled={disabled}
            />
            <button type="submit" className="tag-add-btn" disabled={disabled || !query.trim()}>
              添加
            </button>
          </form>

          {filteredOptions.length > 0 ? (
            <div className="tag-options" role="group" aria-label="可选 Tag">
              {filteredOptions.map((tag) => {
                const selected = value.includes(tag);
                const tone = tagTone(tag);
                return (
                  <button
                    type="button"
                    key={tag}
                    className={cx('tag-option', selected && 'is-selected')}
                    style={{ backgroundColor: tone.bg, color: tone.fg }}
                    onClick={() => toggleTag(tag)}
                    onContextMenu={(event) => requestDeleteTag(event, tag)}
                    title="左键选择 / 取消，右键删除这个 Tag"
                    aria-pressed={selected}
                    disabled={disabled}
                  >
                    {tag}
                    {selected && <Check size={12} strokeWidth={2.7} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="tag-no-match">
              没有匹配的 Tag，按回车或点「添加」新建「{query.trim()}」。
            </div>
          )}

          <p className="tag-help">点选即可添加或移除；没有的值可以输入后按回车；右键标签可删除。</p>
        </div>
      )}
    </section>
  );
}
