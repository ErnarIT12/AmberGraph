import { Fragment, type ReactNode } from 'react';
import type { Source } from '@/lib/api/notebooks';
import { cn } from '@/lib/cn';
import { CitationChip } from './CitationChip';
import { MathBlock, MathSpan } from './Math';
import { parseMarkdown, stripPreferences, type Inline } from './parseMarkdown';

function renderInline(nodes: Inline[], sources: Source[]): ReactNode[] {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text': {
        // A chip hugs the word it follows, so the space the model put before `[n]` goes.
        const next = nodes[index + 1];
        const chipFollows =
          next?.type === 'cite' && next.numbers.some((n) => sources.some((s) => s.n === n));
        return <Fragment key={index}>{chipFollows ? node.text.trimEnd() : node.text}</Fragment>;
      }
      case 'strong':
        return <strong key={index}>{renderInline(node.children, sources)}</strong>;
      case 'em':
        return <em key={index}>{renderInline(node.children, sources)}</em>;
      case 'code':
        return (
          <code key={index} className="rounded-thumb bg-control px-1 font-mono text-callout">
            {node.text}
          </code>
        );
      case 'math':
        return <MathSpan key={index} tex={node.text} />;
      case 'cite':
        return (
          <Fragment key={index}>
            {node.numbers.map((n) => {
              const source = sources.find((s) => s.n === n);
              return source ? <CitationChip key={n} source={source} /> : `[${n}]`;
            })}
          </Fragment>
        );
    }
  });
}

/**
 * The tutor's words as React elements: bold, lists, headings, code and `[n]` citation chips.
 * `reading` sets them in the serif face as a long read instead of the chat's sans.
 */
export function Markdown({
  text,
  sources,
  reading = false,
}: {
  text: string;
  sources: Source[];
  reading?: boolean;
}) {
  const blocks = parseMarkdown(stripPreferences(text));
  return (
    <div className={cn('max-w-[68ch] text-fg', reading ? 'font-serif text-chat' : 'text-chat')}>
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'paragraph':
            return (
              <p key={index} className="mt-3 whitespace-pre-line first:mt-0">
                {renderInline(block.children, sources)}
              </p>
            );
          case 'heading':
            return (
              <h3
                key={index}
                className={cn(
                  'first:mt-0',
                  reading ? 'mt-6 font-sans text-title3' : 'mt-4 text-headline',
                )}
              >
                {renderInline(block.children, sources)}
              </h3>
            );
          case 'quote':
            return (
              <blockquote
                key={index}
                className="mt-3 border-l-2 border-border-strong pl-3 text-fg-muted first:mt-0"
              >
                {renderInline(block.children, sources)}
              </blockquote>
            );
          case 'code':
            return (
              <pre
                key={index}
                className="mt-3 overflow-x-auto rounded-control bg-control p-3 font-mono text-callout first:mt-0"
              >
                <code>{block.text}</code>
              </pre>
            );
          case 'math':
            return <MathBlock key={index} tex={block.text} />;
          case 'table':
            return null;
          case 'list': {
            const List = block.ordered ? 'ol' : 'ul';
            return (
              <List
                key={index}
                className={`mt-3 space-y-1 pl-5 first:mt-0 ${block.ordered ? 'list-decimal' : 'list-disc'}`}
              >
                {block.items.map((item, i) => (
                  <li key={i} className="whitespace-pre-line pl-1">
                    {renderInline(item, sources)}
                  </li>
                ))}
              </List>
            );
          }
        }
      })}
    </div>
  );
}
