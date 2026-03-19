import path from 'node:path';

import type { GenerateOptions, SessionLog } from './types.js';
import { formatDateTime, formatDuration, formatTime, sanitizeMarkdown, truncate } from './utils.js';

interface FileStat {
  count: number;
  providers: Set<string>;
}

export function generateMarkdownReport(options: GenerateOptions): string {
  const { date, generatedAt, inputFiles, sessions, title } = options;
  const providers = aggregateMinutesBy(sessions, (session) => session.provider);
  const projects = aggregateMinutesBy(sessions, (session) => session.project);
  const fileStats = aggregateFileStats(sessions);
  const totalMinutes = sessions.reduce((sum, session) => sum + session.durationMinutes, 0);
  const uniqueProjects = [...new Set(sessions.map((session) => session.project))];
  const uniqueProviders = [...providers.keys()];
  const summaryLines = buildSummaryLines(sessions, totalMinutes, uniqueProviders, uniqueProjects, fileStats);
  const takeawayLines = buildTakeaways(sessions, projects, fileStats, totalMinutes);
  const sessionTimeline = [...sessions].sort((left, right) => {
    const leftTime = left.startedAt?.getTime() ?? 0;
    const rightTime = right.startedAt?.getTime() ?? 0;
    return leftTime - rightTime;
  });
  const headerTitle = title?.trim() || `Vibe Daily Report - ${date}`;

  return [
    `# ${headerTitle}`,
    '',
    `> Generated on ${generatedAt.toISOString()} from ${inputFiles.length} log file${inputFiles.length === 1 ? '' : 's'}.`,
    '',
    '## Snapshot',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    `| Date | ${date} |`,
    `| Sessions | ${sessions.length} |`,
    `| Providers | ${uniqueProviders.join(', ')} |`,
    `| Projects | ${uniqueProjects.length} |`,
    `| Files changed | ${fileStats.length} |`,
    `| Focus time | ${formatDuration(totalMinutes)} |`,
    '',
    '## Summary of Work',
    '',
    ...summaryLines.map((line) => `- ${line}`),
    '',
    '## Files Changed',
    '',
    '| File | Touches | Providers |',
    '| --- | ---: | --- |',
    ...fileStats.slice(0, 20).map((stat) => {
      return `| \`${sanitizeMarkdown(stat.filePath)}\` | ${stat.count} | ${[...stat.providers].join(', ')} |`;
    }),
    ...(fileStats.length === 0 ? ['| None detected | 0 | - |'] : []),
    '',
    '## Time Spent Breakdown',
    '',
    '### By provider',
    '',
    '| Provider | Time | Sessions |',
    '| --- | ---: | ---: |',
    ...renderAggregateTable(sessions, providers),
    '',
    '### By project',
    '',
    '| Project | Time | Sessions |',
    '| --- | ---: | ---: |',
    ...renderAggregateTable(sessions, projects),
    '',
    '### Session timeline',
    '',
    '| Time | Provider | Project | Focus |',
    '| --- | --- | --- | --- |',
    ...sessionTimeline.map((session) => {
      const timeWindow = `${formatTime(session.startedAt)} - ${formatTime(session.endedAt)}`;
      return `| ${timeWindow} | ${sanitizeMarkdown(session.provider)} | ${sanitizeMarkdown(session.project)} | ${sanitizeMarkdown(truncate(session.summary, 80))} |`;
    }),
    '',
    '## Key Takeaways',
    '',
    ...takeawayLines.map((line) => `- ${line}`),
    '',
    '## Source Logs',
    '',
    ...inputFiles.map((inputFile) => `- \`${sanitizeMarkdown(path.relative(process.cwd(), inputFile) || inputFile)}\``),
    ''
  ].join('\n');
}

function aggregateMinutesBy(
  sessions: SessionLog[],
  pickKey: (session: SessionLog) => string
): Map<string, { minutes: number; sessions: number }> {
  const result = new Map<string, { minutes: number; sessions: number }>();

  for (const session of sessions) {
    const key = pickKey(session);
    const existing = result.get(key) ?? { minutes: 0, sessions: 0 };
    existing.minutes += session.durationMinutes;
    existing.sessions += 1;
    result.set(key, existing);
  }

  return new Map([...result.entries()].sort((left, right) => right[1].minutes - left[1].minutes));
}

function aggregateFileStats(sessions: SessionLog[]): Array<FileStat & { filePath: string }> {
  const fileMap = new Map<string, FileStat>();

  for (const session of sessions) {
    for (const filePath of session.changedFiles) {
      const stat = fileMap.get(filePath) ?? { count: 0, providers: new Set<string>() };
      stat.count += 1;
      stat.providers.add(session.provider);
      fileMap.set(filePath, stat);
    }
  }

  return [...fileMap.entries()]
    .map(([filePath, stat]) => ({ filePath, ...stat }))
    .sort((left, right) => right.count - left.count || left.filePath.localeCompare(right.filePath));
}

function buildSummaryLines(
  sessions: SessionLog[],
  totalMinutes: number,
  providers: string[],
  projects: string[],
  fileStats: Array<FileStat & { filePath: string }>
): string[] {
  const lines = [
    `Spent ${formatDuration(totalMinutes)} across ${sessions.length} AI coding session${sessions.length === 1 ? '' : 's'} using ${providers.join(', ')}.`,
    `Active projects: ${projects.slice(0, 4).join(', ')}${projects.length > 4 ? ', and more' : ''}.`
  ];

  if (fileStats.length > 0) {
    lines.push(
      `Most-touched files were ${fileStats
        .slice(0, 3)
        .map((stat) => `\`${stat.filePath}\``)
        .join(', ')}.`
    );
  }

  const uniqueSummaries = [...new Set(sessions.map((session) => sanitizeMarkdown(session.summary)))].slice(0, 4);
  lines.push(...uniqueSummaries.map((summary) => truncate(summary, 120)));

  return lines;
}

function buildTakeaways(
  sessions: SessionLog[],
  projects: Map<string, { minutes: number; sessions: number }>,
  fileStats: Array<FileStat & { filePath: string }>,
  totalMinutes: number
): string[] {
  const lines: string[] = [];
  const topProject = projects.entries().next().value as [string, { minutes: number; sessions: number }] | undefined;

  if (topProject) {
    lines.push(`Most focus went to ${topProject[0]} with ${formatDuration(topProject[1].minutes)} across ${topProject[1].sessions} session(s).`);
  }

  if (fileStats[0]) {
    lines.push(`The hottest file was \`${fileStats[0].filePath}\`, touched ${fileStats[0].count} time(s).`);
  }

  const commandHeavySessions = sessions.filter((session) => session.eventCounts.commands > 0).length;
  if (commandHeavySessions > 0) {
    lines.push(`${commandHeavySessions} session(s) included terminal-heavy work, which usually signals implementation or debugging rather than pure planning.`);
  }

  const earliest = sessions.find((session) => session.startedAt)?.startedAt;
  const latest = [...sessions].reverse().find((session) => session.endedAt)?.endedAt;
  if (earliest && latest) {
    lines.push(`The workday stretched from ${formatDateTime(earliest)} to ${formatDateTime(latest)} with ${formatDuration(totalMinutes)} of tracked focus time.`);
  }

  const takeawayPool = [...new Set(sessions.flatMap((session) => session.takeaways))].slice(0, 3);
  lines.push(...takeawayPool);

  return lines.map((line) => truncate(line, 160));
}

function renderAggregateTable(
  sessions: SessionLog[],
  aggregate: Map<string, { minutes: number; sessions: number }>
): string[] {
  if (aggregate.size === 0) {
    return ['| None | 0m | 0 |'];
  }

  return [...aggregate.entries()].map(([label, stat]) => {
    return `| ${sanitizeMarkdown(label)} | ${formatDuration(stat.minutes)} | ${countSessionsForLabel(sessions, label)} |`;
  });
}

function countSessionsForLabel(sessions: SessionLog[], label: string): number {
  return sessions.filter((session) => session.provider === label || session.project === label).length;
}
