import { digest, publicURL, readSources } from './asset-sources';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import COS from 'cos-nodejs-sdk-v5';
import { parse } from 'dotenv';
import PQueue from 'p-queue';
import sharp from 'sharp';

export function checkAlias(alias: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(alias)) throw new Error('Invalid contest alias');
  return alias;
}

type Asset = {
  source: string | null;
  board: string | null;
  file: string;
  key: string;
  hash: string;
  size: number;
  mime: string;
};
export type Store = {
  read(key: string): Promise<Buffer | undefined>;
  create(key: string, bytes: Buffer, mime: string): Promise<void>;
};

async function readLocal(file: string) {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.size === 0 || stat.size > 16 * 1024 * 1024) {
    throw new Error('Invalid local image or size exceeds 16 MiB: ' + file);
  }
  return fs.readFile(file);
}

export async function plan(srk: string): Promise<Asset[]> {
  if (!srk.endsWith('.srk.json')) throw new Error('Expected <alias>.srk.json');
  const alias = checkAlias(path.basename(srk, '.srk.json'));
  const { contest, rows } = JSON.parse(await fs.readFile(srk, 'utf8'));
  const refs = new Set<string>();
  function add(ref: unknown) {
    if (ref == null || ref === '') return;
    if (
      typeof ref !== 'string' ||
      !/^assets\/[^/\\\x00-\x1f?#%]+\.(png|jpe?g|gif|webp|avif)$/i.test(ref)
    ) {
      throw new Error('Expected a relative raster image path under assets/');
    }
    refs.add(ref);
  }
  add(typeof contest.banner === 'string' ? contest.banner : contest.banner?.image);
  for (const { user } of rows) {
    add(user.avatar);
    add(user.photo);
    for (const member of user.teamMembers ?? []) add(member.avatar);
  }
  const dir = path.dirname(srk);
  if (!refs.size) throw new Error('SRK has no referenced images');
  if (!(await fs.lstat(path.join(dir, 'assets'))).isDirectory())
    throw new Error('Expected a local assets directory');
  const sources = await readSources(srk);
  const board = publicURL(sources?.board ?? null);
  const files: Asset[] = [];
  for (const ref of refs) {
    const file = path.join(dir, ref);
    const bytes = await readLocal(file);
    const image = sharp(bytes, { limitInputPixels: 32000000, failOn: 'warning' });
    const format = (await image.metadata()).format;
    const ext = path.extname(ref).slice(1).toLowerCase().replace(/^jpg$/, 'jpeg');
    if (format !== (ext === 'avif' ? 'heif' : ext))
      throw new Error('Image format mismatch: ' + ref);
    await image.resize(1, 1).toBuffer();
    const hash = digest(bytes);
    const record = sources?.assets[ref];
    if (record && record.sha256 !== hash) throw new Error('Stale asset source: ' + ref);
    files.push({
      board,
      source: publicURL(record?.source ?? null),
      file,
      key: 'srk-storage/' + alias + '/' + ref,
      size: bytes.length,
      hash,
      mime: 'image/' + ext,
    });
  }
  return files;
}

export async function cosStore(envFile?: string): Promise<Store> {
  const filename = envFile ?? path.resolve(__dirname, '../../.env');
  const env = parse(await fs.readFile(filename));
  const {
    COS_SECRET_ID: SecretId,
    COS_SECRET_KEY: SecretKey,
    COS_BUCKET,
    COS_REGION: Region,
  } = env;
  const Bucket = COS_BUCKET?.replace(/\/+$/, '');
  if (!SecretId || !SecretKey || !Bucket || !Region)
    throw new Error('Incomplete COS credentials in ' + filename);
  if (!/^[a-z0-9-]+-\d+$/.test(Bucket) || !/^[a-z0-9-]+$/.test(Region))
    throw new Error('Expected COS_BUCKET=name-appid and COS_REGION=region without a path');
  const client = new COS({
    SecretId,
    SecretKey,
    SecurityToken: env.COS_SECURITY_TOKEN,
    Timeout: 60000,
  });
  return {
    async read(Key) {
      try {
        return (await client.getObject({ Bucket, Region, Key })).Body;
      } catch (e) {
        const err = e as COS.CosError;
        if (err?.statusCode === 404 && err.code === 'NoSuchKey') return undefined;
        throw new Error(
          ['COS GET failed', err?.statusCode, err?.code, err?.RequestId].filter(Boolean).join(' '),
        );
      }
    },
    async create(Key, Body, ContentType) {
      try {
        await client.putObject({
          Bucket,
          Region,
          Key,
          Body,
          ContentType,
          Headers: { 'x-cos-forbid-overwrite': 'true' },
        });
      } catch (e) {
        const err = e as COS.CosError;
        throw new Error(
          ['COS PUT failed', err?.statusCode, err?.code, err?.RequestId].filter(Boolean).join(' '),
        );
      }
    },
  };
}

function manifestFor(files: Asset[]) {
  const prefix = path.posix.dirname(path.posix.dirname(files[0].key));
  const assets = Object.fromEntries(
    [...files]
      .sort((a, b) => a.key.localeCompare(b.key, 'en'))
      .map((item) => [
        item.key.slice(prefix.length + 1),
        { source: item.source, sha256: item.hash, size: item.size, contentType: item.mime },
      ]),
  );
  return {
    key: prefix + '/manifest.json',
    bytes: Buffer.from(
      JSON.stringify(
        {
          version: 1,
          alias: path.posix.basename(prefix),
          board: files[0].board,
          count: files.length,
          assets,
        },
        null,
        2,
      ) + '\n',
    ),
  };
}

export async function upload(files: Asset[], store: Store) {
  const queue = new PQueue({ concurrency: 5 });
  let uploaded = 0,
    reused = 0;
  async function transfer(item: Asset) {
    const existing = await store.read(item.key);
    if (existing) {
      if (digest(existing) !== item.hash)
        throw new Error('Existing COS object differs, refusing overwrite');
      reused++;
    } else {
      const bytes = await readLocal(item.file);
      if (digest(bytes) !== item.hash) throw new Error('Local image changed after validation');
      await store.create(item.key, bytes, item.mime);
      const saved = await store.read(item.key);
      if (!saved || digest(saved) !== item.hash) throw new Error('COS SHA-256 verification failed');
      uploaded++;
    }
    if ((uploaded + reused) % 50 === 0)
      console.log('Verified', uploaded + reused, '/', files.length);
  }

  // Check access with one object before scheduling the whole contest.
  if (!files.length) throw new Error('No images to upload');
  const manifest = manifestFor(files);
  const existingManifest = await store.read(manifest.key);
  if (existingManifest && !existingManifest.equals(manifest.bytes))
    throw new Error('Existing manifest differs, refusing overwrite: ' + manifest.key);
  try {
    await transfer(files[0]);
  } catch (error) {
    throw new Error(files[0].key + ': ' + (error as Error).message);
  }
  const remaining = files.slice(1);
  const results = await Promise.allSettled(
    remaining.map((item) => queue.add(() => transfer(item))),
  );
  const failed = results.flatMap((r, i) =>
    r.status === 'rejected' ? [remaining[i].key + ': ' + r.reason.message] : [],
  );
  console.log({ total: files.length, uploaded, reused, failed: failed.length });
  if (failed.length) throw new Error(failed.slice(0, 5).join('\n'));
  // Publish the inventory only once every referenced object has been verified.
  if (!existingManifest) {
    await store.create(manifest.key, manifest.bytes, 'application/json');
    const saved = await store.read(manifest.key);
    if (!saved?.equals(manifest.bytes)) throw new Error('Manifest verification failed');
  }
  console.log(existingManifest ? 'Reused' : 'Created and verified', manifest.key);
  return { uploaded, reused };
}
