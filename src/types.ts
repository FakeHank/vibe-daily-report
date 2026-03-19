export interface SessionLog {
  provider: string;
  sessionId: string;
  project: string;
  startedAt?: Date;
  endedAt?: Date;
  durationMinutes: number;
  summary: string;
  changedFiles: string[];
  takeaways: string[];
  eventCounts: {
    commands: number;
    edits: number;
    reads: number;
  };
  sourceFile: string;
}

export interface ParseResult {
  inputFiles: string[];
  sessions: SessionLog[];
}

export interface GenerateOptions {
  date: string;
  generatedAt: Date;
  sessions: SessionLog[];
  inputFiles: string[];
  title?: string;
}
