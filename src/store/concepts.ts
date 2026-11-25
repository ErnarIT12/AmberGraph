import { create } from 'zustand';
import {
  cancelExtraction,
  conceptMarks,
  conceptMemory,
  discardConceptDraft,
  extractConcepts,
  listConcepts,
  loadConceptDraft,
  planExtraction,
  saveConcepts,
  type AcceptedConcept,
  type Candidate,
  type Concept,
  type ConceptMark,
  type ConceptMemory,
  type Draft,
  type ExtractEvent,
  type ExtractionPlan,
} from '@/lib/api/concepts';

export type ExtractionStatus = 'idle' | 'planning' | 'running' | 'review' | 'saving' | 'error';

/** Who changed the selection: a click in the list scrolls the text, a hover in the text the list. */
export type SelectOrigin = 'row' | 'text';

/** A candidate with the user's choices. `candidate` stays as the backend sent it. */
export interface ReviewItem {
  candidate: Candidate;
  checked: boolean;
  title: string;
  definition: string;
}

export interface Extraction {
  status: ExtractionStatus;
  documentId: string | null;
  requestId: string | null;
  plan: ExtractionPlan | null;
  parts: number;
  /** The part being read, counted from 1; 0 before the first one starts. */
  part: number;
  items: ReviewItem[];
  skipped: number;
  /** Counted from 0, as the backend reports them. */
  failedParts: number[];
  selectedKey: string | null;
  selectOrigin: SelectOrigin;
  /** The list shown is a run that ran to the end (not stopped, not failed). */
  finished: boolean;
  /** An error code from the backend. */
  error: string | null;
}

export const IDLE: Extraction = {
  status: 'idle',
  documentId: null,
  requestId: null,
  plan: null,
  parts: 0,
  part: 0,
  items: [],
  skipped: 0,
  failedParts: [],
  selectedKey: null,
  selectOrigin: 'row',
  finished: false,
  error: null,
};

export const newItem = (candidate: Candidate): ReviewItem => ({
  candidate,
  checked: !candidate.duplicate,
  title: candidate.title,
  definition: candidate.definition,
});

/** Adds new candidates; one already listed gets the fresh data but keeps the user's choices. */
export function addCandidates(items: ReviewItem[], incoming: Candidate[]): ReviewItem[] {
  const next = [...items];
  for (const candidate of incoming) {
    const at = next.findIndex((item) => item.candidate.key === candidate.key);
    if (at < 0) next.push(newItem(candidate));
    else next[at] = { ...next[at], candidate };
  }
  return next;
}

export function applyEvent(state: Extraction, event: ExtractEvent): Extraction {
  switch (event.type) {
    case 'started':
      return { ...state, parts: event.parts, part: 0 };
    case 'part':
      return { ...state, part: event.index + 1 };
    case 'candidates':
      return { ...state, items: addCandidates(state.items, event.items) };
    case 'part_failed':
      return state.failedParts.includes(event.index)
        ? state
        : { ...state, failedParts: [...state.failedParts, event.index] };
    case 'done':
      return { ...state, skipped: event.skipped, failedParts: event.failed_parts };
  }
}

/** The draft's candidates replace the list; the user's checks and edits stay, matched by key. */
export function mergeDraft(state: Extraction, draft: Draft): Extraction {
  const previous = new Map(state.items.map((item) => [item.candidate.key, item]));
  const items = draft.candidates.map((candidate) => {
    const kept = previous.get(candidate.key);
    return kept ? { ...kept, candidate } : newItem(candidate);
  });
  const selected = items.some((item) => item.candidate.key === state.selectedKey);
  return {
    ...state,
    items,
    parts: draft.parts,
    skipped: draft.skipped,
    failedParts: draft.failed_parts,
    finished: draft.finished,
    selectedKey: selected ? state.selectedKey : null,
  };
}

/** The review state for a draft saved earlier. */
export const fromDraft = (draft: Draft): Extraction =>
  mergeDraft({ ...IDLE, status: 'review', documentId: draft.document_id }, draft);

const mapItem = (
  state: Extraction,
  key: string,
  change: (item: ReviewItem) => ReviewItem,
): Extraction => ({
  ...state,
  items: state.items.map((item) => (item.candidate.key === key ? change(item) : item)),
});

export const toggleItem = (state: Extraction, key: string): Extraction =>
  mapItem(state, key, (item) => ({ ...item, checked: !item.checked }));

export const editItem = (
  state: Extraction,
  key: string,
  patch: Partial<Pick<ReviewItem, 'title' | 'definition'>>,
): Extraction => mapItem(state, key, (item) => ({ ...item, ...patch }));

export const selectedCount = (items: ReviewItem[]): number =>
  items.filter((item) => item.checked).length;

/**
 * Matches titles the way the backend does: lower case, `ё` as `е`, letters and digits only,
 * single spaces between words.
 */
export function titleKey(title: string): string {
  return title
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Title key of the old title to the new title, for every candidate the user renamed. */
export function renames(items: ReviewItem[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const { candidate, title } of items) {
    const renamed = title.trim();
    if (renamed && renamed !== candidate.title) map.set(titleKey(candidate.title), renamed);
  }
  return map;
}

/** `requires` titles with renamed ones swapped for their new title, without repeats. */
export function rewriteRequires(requires: string[], map: Map<string, string>): string[] {
  const seen = new Set<string>();
  return requires
    .map((title) => map.get(titleKey(title)) ?? title)
    .filter((title) => {
      const key = titleKey(title);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** What `save_concepts` gets: the checked candidates, with the user's edits. */
export function acceptedConcepts(items: ReviewItem[]): AcceptedConcept[] {
  const map = renames(items);
  return items
    .filter((item) => item.checked)
    .map(({ candidate, title, definition }) => ({
      title: title.trim() || candidate.title,
      definition: definition.trim() || candidate.definition,
      quote: candidate.quote,
      start: candidate.start,
      end: candidate.end,
      requires: rewriteRequires(candidate.requires, map),
      existing: candidate.existing,
    }));
}

/** Concepts with an anchor in each document, counted once per concept. */
export function conceptCounts(concepts: Concept[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const concept of concepts) {
    for (const note of new Set(concept.sources.map((anchor) => anchor.note))) {
      counts.set(note, (counts.get(note) ?? 0) + 1);
    }
  }
  return counts;
}

const errorCode = (error: unknown): string => (typeof error === 'string' ? error : 'unknown');

interface ConceptsState {
  concepts: Concept[];
  /** The last `loadConcepts` failed; `concepts` still holds the previous list. */
  conceptsFailed: boolean;
  /** Review state per concept id; a concept missing here has not been studied. */
  memory: Record<string, ConceptMemory>;
  /** The last `loadMemory` failed; `memory` still holds the previous state. */
  memoryFailed: boolean;
  /** Concept passages per document id. */
  marks: Record<string, ConceptMark[]>;
  /** The saved draft of the note being read; null when there is none. */
  draft: Draft | null;
  extraction: Extraction;
  /** Concepts just added to a note, for the line under its title. */
  added: { documentId: string; count: number } | null;
  loadConcepts: () => Promise<void>;
  /** Reads the review state of the loaded concepts. A failure keeps the previous state. */
  loadMemory: () => Promise<void>;
  loadMarks: (documentId: string) => Promise<void>;
  loadDraft: (documentId: string) => Promise<void>;
  /** Opens the consent sheet. */
  plan: (documentId: string) => Promise<void>;
  closePlan: () => void;
  /** Runs the extraction for the planned note. */
  start: () => Promise<void>;
  stop: () => Promise<void>;
  openDraft: () => void;
  /** Closes the panel and leaves any saved draft alone. */
  dismiss: () => void;
  toggle: (key: string) => void;
  edit: (key: string, patch: Partial<Pick<ReviewItem, 'title' | 'definition'>>) => void;
  select: (key: string | null, origin?: SelectOrigin) => void;
  save: () => Promise<void>;
  discard: () => Promise<void>;
  /** Leaves the note: stops a running extraction and forgets the review state. */
  reset: () => void;
}

/** `concept_memory` takes at most this many ids per call. */
export const MEMORY_CHUNK = 5000;

let conceptsSeq = 0;
let memorySeq = 0;
let draftSeq = 0;
let planSeq = 0;

export const useConceptsStore = create<ConceptsState>((set, get) => {
  const setExtraction = (change: (state: Extraction) => Extraction) =>
    set((s) => ({ extraction: change(s.extraction) }));

  return {
    concepts: [],
    conceptsFailed: false,
    memory: {},
    memoryFailed: false,
    marks: {},
    draft: null,
    extraction: IDLE,
    added: null,

    loadConcepts: async () => {
      const seq = ++conceptsSeq;
      try {
        const concepts = (await listConcepts()) ?? [];
        if (seq === conceptsSeq) set({ concepts, conceptsFailed: false });
      } catch {
        if (seq === conceptsSeq) set({ conceptsFailed: true });
      }
    },

    loadMemory: async () => {
      const seq = ++memorySeq;
      const ids = get().concepts.map((concept) => concept.id);
      try {
        const rows: ConceptMemory[] = [];
        for (let i = 0; i < ids.length; i += MEMORY_CHUNK) {
          rows.push(...((await conceptMemory(ids.slice(i, i + MEMORY_CHUNK))) ?? []));
        }
        if (seq === memorySeq) {
          set({
            memory: Object.fromEntries(rows.map((row) => [row.id, row])),
            memoryFailed: false,
          });
        }
      } catch {
        if (seq === memorySeq) set({ memoryFailed: true });
      }
    },

    loadMarks: async (documentId) => {
      try {
        const marks = (await conceptMarks(documentId)) ?? [];
        set((s) => ({ marks: { ...s.marks, [documentId]: marks } }));
      } catch {
        set((s) => ({ marks: { ...s.marks, [documentId]: [] } }));
      }
    },

    loadDraft: async (documentId) => {
      const seq = ++draftSeq;
      set({ draft: null });
      try {
        const draft = await loadConceptDraft(documentId);
        if (seq === draftSeq) set({ draft: draft ?? null });
      } catch {
        if (seq === draftSeq) set({ draft: null });
      }
    },

    plan: async (documentId) => {
      const seq = ++planSeq;
      set({ added: null, extraction: { ...IDLE, status: 'planning', documentId } });
      try {
        const plan = await planExtraction(documentId);
        if (seq !== planSeq) return;
        if (plan) setExtraction((s) => ({ ...s, plan }));
        else set({ extraction: IDLE });
      } catch (error) {
        if (seq === planSeq) setExtraction((s) => ({ ...s, error: errorCode(error) }));
      }
    },

    closePlan: () => {
      planSeq += 1;
      if (get().extraction.status === 'planning') set({ extraction: IDLE });
    },

    start: async () => {
      const { status, documentId, plan } = get().extraction;
      if (!documentId || !plan?.model || (status !== 'planning' && status !== 'error')) return;
      const requestId = crypto.randomUUID();
      const current = () => get().extraction.requestId === requestId;
      // A draft load that began before this run must not overwrite it.
      draftSeq += 1;
      set({
        extraction: { ...IDLE, status: 'running', documentId, requestId, plan, parts: plan.parts },
      });
      try {
        let draft = await extractConcepts(documentId, requestId, (event) => {
          if (current()) setExtraction((s) => applyEvent(s, event));
        });
        if (!current()) return;
        if (draft && !draft.finished && draft.candidates.length === 0) {
          // Stopped before any part finished: the backend kept the earlier draft, if any.
          draft = await loadConceptDraft(documentId).catch(() => null);
          if (!current()) return;
          if (!draft) {
            set({ extraction: IDLE, draft: null });
            return;
          }
        }
        setExtraction((s) => ({ ...(draft ? mergeDraft(s, draft) : s), status: 'review' }));
        set({ draft });
      } catch (error) {
        const code = errorCode(error);
        const saved = await loadConceptDraft(documentId).catch(() => null);
        if (!current()) return;
        setExtraction((s) => ({
          ...(saved ? mergeDraft(s, saved) : s),
          status: 'error',
          error: code,
        }));
        set({ draft: saved });
      }
    },

    stop: async () => {
      const { status, requestId } = get().extraction;
      if (status === 'running' && requestId) await cancelExtraction(requestId).catch(() => null);
    },

    openDraft: () => {
      const { draft } = get();
      if (draft) set({ added: null, extraction: fromDraft(draft) });
    },

    dismiss: () => set({ extraction: IDLE }),

    toggle: (key) => setExtraction((s) => toggleItem(s, key)),
    edit: (key, patch) => setExtraction((s) => editItem(s, key, patch)),
    select: (key, origin = 'row') =>
      setExtraction((s) => ({ ...s, selectedKey: key, selectOrigin: origin })),

    save: async () => {
      const { documentId, items, status } = get().extraction;
      const accepted = acceptedConcepts(items);
      if (!documentId || accepted.length === 0) return;
      if (status !== 'review' && status !== 'error') return;
      setExtraction((s) => ({ ...s, status: 'saving', error: null }));
      const sameNote = () => get().extraction.documentId === documentId;
      try {
        await saveConcepts(documentId, accepted);
      } catch (error) {
        if (sameNote()) {
          setExtraction((s) => ({ ...s, status: 'review', error: errorCode(error) }));
        }
        return;
      }
      if (sameNote()) {
        set({ extraction: IDLE, draft: null, added: { documentId, count: accepted.length } });
      }
      // The concepts were saved even if the reader has moved on.
      await Promise.all([get().loadConcepts(), get().loadMarks(documentId)]);
    },

    discard: async () => {
      const { documentId } = get().extraction;
      if (!documentId) return;
      try {
        await discardConceptDraft(documentId);
      } catch (error) {
        if (get().extraction.documentId === documentId) {
          setExtraction((s) => ({ ...s, error: errorCode(error) }));
        }
        return;
      }
      if (get().extraction.documentId === documentId) set({ extraction: IDLE, draft: null });
    },

    reset: () => {
      const { status, requestId } = get().extraction;
      planSeq += 1;
      draftSeq += 1;
      if (status === 'running' && requestId) void cancelExtraction(requestId).catch(() => null);
      set({ extraction: IDLE, draft: null, added: null });
    },
  };
});
