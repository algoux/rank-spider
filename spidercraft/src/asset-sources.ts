import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';

export const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

export type Sources = {
  board: string | null;
  assets: Record<string, { source: string | null; sha256: string }>;
};

// The uploaded manifest may be public. Never include signed queries or credentials.
export function publicURL(value: string | null): string | null {
  if (!value) return null;
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    throw new Error('Invalid asset source URL');
  return url.origin + url.pathname;
}

const filename = (srk: string) => srk + '.sources.json';

export async function writeSources(srk: string, sources: Sources) {
  await fs.writeFile(filename(srk), JSON.stringify(sources, null, 2) + '\n');
}

export async function readSources(srk: string): Promise<Sources | undefined> {
  try {
    return JSON.parse(await fs.readFile(filename(srk), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}
