import type { StudioItem } from '@/lib/api/studio';
import { Markdown } from '../Markdown';

/** Theory notes as a long read, with the `[n]` citations as chips. */
export function TheoryView({ item }: { item: Extract<StudioItem, { kind: 'theory' }> }) {
  return (
    <article className="mx-auto max-w-[68ch] px-6 py-8">
      <h3 className="mb-4 font-serif text-title2 text-fg">{item.data.title}</h3>
      <Markdown reading text={item.data.markdown} sources={item.sources} />
    </article>
  );
}
