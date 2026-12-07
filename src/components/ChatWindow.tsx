import { useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import { FileText, Loader2 } from 'lucide-react';
import type { ChatSession, Message } from '../types/chat';

interface Props {
  session: ChatSession;
  isLoading: boolean;
  starterPrompts: string[];
  onPickPrompt: (text: string) => void;
}

function Sources({ sources }: { sources: NonNullable<Message['sources']> }) {
  if (sources.length === 0) return null;
  return (
    <div className="mt-2.5 border-t border-line pt-2">
      <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
        <FileText size={12} />
        Grounded in {sources.length} source{sources.length === 1 ? '' : 's'}
      </div>
      <ul className="mt-2 space-y-1.5">
        {sources.map((s, i) => (
          <li
            key={i}
            className="rounded-lg border border-line bg-paper p-2.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2 font-medium">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="shrink-0 font-mono text-[10px] text-muted">{String(i + 1).padStart(2, '0')}</span>
                <span className="truncate">{s.source}</span>
                {s.kind && (
                  <span className="shrink-0 rounded-full bg-surface px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted">
                    {s.kind === 'rule' ? 'Rule' : s.kind === 'memory' ? 'Memory' : 'Doc'}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-muted">{(s.score * 100).toFixed(0)}% match</span>
            </div>
            <p className="mt-1 text-muted whitespace-pre-wrap">{s.excerpt ?? s.snippet}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ChatWindow({ session, isLoading, starterPrompts, onPickPrompt }: Props) {
  const endRef = useRef<HTMLDivElement>(null);
  const visible = session.messages.filter((m) => m.role !== 'system');

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [session.messages, isLoading]);

  if (visible.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="max-w-md rounded-2xl border border-line bg-surface px-6 py-8">
          <span className="fg-kicker">RAG · grounded answers</span>
          <h1 className="fg-display mt-3 text-2xl font-semibold tracking-tight">Ask about your knowledge base</h1>
          <p className="mt-3 text-sm text-muted">
            Answers are grounded in the documents indexed in your browser.
          </p>
        </div>
        {starterPrompts.length > 0 && (
          <div className="mt-6 flex max-w-2xl flex-wrap justify-center gap-2">
            {starterPrompts.map((p) => (
              <button
                key={p}
                onClick={() => onPickPrompt(p)}
                className="rounded-full border border-line bg-surface px-4 py-2 text-sm hover:border-accent hover:text-accent"
              >
                {p}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        {visible.map((m, i) => {
          const isLast = i === visible.length - 1;
          if (m.role === 'user') {
            return (
              <div key={m.id} className="flex justify-end">
                <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-[15px] text-white">
                  {m.content}
                </div>
              </div>
            );
          }
          const waiting = isLoading && isLast && !m.content;
          return (
            <div key={m.id} className="flex justify-start">
              <div className="max-w-[92%]">
                <div className="rounded-2xl rounded-bl-md border border-line bg-surface px-4 py-3 text-[15px]">
                  {waiting ? (
                    <Loader2 size={16} className="animate-spin text-muted" aria-label="Thinking" />
                  ) : (
                    <div className="md">
                      <ReactMarkdown>{m.content}</ReactMarkdown>
                      {isLoading && isLast && <span className="fg-cursor" aria-hidden="true" />}
                    </div>
                  )}
                </div>
                {m.sources && m.sources.length > 0 && <Sources sources={m.sources} />}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
    </div>
  );
}
