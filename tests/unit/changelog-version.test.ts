/**
 * The app's version is the first entry of public/changelog.json (docs/MODERNIST.md, stage 5):
 * vite.config.ts builds it into __APP_VERSION__, and Help → About and backups show it.
 */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import changelog from '../../public/changelog.json';

test("the build's version is the changelog's first entry", () => {
  const config = readFileSync(new URL('../../vite.config.ts', import.meta.url), 'utf8');
  expect(config).toContain('const version = changelog[0]?.version;');
  expect(config).toContain('__APP_VERSION__: JSON.stringify(version),');
  expect(changelog[0]?.version).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
});
