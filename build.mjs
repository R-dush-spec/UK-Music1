import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const esbuild = process.argv[2] || 'esbuild';
const code = execFileSync(esbuild, [
  'sketch.js', '--bundle', '--format=iife', '--target=ios12,safari12',
  '--loader:.mp3=binary', '--loader:.m4a=binary',
  '--supported:inline-script=false', '--minify', '--legal-comments=none'
], { cwd: root, encoding: 'utf8' });
const file = new URL('index.html', import.meta.url);
const html = readFileSync(file, 'utf8');
const style = readFileSync(new URL('style.css', import.meta.url), 'utf8');

function embed(page, marker, tag, content) {
  const begin = `<!-- BEGIN WEB ${marker} -->`;
  const end = `<!-- END WEB ${marker} -->`;
  const from = page.indexOf(begin);
  const to = page.indexOf(end);
  if (from < 0 || to < from) throw new Error(`Missing ${marker} markers in index.html`);
  return page.slice(0, from) + `${begin}\n  <${tag}>\n${content.trimEnd()}\n  </${tag}>\n  ${end}` +
    page.slice(to + end.length);
}

writeFileSync(file, embed(embed(html, 'STYLE', 'style', style), 'BUILD', 'script', code));
