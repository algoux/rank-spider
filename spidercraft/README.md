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
- 默认只生成 SRK JSON，保留 `contest.refLinks` 和扁平的 `assets/` 相对路径。兼容 `--no-download-banner`。

省略 `-o` 时：

```bash
npm run xcpcio -- https://board.xcpcio.com/ccpc/12th/guizhou-invitational
```

会输出到：

```text
ccpc/ccpc12thguizhou-invitational.srk.json
```

收录时由 srk-collection CI 根据比赛路径和文件名下载素材。例如 `organizations/30/logo.d73cf1bc.png` 对应 `assets/organization-30-logo.d73cf1bc.png`。共享资源用 `xcpcio~` 前缀，路径分隔符用 `~` 表示。

本地查看需下载图片时使用 `--download-banner`：

```bash
npm run xcpcio -- https://board.xcpcio.com/ccpc/12th/guizhou-invitational -o out.srk.json --download-banner
```

图片资源保存位置同 Python 版单次逻辑：`assets/<输出文件名去掉 .srk.json>/*.<ext>`。
