import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// PowerShell allows `?` in a variable name, so "account $account?" reads a variable named `account?`. Under
// Set-StrictMode (scripts/aws/_common.ps1) that throws, and only on the -Apply path, where Confirm-Yes runs.
// Found by rehearsing budget.ps1 -Apply against the local AWS emulator. Write ${name}? instead.
describe('AWS scripts: no "$name?" inside strings', () => {
  for (const file of readdirSync('scripts/aws').filter((f) => f.endsWith('.ps1'))) {
    it(file, () => {
      const bad = readFileSync(`scripts/aws/${file}`, 'utf8')
        .split(/\r?\n/)
        .map((line, i) => ({ line: i + 1, text: line }))
        .filter(({ text }) => /\$[A-Za-z_][A-Za-z0-9_]*\?/.test(text) && !text.trimStart().startsWith('#'));
      expect(bad).toEqual([]);
    });
  }
});
