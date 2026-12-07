import { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { LlmConfig } from '../types/chat';
import type { RagState } from '../hooks/useRagStatus';
import { PROVIDERS } from '../services/llmClient';

interface Props {
  config: LlmConfig;
  ragStatus: RagState;
  chunkCount: number;
  progress: { current: number; total: number };
  ragError: string | null;
  memoryCount: number;
  onClearMemory: () => void;
  onSave: (cfg: LlmConfig) => void;
  onReindex: () => void;
  onOpenKnowledge: () => void;
  onClose: () => void;
}

export default function SettingsModal(p: Props) {
  const [draft, setDraft] = useState<LlmConfig>(p.config);
  const provider = PROVIDERS[draft.provider];
  const indexing = p.ragStatus === 'indexing';

  const changeProvider = (next: LlmConfig['provider']) => {
    const wasDefault = draft.model === PROVIDERS[draft.provider].defaultModel || !draft.model;
    setDraft({
      ...draft,
      provider: next,
      model: wasDefault ? PROVIDERS[next].defaultModel : draft.model,
    });
  };

  const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-accent';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={p.onClose}
    >
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 id="settings-title" className="text-lg font-semibold">
            Settings
          </h2>
          <button onClick={p.onClose} aria-label="Close settings" className="rounded p-1 hover:bg-paper">
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <label className="block text-sm font-medium">
            Provider
            <select
              className={`${field} mt-1`}
              value={draft.provider}
              onChange={(e) => changeProvider(e.target.value as LlmConfig['provider'])}
            >
              {Object.entries(PROVIDERS).map(([id, v]) => (
                <option key={id} value={id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-medium">
            API key
            <input
              type="password"
              autoComplete="off"
              className={`${field} mt-1`}
              value={draft.apiKey}
              placeholder="Paste your free key"
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
            />
            <span className="mt-1 block text-xs font-normal text-muted">
              Stored only in this browser.{' '}
              <a className="text-accent underline" href={provider.keyUrl} target="_blank" rel="noreferrer">
                Get a free key
              </a>
            </span>
          </label>

          <label className="block text-sm font-medium">
            Model ID
            <input
              className={`${field} mt-1`}
              value={draft.model}
              placeholder={provider.defaultModel}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
            />
          </label>

          <div className="rounded-lg border border-line bg-paper p-3 text-sm">
            <label className="flex items-start gap-2 font-medium">
              <input
                type="checkbox"
                className="mt-1"
                checked={draft.useMemory}
                onChange={(e) => setDraft({ ...draft, useMemory: e.target.checked })}
              />
              <span>
                Remember conversations
                <span className="block text-xs font-normal text-muted">
                  Finished exchanges are embedded in this browser and retrieved as extra context.
                  {' '}{p.memoryCount} saved.
                </span>
              </span>
            </label>
            <button
              onClick={p.onClearMemory}
              disabled={p.memoryCount === 0}
              className="mt-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm hover:border-accent disabled:opacity-50"
            >
              Clear conversation memory
            </button>
          </div>

          <div className="rounded-lg border border-line bg-paper p-3 text-sm">
            <div className="font-display text-base font-semibold">Knowledge index</div>
            <p className="mt-1 text-xs text-muted">
              {indexing
                ? p.progress.total > 0
                  ? `Indexing ${p.progress.current} of ${p.progress.total} chunks…`
                  : 'Checking files…'
                : p.ragStatus === 'error'
                  ? `Failed: ${p.ragError}`
                  : `${p.chunkCount} chunks ready.`}
            </p>
            <button
              onClick={p.onReindex}
              disabled={indexing}
              className="mt-2 inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm hover:border-accent disabled:opacity-50"
            >
              {indexing && <Loader2 size={14} className="animate-spin" />}
              Rebuild RAG index
            </button>
            <button
              onClick={p.onOpenKnowledge}
              className="mt-2 ml-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm hover:border-accent"
            >
              Manage documents
            </button>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button onClick={p.onClose} className="rounded-lg px-4 py-2 text-sm hover:bg-paper">
            Cancel
          </button>
          <button
            onClick={() => {
              p.onSave(draft);
              p.onClose();
            }}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            Save settings
          </button>
        </div>
      </div>
    </div>
  );
}
