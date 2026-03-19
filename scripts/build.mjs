#!/usr/bin/env node

import { chmod, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(rootDir, 'src');
const distDir = path.join(rootDir, 'dist');

async function* walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      yield* walk(fullPath);
      continue;
    }

    yield fullPath;
  }
}

await rm(distDir, { force: true, recursive: true });

let builtCount = 0;

for await (const filePath of walk(srcDir)) {
  if (!filePath.endsWith('.ts')) {
    continue;
  }

  const relativePath = path.relative(srcDir, filePath);
  const outputPath = path.join(distDir, relativePath.replace(/\.ts$/u, '.js'));
  const source = await readFile(filePath, 'utf8');
  const compiled = stripTypeScriptTypes(source, { mode: 'strip' });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, compiled, 'utf8');

  if (path.basename(outputPath) === 'cli.js') {
    await chmod(outputPath, 0o755);
  }

  builtCount += 1;
}

console.log(`Built ${builtCount} TypeScript files into ${path.relative(rootDir, distDir)}/`);
