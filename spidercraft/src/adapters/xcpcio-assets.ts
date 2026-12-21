import { digest, publicURL, Sources, writeSources } from '../asset-sources';
import path from 'path';
import fs from 'fs-extra';
import sharp from 'sharp';
import PQueue from 'p-queue';

type Image = { url: string } | { bytes: Buffer };

async function readImage(source: Image): Promise<Buffer> {
  if ('bytes' in source) return source.bytes;
  const url = new URL(source.url);
  if (
    ![
      'https://board-data.xcpcio.com',
      'https://board.xcpcio.com',
      'https://xcpcio.com',
      'https://r2.xcpcio.com',
    ].includes(url.origin) ||
    url.username ||
    url.password
  )
    throw new Error('Unsupported XCPCIO image origin');
  const response = await fetch(url.href, {
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    headers: { Accept: 'image/*' },
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  if (!response.headers.get('content-type')?.startsWith('image/'))
    throw new Error('Expected an image');
  return Buffer.from(await response.arrayBuffer());
}

// Only files referenced by the final rows are exported.
export class LocalAssets {
  private sources = new Map<string, { image: Image; rasterize: boolean }>();

  add(filename: string, source: Image): string {
    const rasterize = /\.svg$/i.test(filename);
    const ref = 'assets/' + (rasterize ? filename.slice(0, -4) + '.png' : filename);
    if (this.sources.has(ref)) throw new Error('Duplicate image filename: ' + ref);
    this.sources.set(ref, { image: source, rasterize });
    return ref;
  }

  async save(srk: string, board: string, references: Set<string>): Promise<void> {
    if (!references.size) return;
    const outputDir = path.dirname(srk);
    const sources: Sources = { board: publicURL(board), assets: {} };
    await fs.ensureDir(path.join(outputDir, 'assets'));
    const queue = new PQueue({ concurrency: 5 });
    const results = await Promise.allSettled(
      [...references].map((ref) =>
        queue.add(async () => {
          const entry = this.sources.get(ref);
          if (!entry) throw new Error('Unresolved image: ' + ref);
          try {
            const source = entry.image;
            const raw = await readImage(source);
            // Export SVG banners as static PNGs, keeping the original URL for provenance.
            const bytes = entry.rasterize
              ? await sharp(raw, { limitInputPixels: 48000000 }).png().toBuffer()
              : raw;
            if (!bytes.length) throw new Error('Empty image');
            sources.assets[ref] = {
              source: 'url' in source ? publicURL(source.url) : null,
              sha256: digest(bytes),
            };
            const file = path.join(outputDir, ref);
            try {
              await fs.writeFile(file, bytes, { flag: 'wx' });
            } catch (error) {
              if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
              if (!(await fs.readFile(file)).equals(bytes))
                throw new Error('File differs, use a separate output directory');
            }
          } catch (error) {
            throw new Error(ref + ': ' + (error as Error).message);
          }
        }),
      ),
    );
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
    }
    await writeSources(srk, sources);
  }
}
