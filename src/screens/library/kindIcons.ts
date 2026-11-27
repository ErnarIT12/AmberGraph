import {
  BookOpen,
  ClipboardPaste,
  Code,
  File,
  FileCode,
  FileText,
  FileType,
  Globe,
  Presentation,
  Table,
  Type,
  Video,
  type LucideProps,
} from 'lucide-react';
import type { ComponentType } from 'react';
import type { LibraryDocument } from '@/lib/api/library';

export const KIND_ICONS: Record<LibraryDocument['kind'], ComponentType<LucideProps>> = {
  pdf: File,
  md: FileText,
  txt: Type,
  docx: FileType,
  pptx: Presentation,
  web: Globe,
  text: ClipboardPaste,
  html: FileCode,
  epub: BookOpen,
  odt: FileType,
  odp: Presentation,
  rtf: FileType,
  table: Table,
  code: Code,
  youtube: Video,
};
