import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const files = {
  html: await readFile(join(root, 'index.html'), 'utf8'),
  css: await readFile(join(root, 'style.css'), 'utf8'),
  game: await readFile(join(root, 'src', 'game.js'), 'utf8'),
  levels: await readFile(join(root, 'src', 'levels.js'), 'utf8')
};

const checks = [
  ['deutsches Dokument', /<html[^>]+lang="de"/.test(files.html)],
  ['Canvas vorhanden', /id="gameCanvas"/.test(files.html)],
  ['Startdialog vorhanden', /id="welcomeDialog"/.test(files.html)],
  ['responsive Layout', /@media\s*\(max-width:/.test(files.css)],
  ['reduzierte Bewegung', /prefers-reduced-motion/.test(files.css)],
  ['mindestens sechs Level', (files.levels.match(/kind:\s*'campaign'/g) || []).length >= 6],
  ['Sandbox vorhanden', /kind:\s*'sandbox'/.test(files.levels)],
  ['lokaler Spielstand', /localStorage/.test(files.game)],
  ['Web Audio', /AudioContext/.test(files.game)],
  ['Debug-Hook', /__fluxwerk/.test(files.game)],
  ['keine externe Runtime', !/(cdn\.jsdelivr|cdnjs|unpkg|<script[^>]+https?:)/i.test(files.html)]
];

let failed = 0;
for (const [label, pass] of checks) {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${label}`);
  if (!pass) failed += 1;
}

if (failed) {
  console.error(`\n${failed} Smoke-Check(s) fehlgeschlagen.`);
  process.exit(1);
}

console.log(`\n${checks.length} Smoke-Checks bestanden.`);
