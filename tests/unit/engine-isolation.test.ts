/**
 * The engine must stay pure: no browser, storage, UI or Node imports, so the same code
 * runs in the app, in tests, in DartBot simulations and in a Supabase Edge Function.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const engineDir = join(root, 'src/engine');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return p.endsWith('.ts') && !p.endsWith('.test.ts') && !p.endsWith('test-utils.ts') ? [p] : [];
  });
}

function engineOptions(): ts.CompilerOptions {
  const configPath = join(root, 'tsconfig.engine.json');
  const config = ts.readConfigFile(configPath, (p) => ts.sys.readFile(p));
  return ts.parseJsonConfigFileContent(config.config, ts.sys, root).options;
}

describe('engine isolation', () => {
  test('engine files import only other engine files', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(engineDir)) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]/g)) {
        const spec = m[1] ?? '';
        const target = resolve(dirname(file), spec);
        if (!spec.startsWith('.') || relative(engineDir, target).startsWith('..')) {
          offenders.push(`${relative(root, file)} → ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('the engine compiles with no DOM or Node types', () => {
    const options = engineOptions();
    expect(options.lib).toEqual(['lib.es2023.d.ts']);
    expect(options.types).toEqual([]);
    const program = ts.createProgram(sourceFiles(engineDir), { ...options, noEmit: true });
    const diagnostics = ts
      .getPreEmitDiagnostics(program)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
    expect(diagnostics).toEqual([]);
  });

  test('browser globals are compile errors under the engine settings', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dart-engine-'));
    try {
      const file = join(dir, 'probe.ts');
      writeFileSync(file, 'export const a = window.innerWidth + document.title.length;\nexport const b = indexedDB;\n');
      const program = ts.createProgram([file], { ...engineOptions(), noEmit: true });
      const messages = ts
        .getPreEmitDiagnostics(program)
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
        .join('\n');
      for (const name of ['window', 'document', 'indexedDB']) expect(messages).toContain(`Cannot find name '${name}'`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
