import { splitSnippet } from '@/lib/snippet';

/** A search snippet with its matches in <mark>. Built from text nodes, never from HTML. */
export function Snippet({ text }: { text: string }) {
  return (
    <>
      {splitSnippet(text).map((part, index) =>
        part.match ? (
          <mark key={index} className="rounded-thumb bg-accent-soft text-fg">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
