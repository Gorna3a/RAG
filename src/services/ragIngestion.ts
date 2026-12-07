import { db } from '../db/ragDb';
import { EMBEDDING_MODEL_ID, embedText } from './embedder';
import type { RagChunk } from '../types/chat';

interface ManifestFile {
  path: string;
  type: 'rules' | 'data';
}
interface Manifest {
  version: string;
  files: ManifestFile[];
}

interface SourceDoc {
  name: string;
  type: 'rules' | 'data';
  content: string;
}

export interface IngestionResult {
  chunkCount: number;
  skipped: boolean;
}

const TARGET = 500;
const OVERLAP = 100;
// Bump when chunking or stored chunk metadata changes, so existing indexes rebuild.
const INDEX_VERSION = 3;
// Works when the app is served from a subpath (e.g. GitHub Pages).
const BASE_URL = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');

function assetUrl(path: string): string {
  return `${BASE_URL}${path.replace(/^\/+/, '')}`;
}

function tailOverlap(s: string): string {
  if (s.length <= OVERLAP) return s;
  const tail = s.slice(-OVERLAP);
  const i = tail.search(/\s/);
  return (i >= 0 ? tail.slice(i + 1) : tail).trim();
}

function splitLong(block: string): string[] {
  if (block.length <= TARGET) return [block];
  const out: string[] = [];
  let start = 0;
  while (start < block.length) {
    let end = Math.min(start + TARGET, block.length);
    if (end < block.length) {
      const space = block.lastIndexOf(' ', end);
      if (space > start + TARGET / 2) end = space;
    }
    out.push(block.slice(start, end).trim());
    if (end >= block.length) break;
    start = Math.max(end - OVERLAP, start + 1);
  }
  return out;
}

/** ~500 chars per chunk, 100-char overlap, breaking on headings and paragraphs. */
export function chunkText(text: string): string[] {
  const blocks = text
    .replace(/\r\n/g, '\n')
    .split(/\n(?=#{1,6}\s)|\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean)
    .flatMap(splitLong);

  const chunks: string[] = [];
  let cur = '';
  for (const block of blocks) {
    if (/^#{1,6}\s/.test(block)) {
      if (cur && !cur.includes('\n')) {
        // A heading with no body yet (e.g. the H1 above an H2). Keep it as a prefix
        // instead of emitting a chunk that contains only a heading.
        cur = `${cur}\n\n${block}`;
        continue;
      }
      if (cur) chunks.push(cur);
      cur = block; // headings start a fresh chunk, no overlap
    } else if (cur && cur.length + block.length + 2 > TARGET) {
      chunks.push(cur);
      cur = `${tailOverlap(cur)}\n\n${block}`;
    } else {
      cur = cur ? `${cur}\n\n${block}` : block;
    }
  }
  if (cur) chunks.push(cur);
  // Heading-only chunks add noise without retrievable content. Headings are kept
  // as prefixes of the following body (or as overlap on the next chunk).
  return chunks.filter((chunk) => {
    const trimmed = chunk.trim();
    return trimmed.length > 0 && (trimmed.includes('\n') || !/^#{1,6}\s/.test(trimmed));
  });
}

async function hashString(input: string): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 5381; // djb2 fallback for insecure contexts
  for (let i = 0; i < input.length; i++) h = ((h << 5) + h + input.charCodeAt(i)) | 0;
  return String(h);
}

async function fetchText(path: string): Promise<string> {
  const res = await fetch(assetUrl(path), { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to load ${path} (${res.status})`);
  return res.text();
}

async function loadBundledDocs(): Promise<{ version: string; docs: SourceDoc[] }> {
  const manifestRes = await fetch(assetUrl('rag-data/manifest.json'), { cache: 'no-store' });
  if (!manifestRes.ok) throw new Error(`Failed to load manifest.json (${manifestRes.status})`);
  const manifest = (await manifestRes.json()) as Manifest;

  const texts = await Promise.all(manifest.files.map((f) => fetchText(f.path)));
  return {
    version: manifest.version,
    docs: manifest.files
      .map((file, i) => ({
        name: file.path.split('/').pop() ?? file.path,
        type: file.type,
        content: texts[i],
      }))
      .filter((doc) => doc.content.trim()),
  };
}

async function run(
  force: boolean,
  onProgress?: (current: number, total: number) => void,
): Promise<IngestionResult> {
  const bundled = await loadBundledDocs();
  const customDocs = (await db.documents.toArray())
    .sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
    .filter((doc) => doc.content.trim())
    .map((doc) => ({ name: doc.name, type: doc.type, content: doc.content }));
  const docs = [...bundled.docs, ...customDocs];

  // The model and index format are part of the hash: changing either invalidates old vectors.
  const hash = await hashString(
    JSON.stringify({
      index: INDEX_VERSION,
      model: EMBEDDING_MODEL_ID,
      version: bundled.version,
      docs,
    }),
  );

  const stored = await db.meta.get('manifestHash');
  const count = await db.chunks.count();
  if (!force && stored?.value === hash && count > 0) {
    return { chunkCount: count, skipped: true };
  }

  const pending: Omit<RagChunk, 'embedding' | 'id'>[] = [];
  for (const doc of docs) {
    chunkText(doc.content).forEach((content, chunkIndex) => {
      pending.push({
        sourceFile: doc.name,
        chunkIndex,
        content: doc.type === 'rules' ? `[RULE] ${content}` : content,
        isRule: doc.type === 'rules',
      });
    });
  }

  const rows: RagChunk[] = [];
  onProgress?.(0, pending.length);
  for (let i = 0; i < pending.length; i++) {
    rows.push({ ...pending[i], embedding: await embedText(pending[i].content) });
    onProgress?.(i + 1, pending.length);
  }

  // Swap the new index in only after every embedding succeeds. If the model download
  // or an embedding fails, the previous index (and its hash) remains usable.
  await db.transaction('rw', db.chunks, db.meta, async () => {
    await db.chunks.clear();
    await db.chunks.bulkAdd(rows);
    await db.meta.put({ key: 'manifestHash', value: hash });
    await db.meta.put({ key: 'embeddingModel', value: EMBEDDING_MODEL_ID });
  });

  return { chunkCount: rows.length, skipped: false };
}

let inflight: Promise<IngestionResult> | null = null;

/** Single-flight: concurrent callers (e.g. React StrictMode) share one run. */
export function ingestRagData(
  opts: { force?: boolean; onProgress?: (current: number, total: number) => void } = {},
): Promise<IngestionResult> {
  if (!inflight) {
    inflight = run(!!opts.force, opts.onProgress).finally(() => {
      inflight = null;
    });
  }
  return inflight;
}
