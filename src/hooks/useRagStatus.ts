import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/ragDb';
import { ingestRagData } from '../services/ragIngestion';

export type RagState = 'indexing' | 'ready' | 'error';

export function useRagStatus() {
  const [status, setStatus] = useState<RagState>('indexing');
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const chunkCount = useLiveQuery(() => db.chunks.count(), [], 0);
  const memoryCount = useLiveQuery(() => db.memories.count(), [], 0);

  const run = useCallback(async (force: boolean) => {
    setStatus('indexing');
    setError(null);
    setProgress({ current: 0, total: 0 });
    try {
      await ingestRagData({
        force,
        onProgress: (current, total) => setProgress({ current, total }),
      });
      setStatus('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void run(false); // auto-ingest on boot; skipped instantly when unchanged
  }, [run]);

  const reindex = useCallback(() => run(true), [run]);

  return { status, progress, error, chunkCount: chunkCount ?? 0, memoryCount: memoryCount ?? 0, reindex };
}
