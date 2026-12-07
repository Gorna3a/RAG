import Dexie, { type Table } from 'dexie';
import type { ConversationMemory, KnowledgeDocument, RagChunk, RagMeta } from '../types/chat';
import { cosineSimilarity } from '../services/embedder';

class RagKnowledgeDB extends Dexie {
  chunks!: Table<RagChunk, number>;
  meta!: Table<RagMeta, string>;
  memories!: Table<ConversationMemory, number>;
  documents!: Table<KnowledgeDocument, number>;

  constructor() {
    super('RagKnowledgeDB');
    this.version(1).stores({
      chunks: '++id, sourceFile, chunkIndex',
      meta: 'key',
    });
    // v2: conversation memory lives in its own table so a knowledge re-index never wipes it.
    this.version(2).stores({
      chunks: '++id, sourceFile, chunkIndex',
      meta: 'key',
      memories: '++id, sessionId, timestamp',
    });
    // v3: user-added knowledge documents, also separate from the derived chunk index.
    this.version(3).stores({
      chunks: '++id, sourceFile, chunkIndex',
      meta: 'key',
      memories: '++id, sessionId, timestamp',
      documents: '++id, updatedAt',
    });
  }
}

export const db = new RagKnowledgeDB();

export interface RagMatch {
  chunk: RagChunk;
  score: number;
}

export const RULE_CHUNK_LIMIT = 12;

function isRuleChunk(chunk: RagChunk): boolean {
  return chunk.isRule ?? chunk.content.startsWith('[RULE]');
}

/**
 * In-memory scan of all chunks; fine for browser datasets up to ~10k chunks.
 * Rule chunks are always included (up to a cap) so instructions survive ranking.
 */
export async function searchSimilarChunks(
  queryEmbedding: number[],
  topK = 4,
  minScore = 0.25,
): Promise<RagMatch[]> {
  const all = await db.chunks.toArray();
  const scored = all.map((chunk) => ({
    chunk,
    score: cosineSimilarity(queryEmbedding, chunk.embedding),
  }));
  const rules = scored
    .filter((m) => isRuleChunk(m.chunk))
    .sort(
      (a, b) =>
        a.chunk.sourceFile.localeCompare(b.chunk.sourceFile) ||
        a.chunk.chunkIndex - b.chunk.chunkIndex,
    )
    .slice(0, RULE_CHUNK_LIMIT);
  const matches = scored
    .filter((m) => !isRuleChunk(m.chunk) && m.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
  return [...rules, ...matches];
}

/** Wipes chunks and meta so the next ingestion re-indexes everything. */
export async function clearRagDb(): Promise<void> {
  await db.transaction('rw', db.chunks, db.meta, async () => {
    await db.chunks.clear();
    await db.meta.clear();
  });
}

// ---------- User-added knowledge documents ----------

export async function addKnowledgeDocument(
  doc: Pick<KnowledgeDocument, 'name' | 'type' | 'content'>,
): Promise<number> {
  const now = Date.now();
  return db.documents.add({ ...doc, createdAt: now, updatedAt: now });
}

export async function deleteKnowledgeDocument(id: number): Promise<void> {
  await db.documents.delete(id);
}

/** Removes all user documents; bundled `public/rag-data` files are untouched. */
export async function clearKnowledgeDocuments(): Promise<void> {
  await db.documents.clear();
}

/** Builds starter prompts from `##` headings in non-rule chunks. */
export async function getStarterPrompts(limit = 4): Promise<string[]> {
  const chunks = await db.chunks.toArray();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of chunks) {
    if (c.isRule ?? c.content.startsWith('[RULE]')) continue;
    const m = c.content.match(/^##\s+(.+)$/m);
    if (!m) continue;
    const heading = m[1].trim();
    if (seen.has(heading)) continue;
    seen.add(heading);
    out.push(`Tell me about ${heading.toLowerCase()}`);
    if (out.length >= limit) break;
  }
  return out;
}

// ---------- Conversation memory ----------

export interface MemoryMatch {
  memory: ConversationMemory;
  score: number;
}

export async function addMemory(m: Omit<ConversationMemory, 'id'>): Promise<void> {
  await db.memories.add(m);
}

/** Past exchanges similar to the query. Skips messages already in the prompt window. */
export async function searchMemories(
  queryEmbedding: number[],
  excludeMessageIds: Set<string>,
  topK = 3,
  minScore = 0.35,
): Promise<MemoryMatch[]> {
  const all = await db.memories.toArray();
  return all
    .filter((m) => !excludeMessageIds.has(m.userMessageId) && !excludeMessageIds.has(m.assistantMessageId))
    .map((memory) => ({ memory, score: cosineSimilarity(queryEmbedding, memory.embedding) }))
    .filter((m) => m.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export async function deleteMemoriesBySession(sessionId: string): Promise<void> {
  await db.memories.where('sessionId').equals(sessionId).delete();
}

export async function clearMemories(): Promise<void> {
  await db.memories.clear();
}
