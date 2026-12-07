import type { LlmConfig } from '../types/chat';
import type { MemoryMatch, RagMatch } from '../db/ragDb';

export const PROVIDERS = {
  openrouter: {
    label: 'OpenRouter Free',
    url: 'https://openrouter.ai/api/v1/chat/completions',
    defaultModel: 'openrouter/free',
    keyUrl: 'https://openrouter.ai/keys',
  },
  groq: {
    label: 'Groq Free',
    url: 'https://api.groq.com/openai/v1/chat/completions',
    defaultModel: 'llama-3.3-70b-versatile',
    keyUrl: 'https://console.groq.com/keys',
  },
} as const;

export interface ChatMsg {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export function resolveApiKey(cfg: LlmConfig): string {
  const typed = cfg.apiKey.trim();
  if (typed) return typed;
  const env =
    cfg.provider === 'openrouter'
      ? import.meta.env.VITE_OPENROUTER_API_KEY
      : import.meta.env.VITE_GROQ_API_KEY;
  return (env ?? '').trim();
}

export function buildSystemPrompt(matches: RagMatch[], memories: MemoryMatch[] = []): string {
  const formatted = matches.length
    ? matches.map((m, i) => `[${i + 1}] (${m.chunk.sourceFile})\n${m.chunk.content}`).join('\n\n')
    : '(no relevant context was found)';
  const past = memories.length
    ? `\n\n--- RELEVANT PAST CONVERSATIONS ---\nEarlier exchanges with this user, for continuity only (preferences, prior answers). The rules and context above take priority; past answers may be outdated or wrong.\n${memories
        .map((m, i) => `(${i + 1}) ${m.memory.content}`)
        .join('\n\n')}`
    : '';
  return `You are a helpful assistant. Follow the retrieved rules and answer the user's question based on the provided context.
If the rules specify constraints or formatting, obey them strictly.
If the context does not contain enough information, state that clearly instead of guessing.

--- RETRIEVED RULES & CONTEXT ---
${formatted}${past}`;
}

export async function streamChat(opts: {
  config: LlmConfig;
  messages: ChatMsg[];
  onToken: (token: string) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const { config, messages, onToken, signal } = opts;
  const apiKey = resolveApiKey(config);
  if (!apiKey) throw new Error('No API key set. Open Settings and add a free key.');

  const provider = PROVIDERS[config.provider];
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (config.provider === 'openrouter') {
    headers['HTTP-Referer'] = window.location.origin;
    headers['X-Title'] = 'Knowledge Chat';
  }

  const res = await fetch(provider.url, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model: config.model || provider.defaultModel,
      messages,
      stream: true,
    }),
  });

  if (!res.ok || !res.body) {
    let detail = '';
    try {
      const body = await res.json();
      detail = body?.error?.message ?? JSON.stringify(body);
    } catch {
      detail = res.statusText;
    }
    throw new Error(`${provider.label} request failed (${res.status}): ${detail}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith('data:')) continue; // skips SSE comments like ": OPENROUTER PROCESSING"
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      try {
        const json = JSON.parse(data);
        if (json.error) throw new Error(json.error.message ?? 'Stream error');
        const token: string | undefined = json.choices?.[0]?.delta?.content;
        if (token) onToken(token);
      } catch (e) {
        if (e instanceof SyntaxError) continue; // partial JSON; ignore
        throw e;
      }
    }
  }
}
