# spidercraft

爬取榜单数据并生成 srk，支持多种数据源。

## 环境准备

- Node.js 18+（推荐使用 [fnm](https://github.com/Schniz/fnm) 并开启 `--use-on-cd` 来自动切换 Node 环境）

## 安装依赖

```bash
npm i
```

## 使用

查看 `src/programs/` 下的 CLI 脚本来使用。通常根据文件名即可判断用途，也可以添加 `-h` 参数了解使用方法。

示例：

```bash
./src/programs/cf-gym.ts -h
./src/programs/cf-gym.ts 102056
```

### XCPCIO

`xcpcio.ts` 支持直接输入 `board.xcpcio.com` 的完整榜单 URL，脚本会自动提取 path 并抓取对应的 `config.json`、`team.json`、`run.json` 等数据。

默认从 `board-data.xcpcio.com/data/` 读取配置，仅在该配置返回 404 时尝试旧的 `board.xcpcio.com/data/`。支持内嵌或由配置引用的队伍和学校数据（引用限 XCPCIO 数据域名），也兼容旧版独立 JSON 文件。URL 查询参数只影响原网页视图，导出的 SRK 会保留所有队伍。

```bash
npm run xcpcio -- https://board.xcpcio.com/ccpc/12th/guizhou-invitational -o out.srk.json
```

也可以继续传入 path：

```bash
npm run xcpcio -- /ccpc/12th/guizhou-invitational -o out.srk.json
```

参数说明：

- `<contest-url-or-path>`：XCPCIO 榜单完整 URL 或 path。完整 URL 会自动提取 path，例如 `https://board.xcpcio.com/ccpc/12th/guizhou-invitational` 会按 `/ccpc/12th/guizhou-invitational` 抓取。
- `-o, --output <file>`：输出 SRK JSON 的路径。省略时按 Python 版批量脚本规则自动生成文件名：
  - `/icpc/<year>/<name>` -> `icpc/icpc<year><name>.srk.json`
  - `/ccpc/<series>/<name>` -> `ccpc/ccpc<series><name>.srk.json`
  - `/provincial-contest/<year>/<name>` -> `province/ccpc<year><name>.srk.json`
- CLI 默认下载图片到 SRK 同级的 `assets/`，也可显式传入 `--download-banner`。仅预览榜单时可用 `--no-download-banner` 跳过下载，输出的相对路径保持一致。

省略 `-o` 时：

```bash
npm run xcpcio -- https://board.xcpcio.com/ccpc/12th/guizhou-invitational
```

会输出到：

```text
ccpc/ccpc12thguizhou-invitational.srk.json
```

### 本地整理媒体素材

建议每场比赛使用单独的输出目录，避免不同比赛的同名图片冲突。例如：

```bash
npm run xcpcio -- https://board.xcpcio.com/icpc/51st/nanchang -o icpc2026nanchang/icpc2026nanchang.srk.json
```

爬虫在本地解析源地址并下载榜单引用的图片。SRK 中只写 `assets/banner.jpg` 等相对路径。下载失败或已有同名文件内容不同时，命令报错并停止写入新榜单，已下载的文件保留在本地。

收录前手动将该场比赛的 `assets/` 目录内容上传至 `srk-storage/<alias>/assets/`。例如上例的 Banner 对应 `srk-storage/icpc2026nanchang/assets/banner.jpg`。收录仓库只提交清洗好的榜单和目录配置。原始榜单链接仅用于注明来源。

### 本地素材命令

使用 Node.js 22，进入 `spidercraft/` 并运行 `npm ci`。默认从仓库根目录的 `.env` 读取 `COS_SECRET_ID`、`COS_SECRET_KEY`、`COS_BUCKET`（桶名含 APPID）和 `COS_REGION`。临时凭证另需 `COS_SECURITY_TOKEN`。使用 COS 默认请求域名。可以用 `--env-file <文件路径>` 指定其他凭证文件。不要提交凭证。

```bash
# 下载并校验，不连接 COS。显式追加 --upload 才会在本次导出后上传
npm run assets -- xcpcio https://board.xcpcio.com/icpc/51st/nanchang --alias icpc2026nanchang-local-test

# 校验本地文件并预览目标目录
npm run assets -- upload exports/icpc2026nanchang-local-test/icpc2026nanchang-local-test.srk.json --dry-run

# 上传已有榜单的图片，也可在上传中断后重跑
npm run assets -- upload exports/icpc2026nanchang-local-test/icpc2026nanchang-local-test.srk.json
```

可用 `--out-dir <目录>` 指定导出根目录。上传时以 SRK 文件名去掉 `.srk.json` 后的部分作为 alias。只处理 Banner、队伍头像、照片和成员头像实际引用的 `assets/<文件名>`。支持 PNG、JPEG、WebP、GIF 和 AVIF，单文件上限 16 MiB、4800 万像素。图片全部通过本地检查后，命令使用 GetObject 和 PutObject 访问 `srk-storage/<alias>/assets/`。内容一致则复用，同名不同内容则报错。新上传的对象逐个读回比对 SHA-256。失败时已写入的文件会保留，可用 upload 子命令继续。不会上传 SRK。

XCPCIO 图片优先使用队伍或学校明确提供的链接，缺失时按配置展开学校 Logo 和队伍照片模板。裸路径从数据根目录解析，`./` 和 `../` 相对比赛目录解析。SVG Banner 导出为静态 PNG，来源记录保留原 SVG 链接。没有图片引用时跳过 COS。

### 素材清单

爬虫将原始榜单地址、图片来源和 SHA-256 保存在本地 `<alias>.srk.json.sources.json`，供分步上传时读取。请将它留在 SRK 旁边，无需提交到收录仓库。来源 URL 不保留查询参数或片段。内嵌图片或缺少来源记录时，`source` 为 `null`。若本地图片与记录的哈希不符，先核实并更新来源。

所有图片读回校验通过后，上传命令写入并读回 `srk-storage/<alias>/manifest.json`。清单记录版本、alias、原始榜单链接、数量和按 SRK 相对路径索引的图片信息（来源 URL、SHA-256、字节数、MIME 类型）。已存在且相同的清单会直接复用。不同的清单会阻止上传，避免覆盖历史记录。
