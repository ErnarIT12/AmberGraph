export interface SnippetPart {
  text: string;
  match: boolean;
}

const OPEN = '⟦';
const CLOSE = '⟧';

/**
 * Splits a search snippet into plain and matched parts. Markers are removed, never trusted as
 * markup: the parts are rendered as text nodes. Stray or unbalanced markers are tolerated.
 */
export function splitSnippet(snippet: string): SnippetPart[] {
  const parts: SnippetPart[] = [];
  let match = false;
  let text = '';
  const flush = () => {
    if (text) parts.push({ text, match });
    text = '';
  };
  for (const char of snippet) {
    if (char === OPEN && !match) {
      flush();
      match = true;
    } else if (char === CLOSE && match) {
      flush();
      match = false;
    } else if (char !== OPEN && char !== CLOSE) {
      text += char;
    }
  }
  flush();
  return parts;
}
