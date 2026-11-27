import { useCallback, useEffect, useRef, useState } from 'react';
import type { Concept } from '@/lib/api/concepts';
import type { Notebook } from '@/lib/api/notebooks';
import { DEFAULT_FORCE } from './forceLayout';

export interface GraphSettings {
  repulsion: number;
  linkDistance: number;
  linkStrength: number;
  /** Notebook id, or null for every concept. */
  notebookId: string | null;
  labels: boolean;
  /** Nodes coloured by FSRS memory; off keeps them one neutral colour. */
  memoryColour: boolean;
}

/** Slider ranges; stored values are clamped into them. */
export const RANGES = {
  repulsion: { min: 40, max: 800, step: 10 },
  linkDistance: { min: 40, max: 240, step: 5 },
  linkStrength: { min: 0.1, max: 1, step: 0.05 },
} as const;

export const DEFAULT_SETTINGS: Readonly<GraphSettings> = {
  repulsion: DEFAULT_FORCE.repulsion,
  linkDistance: DEFAULT_FORCE.linkDistance,
  linkStrength: DEFAULT_FORCE.linkStrength,
  notebookId: null,
  labels: true,
  memoryColour: false,
};

export const STORAGE_KEY = 'amber.graph.settings';

const clamp = (value: unknown, key: keyof typeof RANGES): number => {
  const { min, max } = RANGES[key];
  const number =
    typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_SETTINGS[key];
  return Math.min(max, Math.max(min, number));
};

/** Reads the saved settings; anything missing or malformed falls back to the default. */
export function loadSettings(): GraphSettings {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return { ...DEFAULT_SETTINGS };
    const saved = raw as Record<string, unknown>;
    return {
      repulsion: clamp(saved.repulsion, 'repulsion'),
      linkDistance: clamp(saved.linkDistance, 'linkDistance'),
      linkStrength: clamp(saved.linkStrength, 'linkStrength'),
      notebookId: typeof saved.notebookId === 'string' ? saved.notebookId : null,
      labels: typeof saved.labels === 'boolean' ? saved.labels : DEFAULT_SETTINGS.labels,
      memoryColour:
        typeof saved.memoryColour === 'boolean'
          ? saved.memoryColour
          : DEFAULT_SETTINGS.memoryColour,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** How long after the last change the settings are written. */
const SAVE_DELAY = 250;

function saveSettings(settings: GraphSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage is full or blocked: the settings last for this visit.
  }
}

/** Settings kept per device in localStorage; written shortly after the last change. */
export function useGraphSettings() {
  const [settings, setSettings] = useState(loadSettings);
  const latest = useRef(settings);
  const saved = useRef(settings);
  const flush = useCallback(() => {
    if (latest.current === saved.current) return;
    saved.current = latest.current;
    saveSettings(saved.current);
  }, []);

  useEffect(() => {
    latest.current = settings;
    const timer = setTimeout(flush, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [settings, flush]);

  // Leaving the screen or the page within the delay must not lose the last change.
  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  const change = useCallback(
    (patch: Partial<GraphSettings>) => setSettings((current) => ({ ...current, ...patch })),
    [],
  );
  const reset = useCallback(() => change({ ...DEFAULT_SETTINGS, notebookId: null }), [change]);
  return { settings, change, reset };
}

/**
 * The concepts anchored in the notebook's active sources (its sources minus the ones switched
 * off); every concept without a notebook.
 */
export function inNotebook(
  concepts: readonly Concept[],
  notebook: Pick<Notebook, 'sources' | 'excluded_sources'> | undefined,
): Concept[] {
  if (!notebook) return [...concepts];
  const excluded = new Set(notebook.excluded_sources);
  const active = new Set(notebook.sources.filter((id) => !excluded.has(id)));
  return concepts.filter((c) => c.sources.some((anchor) => active.has(anchor.note)));
}
