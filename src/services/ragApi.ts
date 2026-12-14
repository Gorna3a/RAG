export const RAG_API_BASE = import.meta.env.VITE_RAG_API_BASE || 'http://127.0.0.1:8000';

export type Framework = 'llamaindex' | 'langchain';

export async function apiHealth(): Promise<{ status: string }> {
  const res = await fetch(`${RAG_API_BASE}/health`);
  if (!res.ok) throw new Error(`Health failed: ${res.status}`);
  return res.json();
}

export async function apiStats(framework: Framework) {
  const res = await fetch(`${RAG_API_BASE}/collections/stats?framework=${framework}`);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function apiReset(framework: Framework) {
  const res = await fetch(`${RAG_API_BASE}/reset?framework=${framework}`, { method: 'POST' });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function apiIngest(params: {
  framework: Framework;
  chunk_size: number;
  chunk_overlap: number;
  files?: File[];
}) {
  const fd = new FormData();
  fd.append('framework', params.framework);
  fd.append('chunk_size', String(params.chunk_size));
  fd.append('chunk_overlap', String(params.chunk_overlap));
  (params.files || []).forEach((f) => fd.append('files', f));
  const res = await fetch(`${RAG_API_BASE}/ingest`, { method: 'POST', body: fd });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(t || `Ingest failed (${res.status})`);
  }
  return res.json();
}

export async function apiQuery(body: {
  question: string;
  framework: Framework;
  top_k: number;
  use_rag: boolean;
  search_mode?: string;
}) {
  const res = await fetch(`${RAG_API_BASE}/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(t || `Query failed (${res.status})`);
  }
  return res.json();
}

export async function apiQueryStream(
  body: {
    question: string;
    framework: Framework;
    top_k: number;
    use_rag: boolean;
    search_mode?: string;
  },
  onToken: (t: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${RAG_API_BASE}/query/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const t = await res.text().catch(() => '');
    throw new Error(t || `Stream failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      let event: { delta?: string; done?: boolean; error?: string } | null = null;
      try {
        event = JSON.parse(data);
      } catch {
        // Backwards-compatible fallback for the old plain-text SSE format.
        if (data === '[DONE]') return;
        if (data.startsWith('[ERROR]')) throw new Error(data.replace('[ERROR]', '').trim());
        onToken(data);
        continue;
      }
      if (event?.error) throw new Error(event.error);
      if (event?.done) return;
      if (typeof event?.delta === 'string') onToken(event.delta);
    }
  }
}
