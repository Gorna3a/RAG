import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChatSession, Message } from '../types/chat';
import {
  DEFAULT_TITLE,
  clearChatStorage,
  loadActiveId,
  loadSessions,
  makeTitle,
  newSession,
  saveActiveId,
  saveSessions,
} from '../db/chatStorage';

function init(): { sessions: ChatSession[]; activeId: string } {
  let sessions = loadSessions();
  if (sessions.length === 0) sessions = [newSession()];
  const stored = loadActiveId();
  const activeId = sessions.some((s) => s.id === stored) ? (stored as string) : sessions[0].id;
  return { sessions, activeId };
}

export function useChatSessions() {
  const [state, setState] = useState(init);
  const { sessions, activeId } = state;
  const latest = useRef(state);
  latest.current = state;

  // Debounced persistence so streaming tokens don't hammer localStorage.
  useEffect(() => {
    const t = setTimeout(() => saveSessions(sessions), 250);
    return () => clearTimeout(t);
  }, [sessions]);

  useEffect(() => saveActiveId(activeId), [activeId]);

  useEffect(() => {
    const flush = () => saveSessions(latest.current.sessions);
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, []);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeId) ?? sessions[0],
    [sessions, activeId],
  );

  const createSession = useCallback(() => {
    setState((prev) => {
      const empty = prev.sessions.find((s) => s.messages.length === 0);
      if (empty) return { ...prev, activeId: empty.id }; // reuse an untouched chat
      const s = newSession();
      return { sessions: [s, ...prev.sessions], activeId: s.id };
    });
  }, []);

  const selectSession = useCallback((id: string) => {
    setState((prev) => ({ ...prev, activeId: id }));
  }, []);

  const deleteSession = useCallback((id: string) => {
    setState((prev) => {
      let next = prev.sessions.filter((s) => s.id !== id);
      if (next.length === 0) next = [newSession()];
      const activeId = prev.activeId === id ? next[0].id : prev.activeId;
      return { sessions: next, activeId };
    });
  }, []);

  const appendMessage = useCallback((sessionId: string, message: Message) => {
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => {
        if (s.id !== sessionId) return s;
        const title =
          s.title === DEFAULT_TITLE && message.role === 'user' ? makeTitle(message.content) : s.title;
        return { ...s, title, updatedAt: Date.now(), messages: [...s.messages, message] };
      }),
    }));
  }, []);

  const updateLastAssistantMessage = useCallback(
    (sessionId: string, patch: Partial<Pick<Message, 'content' | 'sources'>>) => {
      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) => {
          if (s.id !== sessionId) return s;
          const msgs = [...s.messages];
          for (let i = msgs.length - 1; i >= 0; i--) {
            if (msgs[i].role === 'assistant') {
              msgs[i] = { ...msgs[i], ...patch };
              break;
            }
          }
          return { ...s, updatedAt: Date.now(), messages: msgs };
        }),
      }));
    },
    [],
  );

  const clearAllChats = useCallback(() => {
    clearChatStorage();
    const s = newSession();
    setState({ sessions: [s], activeId: s.id });
  }, []);

  return {
    sessions,
    activeSession,
    createSession,
    selectSession,
    deleteSession,
    appendMessage,
    updateLastAssistantMessage,
    clearAllChats,
  };
}
