import { useEffect, useState } from 'react';

interface Loaded<T> {
  /** The newest answer; while `fresh` is false it belongs to an earlier question. */
  data: T | null;
  /** `data` or `error` answers what is asked now. */
  fresh: boolean;
  /** What the call was rejected with. */
  error: unknown;
  reload: () => void;
}

/** Asks again whenever `key` changes; `key` stands for everything `ask` reads. Null asks nothing. */
export function useLoaded<T>(key: string | null, ask: () => Promise<T | null>): Loaded<T> {
  const [turn, setTurn] = useState(0);
  const asked = key === null ? null : `${turn} ${key}`;
  const [answer, setAnswer] = useState<{ asked: string; data: T | null; error: unknown }>();
  useEffect(() => {
    if (asked === null) return;
    let current = true;
    ask().then(
      (data) => current && setAnswer({ asked, data, error: undefined }),
      (error: unknown) => current && setAnswer({ asked, data: null, error }),
    );
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ask` is covered by `key`
  }, [asked]);
  const fresh = asked !== null && answer?.asked === asked;
  return {
    data: key === null ? null : (answer?.data ?? null),
    fresh,
    error: fresh ? answer?.error : undefined,
    reload: () => setTurn((n) => n + 1),
  };
}
