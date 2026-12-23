import type { Book, StoredFile } from './types';

const IMAGE_NAME_PATTERN = /\.(jpe?g|png|gif|webp|avif|bmp)$/i;

export function isImageFileName(name: string): boolean {
  return IMAGE_NAME_PATTERN.test(name);
}

export function getCoverFile(book: Book): StoredFile | null {
  if (book.cover) return book.cover.kind === 'image' ? book.cover : null;
  if (!book.coverId) return null;
  return book.files.find((file) => file.id === book.coverId && file.kind === 'image') ?? null;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  const rounded = value >= 100 ? String(Math.round(value)) : value >= 10 ? value.toFixed(1) : value.toFixed(2);
  return `${rounded.replace(/\.0+$|(\.\d*[1-9])0+$/, '$1')} ${units[index]}`;
}

export function extensionLabel(ext: string): string {
  return ext ? ext.replace(/^\./, '').toUpperCase() : 'FILE';
}

export function totalFileSize(files: StoredFile[]): number {
  return files.reduce((sum, file) => sum + (file.size || 0), 0);
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return sameYear ? `${month}.${day}` : `${date.getFullYear()}.${month}.${day}`;
}

export function formatFullDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${date.getFullYear()}.${month}.${day} ${hour}:${minute}`;
}

export function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').trim() || fileName;
}

export function errorMessageFrom(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return '操作失败，请稍后重试';
}
