import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { digest, writeSources } from '../src/asset-sources';
import { LocalAssets } from '../src/adapters/xcpcio-assets';
import { checkAlias, plan, Store, upload } from '../src/assets';

async function main() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'srk-upload-'));
  try {
    const file = path.join(dir, 'demo-test.srk.json');
    const ref = 'assets/logo.png';
    const image = await sharp({ create: { width: 1, height: 1, channels: 3, background: 'red' } })
      .png()
      .toBuffer();
    const write = (banner: string) =>
      fs.writeFile(
        file,
        JSON.stringify({
          contest: { banner: { image: banner, link: 'https://example.org/' } },
          rows: [{ user: { avatar: ref, photo: ref, teamMembers: [{ avatar: ref }] } }],
        }),
      );
    await fs.writeFile(file, JSON.stringify({ contest: {}, rows: [] }));
    assert.deepEqual(await plan(file), []);
    const local = new LocalAssets();
    const banner = local.add('banner.svg', {
      bytes: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20"/></svg>',
      ),
    });
    assert.equal(banner, 'assets/banner.png');
    await local.save(
      path.join(dir, 'svg', 'rank.srk.json'),
      'https://board.xcpcio.com/icpc/49th/world-finals',
      new Set([banner]),
    );
    assert.equal((await sharp(path.join(dir, 'svg', banner)).metadata()).format, 'png');
    await fs.mkdir(path.join(dir, 'assets'));
    await fs.writeFile(path.join(dir, ref), image);
    await fs.writeFile(path.join(dir, 'assets/unused.png'), 'not an image');
    await write(ref);
    const source = 'https://example.org/logo.png';
    const board = 'https://example.org/contest';
    assert.equal((await plan(file))[0].source, null);
    await writeSources(file, {
      board,
      assets: { [ref]: { source: source + '?token=secret#frag', sha256: digest(image) } },
    });
    const files = await plan(file);
    assert.deepEqual(
      files.map((f) => f.key),
      ['srk-storage/demo-test/assets/logo.png'],
    );
    const objects = new Map<string, Buffer>();
    const manifestKey = 'srk-storage/demo-test/manifest.json';
    const store: Store = {
      async read(key) {
        return objects.get(key);
      },
      async create(key, bytes, mime) {
        assert.equal(mime, key === manifestKey ? 'application/json' : 'image/png');
        assert(!objects.has(key));
        objects.set(key, bytes);
      },
    };
    assert.deepEqual(await upload(files, store), { uploaded: 1, reused: 0 });
    const manifest = JSON.parse(objects.get(manifestKey)!.toString());
    assert.equal(manifest.alias, 'demo-test');
    assert.equal(manifest.board, board);
    assert.equal(manifest.count, 1);
    assert.deepEqual(manifest.assets[ref], {
      source,
      sha256: digest(image),
      size: image.length,
      contentType: 'image/png',
    });
    assert.deepEqual(await upload(files, store), { uploaded: 0, reused: 1 });
    await assert.rejects(upload([{ ...files[0], source: null }], store), /manifest differs/);
    objects.clear();
    objects.set(files[0].key, Buffer.from('existing'));
    await assert.rejects(upload(files, store), /refusing overwrite/);
    assert.equal(objects.size, 1);
    objects.clear();
    await assert.rejects(
      upload(files, {
        ...store,
        async create(key) {
          objects.set(key, Buffer.from('bad'));
        },
      }),
      /verification failed/,
    );
    assert(!objects.has(manifestKey));
    objects.set(files[0].key, image);
    assert.deepEqual(await upload(files, store), { uploaded: 0, reused: 1 });
    assert(objects.has(manifestKey));
    await writeSources(file, { board, assets: { [ref]: { source, sha256: 'stale' } } });
    await assert.rejects(plan(file), /Stale asset source/);
    assert.throws(() => checkAlias('../demo'));
    for (const invalid of [
      'https://example.org/logo.png',
      'assets/../secret.png',
      '/tmp/logo.png',
    ]) {
      await write(invalid);
      await assert.rejects(plan(file), /relative raster/);
    }
    await write(ref);
    await fs.unlink(path.join(dir, ref));
    await assert.rejects(plan(file), /ENOENT/);
    await fs.symlink(file, path.join(dir, ref));
    await assert.rejects(plan(file), /Invalid local image/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
