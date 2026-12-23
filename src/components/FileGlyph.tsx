import {
  File as FilePlain,
  FileArchive,
  FileCode,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';

const ARCHIVE = new Set(['.zip', '.rar', '.7z', '.tar', '.gz']);
const TEXT = new Set(['.txt', '.md', '.pdf', '.doc', '.docx', '.ppt', '.pptx', '.epub']);
const SHEET = new Set(['.csv', '.xls', '.xlsx']);
const CODE = new Set(['.json', '.js', '.ts', '.html', '.css', '.yml', '.yaml']);

export function FileGlyph({ ext, size = 20 }: { ext: string; size?: number }) {
  const normalized = ext.toLowerCase();
  if (ARCHIVE.has(normalized)) return <FileArchive size={size} strokeWidth={1.6} />;
  if (SHEET.has(normalized)) return <FileSpreadsheet size={size} strokeWidth={1.6} />;
  if (CODE.has(normalized)) return <FileCode size={size} strokeWidth={1.6} />;
  if (TEXT.has(normalized)) return <FileText size={size} strokeWidth={1.6} />;
  return <FilePlain size={size} strokeWidth={1.6} />;
}
