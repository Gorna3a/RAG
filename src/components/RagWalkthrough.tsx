import { useState } from 'react';
import { Loader2, Play, Shield, Wifi, WifiOff } from 'lucide-react';
import { embedText } from '../services/embedder';
import { searchSimilarChunks, searchMemories, type RagMatch, type MemoryMatch } from '../db/ragDb';
import { buildSystemPrompt, resolveApiKey, streamChat } from '../services/llmClient';
import type { LlmConfig } from '../types/chat';

type Mode = 'offline' | 'online';
type Step = 'idle' | 'embed' | 'retrieve' | 'generate' | 'done';

interface Props {
  config: LlmConfig;
  onClose?: () => void;
}

export default function RagWalkthrough({ config }: Props) {
  const [mode, setMode] = useState<Mode>('offline');
  const [prompt, setPrompt] = useState('');
  const [step, setStep] = useState<Step>('idle');
  const [error, setError] = useState<string | null>(null);
  const [embeddingDim, setEmbeddingDim] = useState<number | null>(null);
  const [matches, setMatches] = useState<RagMatch[]>([]);
  const [memories, setMemories] = useState<MemoryMatch[]>([]);
  const [answer, setAnswer] = useState('');
  const [running, setRunning] = useState(false);

  const reset = () => {
    setStep('idle');
    setError(null);
    setEmbeddingDim(null);
    setMatches([]);
    setMemories([]);
    setAnswer('');
  };

  const run = async () => {
    const q = prompt.trim();
    if (!q || running) return;
    reset();
    setRunning(true);
    try {
      setStep('embed');
      const emb = await embedText(q);
      setEmbeddingDim(emb.length);

      setStep('retrieve');
      const m = await searchSimilarChunks(emb);
      setMatches(m);
      const mems = config.useMemory ? await searchMemories(emb, new Set()) : [];
      setMemories(mems);

      if (mode === 'offline') {
        setAnswer('Offline mode: retrieval is complete. Answer generation is shown here conceptually — to produce an LLM response, switch to Online mode and provide an API key (retrieval still runs offline).');
        setStep('done');
        return;
      }

      if (!resolveApiKey(config)) {
        setAnswer('Online mode requires an API key. Open Settings to add a free OpenRouter or Groq key, then run again.');
        setStep('done');
        return;
      }

      setStep('generate');
      let acc = '';
      await streamChat({
        config,
        signal: new AbortController().signal,
        messages: [
          { role: 'system', content: buildSystemPrompt(m, mems) },
          { role: 'user', content: q },
        ],
        onToken: (t) => {
          acc += t;
          setAnswer(acc);
        },
      });
      setStep('done');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep('done');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="border-b border-line bg-surface">
      <div className="mx-auto max-w-4xl px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="fg-kicker">RAG walkthrough</div>
            <h3 className="fg-display mt-1 text-lg">See RAG process your prompt step by step</h3>
          </div>
          <div className="flex rounded-lg border border-line p-0.5">
            <button
              onClick={() => setMode('offline')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs ${mode === 'offline' ? 'bg-accent text-white' : 'text-muted hover:bg-paper'}`}
            >
              <WifiOff size={14} /> Offline
            </button>
            <button
              onClick={() => setMode('online')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs ${mode === 'online' ? 'bg-accent text-white' : 'text-muted hover:bg-paper'}`}
            >
              <Wifi size={14} /> Online
            </button>
          </div>
        </div>

        <div className="mt-3 flex gap-2">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Type a prompt to illustrate (e.g., “What is RAG?”)"
            rows={2}
            className="flex-1 resize-y rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-accent"
          />
          <button
            onClick={() => void run()}
            disabled={running || !prompt.trim()}
            className="inline-flex h-10 items-center gap-2 self-end rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            Run
          </button>
        </div>

        {error && (
          <div className="mt-2 rounded-lg border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</div>
        )}

        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <div className={`rounded-lg border p-3 text-sm ${step === 'idle' ? 'border-line bg-paper' : 'border-accent/30 bg-accent-soft'}`}>
            <div className="font-mono text-[10px] uppercase tracking-widest text-muted">01 · Prompt</div>
            <div className="mt-2 whitespace-pre-wrap text-xs">{prompt.trim() || '—'}</div>
          </div>
          <div className={`rounded-lg border p-3 text-sm ${step === 'embed' ? 'border-accent/30 bg-accent-soft' : 'border-line bg-paper'}`}>
            <div className="font-mono text-[10px] uppercase tracking-widest text-muted">02 · Embed</div>
            <div className="mt-2 text-xs text-muted">
              {step === 'embed' && <span className="inline-flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Embedding…</span>}
              {step !== 'embed' && embeddingDim ? `Vector dim: ${embeddingDim} (MiniLM-L6-v2, offline cached)` : '—'}
            </div>
          </div>
          <div className={`rounded-lg border p-3 text-sm ${step === 'retrieve' ? 'border-accent/30 bg-accent-soft' : 'border-line bg-paper'}`}>
            <div className="font-mono text-[10px] uppercase tracking-widest text-muted">03 · Retrieve</div>
            <div className="mt-2 text-xs text-muted">
              {step === 'retrieve' && <span className="inline-flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Searching…</span>}
              {step !== 'retrieve' && (matches.length + memories.length) > 0
                ? `${matches.length} chunks, ${memories.length} memories`
                : '—'}
            </div>
          </div>
          <div className={`rounded-lg border p-3 text-sm ${step === 'generate' ? 'border-accent/30 bg-accent-soft' : 'border-line bg-paper'}`}>
            <div className="font-mono text-[10px] uppercase tracking-widest text-muted">04 · Generate</div>
            <div className="mt-2 text-xs text-muted">
              {step === 'generate' && <span className="inline-flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Generating…</span>}
              {step === 'done' && mode === 'offline' ? 'Offline: retrieval illustrated' : step === 'done' && mode === 'online' ? 'Online: response shown' : '—'}
            </div>
          </div>
        </div>

        {(matches.length > 0 || memories.length > 0) && (
          <div className="mt-3">
            <div className="flex items-center gap-2 text-xs font-medium text-muted"><Shield size={14} /> Retrieved context (used in the prompt)</div>
            <ul className="mt-2 space-y-2">
              {matches.slice(0, 4).map((m, i) => (
                <li key={i} className="rounded-lg border border-line bg-paper p-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{m.chunk.sourceFile}{m.chunk.isRule ? ' (rule)' : ''}</span>
                    <span className="font-mono text-[10px] text-muted">{(m.score * 100).toFixed(1)}%</span>
                  </div>
                  <div className="mt-1 whitespace-pre-wrap text-muted">{m.chunk.content.replace(/^\[RULE\]\s*/, '').slice(0, 220)}{m.chunk.content.length > 220 ? '…' : ''}</div>
                </li>
              ))}
              {memories.slice(0, 2).map((m, i) => (
                <li key={`m-${i}`} className="rounded-lg border border-line bg-paper p-2 text-xs">
                  <div className="flex items-center justify-between"><span className="font-medium">Past conversation</span><span className="font-mono text-[10px] text-muted">{(m.score * 100).toFixed(1)}%</span></div>
                  <div className="mt-1 whitespace-pre-wrap text-muted">{m.memory.content.slice(0, 220)}{m.memory.content.length > 220 ? '…' : ''}</div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {(answer || step === 'done') && (
          <div className="mt-3 rounded-lg border border-line bg-paper p-3 text-sm">
            <div className="font-mono text-[10px] uppercase tracking-widest text-muted">Output</div>
            <div className="mt-2 whitespace-pre-wrap text-sm">{answer || '—'}</div>
          </div>
        )}
      </div>
    </div>
  );
}
