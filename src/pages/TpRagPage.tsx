import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { apiHealth, apiIngest, apiQuery, apiQueryStream, apiStats, RAG_API_BASE, type Framework } from '../services/ragApi';

type Step = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

const STEPS = [
  'Knowledge base',
  'Chunking',
  'Embeddings',
  'Storage (ChromaDB)',
  'Ask a question',
  'Augmentation',
  'Generation',
  'Experiments',
  'Quick quiz',
];

const EXAMPLE_QS = [
  'What is RAG?',
  'Why does chunking matter?',
  'What tools are used in this demo?',
  'What is knowledge representation in RAG?',
  'ما هو RAG؟',
];

const QUIZ_CORRECT = [1, 1, 0, 1];

// Canned data so the lab still teaches something when the Python backend is off.
const DEMO_RETRIEVED = [
  {
    rank: 1,
    id: 'demo-1',
    source: 'rag_overview_en.md',
    score: 0.86,
    text: 'Retrieval-Augmented Generation (RAG) combines information retrieval with text generation. It retrieves relevant passages from an external knowledge base and includes them in the prompt, which reduces hallucinations and provides sources.',
  },
  {
    rank: 2,
    id: 'demo-2',
    source: 'rag_overview_ar.md',
    score: 0.81,
    text: 'نظم الاسترجاع المعزز بالتوليد (RAG) تجمع بين البحث عن المعلومات وتوليد النص، وتسترجع مقاطع ذات صلة من قاعدة معرفة خارجية وتضيفها إلى المطالبة.',
  },
  {
    rank: 3,
    id: 'demo-3',
    source: 'knowledge_rep_en.md',
    score: 0.74,
    text: 'Knowledge representation in RAG decides how documents are chunked, embedded, indexed, and retrieved. The representation affects both recall and answer quality.',
  },
];

function demoAnswer(question: string): string {
  if (/[\u0600-\u06FF]/.test(question)) {
    return 'وضع العرض التجريبي: الخادم غير متصل. الاسترجاع المعزز بالتوليد (RAG) يجمع بين البحث عن المعلومات وتوليد النص: يسترجع النظام مقاطع ذات صلة من قاعدة معرفة خارجية ويضيفها إلى المطالبة قبل توليد الإجابة [1][2]. هذا يقلل الهلوسة ويوفر مصادر للإجابة.';
  }
  return 'Demo mode: the Python backend is offline. RAG (Retrieval-Augmented Generation) combines search with text generation: it retrieves relevant passages from an external knowledge base and adds them to the prompt before the model answers [1][2]. That reduces hallucinations and gives the answer traceable sources [1][2].';
}

function isNetworkError(error: any): boolean {
  const message = String(error?.message || error || '');
  return /failed to fetch|networkerror|load failed|fetch failed|econnrefused/i.test(message);
}

function demoResult(question: string, framework: Framework, useRagValue: boolean) {
  const answer = demoAnswer(question);
  const retrieved = useRagValue ? DEMO_RETRIEVED : [];
  return {
    demo: true,
    question,
    framework,
    use_rag: useRagValue,
    answer,
    retrieved,
    query_embedding_preview: [0.012, -0.034, 0.056, 0.078, -0.09, 0.011, 0.022, -0.033, 0.044, 0.055],
    augmented_prompt: useRagValue
      ? `You are a helpful assistant for a RAG learning demo. Answer ONLY from the provided context. Cite sources using [1], [2], etc.\n\n--- CONTEXT ---\n${DEMO_RETRIEVED.map((r) => `[${r.rank}] (source: ${r.source})\n${r.text}`).join('\n\n')}\n\n--- QUESTION ---\n${question}`
      : question,
  };
}

const BACKEND_HOST = RAG_API_BASE.replace(/^https?:\/\//, '');

export default function TpRagPage() {
  const [step, setStep] = useState<Step>(0);
  const [lang, setLang] = useState<'en' | 'ar'>('en');
  const [presentation, setPresentation] = useState(false);
  const [framework, setFramework] = useState<Framework>('llamaindex');
  const [chunkSize, setChunkSize] = useState(500);
  const [chunkOverlap, setChunkOverlap] = useState(100);
  const [backendStatus, setBackendStatus] = useState<'unknown' | 'ok' | 'down'>('unknown');
  const [ingestResult, setIngestResult] = useState<any>(null);
  const [ingesting, setIngesting] = useState(false);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [topK, setTopK] = useState(4);
  const [useRag, setUseRag] = useState(true);
  const [queryResult, setQueryResult] = useState<any>(null);
  const [queryLoading, setQueryLoading] = useState(false);
  const [streamAnswer, setStreamAnswer] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [stats, setStats] = useState<any>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  const checkHealth = async () => {
    try {
      await apiHealth();
      setBackendStatus('ok');
    } catch {
      setBackendStatus('down');
    }
  };

  // Check the backend as soon as the lab opens, so the status is never misleading.
  useEffect(() => {
    void checkHealth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch fresh counts whenever the storage step is opened or the collection changes.
  useEffect(() => {
    if (step !== 3) return;
    let cancelled = false;
    setStats(null);
    apiStats(framework)
      .then((s) => {
        if (!cancelled) {
          setStats(s);
          setBackendStatus('ok');
        }
      })
      .catch(() => {
        /* keep the backend-down banner; the step still shows ingest data */
      });
    return () => {
      cancelled = true;
    };
  }, [step, framework]);

  const doIngest = async (files?: FileList | null) => {
    setIngesting(true);
    setIngestError(null);
    try {
      const res = await apiIngest({
        framework,
        chunk_size: chunkSize,
        chunk_overlap: chunkOverlap,
        files: files ? Array.from(files) : [],
      });
      setIngestResult(res);
      const s = await apiStats(framework).catch(() => null);
      setStats(s);
      setBackendStatus('ok');
    } catch (e: any) {
      setIngestError(e?.message || 'Ingest failed');
      setBackendStatus('down');
    } finally {
      setIngesting(false);
    }
  };

  const doQuery = async (stream = false, ragOverride?: boolean) => {
    if (!question.trim()) return;
    const rag = ragOverride ?? useRag;
    setQueryLoading(true);
    setQueryResult(null);
    setStreamAnswer('');
    try {
      if (stream) {
        setStreaming(true);
        let acc = '';
        await apiQueryStream(
          { question, framework, top_k: topK, use_rag: rag, search_mode: 'dense' },
          (t) => {
            acc += t;
            setStreamAnswer(acc);
          },
        );
        setQueryResult({ question, use_rag: rag, framework, answer: acc, retrieved: [] });
        setQueryLoading(false);
        setStreaming(false);
        setBackendStatus('ok');
      } else {
        const res = await apiQuery({ question, framework, top_k: topK, use_rag: rag, search_mode: 'dense' });
        setQueryResult(res);
        setQueryLoading(false);
        setBackendStatus('ok');
      }
    } catch (e: any) {
      setQueryLoading(false);
      setStreaming(false);
      if (isNetworkError(e)) {
        // Backend unreachable: keep the lesson usable with a clearly-labelled canned result.
        setBackendStatus('down');
        const demo = demoResult(question, framework, rag);
        if (stream) {
          setStreamAnswer(demo.answer);
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        setQueryResult(demo);
      } else {
        setQueryResult({ error: e?.message || 'Query failed' });
      }
    }
  };

  const chunksPreview = useMemo(() => {
    if (!ingestResult?.chunks) return [];
    return ingestResult.chunks.slice(0, 12);
  }, [ingestResult]);

  const quizScore = useMemo(() => {
    let s = 0;
    for (let i = 0; i < QUIZ_CORRECT.length; i++) if (quizAnswers[i] === QUIZ_CORRECT[i]) s++;
    return s;
  }, [quizAnswers]);

  // Presentation mode: navigate steps with the arrow keys.
  useEffect(() => {
    if (!presentation) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      if (e.key === 'ArrowRight') setStep((s) => Math.min(8, s + 1) as Step);
      if (e.key === 'ArrowLeft') setStep((s) => Math.max(0, s - 1) as Step);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [presentation]);

  return (
    <div className={`min-h-screen bg-paper text-ink ${presentation ? 'text-lg' : ''}`} dir={dir}>
      <div className="mx-auto max-w-6xl px-4 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <div className="fg-kicker">TP · Interactive lab</div>
            <h1 className="fg-display text-2xl mt-2">Knowledge Representation in RAG — Interactive TP</h1>
            <p className="text-sm text-muted mt-1">Step through the pipeline visually. Backend API: <code className="bg-surface px-1 rounded">{RAG_API_BASE}</code></p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setLang((l) => (l === 'en' ? 'ar' : 'en'))} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs">{lang === 'en' ? 'العربية' : 'English'}</button>
            <button onClick={() => setPresentation((p) => !p)} className={`rounded-lg border px-3 py-1.5 text-xs ${presentation ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface'}`}>{presentation ? 'Exit presentation' : 'Presentation mode'}</button>
            <Link to="/" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs hover:border-accent">← Chat</Link>
          </div>
        </div>

        {/* Pipeline diagram */}
        {!presentation && (
          <div className="mb-4 rounded-xl border border-line bg-surface p-3">
            <div className="flex flex-wrap gap-2 text-xs">
              {['Docs', 'Chunk', 'Embed', 'Store', 'Retrieve', 'Augment', 'Generate'].map((label, i) => (
                <span key={label} className={`rounded-full px-3 py-1 border ${i === Math.min(step, 6) ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted'}`}>{label}</span>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 mb-4">
          <button disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1) as Step)} className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm disabled:opacity-40"><ChevronLeft size={16} /> Back</button>
          <div className="text-sm font-medium">{step + 1}/9 — {STEPS[step]}</div>
          <button disabled={step === 8} onClick={() => setStep((s) => Math.min(8, s + 1) as Step)} className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm disabled:opacity-40">Next <ChevronRight size={16} /></button>
        </div>

        {backendStatus === 'down' && (
          <div className="mb-4 rounded-lg border border-warm/40 bg-warm-soft px-3 py-2 text-sm flex items-start gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> Backend not reachable at <code className="bg-surface px-1 rounded">{BACKEND_HOST}</code>. Start it: <code className="bg-surface px-1 rounded">cd rag-backend &amp;&amp; uvicorn main:app --port {BACKEND_HOST.split(':')[1] || '8000'}</code>. Queries fall back to demo mode.</div>
        )}

        <div className="rounded-2xl border border-line bg-surface p-5">
          {/* Step 0: Knowledge base */}
          {step === 0 && (
            <div className="space-y-4">
              <h2 className="fg-display text-xl">1) Knowledge base</h2>
              <p className="text-sm text-muted">Pick sample documents (loaded from <code>rag-backend/sample_docs</code>) or upload your own. The backend ingests them into ChromaDB.</p>
              <div className="flex flex-wrap gap-2 items-center">
                <button onClick={checkHealth} className="rounded-lg border border-line px-3 py-2 text-sm">Check backend health</button>
                <span className="text-xs text-muted">Status: {backendStatus}</span>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="block text-sm">Framework
                  <select value={framework} onChange={(e) => setFramework(e.target.value as Framework)} className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm">
                    <option value="llamaindex">LlamaIndex (collection)</option>
                    <option value="langchain">LangChain (collection)</option>
                  </select>
                </label>
                <div className="text-sm">Sample docs (English/Arabic) are included in the backend repo.</div>
              </div>
              <div>
                <label className="block text-sm font-medium">Upload files (optional, .md/.txt)</label>
                <input id="tp-files" type="file" multiple accept=".md,.txt,text/plain,text/markdown" className="mt-1 block text-sm" />
              </div>
              <button onClick={() => { const el = document.getElementById('tp-files') as HTMLInputElement | null; doIngest(el?.files); }} disabled={ingesting} className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-50">
                {ingesting && <Loader2 size={14} className="animate-spin" />} Ingest into ChromaDB
              </button>
              {ingestError && <div className="text-sm text-danger">{ingestError}</div>}
              {ingestResult && <div className="text-sm text-muted">Ingested <b>{ingestResult.chunk_count}</b> chunks into <code>{ingestResult.collection}</code> (dim {ingestResult.embedding_dim}, model: {ingestResult.embedding_model}).</div>}
            </div>
          )}

          {/* Step 1: Chunking */}
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="fg-display text-xl">2) Chunking</h2>
              <p className="text-sm text-muted">Adjust chunk size and overlap, then re-ingest to see how the document is split.</p>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="text-sm">Chunk size: <b>{chunkSize}</b></label>
                  <input type="range" min={100} max={1500} step={50} value={chunkSize} onChange={(e) => setChunkSize(Number(e.target.value))} className="w-full" />
                </div>
                <div>
                  <label className="text-sm">Overlap: <b>{chunkOverlap}</b></label>
                  <input type="range" min={0} max={400} step={10} value={Math.min(chunkOverlap, chunkSize - 1)} onChange={(e) => setChunkOverlap(Number(e.target.value))} className="w-full" />
                </div>
              </div>
              <button onClick={() => doIngest()} disabled={ingesting} className="rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-50">{ingesting ? 'Ingesting…' : 'Re-ingest with these settings'}</button>
              {chunksPreview.length > 0 && (
                <div className="space-y-2">
                  <div className="text-sm font-medium">Preview (first {chunksPreview.length} chunks)</div>
                  <div className="grid gap-2 md:grid-cols-2">
                    {chunksPreview.map((c: any, i: number) => (
                      <div key={c.id || i} className="rounded-lg border border-line bg-paper p-2 text-xs">
                        <div className="font-mono text-[10px] text-muted">#{i + 1} · {c.source} · chars {c.start}–{c.end}</div>
                        <div className="mt-1 whitespace-pre-wrap line-clamp-4">{c.text}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 2: Embeddings */}
          {step === 2 && (
            <div className="space-y-4">
              <h2 className="fg-display text-xl">3) Embeddings</h2>
              <p className="text-sm text-muted">Each chunk becomes a vector (numbers). The backend returns a 2D PCA projection for visualization. Similar chunks tend to appear near each other.</p>
              {ingestResult?.projection_2d?.length ? (
                <div className="rounded-xl border border-line bg-paper p-4">
                  <div className="text-xs text-muted mb-2">2D projection (PCA) of chunk embeddings — hover a point to see its source and a chunk preview.</div>
                  <svg viewBox="0 0 600 320" className="w-full h-64 bg-surface rounded-lg border border-line">
                    {(() => {
                      const pts = ingestResult.projection_2d as any[];
                      const xs = pts.map((p) => p.x);
                      const ys = pts.map((p) => p.y);
                      const minX = Math.min(...xs), maxX = Math.max(...xs) || 1;
                      const minY = Math.min(...ys), maxY = Math.max(...ys) || 1;
                      return pts.map((p, i) => {
                        const x = 30 + ((p.x - minX) / (maxX - minX || 1)) * 540;
                        const y = 290 - ((p.y - minY) / (maxY - minY || 1)) * 260;
                        return <circle key={p.id || i} cx={x} cy={y} r={5} fill="#0e6b63" opacity={0.8}><title>{(p.source || '') + '\n' + (ingestResult.chunks?.find((c: any) => c.id === p.id)?.text || '').slice(0, 120)}</title></circle>;
                      });
                    })()}
                  </svg>
                  <div className="mt-2 text-xs text-muted">Embedding model: {ingestResult.embedding_model} (dim {ingestResult.embedding_dim}).</div>
                </div>
              ) : (
                <div className="text-sm text-muted">Ingest documents first to see the embedding plot.</div>
              )}
            </div>
          )}

          {/* Step 3: Storage */}
          {step === 3 && (
            <div className="space-y-4">
              <h2 className="fg-display text-xl">4) Storage in ChromaDB</h2>
              <p className="text-sm text-muted">Chunks + embeddings + metadata are stored in a Chroma collection. Switch framework to compare collections.</p>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-line bg-paper p-3 text-sm">
                  <div className="font-medium">Stats</div>
                  <div className="mt-2 text-xs text-muted space-y-1">
                    <div>Framework: <b>{framework}</b></div>
                    <div>Collection: <b>{stats?.collection || ingestResult?.collection || '—'}</b></div>
                    <div>Chunks: <b>{stats?.chunk_count ?? ingestResult?.chunk_count ?? '—'}</b></div>
                    <div>Embedding dim: <b>{stats?.embedding_dim ?? ingestResult?.embedding_dim ?? '—'}</b></div>
                    <div>Model: <b>{stats?.embedding_model ?? ingestResult?.embedding_model ?? '—'}</b></div>
                  </div>
                  <button onClick={async () => { try { const s = await apiStats(framework); setStats(s); } catch (e: any) { setIngestError(e?.message); } }} className="mt-3 rounded-lg border border-line px-3 py-1.5 text-xs">Refresh stats</button>
                </div>
                <div className="rounded-lg border border-line bg-paper p-3 text-sm">
                  <div className="font-medium">Animation (conceptual)</div>
                  <p className="mt-2 text-xs text-muted">In a real flow, each chunk is embedded and upserted into Chroma. Here we show the stored counts after ingest/reset.</p>
                </div>
              </div>
            </div>
          )}

          {/* Step 4: Ask */}
          {step === 4 && (
            <div className="space-y-4">
              <h2 className="fg-display text-xl">5) Ask a question</h2>
              <p className="text-sm text-muted">Ask a question. The query is embedded, top-k chunks are retrieved from Chroma, then sent to the LLM (OpenRouter).</p>
              <div className="flex flex-wrap gap-2">
                {EXAMPLE_QS.map((q) => (
                  <button key={q} onClick={() => setQuestion(q)} className="rounded-full border border-line bg-paper px-3 py-1 text-xs hover:border-accent">{q}</button>
                ))}
              </div>
              <textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={2} className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm" placeholder="Type your question…" />
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <label>top_k: <b>{topK}</b><input type="range" min={1} max={8} value={topK} onChange={(e) => setTopK(Number(e.target.value))} className="ml-2 align-middle" /></label>
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={useRag} onChange={(e) => setUseRag(e.target.checked)} /> Use RAG</label>
                <select value={framework} onChange={(e) => setFramework(e.target.value as Framework)} className="rounded-lg border border-line bg-paper px-2 py-1 text-sm">
                  <option value="llamaindex">LlamaIndex collection</option>
                  <option value="langchain">LangChain collection</option>
                </select>
                <button onClick={() => void doQuery(false)} disabled={queryLoading || streaming} className="rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-50">{queryLoading && !streaming ? 'Querying…' : 'Run query'}</button>
              </div>
              {queryResult?.error && <div className="text-sm text-danger">{queryResult.error}</div>}
              {queryResult?.demo && (
                <div className="rounded-lg border border-warm/40 bg-warm-soft px-3 py-2 text-xs flex items-start gap-2"><AlertTriangle size={14} className="mt-0.5 shrink-0" /> Demo mode: the backend is offline, so this answer and these chunks are canned examples — not live retrieval.</div>
              )}
              {queryResult && !queryResult.error && (
                <div className="space-y-3">
                  <div className="text-xs text-muted">Query embedding preview (first 10 dims): <code className="bg-paper px-1 rounded">{JSON.stringify(queryResult.query_embedding_preview)}</code></div>
                  {queryResult.retrieved?.length > 0 && (
                    <div>
                      <div className="text-sm font-medium mb-2">Retrieved chunks (ranked)</div>
                      <ul className="space-y-2">
                        {queryResult.retrieved.map((r: any) => (
                          <li key={r.id} className="rounded-lg border border-line bg-paper p-3 text-sm">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium">[{r.rank}] {r.source}</span>
                              <span className="font-mono text-xs text-muted">{(r.score * 100).toFixed(1)}%</span>
                            </div>
                            <div className="mt-1 h-1.5 w-full bg-surface rounded"><div className="h-full bg-accent rounded" style={{ width: `${Math.max(0, Math.min(100, r.score * 100))}%` }} /></div>
                            <p className="mt-2 text-xs text-muted whitespace-pre-wrap">{r.text.slice(0, 400)}{r.text.length > 400 ? '…' : ''}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Step 5: Augmentation */}
          {step === 5 && (
            <div className="space-y-4">
              <h2 className="fg-display text-xl">6) Augmentation</h2>
              <p className="text-sm text-muted">This is the exact prompt structure sent to the LLM (color-coded blocks conceptually).</p>
              {queryResult?.augmented_prompt ? (
                <div className="space-y-2">
                  <div className="rounded-lg border-l-4 border-accent bg-accent-soft p-3 text-sm"><div className="font-mono text-[10px] uppercase text-accent mb-1">System / instructions</div><div className="whitespace-pre-wrap text-xs">Answer ONLY from context, say “I don’t know…” if missing, cite [1],[2]…</div></div>
                  <div className="rounded-lg border-l-4 border-warm bg-warm-soft p-3 text-sm"><div className="font-mono text-[10px] uppercase text-warm mb-1">Retrieved context</div><div className="whitespace-pre-wrap text-xs max-h-64 overflow-auto">{queryResult.retrieved?.map((r: any) => `[${r.rank}] (${r.source})\n${r.text}`).join('\n\n') || '(none — use_rag false)'}</div></div>
                  <div className="rounded-lg border-l-4 border-ink bg-paper p-3 text-sm"><div className="font-mono text-[10px] uppercase text-muted mb-1">Question</div><div className="whitespace-pre-wrap text-xs">{queryResult.question}</div></div>
                  <details className="rounded-lg border border-line bg-surface p-2">
                    <summary className="cursor-pointer text-sm">Raw augmented prompt</summary>
                    <pre className="mt-2 whitespace-pre-wrap text-xs text-muted max-h-96 overflow-auto">{queryResult.augmented_prompt}</pre>
                  </details>
                </div>
              ) : (
                <div className="text-sm text-muted">Run a query in step 5 to see the augmented prompt.</div>
              )}
            </div>
          )}

          {/* Step 6: Generation */}
          {step === 6 && (
            <div className="space-y-4">
              <h2 className="fg-display text-xl">7) Generation</h2>
              <p className="text-sm text-muted">Streamed answer from OpenRouter. Compare “Without RAG” vs “With RAG”.</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => { setUseRag(false); void doQuery(true, false); }} disabled={streaming || queryLoading || !question.trim()} className="rounded-lg border border-line px-3 py-2 text-sm disabled:opacity-50">Generate WITHOUT RAG (stream)</button>
                <button onClick={() => { setUseRag(true); void doQuery(true, true); }} disabled={streaming || queryLoading || !question.trim()} className="rounded-lg bg-accent px-3 py-2 text-sm text-white disabled:opacity-50">Generate WITH RAG (stream)</button>
              </div>
              {queryResult?.demo && (
                <div className="rounded-lg border border-warm/40 bg-warm-soft px-3 py-2 text-xs">Demo mode: generated locally because the backend is offline.</div>
              )}
              {streaming && (
                <div className="rounded-lg border border-line bg-paper p-3 text-sm whitespace-pre-wrap">{streamAnswer}<span className="inline-block w-2 h-4 bg-accent animate-pulse ml-0.5" /></div>
              )}
              {queryResult?.answer && !streaming && (
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-line bg-paper p-3">
                    <div className="text-xs font-mono uppercase text-muted mb-2">Streamed answer</div>
                    <div className="text-sm whitespace-pre-wrap">{queryResult.answer}</div>
                  </div>
                  <div className="rounded-lg border border-line bg-paper p-3">
                    <div className="text-xs font-mono uppercase text-muted mb-2">Notes</div>
                    <p className="text-xs text-muted">Citations like [1] refer to retrieved chunks shown in step 5. If the backend is down, the lab switches to a clearly-labelled demo answer so the comparison still works.</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 7: Experiments */}
          {step === 7 && (
            <div className="space-y-4">
              <h2 className="fg-display text-xl">8) Experiments</h2>
              <p className="text-sm text-muted">Change settings and re-run: chunk size/overlap (re-ingest), top_k, framework, use_rag.</p>
              <ul className="list-disc pl-5 text-sm text-muted space-y-1">
                <li>Smaller chunks → more precise retrieval, risk of missing context.</li>
                <li>Larger chunks → more context, risk of noise.</li>
                <li>Higher top_k → more context but can overwhelm the model.</li>
                <li>Toggle framework (LlamaIndex vs LangChain collections) to compare stored/indexed sets in this demo setup.</li>
              </ul>
              <div className="text-xs text-muted">Tip: go back to Step 2 to change chunking and re-ingest, Step 5 to change top_k/framework and re-query.</div>
            </div>
          )}

          {/* Step 8: Quiz */}
          {step === 8 && (
            <div className="space-y-4">
              <h2 className="fg-display text-xl">9) Quick quiz</h2>
              {[{
                q: 'RAG mainly helps by…',
                opts: ['Increasing model parameters', 'Retrieving external context at query time', 'Training faster'],
              }, {
                q: 'Chunk overlap is used to…',
                opts: ['Reduce storage', 'Reduce boundary information loss', 'Speed up embeddings only'],
              }, {
                q: 'ChromaDB in this demo is used for…',
                opts: ['Storing vectors + metadata for retrieval', 'Running the LLM', 'Creating the UI'],
              }, {
                q: '“Without RAG” means…',
                opts: ['No internet', 'The LLM answers without retrieved context', 'No embeddings used anywhere ever'],
              }].map((item, idx) => (
                <div key={idx} className="rounded-lg border border-line bg-paper p-3">
                  <div className="text-sm font-medium">{idx + 1}. {item.q}</div>
                  <div className="mt-2 space-y-1">
                    {item.opts.map((opt, oi) => (
                      <label key={oi} className="flex items-center gap-2 text-sm">
                        <input type="radio" name={`q${idx}`} checked={quizAnswers[idx] === oi} onChange={() => setQuizAnswers((a) => ({ ...a, [idx]: oi }))} />
                        {opt}
                        {quizSubmitted && oi === QUIZ_CORRECT[idx] && <span className="font-semibold text-accent">✓</span>}
                        {quizSubmitted && quizAnswers[idx] === oi && oi !== QUIZ_CORRECT[idx] && <span className="font-semibold text-danger">✗</span>}
                      </label>
                    ))}
                  </div>
                  {quizSubmitted && (
                    <div className="mt-2 text-xs text-muted">
                      {quizAnswers[idx] === QUIZ_CORRECT[idx] ? 'Correct.' : `Correct answer: ${item.opts[QUIZ_CORRECT[idx]]}`}
                    </div>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-3">
                <button onClick={() => setQuizSubmitted(true)} className="rounded-lg bg-accent px-4 py-2 text-sm text-white">Submit quiz</button>
                {quizSubmitted && (
                  <button onClick={() => { setQuizAnswers({}); setQuizSubmitted(false); }} className="rounded-lg border border-line px-3 py-2 text-sm">Try again</button>
                )}
                {quizSubmitted && <div className="text-sm">Score: <b>{quizScore}/4</b></div>}
              </div>
            </div>
          )}
        </div>

        {!presentation && (
          <div className="mt-4 text-xs text-muted">
            Demo script (suggested): start backend → Step 0 ingest sample docs → Step 2 adjust chunking → Step 5 ask “What is RAG?” with RAG on → Step 6 compare with/without RAG → Step 7 toggle framework/top_k.
          </div>
        )}
      </div>
    </div>
  );
}
