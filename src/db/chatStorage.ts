import type { ChatSession, LlmConfig, Message } from '../types/chat';

const SESSIONS_KEY = 'chatbot_sessions_v1';
const ACTIVE_KEY = 'chatbot_active_session_v1';
const LLM_KEY = 'chatbot_llm_config_v1';

export const DEFAULT_TITLE = 'New chat';

export function uid(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function newSession(): ChatSession {
  const now = Date.now();
  return { id: uid(), title: DEFAULT_TITLE, createdAt: now, updatedAt: now, messages: [] };
}

export function makeTitle(text: string, max = 36): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? clean.slice(0, max - 1).trimEnd() + '…' : clean || DEFAULT_TITLE;
}

export function newMessage(role: Message['role'], content: string): Message {
  return { id: uid(), role, content, timestamp: Date.now() };
}

export function loadSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    const parsed = raw ? (JSON.parse(raw) as ChatSession[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSessions(sessions: ChatSession[]): void {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  } catch (e) {
    console.warn('Could not save chats to localStorage', e);
  }
}

export function loadActiveId(): string | null {
  return localStorage.getItem(ACTIVE_KEY);
}

export function saveActiveId(id: string): void {
  localStorage.setItem(ACTIVE_KEY, id);
}

export function clearChatStorage(): void {
  localStorage.removeItem(SESSIONS_KEY);
  localStorage.removeItem(ACTIVE_KEY);
}

export const DEFAULT_LLM_CONFIG: LlmConfig = {
  provider: 'openrouter',
  apiKey: '',
  model: 'openrouter/free',
  useMemory: true,
};

export function loadLlmConfig(): LlmConfig {
  try {
    const raw = localStorage.getItem(LLM_KEY);
    return raw ? { ...DEFAULT_LLM_CONFIG, ...JSON.parse(raw) } : DEFAULT_LLM_CONFIG;
  } catch {
    return DEFAULT_LLM_CONFIG;
  }
}

export function saveLlmConfig(cfg: LlmConfig): void {
  localStorage.setItem(LLM_KEY, JSON.stringify(cfg));
}
