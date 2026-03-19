#!/usr/bin/env node

import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { generateMarkdownReport } from './markdown.js';
import { parseSessionLogs } from './parser.js';
import { resolveHome } from './utils.js';

interface CliOptions {
  inputs: string[];
  output?: string;
  date?: string;
  obsidianVault?: string;
  obsidianFolder?: string;
  title?: string;
  stdout: boolean;
  help: boolean;
  version: boolean;
}

await main();

async function main(): Promise<void> {
  try {
    const options = parseArgs(process.argv.slice(2));

    if (options.help) {
      printHelp();
      process.exit(0);
    }

    if (options.version) {
      process.stdout.write('vibe-daily-report 0.1.0\n');
      process.exit(0);
    }

    if (options.inputs.length === 0) {
      process.stderr.write('Missing required --input argument.\n\n');
      printHelp();
      process.exit(1);
    }

    const result = await parseSessionLogs(options.inputs);
    if (result.sessions.length === 0) {
      process.stderr.write('No supported sessions were found in the provided inputs.\n');
      process.exit(1);
    }

    const reportDate = options.date ?? inferReportDate(result.sessions);
    const outputPath = path.resolve(options.output ?? path.join(process.cwd(), 'reports', `${reportDate}.md`));
    const report = generateMarkdownReport({
      date: reportDate,
      generatedAt: new Date(),
      inputFiles: result.inputFiles,
      sessions: result.sessions,
      title: options.title
    });

    if (!options.stdout) {
      await mkdir(path.dirname(outputPath), { recursive: true });
      await writeFile(outputPath, report, 'utf8');
    }

    let obsidianPath: string | undefined;
    if (options.obsidianVault) {
      const vaultRoot = path.resolve(resolveHome(options.obsidianVault));
      const folderName = options.obsidianFolder ?? 'Daily Reports';
      obsidianPath = path.join(vaultRoot, folderName, path.basename(outputPath));
      await mkdir(path.dirname(obsidianPath), { recursive: true });
      if (options.stdout) {
        await writeFile(obsidianPath, report, 'utf8');
      } else {
        await copyFile(outputPath, obsidianPath);
      }
    }

    if (options.stdout) {
      process.stdout.write(report);
      process.exit(0);
    }

    const totalMinutes = result.sessions.reduce((sum, session) => sum + session.durationMinutes, 0);
    process.stdout.write(`Report written to ${outputPath}\n`);
    process.stdout.write(`Parsed ${result.sessions.length} session(s) from ${result.inputFiles.length} file(s) for ${reportDate} (${totalMinutes} minutes).\n`);

    if (obsidianPath) {
      process.stdout.write(`Copied to Obsidian vault at ${obsidianPath}\n`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Error: ${message}\n`);
    process.exit(1);
  }
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    inputs: [],
    stdout: false,
    help: false,
    version: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];

    switch (token) {
      case '--input':
      case '-i':
        options.inputs.push(...splitInputValue(argv[++index]));
        break;
      case '--output':
      case '-o':
        options.output = argv[++index];
        break;
      case '--date':
      case '-d':
        options.date = argv[++index];
        break;
      case '--obsidian-vault':
        options.obsidianVault = argv[++index];
        break;
      case '--obsidian-folder':
        options.obsidianFolder = argv[++index];
        break;
      case '--title':
        options.title = argv[++index];
        break;
      case '--stdout':
        options.stdout = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      case '--version':
      case '-v':
        options.version = true;
        break;
      default:
        throw new Error(`Unknown argument: ${token}`);
    }
  }

  return options;
}

function splitInputValue(value: string | undefined): string[] {
  if (!value) {
    throw new Error('Expected a value after --input.');
  }

  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function inferReportDate(sessions: Array<{ startedAt?: Date; endedAt?: Date }>): string {
  const candidate = sessions.find((session) => session.startedAt)?.startedAt ?? sessions[0]?.endedAt ?? new Date();
  return candidate.toISOString().slice(0, 10);
}

function printHelp(): void {
  process.stdout.write(
    [
      'vibe-daily-report',
      '',
      'Turn AI coding session logs into a clean daily markdown report.',
      '',
      'Usage:',
      '  vibe-daily-report --input <file-or-dir> [--output <path>] [options]',
      '',
      'Options:',
      '  -i, --input            File or directory to parse. Repeat the flag or pass a comma-separated list.',
      '  -o, --output           Markdown output path. Defaults to ./reports/<date>.md',
      '  -d, --date             Report date in YYYY-MM-DD. Defaults to the first session date.',
      '      --title            Custom report title',
      '      --obsidian-vault   Copy the generated report into an Obsidian vault',
      '      --obsidian-folder  Folder inside the vault. Defaults to "Daily Reports"',
      '      --stdout           Print the report instead of writing the local output file',
      '  -h, --help             Show help',
      '  -v, --version          Show version',
      ''
    ].join('\n')
  );
}
