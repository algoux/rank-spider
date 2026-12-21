import path from 'node:path';
import { program } from 'commander';
import { generateRank } from '../adapters/xcpcio';
import { checkAlias, cosStore, plan, upload } from '../assets';

async function processRank(file: string, write: boolean, envFile?: string) {
  const files = await plan(file);
  if (!files.length) {
    console.log('No referenced images. Skipping COS.');
    return;
  }
  console.log(
    file,
    files.length,
    'images,',
    files.reduce((n, f) => n + f.size, 0),
    'bytes',
  );
  console.log('COS:', path.posix.dirname(files[0].key) + '/');
  if (write) await upload(files, await cosStore(envFile));
  else console.log('Local validation only. No COS requests.');
}

program.name('assets').description('本地整理、校验并按需上传 SRK 图片');
program
  .command('xcpcio <board>')
  .requiredOption('--alias <name>', '榜单文件名主干，同时用于 COS 目录')
  .option('--out-dir <dir>', '本地输出根目录', 'exports')
  .option('--upload', '下载并校验完成后上传 COS 并读回校验')
  .option('--env-file <path>', '指定凭证文件，默认仓库根目录 .env')
  .action(async (board, options) => {
    const alias = checkAlias(options.alias);
    const cwd = path.resolve(options.outDir, alias);
    const result = await generateRank(board, alias + '.srk.json', { cwd, downloadBanner: true });
    for (const message of result.warnings) console.warn(message);
    if (!result.ok || !result.output_path) throw new Error(result.error || 'Export failed');
    await processRank(result.output_path, Boolean(options.upload), options.envFile);
  });

program
  .command('upload <srk>')
  .description('仅上传已清洗榜单引用的本地素材，按文件名推导 alias')
  .option('--dry-run', '仅校验文件和目标路径，不连接 COS')
  .option('--env-file <path>', '指定凭证文件，默认仓库根目录 .env')
  .action(async (file, options) => processRank(file, !options.dryRun, options.envFile));

program.parseAsync().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
