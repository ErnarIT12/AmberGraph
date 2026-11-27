import katex from 'katex';
// Imported here so the stylesheet and its fonts load, same-origin, only with the first formula.
import 'katex/dist/katex.min.css';

/** KaTeX's own HTML for a formula, or null when it cannot be typeset. Safe to inject: `trust` is off. */
export function renderTex(tex: string, display: boolean): string | null {
  try {
    return katex.renderToString(tex, {
      displayMode: display,
      // Throws on bad TeX (the caller shows the source) instead of KaTeX's red error text.
      throwOnError: true,
      trust: false,
      strict: 'ignore',
      maxSize: 20,
      maxExpand: 200,
      output: 'htmlAndMathml',
    });
  } catch {
    return null;
  }
}
