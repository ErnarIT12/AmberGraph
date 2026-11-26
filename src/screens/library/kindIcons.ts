import {
  File,
  FileText,
  FileType,
  Globe,
  Presentation,
  Type,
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
};
