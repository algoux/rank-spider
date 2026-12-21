#!/usr/bin/env -S npx tsx

import { program } from 'commander';
import { generateRank, inferPythonStyleOutputPath } from '../adapters/xcpcio';

program
  .name('xcpcio.ts')
  .argument(
    '<contest-url-or-path>',
    'XCPCIO 榜单 URL 或路径，例如 https://board.xcpcio.com/ccpc/12th/guizhou-invitational',
  )
  .option('-o, --output <file>', '输出文件路径；省略时按 Python 脚本规则自动生成')
  .option('--download-banner', '下载图片资源到本地 assets/', false)
  .option('--no-download-banner', '仅生成供收录的相对路径（默认）')
  .action(
    async (
      contestUrlOrPath: string,
      options: {
        output?: string;
        downloadBanner: boolean;
      },
    ) => {
      const outputPath = options.output ?? inferPythonStyleOutputPath(contestUrlOrPath);
      const result = await generateRank(contestUrlOrPath, outputPath, {
        downloadBanner: options.downloadBanner,
      });

      for (const warning of result.warnings) {
        console.warn(warning);
      }
      if (Object.keys(result.unknown_statuses).length > 0) {
        console.warn(`unknown_statuses: ${JSON.stringify(result.unknown_statuses)}`);
      }

      if (!result.ok) {
        console.error(result.error);
        process.exit(1);
      }

      console.log(`Output written to ${result.output_path}`);
    },
  );

program.parse();
