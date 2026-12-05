import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const GDM = createRequire(import.meta.url)('../lib/gdm.js');
export const here = path.dirname(fileURLToPath(import.meta.url));
export const fixture = name => fs.readFileSync(path.join(here, 'fixtures', name), 'utf8');
export const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gdm-board-test-'));
/** Parses and fails loudly on errors. */
export function parseOk(text) {
  const r = GDM.parse(text);
  if (r.errors.length) throw new Error('Unexpected errors:\n' + r.errors.map(e => `  line ${e.line}: ${e.message}`).join('\n'));
  return r;
}
/** Messages of the errors for a text. */
export const errorsOf = text => GDM.parse(text).errors.map(e => e.message);
