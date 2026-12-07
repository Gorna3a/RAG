export interface MessageSource {
  source: string;
  score: number;
  snippet: string;
  kind?: 'rule' | 'document' | 'memory';
  /** Full text of the retrieved chunk, when available. */
  excerpt?: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  sources?: MessageSource[];
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
}

export interface RagChunk {
  id?: number;
  sourceFile: string;
  chunkIndex: number;
  content: string;
  embedding: number[];
  /** True for knowledge-base instruction chunks. */
  isRule?: boolean;
}

export interface ConversationMemory {
  id?: number;
  sessionId: string;
  userMessageId: string;
  assistantMessageId: string;
  content: string; // "User: ...\nAssistant: ..."
  embedding: number[];
  timestamp: number;
}

export interface RagMeta {
  key: string; // e.g., 'manifestHash'
  value: string;
}

export interface KnowledgeDocument {
  id?: number;
  name: string;
  type: 'rules' | 'data';
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface LlmConfig {
  provider: 'openrouter' | 'groq';
  apiKey: string;
  model: string;
  /** Embed finished exchanges and retrieve them as extra context. */
  useMemory: boolean;
}
