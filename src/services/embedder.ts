import { pipeline, env, type FeatureExtractionPipeline } from '@huggingface/transformers';

env.allowLocalModels = false;

export const EMBEDDING_MODEL_ID = 'Xenova/all-MiniLM-L6-v2';

let embedderPromise: Promise<FeatureExtractionPipeline> | null = null;

/** Lazy singleton: the model downloads once and is cached by the browser. */
export function getEmbedder(): Promise<FeatureExtractionPipeline> {
  if (!embedderPromise) {
    embedderPromise = pipeline('feature-extraction', EMBEDDING_MODEL_ID) as unknown as Promise<FeatureExtractionPipeline>;
    embedderPromise.catch(() => {
      embedderPromise = null; // allow retry after a failed download
    });
  }
  return embedderPromise;
}

export async function embedText(text: string): Promise<number[]> {
  const extractor = await getEmbedder();
  const output = await extractor(text, { pooling: 'mean', normalize: true });
  return Array.from(output.data as Float32Array);
}

/** Vectors are L2-normalized, so cosine similarity equals the dot product. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0; // stale vectors from a different model
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}
