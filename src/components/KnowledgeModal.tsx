import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
import type { KnowledgeDocument } from '../types/chat';
import type { RagState } from '../hooks/useRagStatus';
import {
  addKnowledgeDocument,
  db,
  deleteKnowledgeDocument,
  RULE_CHUNK_LIMIT,
} from '../db/ragDb';

interface Props {
  ragStatus: RagState;
  chunkCount: number;
  progress: { current: number; total: number };
  ragError: string | null;
  reindex: () => Promise<void>;
  onClose: () => void;
}

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_CONTENT_CHARS = 1_000_000;
const field =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-accent';

export default function KnowledgeModal(p: Props) {
  const documents = useLiveQuery(
    () => db.documents.orderBy('updatedAt').reverse().toArray(),
    [],
    [] as KnowledgeDocument[],
  );
  const [name, setName] = useState('');
  const [type, setType] = useState<KnowledgeDocument['type']>('data');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const indexing = p.ragStatus === 'indexing';
  const disabled = indexing || busy;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') p.onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [p.onClose]);

  const readFile = async (file: File) => {
    setError(null);
    if (file.size > MAX_FILE_BYTES) {
      setError('That file is larger than 2 MB. Paste a smaller excerpt instead.');
      return;
    }
    try {
      const text = (await file.text()).replace(/^\uFEFF/, '');
      if (text.length > MAX_CONTENT_CHARS) {
        setError('That file is too large. Keep it under 1 million characters.');
        return;
      }
      setContent(text);
      setName(file.name.replace(/\.(md|markdown|txt)$/i, '').slice(0, 120));
    } catch {
      setError('Could not read that file.');
    }
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void readFile(file);
  };

  const add = async () => {
    if (!content.trim()) {
      setError('Paste some text or upload a file first.');
      return;
    }
    if (content.length > MAX_CONTENT_CHARS) {
      setError('The document is too large. Keep it under 1 million characters.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await addKnowledgeDocument({
        name: (name.trim() || 'Untitled document').slice(0, 120),
        type,
        content: content.trim(),
      });
      setName('');
      setContent('');
      setType('data');
      await p.reindex();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (doc: KnowledgeDocument) => {
    if (doc.id == null) return;
    if (!window.confirm(`Delete "${doc.name}" and rebuild the index?`)) return;

    setBusy(true);
    setError(null);
    try {
      await deleteKnowledgeDocument(doc.id);
      await p.reindex();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const statusText = indexing
    ? p.progress.total > 0
      ? `Indexing ${p.progress.current} of ${p.progress.total} chunks…`
      : 'Loading knowledge files…'
    : p.ragStatus === 'error'
      ? 'Index build failed'
      : `${p.chunkCount} chunks ready`;

  const progressPct =
    p.progress.total > 0 ? Math.round((p.progress.current / p.progress.total) * 100) : 0;

  const statusTone =
    indexing ? 'border-line bg-paper' : p.ragStatus === 'error' ? 'border-danger/40 bg-danger/5' : 'border-accent/30 bg-accent-soft';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="knowledge-title"
      onClick={p.onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-line bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="rounded-lg bg-accent-soft p-2 text-accent">
              <BookOpen size={18} />
            </span>
            <div>
              <h2 id="knowledge-title" className="text-lg font-semibold">
                Knowledge base
              </h2>
              <p className="text-xs text-muted">Answers are grounded in what gets indexed here</p>
            </div>
          </div>
          <button
            onClick={p.onClose}
            aria-label="Close knowledge base"
            className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-5">
          <div className={`rounded-xl border p-3.5 text-sm ${statusTone}`} aria-live="polite">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium">{statusText}</span>
              {indexing && <Loader2 size={15} className="animate-spin text-accent" />}
            </div>
            {p.ragStatus === 'error' && p.ragError && (
              <p className="mt-1 text-xs text-danger">{p.ragError}</p>
            )}
            {indexing && p.progress.total > 0 && (
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full rounded-full bg-accent transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
            <p className="mt-2 text-xs text-muted">
              Files in <code className="rounded bg-surface px-1">public/rag-data</code> are indexed
              automatically, together with the documents below. Everything stays in this browser.
            </p>
            <button
              onClick={() => void p.reindex()}
              disabled={disabled}
              className="mt-3 inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm hover:border-accent disabled:opacity-50"
            >
              {indexing && <Loader2 size={14} className="animate-spin" />}
              Rebuild index
            </button>
          </div>

          <section>
            <h3 className="text-sm font-semibold">Add a document</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_12rem]">
              <label className="block text-xs font-medium text-muted">
                Name
                <input
                  className={`${field} mt-1`}
                  value={name}
                  maxLength={120}
                  placeholder="Shipping policy"
                  autoFocus
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="block text-xs font-medium text-muted">
                Type
                <select
                  className={`${field} mt-1`}
                  value={type}
                  onChange={(e) => setType(e.target.value as KnowledgeDocument['type'])}
                >
                  <option value="data">Knowledge</option>
                  <option value="rules">Rules / instructions</option>
                </select>
              </label>
            </div>
            {type === 'rules' && (
              <p className="mt-1 text-xs text-muted">
                Rule chunks are always included in the prompt (up to {RULE_CHUNK_LIMIT} chunks),
                even when they do not match the question.
              </p>
            )}

            <textarea
              className={`${field} mt-3 resize-y font-mono`}
              rows={6}
              value={content}
              placeholder="Paste markdown or plain text. Use ## headings to control chunking."
              onChange={(e) => setContent(e.target.value)}
            />

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                onClick={() => void add()}
                disabled={disabled || !content.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-40"
              >
                {busy || indexing ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Plus size={14} />
                )}
                {indexing ? 'Indexing…' : busy ? 'Saving…' : 'Add & index'}
              </button>
              <button
                onClick={() => fileRef.current?.click()}
                disabled={disabled}
                className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm hover:border-accent disabled:opacity-40"
              >
                <Upload size={14} /> Upload .md or .txt
              </button>
              <span className="text-xs text-muted">{content.length.toLocaleString()} chars</span>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".md,.markdown,.txt,text/plain,text/markdown"
              className="hidden"
              onChange={onFile}
            />
            {error && (
              <p className="mt-2 text-sm text-danger" role="alert">
                {error}
              </p>
            )}
          </section>

          <section>
            <h3 className="text-sm font-semibold">
              Your documents
              {documents.length > 0 && (
                <span className="ml-1 font-normal text-muted">({documents.length})</span>
              )}
            </h3>
            {documents.length === 0 ? (
              <p className="mt-1 text-xs text-muted">
                Nothing added yet. The bundled sample files are still searchable.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
                {documents.map((doc) => (
                  <li key={doc.id} className="px-3 py-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">{doc.name}</span>
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${
                              doc.type === 'rules'
                                ? 'bg-accent-soft text-accent'
                                : 'bg-paper text-muted'
                            }`}
                          >
                            {doc.type === 'rules' ? 'Rules' : 'Knowledge'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          {doc.content.length.toLocaleString()} chars · added{' '}
                          {new Date(doc.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        onClick={() => void remove(doc)}
                        disabled={disabled}
                        aria-label={`Delete ${doc.name}`}
                        className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-danger disabled:opacity-40"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-muted hover:text-ink">
                        Preview
                      </summary>
                      <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-paper p-2 text-xs text-muted">
                        {doc.content.slice(0, 4000)}
                        {doc.content.length > 4000 ? '\n…' : ''}
                      </pre>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="flex justify-end border-t border-line px-5 py-3">
          <button
            onClick={p.onClose}
            className="rounded-lg px-4 py-2 text-sm font-medium text-ink hover:bg-paper"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
