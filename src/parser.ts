import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

import type { ParseResult, SessionLog } from './types.js';
import {
  coerceStringList,
  isRecord,
  minutesBetween,
  parseDate,
  pickNumber,
  pickString,
  truncate,
  uniqueStrings
} from './utils.js';

const SUPPORTED_EXTENSIONS = new Set(['.json', '.jsonl', '.ndjson']);
const FILE_LIKE_KEYS = ['file', 'filepath', 'filePath', 'path', 'target', 'targetPath', 'filename', 'name'];
const CHANGE_ARRAY_KEYS = ['changedFiles', 'filesChanged', 'files', 'edits', 'changes', 'patches'];
const EVENT_ARRAY_KEYS = ['events', 'steps', 'actions', 'messages', 'activity'];
const TAKEAWAY_KEYS = ['takeaways', 'insights', 'notes', 'lessons'];

export async function parseSessionLogs(inputTargets: string[]): Promise<ParseResult> {
  const inputFiles = await collectInputFiles(inputTargets);
  const sessions: SessionLog[] = [];

  for (const inputFile of inputFiles) {
    const fileSessions = await parseSessionFile(inputFile);
    sessions.push(...fileSessions);
  }

  sessions.sort((left, right) => {
    const leftTime = left.startedAt?.getTime() ?? 0;
    const rightTime = right.startedAt?.getTime() ?? 0;
    return leftTime - rightTime;
  });

  return { inputFiles, sessions };
}

async function collectInputFiles(inputTargets: string[]): Promise<string[]> {
  const discovered = new Set<string>();

  for (const rawTarget of inputTargets) {
    const target = path.resolve(rawTarget);
    await walkTarget(target, discovered);
  }

  return [...discovered].sort();
}

async function walkTarget(target: string, results: Set<string>): Promise<void> {
  const stat = await import('node:fs/promises').then(({ stat }) => stat(target));

  if (stat.isDirectory()) {
    const entries = await readdir(target, { withFileTypes: true });
    for (const entry of entries) {
      await walkTarget(path.join(target, entry.name), results);
    }
    return;
  }

  if (SUPPORTED_EXTENSIONS.has(path.extname(target).toLowerCase())) {
    results.add(target);
  }
}

async function parseSessionFile(filePath: string): Promise<SessionLog[]> {
  const content = await readFile(filePath, 'utf8');
  if (!content.trim()) {
    return [];
  }

  const entries =
    path.extname(filePath).toLowerCase() === '.json'
      ? parseJsonEntries(content)
      : parseJsonLines(content);

  return entries
    .map((entry, index) => normalizeSession(entry, filePath, index))
    .filter((session): session is SessionLog => session !== undefined);
}

function parseJsonEntries(content: string): unknown[] {
  const parsed = JSON.parse(content) as unknown;

  if (Array.isArray(parsed)) {
    return parsed;
  }

  if (isRecord(parsed)) {
    for (const key of ['sessions', 'entries', 'items', 'logs', 'data']) {
      const value = parsed[key];
      if (Array.isArray(value)) {
        return value;
      }
    }

    return [parsed];
  }

  return [];
}

function parseJsonLines(content: string): unknown[] {
  return content
    .split(/\r?\n/gu)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as unknown);
}

function normalizeSession(entry: unknown, filePath: string, index: number): SessionLog | undefined {
  if (!isRecord(entry)) {
    return undefined;
  }

  const provider = inferProvider(entry, filePath);
  const sessionId =
    pickString(entry, ['sessionId', 'session_id', 'conversationId', 'conversation_id', 'id']) ??
    `${provider.toLowerCase().replace(/\s+/gu, '-')}-${index + 1}`;
  const project =
    pickString(entry, ['project', 'projectName', 'workspace', 'cwd', 'repository', 'repo']) ??
    path.basename(path.dirname(filePath));
  const summary =
    pickString(entry, ['summary', 'title', 'objective', 'task', 'goal', 'request']) ??
    `Worked on ${project}`;
  const startedAt =
    parseDate(entry.startedAt) ??
    parseDate(entry.startTime) ??
    parseDate(entry.createdAt) ??
    parseDate(entry.timestamp) ??
    parseTimelineBoundary(entry, 'start');
  const endedAt =
    parseDate(entry.endedAt) ??
    parseDate(entry.endTime) ??
    parseDate(entry.updatedAt) ??
    parseDate(entry.finishedAt) ??
    parseTimelineBoundary(entry, 'end') ??
    startedAt;
  const explicitDuration =
    pickNumber(entry, ['durationMinutes', 'duration_minutes']) ??
    minutesFromSeconds(pickNumber(entry, ['durationSeconds', 'duration_seconds'])) ??
    minutesBetween(startedAt, endedAt);
  const changedFiles = collectChangedFiles(entry);
  const takeaways = collectTakeaways(entry, summary, changedFiles);
  const eventCounts = countEvents(entry);

  return {
    provider,
    sessionId,
    project,
    startedAt,
    endedAt,
    durationMinutes: explicitDuration,
    summary,
    changedFiles,
    takeaways,
    eventCounts,
    sourceFile: filePath
  };
}

function inferProvider(entry: Record<string, unknown>, filePath: string): string {
  const explicitProvider = pickString(entry, ['provider', 'tool', 'assistant', 'source']);
  if (explicitProvider) {
    return normalizeProviderName(explicitProvider);
  }

  const normalizedPath = filePath.toLowerCase();
  if (normalizedPath.includes('claude')) {
    return 'Claude Code';
  }
  if (normalizedPath.includes('codex')) {
    return 'Codex';
  }
  if (normalizedPath.includes('opencode')) {
    return 'OpenCode';
  }

  return 'Unknown';
}

function normalizeProviderName(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (normalized.includes('claude')) {
    return 'Claude Code';
  }
  if (normalized.includes('codex')) {
    return 'Codex';
  }
  if (normalized.includes('opencode')) {
    return 'OpenCode';
  }
  return truncate(value.trim(), 32);
}

function parseTimelineBoundary(entry: Record<string, unknown>, which: 'start' | 'end'): Date | undefined {
  const events = collectEventRecords(entry);
  const timestamps = events
    .map((event) =>
      parseDate(event.timestamp) ??
      parseDate(event.time) ??
      parseDate(event.createdAt) ??
      parseDate(event.at)
    )
    .filter((date): date is Date => date !== undefined)
    .sort((left, right) => left.getTime() - right.getTime());

  if (timestamps.length === 0) {
    return undefined;
  }

  return which === 'start' ? timestamps[0] : timestamps[timestamps.length - 1];
}

function collectEventRecords(entry: Record<string, unknown>): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];

  for (const key of EVENT_ARRAY_KEYS) {
    const value = entry[key];
    if (!Array.isArray(value)) {
      continue;
    }

    for (const item of value) {
      if (isRecord(item)) {
        results.push(item);
      }
    }
  }

  return results;
}

function collectChangedFiles(entry: Record<string, unknown>): string[] {
  const files = new Set<string>();

  for (const key of CHANGE_ARRAY_KEYS) {
    const value = entry[key];
    addFilesFromUnknown(value, files);
  }

  for (const event of collectEventRecords(entry)) {
    const action = `${event.type ?? ''} ${event.action ?? ''} ${event.kind ?? ''}`.toLowerCase();
    if (!/(edit|write|create|delete|rename|patch|update)/u.test(action)) {
      continue;
    }

    addFilesFromUnknown(event, files);
  }

  return [...files].sort();
}

function addFilesFromUnknown(value: unknown, files: Set<string>): void {
  if (typeof value === 'string') {
    if (looksLikeFilePath(value)) {
      files.add(cleanFilePath(value));
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      addFilesFromUnknown(item, files);
    }
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  for (const key of FILE_LIKE_KEYS) {
    const candidate = value[key];
    if (typeof candidate === 'string' && looksLikeFilePath(candidate)) {
      files.add(cleanFilePath(candidate));
    }
  }

  for (const nestedValue of Object.values(value)) {
    if (nestedValue !== value) {
      addFilesFromUnknown(nestedValue, files);
    }
  }
}

function looksLikeFilePath(value: string): boolean {
  const normalized = value.trim();
  if (!normalized || normalized.includes(' ')) {
    return false;
  }

  return /[./\\]/u.test(normalized) && !normalized.startsWith('http');
}

function cleanFilePath(value: string): string {
  return value.replace(/^\.?\//u, '').trim();
}

function collectTakeaways(entry: Record<string, unknown>, summary: string, changedFiles: string[]): string[] {
  const takeaways = new Set<string>();

  for (const key of TAKEAWAY_KEYS) {
    for (const takeaway of coerceStringList(entry[key])) {
      takeaways.add(truncate(takeaway, 140));
    }
  }

  if (takeaways.size === 0) {
    takeaways.add(truncate(summary, 140));
  }

  if (changedFiles.length > 0) {
    takeaways.add(`Touched ${changedFiles.length} file${changedFiles.length === 1 ? '' : 's'}, led by ${changedFiles[0]}.`);
  }

  return uniqueStrings([...takeaways]);
}

function countEvents(entry: Record<string, unknown>): SessionLog['eventCounts'] {
  let commands = 0;
  let edits = 0;
  let reads = 0;

  for (const event of collectEventRecords(entry)) {
    const descriptor = `${event.type ?? ''} ${event.action ?? ''} ${event.kind ?? ''} ${event.name ?? ''}`.toLowerCase();
    if (/(command|shell|bash|terminal)/u.test(descriptor)) {
      commands += 1;
    }
    if (/(edit|write|patch|create|delete|rename|update)/u.test(descriptor)) {
      edits += 1;
    }
    if (/(read|search|grep|find|inspect)/u.test(descriptor)) {
      reads += 1;
    }
  }

  return { commands, edits, reads };
}

function minutesFromSeconds(value: number | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  return Math.round(value / 60);
}
