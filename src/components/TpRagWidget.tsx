import { useState } from 'react';
import { apiQueryStream, RAG_API_BASE } from '../services/ragApi';

export default function TpRagWidget() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const ask = async () => {
    if (!q.trim() || loading) return;
    setLoading(true);
    setErr(null);
    setAnswer('');
    try {
      await apiQueryStream(
        { question: q.trim(), framework: 'llamaindex', top_k: 4, use_rag: true, search_mode: 'dense' },
        (t) => setAnswer((p) => p + t),
      );
    } catch (e: any) {
      setErr(e?.message || `Failed to reach TP backend. Is it running at ${RAG_API_BASE}?`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="border-t border-line bg-surface px-3 py-2">
      <button onClick={() => setOpen((o) => !o)} className="text-xs text-muted hover:text-ink">
        {open ? '▾' : '▸'} Ask TP Backend RAG (optional)
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <div className="text-[11px] text-muted">Calls <code>POST /query/stream</code> on the Python backend (separate from browser RAG). Requires backend running.</div>
          <div className="flex gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask the TP knowledge base…" className="flex-1 rounded-lg border border-line bg-paper px-2 py-1.5 text-sm outline-none" onKeyDown={(e) => e.key === 'Enter' && void ask()} />
            <button onClick={() => void ask()} disabled={loading} className="rounded-lg bg-accent px-3 py-1.5 text-sm text-white disabled:opacity-50">{loading ? '…' : 'Ask'}</button>
          </div>
          {err && <div className="text-xs text-danger">{err}</div>}
          {answer && <div className="rounded-lg border border-line bg-paper p-2 text-sm whitespace-pre-wrap max-h-48 overflow-auto">{answer}</div>}
        </div>
      )}
    </div>
  );
}
