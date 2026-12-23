import type { CSSProperties } from 'react';
import { cx } from './ui';

const PALETTES = [
  { a: '#d96b40', b: '#f5c6a1', ink: '#4c1e0c' },
  { a: '#2f7d69', b: '#b8ddcb', ink: '#0f3b30' },
  { a: '#6e517f', b: '#d8bfe0', ink: '#291a37' },
  { a: '#bd9238', b: '#f1dda0', ink: '#44330d' },
  { a: '#3d6e7b', b: '#b4dce1', ink: '#12343c' },
  { a: '#af5d6b', b: '#f1c4c8', ink: '#4a1d27' },
  { a: '#385e8a', b: '#c0d6ef', ink: '#152b47' },
  { a: '#a76e39', b: '#edcfaf', ink: '#40270d' },
];

function titleHash(title: string): number {
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  return hash;
}

interface CoverPlaceholderProps {
  title: string;
  className?: string;
}

/** A purely typographic fallback cover for books that have no uploaded image yet. */
export function CoverPlaceholder({ title, className }: CoverPlaceholderProps) {
  const palette = PALETTES[titleHash(title || '本子') % PALETTES.length];
  const initial = Array.from(title.trim())[0] ?? '本';
  const style = {
    '--ph-a': palette.a,
    '--ph-b': palette.b,
    '--ph-ink': palette.ink,
  } as CSSProperties;

  return (
    <div className={cx('cover-placeholder', className)} style={style} aria-hidden="true">
      <span className="cp-kicker">BENZI · NO COVER</span>
      <span className="cp-orbit cp-orbit-one" />
      <span className="cp-orbit cp-orbit-two" />
      <span className="cp-char">{initial}</span>
      <span className="cp-caption">等待一张封面</span>
    </div>
  );
}
