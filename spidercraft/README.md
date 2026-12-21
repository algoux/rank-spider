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
