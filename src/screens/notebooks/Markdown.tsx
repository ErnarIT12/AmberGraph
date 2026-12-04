import { Fragment, useMemo, type ReactNode } from 'react';
import type { Source } from '@/lib/api/notebooks';
import { cn } from '@/lib/cn';
import { CitationChip } from './CitationChip';
import { CodeBlock } from './CodeBlock';
import { MathBlock, MathSpan } from './Math';
import { parseInline, parseMarkdown, type Inline } from './parseMarkdown';

function renderInline(nodes: Inline[], sources: Source[]): ReactNode[] {
  const sourceOf = (n: number | undefined) => sources.find((s) => s.n === n);
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text': {
        // A chip hugs the word it follows, so the space the model put before `[n]` goes.
        const next = nodes[index + 1];
        const chipFollows = next?.type === 'cite' && sourceOf(next.numbers[0]) !== undefined;
        return <Fragment key={index}>{chipFollows ? node.text.trimEnd() : node.text}</Fragment>;
      }
      case 'strong':
        return <strong key={index}>{renderInline(node.children, sources)}</strong>;
      case 'em':
        return <em key={index}>{renderInline(node.children, sources)}</em>;
      case 'code':
        return (
          <code
            key={index}
            className="rounded-thumb border-[0.5px] border-border-subtle bg-control px-1.5 py-0.5 font-mono text-callout"
          >
            {node.text}
          </code>
        );
      case 'math':
        return <MathSpan key={index} tex={node.text} />;
      case 'cite': {
        // With no passage behind any number it is not a citation (an interval, say): as written.
        if (!node.numbers.some(sourceOf)) return <Fragment key={index}>{node.raw}</Fragment>;
        // A number without a passage keeps the space it had in the group: "2", " 07".
        const written = node.raw.slice(1, -1).split(',');
        return (
          <Fragment key={index}>
            {node.numbers.map((n, occurrence) => {
              const source = sourceOf(n);
              if (source) return <CitationChip key={occurrence} source={source} />;
              return (written[occurrence] ?? String(n)).trimEnd().replace(/\S+$/, '[$&]');
            })}
          </Fragment>
        );
      }
    }
  });
}

/** One line of model-written text (a question, an option, a card side) with formulas and emphasis. */
export function InlineMarkdown({ text }: { text: string }) {
  return <>{renderInline(parseInline(text), [])}</>;
}

/**
 * The tutor's words as React elements: bold, lists, headings, code and `[n]` citation chips.
 * `reading` sets them in the serif face as a long read instead of the chat's sans.
 */
export function Markdown({
  text,
  sources = [],
  reading = false,
}: {
  text: string;
  sources?: Source[];
  reading?: boolean;
}) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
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
            return <CodeBlock key={index} text={block.text} lang={block.lang} />;
          case 'math':
            return <MathBlock key={index} tex={block.text} />;
          case 'table':
            return (
              <div key={index} className="mt-3 overflow-x-auto first:mt-0">
                <table className="w-full border-collapse text-left text-callout">
                  <thead className="bg-control">
                    <tr>
                      {block.header.map((cell, c) => (
                        <th
                          key={c}
                          scope="col"
                          style={{ textAlign: block.align[c] ?? undefined }}
                          className="border-[0.5px] border-border px-3 py-1.5 font-semibold"
                        >
                          {renderInline(cell, sources)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r} className="even:bg-hover">
                        {row.map((cell, c) => (
                          <td
                            key={c}
                            style={{ textAlign: block.align[c] ?? undefined }}
                            className="border-[0.5px] border-border px-3 py-1.5 align-top"
                          >
                            {renderInline(cell, sources)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'list': {
            const List = block.ordered ? 'ol' : 'ul';
            return (
              <List
                key={index}
                start={block.start}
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
