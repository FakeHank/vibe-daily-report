# vibe-daily-report

`vibe-daily-report` is a small TypeScript CLI that turns AI coding session logs into a polished daily Markdown report. It is built for Vibe Coding users who jump between Claude Code, Codex, OpenCode, and similar tools and want one clean summary for local notes, retrospectives, or Obsidian.

## English

### Features

- Parse session logs from JSON, JSONL, and NDJSON files
- Normalize logs from Claude Code, Codex, OpenCode, and generic exports
- Generate a daily Markdown report with:
  - Work summary
  - Files changed statistics
  - Time spent breakdown by provider and project
  - Key takeaways
- Write the report to a local file by default
- Optionally copy the report into an Obsidian vault
- Zero runtime dependencies, simple to audit and extend

### Quick Start

```bash
npm install
npm run build
node ./dist/cli.js --input ./examples/sample-logs --date 2026-03-19
```

The command above writes `./reports/2026-03-19.md`.

### CLI Usage

```bash
vibe-daily-report --input <file-or-dir> [--output <path>] [options]
```

Options:

- `-i, --input`: file or directory to parse. Repeat the flag or pass a comma-separated list.
- `-o, --output`: markdown output path. Defaults to `./reports/<date>.md`.
- `-d, --date`: report date in `YYYY-MM-DD`. Defaults to the first detected session date.
- `--title`: override the report title.
- `--obsidian-vault`: copy the generated report into an Obsidian vault.
- `--obsidian-folder`: folder inside the vault. Defaults to `Daily Reports`.
- `--stdout`: print the report instead of writing the local output file.
- `-h, --help`: show help.
- `-v, --version`: show version.

### Example Commands

Generate from one folder:

```bash
node ./dist/cli.js --input ./logs --date 2026-03-19
```

Generate from multiple inputs:

```bash
node ./dist/cli.js \
  --input ./exports/claude \
  --input ./exports/codex.json,./exports/opencode.ndjson \
  --output ./reports/friday.md
```

Generate and copy into Obsidian:

```bash
node ./dist/cli.js \
  --input ./logs \
  --obsidian-vault "~/Documents/SecondBrain" \
  --obsidian-folder "Daily/AI Reports"
```

### Supported Input Shape

The parser is intentionally forgiving. It accepts:

- A single JSON object
- A JSON array of sessions
- A JSON object containing `sessions`, `entries`, `items`, `logs`, or `data`
- JSONL / NDJSON files with one JSON object per line

Useful fields include:

```json
{
  "provider": "Codex",
  "sessionId": "codex-101",
  "startedAt": "2026-03-19T10:40:00+08:00",
  "endedAt": "2026-03-19T11:50:00+08:00",
  "project": "vibe-daily-report",
  "summary": "Normalized log parsing for JSON, JSONL, and NDJSON inputs.",
  "filesChanged": ["src/parser.ts", "src/utils.ts"],
  "events": [
    { "timestamp": "2026-03-19T11:12:00+08:00", "type": "command" },
    { "timestamp": "2026-03-19T11:28:00+08:00", "type": "edit", "path": "src/parser.ts" }
  ],
  "takeaways": ["Different AI tools export similar concepts with different field names."]
}
```

### Project Structure

```text
src/
  cli.ts
  parser.ts
  markdown.ts
  types.ts
  utils.ts
scripts/
  build.mjs
  clean.mjs
examples/
  sample-logs/
  example-report.md
```

### Development Notes

- The source code is written in TypeScript.
- The build uses Node.js native TypeScript stripping (`node:module`) to keep the package dependency-free.
- `npm run example` rebuilds the sample report after the CLI has been built.

### Publishing

```bash
npm publish --access public
```

Before publishing, update:

- `author` in `package.json`
- version number
- repository metadata if needed

## 中文

### 项目简介

`vibe-daily-report` 是一个轻量的 TypeScript CLI，用来把 AI 编程助手的会话日志整理成漂亮的日报 Markdown。它适合在 Claude Code、Codex、OpenCode 等工具之间切换的 Vibe Coding 用户，把一天的工作内容统一沉淀到本地文件或 Obsidian。

### 功能特点

- 支持解析 `JSON`、`JSONL`、`NDJSON` 格式日志
- 自动归一化 Claude Code、Codex、OpenCode 以及通用导出的字段
- 生成包含以下内容的日报：
  - 工作摘要
  - 改动文件统计
  - 时间分布
  - 关键收获
- 默认输出到本地 Markdown 文件
- 可选复制到 Obsidian 仓库
- 无运行时依赖，结构简单，方便二次开发

### 快速开始

```bash
npm install
npm run build
node ./dist/cli.js --input ./examples/sample-logs --date 2026-03-19
```

执行后会生成 `./reports/2026-03-19.md`。

### 命令行参数

- `-i, --input`：输入文件或目录。可以重复传入，也可以用逗号分隔多个路径。
- `-o, --output`：输出 Markdown 路径，默认是 `./reports/<date>.md`。
- `-d, --date`：日报日期，格式为 `YYYY-MM-DD`。默认取第一条会话的日期。
- `--title`：自定义报告标题。
- `--obsidian-vault`：把生成结果复制到 Obsidian 仓库。
- `--obsidian-folder`：Obsidian 内的目标目录，默认 `Daily Reports`。
- `--stdout`：直接输出到终端，不写本地文件。
- `-h, --help`：显示帮助。
- `-v, --version`：显示版本。

### 示例

从单个目录生成：

```bash
node ./dist/cli.js --input ./logs --date 2026-03-19
```

生成并同步到 Obsidian：

```bash
node ./dist/cli.js \
  --input ./logs \
  --obsidian-vault "~/Documents/SecondBrain" \
  --obsidian-folder "Daily/AI Reports"
```

### 支持的输入结构

解析器比较宽松，支持：

- 单个 JSON 对象
- JSON 数组
- 包含 `sessions`、`entries`、`items`、`logs`、`data` 的 JSON 对象
- 每行一个 JSON 对象的 JSONL / NDJSON

推荐字段包括：`provider`、`sessionId`、`startedAt`、`endedAt`、`project`、`summary`、`filesChanged`、`events`、`takeaways`。字段不完全一致也没关系，工具会尽量自动识别。

### 开发说明

- 源码使用 TypeScript 编写
- 构建阶段使用 Node.js 原生 TypeScript stripping，减少依赖
- `examples/` 目录包含示例日志和示例日报

### 开源协议

本项目使用 MIT License。
