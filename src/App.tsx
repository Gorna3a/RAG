import { useCallback, useEffect, useRef, useState } from 'react';
import { PanelLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import ChatWindow from './components/ChatWindow';
import ChatInput from './components/ChatInput';
import SettingsModal from './components/SettingsModal';
import KnowledgeModal from './components/KnowledgeModal';
import RagWalkthrough from './components/RagWalkthrough';
import TpRagWidget from './components/TpRagWidget';
import { useChatSessions } from './hooks/useChatSessions';
import { useRagStatus } from './hooks/useRagStatus';
import {
  addMemory,
  clearMemories,
  deleteMemoriesBySession,
  getStarterPrompts,
  searchMemories,
  searchSimilarChunks,
} from './db/ragDb';
import { loadLlmConfig, newMessage, saveLlmConfig } from './db/chatStorage';
import { embedText } from './services/embedder';
import { buildSystemPrompt, resolveApiKey, streamChat, type ChatMsg } from './services/llmClient';
import type { LlmConfig, MessageSource } from './types/chat';

const HISTORY_LIMIT = 8;

export default function App() {
  const chats = useChatSessions();
  const rag = useRagStatus();
  const [config, setConfig] = useState<LlmConfig>(loadLlmConfig);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [knowledgeOpen, setKnowledgeOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 768);
  const [isLoading, setIsLoading] = useState(false);
  const [starters, setStarters] = useState<string[]>([]);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (rag.status === 'ready') void getStarterPrompts(4).then(setStarters);
  }, [rag.status, rag.chunkCount]);

  const send = useCallback(
    async (text: string) => {
      const sessionId = chats.activeSession.id;
      const userMsg = newMessage('user', text);
      const assistantMsg = newMessage('assistant', '');
      const windowMsgs = [
        ...chats.activeSession.messages.filter((m) => m.role !== 'system' && m.content),
        userMsg,
      ].slice(-HISTORY_LIMIT);
      const history: ChatMsg[] = windowMsgs.map((m) => ({
        role: m.role as ChatMsg['role'],
        content: m.content,
      }));

      chats.appendMessage(sessionId, userMsg);
      chats.appendMessage(sessionId, assistantMsg);
      setIsLoading(true);

      const controller = new AbortController();
      abortRef.current = controller;
      let acc = '';
      let failed = false;

      try {
        if (!resolveApiKey(config)) {
          throw new Error('No API key set. Open Settings and add a free OpenRouter or Groq key.');
        }

        const queryEmbedding = await embedText(text);
        const matches = await searchSimilarChunks(queryEmbedding);
        const memories = config.useMemory
          ? await searchMemories(queryEmbedding, new Set(windowMsgs.map((m) => m.id)))
          : [];

        const sources: MessageSource[] = [
          ...matches.map(
            (m): MessageSource => ({
              source: m.chunk.sourceFile,
              score: m.score,
              snippet: m.chunk.content.replace(/^\[RULE\]\s*/, '').slice(0, 160),
              excerpt: m.chunk.content.replace(/^\[RULE\]\s*/, ''),
              kind: (m.chunk.isRule ?? m.chunk.content.startsWith('[RULE]'))
                ? 'rule'
                : 'document',
            }),
          ),
          ...memories.map(
            (m): MessageSource => ({
              source: 'Past conversation',
              score: m.score,
              snippet: m.memory.content.slice(0, 160),
              kind: 'memory',
            }),
          ),
        ];
        chats.updateLastAssistantMessage(sessionId, { sources });

        await streamChat({
          config,
          signal: controller.signal,
          messages: [{ role: 'system', content: buildSystemPrompt(matches, memories) }, ...history],
          onToken: (t) => {
            acc += t;
            chats.updateLastAssistantMessage(sessionId, { content: acc });
          },
        });
        if (!acc) {
          failed = true;
          chats.updateLastAssistantMessage(sessionId, { content: '*(The model returned an empty response.)*' });
        }
      } catch (e) {
        failed = true;
        if ((e as Error).name === 'AbortError') {
          if (!acc) chats.updateLastAssistantMessage(sessionId, { content: '*(Stopped.)*' });
        } else {
          const msg = e instanceof Error ? e.message : String(e);
          chats.updateLastAssistantMessage(sessionId, {
            content: `${acc}${acc ? '\n\n' : ''}**Error:** ${msg}`,
          });
        }
      } finally {
        setIsLoading(false);
        abortRef.current = null;
      }

      // Save the finished exchange as searchable memory (successful replies only).
      if (config.useMemory && !failed && acc) {
        try {
          const content = `User: ${text.slice(0, 400)}\nAssistant: ${acc.slice(0, 800)}`;
          await addMemory({
            sessionId,
            userMessageId: userMsg.id,
            assistantMessageId: assistantMsg.id,
            content,
            embedding: await embedText(content),
            timestamp: Date.now(),
          });
        } catch (e) {
          console.warn('Could not save conversation memory', e);
        }
      }
    },
    [chats, config],
  );

  return (
    <div className="flex h-full">
      {sidebarOpen && (
        <div className="fixed inset-y-0 left-0 z-30 md:static">
          <Sidebar
            sessions={chats.sessions}
            activeId={chats.activeSession.id}
            ragStatus={rag.status}
            chunkCount={rag.chunkCount}
            progress={rag.progress}
            memoryCount={rag.memoryCount}
            onNew={chats.createSession}
            onSelect={chats.selectSession}
            onDelete={(id) => {
              chats.deleteSession(id);
              void deleteMemoriesBySession(id);
            }}
            onClearAll={() => {
              chats.clearAllChats();
              void clearMemories();
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenKnowledge={() => setKnowledgeOpen(true)}
            onClose={() => setSidebarOpen(false)}
          />
        </div>
      )}

      <main className="flex min-w-0 flex-1 flex-col bg-paper">
        <header className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2.5">
          {!sidebarOpen && (
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              className="rounded-lg p-2 hover:bg-paper"
            >
              <PanelLeft size={18} />
            </button>
          )}
          <h2 className="min-w-0 flex-1 truncate font-display text-sm font-semibold">{chats.activeSession.title}</h2>
          <Link
            to="/tp-rag"
            className="shrink-0 rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs font-medium text-ink hover:border-accent"
            title="Open interactive TP lab"
          >
            TP RAG
          </Link>
          <a
            href="/inside-the-rag.html"
            className="shrink-0 rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs font-medium text-ink hover:border-accent"
            title="Open RAG Field Guide deck"
          >
            Deck
          </a>
          <button
            onClick={() => setWalkthroughOpen((o) => !o)}
            className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${walkthroughOpen ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-paper text-ink hover:border-accent'}`}
          >
            {walkthroughOpen ? 'Hide walkthrough' : 'Walkthrough'}
          </button>
        </header>

        {walkthroughOpen && <RagWalkthrough config={config} />}

        <ChatWindow
          session={chats.activeSession}
          isLoading={isLoading}
          starterPrompts={starters}
          onPickPrompt={(t) => void send(t)}
        />
        <TpRagWidget />
        <ChatInput isLoading={isLoading} onSend={(t) => void send(t)} onStop={() => abortRef.current?.abort()} />
      </main>

      {settingsOpen && (
        <SettingsModal
          config={config}
          ragStatus={rag.status}
          chunkCount={rag.chunkCount}
          progress={rag.progress}
          ragError={rag.error}
          memoryCount={rag.memoryCount}
          onClearMemory={() => void clearMemories()}
          onSave={(cfg) => {
            setConfig(cfg);
            saveLlmConfig(cfg);
          }}
          onReindex={() => void rag.reindex()}
          onOpenKnowledge={() => {
            setSettingsOpen(false);
            setKnowledgeOpen(true);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {knowledgeOpen && (
        <KnowledgeModal
          ragStatus={rag.status}
          chunkCount={rag.chunkCount}
          progress={rag.progress}
          ragError={rag.error}
          reindex={rag.reindex}
          onClose={() => setKnowledgeOpen(false)}
        />
      )}
    </div>
  );
}
