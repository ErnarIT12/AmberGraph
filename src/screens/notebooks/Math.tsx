import { memo, useEffect, useMemo, useState } from 'react';

type Renderer = typeof import('@/lib/katexRender');

let loaded: Renderer | null = null;
let loading: Promise<Renderer> | null = null;

/** KaTeX is a separate chunk: it is fetched when the first formula appears. */
function loadRenderer(): Promise<Renderer> {
  loading ??= import('@/lib/katexRender').then(
    (mod) => (loaded = mod),
    (error: unknown) => {
      loading = null; // the next formula to render tries again
      throw error;
    },
  );
  return loading;
}

function useTex(tex: string, display: boolean): string | null {
  const [renderer, setRenderer] = useState<Renderer | null>(loaded);
  useEffect(() => {
    if (renderer) return;
    let live = true;
    loadRenderer().then(
      (mod) => live && setRenderer(mod),
      () => undefined, // the source stays on screen
    );
    return () => {
      live = false;
    };
  }, [renderer]);
  return useMemo(() => renderer?.renderTex(tex, display) ?? null, [renderer, tex, display]);
}

/** A formula inside a line. Until KaTeX is ready, or if the source is invalid, the source shows. */
export const MathSpan = memo(function MathSpan({ tex }: { tex: string }) {
  const html = useTex(tex, false);
  if (html === null)
    return <code className="rounded-thumb bg-control px-1 font-mono text-callout">{tex}</code>;
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
});

/** A display formula on its own: scrolls sideways instead of overflowing the panel. */
export const MathBlock = memo(function MathBlock({ tex }: { tex: string }) {
  const html = useTex(tex, true);
  if (html === null)
    return (
      <pre className="mt-3 overflow-x-auto rounded-control bg-control p-3 font-mono text-callout first:mt-0">
        <code>{tex}</code>
      </pre>
    );
  return (
    <div
      className="mt-3 overflow-x-auto overflow-y-hidden first:mt-0"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});
