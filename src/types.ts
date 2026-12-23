export type BookStatus = 'todo' | 'done';

export interface StoredFile {
  id: string;
  name: string;
  storedName: string;
  ext: string;
  mime: string;
  size: number;
  kind: 'image' | 'file';
  createdAt: string;
  /** Short-lived URLs attached by the cloud API for private submission files. */
  signedUrl?: string;
  downloadUrl?: string;
}

export interface Book {
  id: string;
  title: string;
  note: string;
  status: BookStatus;
  tags: string[];
  files: StoredFile[];
  /** Cover images are stored separately and stay out of the 图片与文件 list. */
  cover: StoredFile | null;
  coverId: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export interface TagLibrary {
  /** Custom tags remembered even when no book currently uses them. */
  custom: string[];
  /** Built-in/custom tags the user deleted; kept hidden across restarts. */
  deleted: string[];
}

export type SubmissionStatus = 'new' | 'handled';

export interface Submission {
  id: string;
  title: string;
  message: string;
  links: string[];
  files: StoredFile[];
  status: SubmissionStatus;
  createdAt: string;
  updatedAt: string;
  handledAt?: string | null;
}

export const STATUS_META: Record<
  BookStatus,
  { label: string; english: string; emptyTitle: string; emptyHint: string; description: string }
> = {
  todo: {
    label: '未做本子',
    english: 'TO DO',
    emptyTitle: '这一格还空着',
    emptyHint: '把还没开始的本子放在这里。上传封面图片，附上原稿和文件，随时可以开工。',
    description: '还没开始，或者正在排队。',
  },
  done: {
    label: '已做本子',
    english: 'DONE',
    emptyTitle: '还没有做完的本子',
    emptyHint: '做完一本，就挪到这一格。图片和文件都会跟着一起过来。',
    description: '已经做完，好好收起来。',
  },
};
