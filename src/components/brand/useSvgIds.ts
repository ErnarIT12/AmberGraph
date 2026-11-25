import { useId } from 'react';

/** Per-instance SVG ids that are unique on the page and safe inside url(#...). */
export function useSvgIds(prefix: string) {
  const reactId = useId();
  const base = `${prefix}${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return {
    id: (name: string) => `${base}-${name}`,
    url: (name: string) => `url(#${base}-${name})`,
  };
}
