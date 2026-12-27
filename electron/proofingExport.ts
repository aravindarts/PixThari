/**
 * Privacy-First Offline Client Proofing Bundle Generator
 * Exports a self-contained mobile-friendly HTML review package with:
 * - Page-by-page spread viewer (no internet or cloud account required)
 * - Comments, change requests, approval toggle, resolved/unresolved filter
 * - Optional SHA-256 client-side password gate
 * - JSON feedback export so photographers can import client comments back into the app
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PhotoRecord, ProjectConfig, ProofCommentRecord, SpreadRecord } from '../src/shared/types';
import { renderSpreadHighRes } from './imaging';

export interface ProofingExportOptions {
  outputDir: string;
  password?: string;
  dpi?: number;
  existingComments?: ProofCommentRecord[];
}

function escapeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

export async function buildOfflineProofingBundle(
  config: ProjectConfig,
  spreads: SpreadRecord[],
  photos: PhotoRecord[],
  opts: ProofingExportOptions
): Promise<{ htmlPath: string; spreadCount: number }> {
  fs.mkdirSync(opts.outputDir, { recursive: true });
  const imgDir = path.join(opts.outputDir, 'spreads');
  fs.mkdirSync(imgDir, { recursive: true });

  const photosById = new Map(photos.map((p) => [p.id, p]));
  const previewDpi = Math.max(72, Math.min(120, opts.dpi || 80));
  const spreadMeta: Array<{ id: string; index: number; src: string }> = [];

  for (let i = 0; i < spreads.length; i++) {
    const sp = spreads[i];
    const v = sp.variants[sp.activeVariant] || sp.variants[0];
    if (!v) continue;
    const { buffer } = await renderSpreadHighRes(config, v, photosById, previewDpi, 'srgb');
    const fname = `spread_${String(i + 1).padStart(3, '0')}.jpg`;
    fs.writeFileSync(path.join(imgDir, fname), buffer);
    spreadMeta.push({ id: sp.id, index: i + 1, src: `spreads/${fname}` });
  }

  const passwordHash = opts.password?.trim()
    ? crypto.createHash('sha256').update(opts.password.trim()).digest('hex')
    : null;

  const payload = {
    projectName: config.name,
    generatedAt: new Date().toISOString(),
    spreads: spreadMeta,
    comments: opts.existingComments || [],
    passwordHash,
  };

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Proof — ${config.name.replace(/[<>&"]/g, '')}</title>
<style>
  :root{--bg:#0d0e11;--panel:#15171c;--line:#262932;--fg:#f4f4f5;--muted:#9ca3af;--accent:#f59e0b;--ok:#10b981;--err:#ef4444}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font-family:Inter,system-ui,sans-serif;min-height:100vh}
  header{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;padding:12px 16px;background:var(--panel);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:10}
  .btn{background:#1f222a;color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:7px 12px;font-size:13px;cursor:pointer}
  .btn-primary{background:var(--accent);color:#111;border-color:var(--accent);font-weight:600}
  .btn-ok{background:rgba(16,185,129,.15);border-color:rgba(16,185,129,.5);color:#6ee7b7}
  main{max-width:1160px;margin:0 auto;padding:16px;display:grid;gap:18px}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden}
  .card-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid var(--line);font-size:13px}
  .card img{display:block;width:100%;height:auto;background:#fff}
  .comments{padding:12px 14px;display:grid;gap:8px}
  .comment{padding:8px 10px;border-radius:7px;background:#0d0e11;border:1px solid var(--line);font-size:13px;display:flex;justify-content:space-between;gap:8px}
  .comment.resolved{opacity:.55;text-decoration:line-through}
  .badge{font-size:10px;text-transform:uppercase;padding:2px 6px;border-radius:999px;border:1px solid var(--line);color:var(--muted)}
  .badge.approval{border-color:var(--ok);color:#6ee7b7}.badge.change_request{border-color:var(--accent);color:var(--accent)}
  form.add{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
  input,select{background:#0d0e11;border:1px solid var(--line);color:var(--fg);border-radius:6px;padding:7px 9px;font-size:13px}
  input[type=text],input[type=password]{flex:1;min-width:160px}
  #gate{position:fixed;inset:0;background:var(--bg);display:flex;align-items:center;justify-content:center;z-index:50;padding:16px}
  .gate-box{max-width:360px;width:100%;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:24px;display:grid;gap:12px;text-align:center}
</style>
</head>
<body>
<div id="gate" style="display:none">
  <div class="gate-box">
    <h2 style="margin:0;font-size:18px">Protected Album Proof</h2>
    <p style="margin:0;color:var(--muted);font-size:13px">Enter password provided by your photographer to review.</p>
    <input id="pwInput" type="password" placeholder="Password" />
    <div id="pwErr" style="color:var(--err);font-size:12px;display:none">Incorrect password</div>
    <button class="btn btn-primary" onclick="unlock()">Open Album Proof</button>
  </div>
</div>
<header>
  <div>
    <strong id="title"></strong>
    <div style="font-size:11px;color:var(--muted)">Offline Album Proofing · Review &amp; Approve</div>
  </div>
  <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
    <select id="filterSel" onchange="render()">
      <option value="all">All Comments</option>
      <option value="open">Unresolved Only</option>
      <option value="resolved">Resolved Only</option>
    </select>
    <button class="btn btn-primary" onclick="downloadFeedback()">Export Feedback JSON</button>
  </div>
</header>
<main id="app"></main>
<script>
const DATA = ${escapeJsonForScript(payload)};
const STORE_KEY = 'pixthari_proof_' + DATA.projectName;
let comments = JSON.parse(localStorage.getItem(STORE_KEY) || 'null') || DATA.comments || [];

function save(){ localStorage.setItem(STORE_KEY, JSON.stringify(comments)); }
async function sha256(str){
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function unlock(){
  const val = document.getElementById('pwInput').value.trim();
  const h = await sha256(val);
  if(h === DATA.passwordHash){ document.getElementById('gate').style.display='none'; }
  else { document.getElementById('pwErr').style.display='block'; }
}
function addComment(spreadId, kind, author, body){
  if(!body.trim() && kind !== 'approval') return;
  comments.push({
    id: 'pc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,6),
    spreadId, author: (author || 'Client').trim(),
    body: body.trim() || 'Spread approved',
    kind, resolved: false, createdAt: new Date().toISOString()
  });
  save(); render();
}
function toggleResolve(id){
  comments = comments.map(c => c.id === id ? {...c, resolved: !c.resolved} : c);
  save(); render();
}
function downloadFeedback(){
  const blob = new Blob([JSON.stringify({ projectName: DATA.projectName, comments }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = DATA.projectName.replace(/[^a-z0-9_-]+/gi, '_') + '_feedback.json';
  a.click();
}
function render(){
  document.getElementById('title').textContent = DATA.projectName;
  const filter = document.getElementById('filterSel').value;
  const app = document.getElementById('app');
  app.innerHTML = '';
  for(const sp of DATA.spreads){
    const list = comments.filter(c => c.spreadId === sp.id).filter(c => filter==='all' || (filter==='open' ? !c.resolved : c.resolved));
    const approved = comments.some(c => c.spreadId === sp.id && c.kind === 'approval');
    const card = document.createElement('section');
    card.className = 'card';
    card.innerHTML = \`<div class="card-head">
      <strong>Spread #\${sp.index}</strong>
      <div style="display:flex;gap:6px;align-items:center">
        \${approved ? '<span class="badge approval">Approved</span>' : ''}
        <button class="btn \${approved ? 'btn-ok' : ''}" onclick="addComment('\${sp.id}','approval','Client','Approved spread #\${sp.index}')">Approve</button>
      </div>
    </div>
    <img src="\${sp.src}" loading="lazy" alt="Spread \${sp.index}" />
    <div class="comments">
      \${list.map(c => \`<div class="comment \${c.resolved?'resolved':''}">
        <div><span class="badge \${c.kind}">\${c.kind.replace('_',' ')}</span> <strong>\${c.author.replace(/</g,'&lt;')}:</strong> \${c.body.replace(/</g,'&lt;')}</div>
        <button class="btn" style="padding:3px 8px;font-size:11px" onclick="toggleResolve('\${c.id}')">\${c.resolved?'Reopen':'Resolve'}</button>
      </div>\`).join('')}
      <form class="add" onsubmit="event.preventDefault(); const f=event.target; addComment('\${sp.id}', f.kind.value, f.author.value, f.body.value); f.body.value='';">
        <input name="author" type="text" placeholder="Your name" style="max-width:130px" />
        <select name="kind"><option value="comment">Comment</option><option value="change_request">Change Request</option></select>
        <input name="body" type="text" placeholder="Add feedback for this spread..." />
        <button class="btn btn-primary" type="submit">Post</button>
      </form>
    </div>\`;
    app.appendChild(card);
  }
}
if(DATA.passwordHash) document.getElementById('gate').style.display='flex';
render();
</script>
</body>
</html>`;

  const htmlPath = path.join(opts.outputDir, 'index.html');
  fs.writeFileSync(htmlPath, html, 'utf-8');
  return { htmlPath, spreadCount: spreadMeta.length };
}
