// Dossier builder for this entry: summarises game/ + screenshots/ into the
// deterministic makefun/dossier/v1 JSON the judge reads. Source files are
// inlined as text (index.html first, then the modules it imports in import
// order, then the rest by path) up to the text cap; assets and screenshots
// are listed by path and bytes. Same directory in, same bytes out.

import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DOSSIER_MAX_BYTES = 262144;
export const DOSSIER_MAX_IMAGES = 4;
export const GAME_PATH_MAX_BYTES = 1000;
export const INDEX_HTML_MAX_BYTES = 1048576;

export interface DossierCaps {
  text_max_bytes: number;
  screenshots?: { max: number; max_bytes: number };
  game_max_files?: number;
  game_max_bytes?: number;
  game_path_max_bytes?: number;
}

export class DossierError extends Error {
  limit?: string;
  constructor(message: string, limit?: string) {
    super(message);
    this.limit = limit;
  }
}

const SOURCE_EXT = new Set(['.html', '.js', '.mjs', '.css', '.glsl', '.vert', '.frag', '.wgsl', '.json']);
const extOf = (p: string) => {
  const i = p.lastIndexOf('.');
  return i < 0 ? '' : p.slice(i).toLowerCase();
};

export function classifyGamePath(path: string): 'source' | 'vendored' | 'asset' {
  const parts = path.split('/');
  if (parts.includes('vendor')) return 'vendored';
  if (/\.min\.(js|mjs|css)$/.test(path)) return 'vendored';
  return SOURCE_EXT.has(extOf(path)) ? 'source' : 'asset';
}

interface GameFile { path: string; bytes: number; kind: string }

function walkGame(dir: string, caps: DossierCaps): GameFile[] {
  const root = join(dir, 'game');
  let stat;
  try { stat = lstatSync(root); } catch { throw new DossierError('game/ is missing'); }
  if (!stat.isDirectory()) throw new DossierError('game/ is not a directory');
  const files: GameFile[] = [];
  let entries = 0;
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop() as string;
    const listing = readdirSync(rel === '' ? root : join(root, rel), { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const e of listing) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      entries++;
      if (Buffer.byteLength(path) > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) {
        throw new DossierError(`game/${path} path too long`, 'game_path_max_bytes');
      }
      const st = lstatSync(join(root, path));
      if (st.isDirectory()) stack.push(path);
      else if (st.isFile()) files.push({ path, bytes: st.size, kind: classifyGamePath(path) });
      else throw new DossierError(`game/${path} is a link or special file`);
    }
  }
  if (caps.game_max_files != null && entries > caps.game_max_files) {
    throw new DossierError(`game/ has ${entries} entries`, 'game_max_files');
  }
  const total = files.reduce((s, f) => s + f.bytes, 0);
  if (caps.game_max_bytes != null && total > caps.game_max_bytes) {
    throw new DossierError(`game/ files come to ${total} bytes`, 'game_max_bytes');
  }
  const index = files.find(f => f.path === 'index.html');
  if (!index) throw new DossierError('game/index.html is missing');
  if (index.bytes > INDEX_HTML_MAX_BYTES) throw new DossierError('game/index.html too large');
  return files.sort((a, b) => (a.path < b.path ? -1 : 1));
}

function readScreenshots(dir: string, caps: DossierCaps) {
  const root = join(dir, 'screenshots');
  let names: string[];
  try {
    names = readdirSync(root, { withFileTypes: true })
      .filter(e => e.isFile() && !e.name.startsWith('.'))
      .map(e => e.name).sort();
  } catch { throw new DossierError('screenshots/ is missing'); }
  if (names.length === 0) throw new DossierError('screenshots/ holds no image');
  const max = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  if (names.length > max) throw new DossierError(`screenshots/ has ${names.length} files`, 'screenshots.max');
  const maxBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  return names.map(name => {
    const bytes = readFileSync(join(root, name));
    if (bytes.length > maxBytes) {
      throw new DossierError(`screenshots/${name} is ${bytes.length} bytes`, 'screenshots.max_bytes');
    }
    const isPng = bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50;
    const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (!isPng && !isJpeg) throw new DossierError(`screenshots/${name} is neither PNG nor JPEG`);
    return { path: `screenshots/${name}`, bytes: bytes.length };
  });
}

// Static import specifiers of a module, in source order (lexical scan).
function importSpecifiers(text: string): string[] {
  const out: string[] = [];
  const re = /(?:import|export)\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push(m[1]);
  return out;
}

function resolveRelative(fromPath: string, spec: string): string | null {
  if (!spec.startsWith('./') && !spec.startsWith('../')) return null;
  const parts = fromPath.split('/').slice(0, -1);
  for (const seg of spec.split('/')) {
    if (seg === '.' || seg === '') continue;
    else if (seg === '..') { if (!parts.length) return null; parts.pop(); }
    else parts.push(seg);
  }
  return parts.join('/');
}

// index.html first, then its module scripts depth-first in import order,
// then every remaining source file by path.
function sourceOrder(dir: string, files: GameFile[]): GameFile[] {
  const byPath = new Map(files.map(f => [f.path, f]));
  const ordered: GameFile[] = [];
  const seen = new Set<string>();
  const visit = (path: string) => {
    if (seen.has(path)) return;
    const f = byPath.get(path);
    if (!f || f.kind !== 'source') return;
    seen.add(path);
    ordered.push(f);
    if (/\.(js|mjs)$/.test(path)) {
      const text = readFileSync(join(dir, 'game', path), 'utf8');
      for (const spec of importSpecifiers(text)) {
        const resolved = resolveRelative(path, spec);
        if (resolved) visit(resolved);
      }
    }
  };
  visit('index.html');
  const html = readFileSync(join(dir, 'game', 'index.html'), 'utf8');
  const scriptRe = /<script[^>]*\ssrc=["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = scriptRe.exec(html))) {
    const resolved = resolveRelative('index.html', m[1].startsWith('./') || m[1].startsWith('../') ? m[1] : `./${m[1]}`);
    if (resolved) visit(resolved);
  }
  for (const f of files) if (f.kind === 'source') visit(f.path);
  return ordered;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) as string;
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`).join(',')}}`;
}

export function buildDossier(dir: string, caps: DossierCaps): string {
  const files = walkGame(dir, caps);
  const screenshots = readScreenshots(dir, caps);
  const sources = sourceOrder(dir, files);
  const vendored = files.filter(f => f.kind === 'vendored');
  const assets = files.filter(f => f.kind === 'asset');
  const assetByExt: Record<string, { count: number; bytes: number }> = {};
  for (const a of assets) {
    const ext = extOf(a.path) || '(none)';
    assetByExt[ext] = assetByExt[ext] || { count: 0, bytes: 0 };
    assetByExt[ext].count++;
    assetByExt[ext].bytes += a.bytes;
  }
  const totalBytes = files.reduce((s, f) => s + f.bytes, 0);
  const head = [
    '## Game',
    '',
    `Static browser game: ${files.length} files, ${totalBytes} bytes ` +
      `(${sources.length} source, ${vendored.length} vendored, ${assets.length} asset).`,
    ...vendored.map(f => `Vendored: game/${f.path} (${f.bytes} bytes)`),
    ...Object.keys(assetByExt).sort().map(ext =>
      `Assets ${ext}: ${assetByExt[ext].count} files, ${assetByExt[ext].bytes} bytes`),
    `Screenshots: ${screenshots.map(s => `${s.path} (${s.bytes} bytes)`).join(', ')}`,
    '',
  ].join('\n');

  let text = head;
  let omittedFiles = 0, omittedBytes = 0;
  for (let i = 0; i < sources.length; i++) {
    const f = sources[i];
    const body = readFileSync(join(dir, 'game', f.path), 'utf8');
    const lines = body.split('\n').length;
    const block = `### game/${f.path} (${lines} lines, ${f.bytes} bytes)\n\n\`\`\`\n${body}${body.endsWith('\n') ? '' : '\n'}\`\`\`\n\n`;
    if (Buffer.byteLength(text + block) <= caps.text_max_bytes) {
      text += block;
      continue;
    }
    // First file that does not fit: include whole lines while they fit.
    const header = `### game/${f.path} (${lines} lines, ${f.bytes} bytes)\n\n\`\`\`\n`;
    const bodyLines = body.split('\n');
    let included = 0, partial = text + header;
    while (included < bodyLines.length
        && Buffer.byteLength(partial + bodyLines[included] + '\n```\n\n') <= caps.text_max_bytes - 160) {
      partial += bodyLines[included] + '\n';
      included++;
    }
    if (included > 0) {
      text = partial + '```\n' + `(${lines - included} more lines of game/${f.path} not shown)\n\n`;
    }
    omittedFiles = sources.length - i - (included > 0 ? 1 : 0);
    omittedBytes = sources.slice(i + (included > 0 ? 1 : 0)).reduce((s2, f2) => s2 + f2.bytes, 0);
    break;
  }
  if (omittedFiles > 0) {
    text += `(${omittedFiles} more source files, ${omittedBytes} bytes, not shown)\n`;
  }
  if (Buffer.byteLength(text) > caps.text_max_bytes) {
    throw new DossierError('text cap too small for the Game block', 'text_max_bytes');
  }
  return canonicalJson({
    format: 'makefun/dossier/v1',
    game: {
      files: files.length,
      bytes: totalBytes,
      source_files: sources.length,
      vendored_files: vendored.length,
      asset_files: assets.length,
    },
    screenshots,
    text,
  });
}
