import { BookOpen, Database, Loader2, PanelLeftClose, Plus, Settings, Trash2 } from 'lucide-react';
import type { ChatSession } from '../types/chat';
import type { RagState } from '../hooks/useRagStatus';

interface Props {
  sessions: ChatSession[];
  activeId: string;
  ragStatus: RagState;
  chunkCount: number;
  progress: { current: number; total: number };
  memoryCount: number;
  onNew: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onOpenSettings: () => void;
  onOpenKnowledge: () => void;
  onClose: () => void;
}

export default function Sidebar(p: Props) {
  const sorted = [...p.sessions].sort((a, b) => b.updatedAt - a.updatedAt);

  const badge =
    p.ragStatus === 'indexing' ? (
      <>
        <Loader2 size={14} className="animate-spin" />
        {p.progress.total > 0 ? `Indexing ${p.progress.current}/${p.progress.total}` : 'Indexing…'}
      </>
    ) : p.ragStatus === 'error' ? (
      <>
        <Database size={14} className="text-red-400" />
        Index failed
      </>
    ) : (
      <>
        <Database size={14} />
        Ready · {p.chunkCount} chunks{p.memoryCount > 0 ? ` · ${p.memoryCount} memories` : ''}
      </>
    );

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col bg-rail text-rail-text">
      <div className="flex items-center gap-2 p-3">
        <button
          onClick={p.onNew}
          className="flex flex-1 items-center gap-2 rounded-lg border border-rail-line px-3 py-2 text-sm font-medium text-white hover:bg-rail-hover"
        >
          <Plus size={16} /> New chat
        </button>
        <button
          onClick={p.onClose}
          aria-label="Collapse sidebar"
          className="rounded-lg p-2 hover:bg-rail-hover"
        >
          <PanelLeftClose size={18} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2" aria-label="Chat history">
        <ul className="space-y-0.5">
          {sorted.map((s) => (
            <li key={s.id} className="group relative">
              <button
                onClick={() => p.onSelect(s.id)}
                aria-current={s.id === p.activeId}
                className={`w-full truncate rounded-lg py-2 pl-3 pr-9 text-left text-sm ${
                  s.id === p.activeId ? 'bg-rail-hover text-white' : 'hover:bg-rail-hover'
                }`}
              >
                {s.title}
              </button>
              <button
                onClick={() => p.onDelete(s.id)}
                aria-label={`Delete chat ${s.title}`}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1.5 opacity-0 hover:text-red-300 focus-visible:opacity-100 group-hover:opacity-100"
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="space-y-1 border-t border-rail-line p-3 text-sm">
        <div className="flex items-center gap-2 px-2 py-1.5 text-xs">{badge}</div>
        <button
          onClick={p.onOpenKnowledge}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-2 hover:bg-rail-hover"
        >
          <BookOpen size={16} /> Knowledge
        </button>
        <button
          onClick={p.onOpenSettings}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-2 hover:bg-rail-hover"
        >
          <Settings size={16} /> Settings
        </button>
        <button
          onClick={() => {
            if (window.confirm('Delete all chats? This cannot be undone.')) p.onClearAll();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-2 hover:bg-rail-hover hover:text-red-300"
        >
          <Trash2 size={16} /> Clear all chats
        </button>
      </div>
    </aside>
  );
}
