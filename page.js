'use strict';

const crypto = require('node:crypto');

module.exports = function page() {
  const nonce = crypto.randomBytes(16).toString('base64');
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
  html, body { height: 100%; }
  body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); margin: 0; display: flex; flex-direction: column; }
  main { flex: 1; display: flex; flex-direction: column; gap: 14px; padding: 22px 28px; min-height: 0; box-sizing: border-box; height: 100%; }
  header { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  h1 { font-size: 24px; font-weight: 600; margin: 0 8px 0 0; }
  .chip { font-size: 12px; padding: 2px 9px; border-radius: 10px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
  .chip.ok { background: var(--vscode-charts-green); color: var(--vscode-editor-background); }
  .chip.bad { background: var(--vscode-charts-red); color: var(--vscode-editor-background); }
  .chip.run { background: var(--vscode-charts-blue); color: var(--vscode-editor-background); }
  .mono { font-family: var(--vscode-editor-font-family); font-size: 12px; opacity: .75; }
  .cards { display: grid; grid-template-columns: minmax(320px, 1fr) minmax(420px, 1.6fr); gap: 14px; }
  .card { padding: 14px 16px; border-radius: 10px; background: var(--vscode-editorWidget-background); border: 1px solid var(--vscode-widget-border, transparent); display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  .card h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; opacity: .7; margin: 0; }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .spacer { flex: 1; }
  select, button, input { font: inherit; font-size: 12.5px; border-radius: 4px; }
  select { padding: 4px 8px; background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); border: 1px solid var(--vscode-dropdown-border, transparent); }
  input { padding: 5px 9px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border, transparent); outline: none; }
  input:focus { border-color: var(--vscode-focusBorder); }
  button { padding: 5px 12px; cursor: pointer; border: 1px solid var(--vscode-button-border, transparent);
    background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  button.danger { color: var(--vscode-errorForeground); }
  button:hover:not(:disabled) { filter: brightness(1.15); }
  button:disabled { opacity: .45; cursor: default; }
  .targets { flex: 1; min-height: 120px; max-height: 210px; overflow: auto; border-radius: 6px; background: var(--vscode-editor-background); border: 1px solid var(--vscode-widget-border, transparent); }
  .t { display: flex; align-items: center; gap: 8px; padding: 3px 10px; cursor: pointer; font-family: var(--vscode-editor-font-family); font-size: 12.5px; }
  .t:hover { background: var(--vscode-list-hoverBackground); }
  .t.sel { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
  .t .star { opacity: .35; width: 14px; } .t .star.on { opacity: 1; color: var(--vscode-charts-yellow); }
  .t .type { margin-left: auto; font-size: 11px; opacity: .55; }
  .bar { height: 4px; border-radius: 2px; background: var(--vscode-progressBar-background); transition: width .2s; }
  .barwrap { height: 4px; border-radius: 2px; background: var(--vscode-editorWidget-border, #0003); overflow: hidden; }
  .logs { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 14px; min-height: 260px; }
  .log { display: flex; flex-direction: column; min-height: 0; border-radius: 10px; overflow: hidden; border: 1px solid var(--vscode-widget-border, transparent); background: var(--vscode-terminal-background, var(--vscode-panel-background)); }
  .log .head { display: flex; align-items: center; gap: 10px; padding: 6px 12px; background: var(--vscode-editorWidget-background); }
  .log .head b { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; }
  .log pre { flex: 1; margin: 0; padding: 8px 12px; overflow: auto; font-family: var(--vscode-editor-font-family); font-size: 12px; line-height: 1.45; white-space: pre-wrap; word-break: break-all; color: var(--vscode-terminal-foreground, var(--vscode-foreground)); }
  .log pre a { color: var(--vscode-textLink-foreground); cursor: pointer; text-decoration: underline; }
  .log pre .err { color: var(--vscode-terminal-ansiRed, #ed8796); }
  .log pre .warn { color: var(--vscode-terminal-ansiYellow, #eed49f); }
  .b { font-weight: bold; } .d { opacity: .6; }
  .c30,.c90{color:var(--vscode-terminal-ansiBrightBlack)} .c31,.c91{color:var(--vscode-terminal-ansiRed)} .c32,.c92{color:var(--vscode-terminal-ansiGreen)}
  .c33,.c93{color:var(--vscode-terminal-ansiYellow)} .c34,.c94{color:var(--vscode-terminal-ansiBlue)} .c35,.c95{color:var(--vscode-terminal-ansiMagenta)}
  .c36,.c96{color:var(--vscode-terminal-ansiCyan)} .c37,.c97{color:var(--vscode-terminal-ansiWhite)}
  .muted { opacity: .6; font-size: 12px; }
</style></head>
<body><main>
  <header>
    <h1>CMake</h1>
    <select id="preset" title="Configure preset"></select>
    <span id="configured" class="chip"></span>
    <span class="mono" id="buildDir"></span>
  </header>

  <div class="cards">
    <div class="card">
      <h2>CMake</h2>
      <div class="row">
        <button class="primary" id="configure">Reload CMake</button>
        <button id="wipeCache" title="Delete CMakeCache.txt and CMakeFiles/, then configure from scratch">Wipe cache &amp; reconfigure</button>
      </div>
      <div class="row">
        <button class="danger" id="deleteBuild" title="Delete the entire build directory, then configure">Delete build dir…</button>
        <span class="spacer"></span>
        <button id="openCache">CMakeCache.txt</button>
        <button id="editPresets">Presets file</button>
      </div>
      <div class="muted" id="presetInfo"></div>
      <h2 style="margin-top:6px">Tests</h2>
      <div class="muted" id="fileInfo">Open a test source file to run its tests.</div>
      <div class="row">
        <button class="primary" id="runFile" disabled>Run all in file</button>
        <button id="runSubset" disabled>Run subset…</button>
        <button id="pickFileTarget" disabled>Change target…</button>
        <span class="spacer"></span>
        <button id="rerunFailed">Rerun failed</button>
      </div>
    </div>

    <div class="card">
      <h2>Build</h2>
      <div class="row">
        <input id="filter" placeholder="Filter targets…  (Enter builds the selection)" style="flex:1; min-width: 200px">
        <label class="muted"><input type="checkbox" id="exesOnly"> executables</label>
      </div>
      <div class="targets" id="targets"></div>
      <div class="row">
        <button class="primary" id="build" disabled>Build target</button>
        <button id="buildAll">Build all</button>
        <span class="spacer"></span>
        <span class="muted" id="progressText"></span>
      </div>
      <div class="barwrap"><div class="bar" id="bar" style="width:0"></div></div>
    </div>
  </div>

  <div class="logs">
    <div class="log">
      <div class="head"><b>CMake log</b><span class="chip" id="cmakeState">idle</span><span class="spacer"></span>
        <button id="cmakeStop" style="display:none">Stop</button><button data-clear="cmake">Clear</button></div>
      <pre id="cmakeLog"></pre>
    </div>
    <div class="log">
      <div class="head"><b>Build log</b><span class="chip" id="buildState">idle</span><span class="spacer"></span>
        <button id="buildStop" style="display:none">Stop</button><button data-clear="build">Clear</button></div>
      <pre id="buildLog"></pre>
    </div>
  </div>
</main>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
const $ = id => document.getElementById(id);
const send = (type, extra = {}) => vscode.postMessage({ type, ...extra });
let state = { presets: [], favorites: [], running: {} }, targets = [], selected = null;
const ui = vscode.getState() || { exesOnly: false };
$('exesOnly').checked = ui.exesOnly;

// --- Logs: ANSI colours, clickable compiler locations -----------------------
const logState = { cmake: { style: [], partial: '' }, build: { style: [], partial: '' } };
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const LOC = /^(\\S[^:\\s]*?):(\\d+)(?::(\\d+))?:\\s*(fatal error|error|warning|note)?/;
function renderLine(which, line) {
  const st = logState[which];
  let html = '', last = 0;
  line = line.replace(/\\r/g, '').replace(/\\x1b\\[[0-9;]*[A-LN-Za-z]/g, '');
  const plain = line.replace(/\\x1b\\[[0-9;]*m/g, '');
  const parts = line.split(/(\\x1b\\[[0-9;]*m)/);
  const open = () => st.style.length ? '<span class="' + st.style.join(' ') + '">' : '';
  for (const part of parts) {
    const m = /^\\x1b\\[([0-9;]*)m$/.exec(part);
    if (m) {
      for (const code of (m[1] || '0').split(';').map(Number)) {
        if (code === 0) st.style = [];
        else if (code === 1) st.style.push('b');
        else if (code === 2) st.style.push('d');
        else if (code === 22) st.style = st.style.filter(c => c !== 'b' && c !== 'd');
        else if (code === 39) st.style = st.style.filter(c => !/^c/.test(c));
        else if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) st.style = st.style.filter(c => !/^c/.test(c)).concat('c' + code);
      }
      continue;
    }
    if (part) html += open() + esc(part) + (st.style.length ? '</span>' : '');
  }
  const loc = LOC.exec(plain);
  const div = document.createElement('div');
  if (loc && /[\\/.]/.test(loc[1]) && !/^(https?|ftp)$/.test(loc[1])) {
    div.innerHTML = html;
    div.className = loc[4] === 'warning' ? 'warn' : /error/.test(loc[4] || '') ? 'err' : '';
    div.style.cursor = 'pointer';
    div.title = 'Open ' + loc[1] + ':' + loc[2];
    div.onclick = () => send('open', { file: loc[1], line: +loc[2], col: +(loc[3] || 1) });
  } else div.innerHTML = html || '&nbsp;';
  return div;
}
function appendLog(which, chunk) {
  const pre = $(which + 'Log'), st = logState[which];
  const stick = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 30;
  const lines = (st.partial + chunk).split('\\n');
  st.partial = lines.pop();
  const frag = document.createDocumentFragment();
  for (const line of lines) frag.append(renderLine(which, line));
  pre.querySelector('.partial')?.remove();
  pre.append(frag);
  if (st.partial) { const p = renderLine(which, st.partial); p.className += ' partial'; logState[which].style = logState[which].style; pre.append(p); }
  while (pre.childElementCount > 6000) pre.firstElementChild.remove();
  if (stick) pre.scrollTop = pre.scrollHeight;
}
function resetLog(which, text) {
  $(which + 'Log').replaceChildren();
  logState[which] = { style: [], partial: '' };
  appendLog(which, text);
}
function showLogState(which, s, started, ended) {
  const chip = $(which + 'State');
  const secs = started ? (((ended || Date.now()) - started) / 1000).toFixed(1) + 's' : '';
  chip.textContent = s === 'running' ? 'running…' : s === 'ok' ? 'ok ' + secs : s === 'failed' ? 'failed ' + secs : 'idle';
  chip.className = 'chip ' + (s === 'running' ? 'run' : s === 'ok' ? 'ok' : s === 'failed' ? 'bad' : '');
  $(which + 'Stop').style.display = s === 'running' ? '' : 'none';
}

// --- Targets ------------------------------------------------------------------
function renderTargets() {
  const q = $('filter').value.toLowerCase();
  const fav = new Set(state.favorites || []);
  let list = targets.filter(t => (!ui.exesOnly || t.type === 'EXECUTABLE') && (!q || t.name.toLowerCase().includes(q)));
  list.sort((a, b) => (fav.has(b.name) - fav.has(a.name)) || a.name.localeCompare(b.name));
  const box = $('targets');
  box.replaceChildren(...list.slice(0, 400).map(t => {
    const row = document.createElement('div');
    row.className = 't' + (t.name === selected ? ' sel' : '');
    const star = document.createElement('span');
    star.className = 'star' + (fav.has(t.name) ? ' on' : '');
    star.textContent = fav.has(t.name) ? '★' : '☆';
    star.title = 'Pin to top';
    star.onclick = e => { e.stopPropagation(); send('toggleFavorite', { target: t.name }); };
    const name = document.createElement('span'); name.textContent = t.name;
    const type = document.createElement('span'); type.className = 'type';
    type.textContent = { EXECUTABLE: 'exe', STATIC_LIBRARY: 'static', SHARED_LIBRARY: 'shared', OBJECT_LIBRARY: 'object', MODULE_LIBRARY: 'module', UTILITY: 'utility' }[t.type] || t.type.toLowerCase();
    row.append(star, name, type);
    row.onclick = () => { selected = t.name; send('selectTarget', { target: t.name }); renderTargets(); updateButtons(); };
    row.ondblclick = () => send('build', { target: t.name });
    return row;
  }));
  if (!targets.length) box.innerHTML = '<div class="t muted">' + (state.loadingModel ? 'Loading targets…' : state.configured ? 'No target info yet — Reload CMake once to generate it.' : 'Not configured — press Reload CMake.') + '</div>';
  else if (list.length > 400) box.insertAdjacentHTML('beforeend', '<div class="t muted">' + (list.length - 400) + ' more — refine the filter</div>');
  const sel = box.querySelector('.sel');
  if (sel && !box.dataset.scrolled) { sel.scrollIntoView({ block: 'nearest' }); box.dataset.scrolled = 1; }
}
function updateButtons() {
  const r = state.running || {};
  $('build').textContent = selected ? 'Build ' + selected : 'Build target';
  $('build').disabled = !selected || r.build;
  $('buildAll').disabled = r.build;
  for (const id of ['configure', 'wipeCache', 'deleteBuild']) $(id).disabled = r.cmake;
  $('openCache').disabled = !state.configured;
}

function render() {
  const sel = $('preset');
  sel.replaceChildren(...state.presets.map(p => { const o = document.createElement('option'); o.value = p.name; o.textContent = p.label; o.title = p.description; o.selected = p.name === state.preset; return o; }));
  $('configured').textContent = state.configured ? 'configured' : 'not configured';
  $('configured').className = 'chip ' + (state.configured ? 'ok' : 'bad');
  $('buildDir').textContent = state.buildDir || '';
  $('presetInfo').textContent = (state.buildPreset ? 'Build preset: ' + state.buildPreset : 'No build preset — builds use the build directory directly')
    + (state.presetErrors?.length ? '  ·  ' + state.presetErrors.join('; ') : '');
  selected = state.target || selected;
  renderTargets(); updateButtons();
}

window.addEventListener('message', ({ data: m }) => {
  if (m.type === 'state') { state = m.state; render(); }
  if (m.type === 'targets') { targets = m.targets; renderTargets(); }
  if (m.type === 'logs') for (const w of ['cmake', 'build']) { resetLog(w, m.logs[w].text); showLogState(w, m.logs[w].state, m.logs[w].started, m.logs[w].ended); }
  if (m.type === 'append') appendLog(m.which, m.chunk);
  if (m.type === 'logState') { showLogState(m.which, m.state, m.started, m.ended); state.running = { ...state.running, [m.which]: m.state === 'running' }; updateButtons(); }
  if (m.type === 'progress') {
    $('bar').style.width = m.progress ? (100 * m.progress.done / m.progress.total) + '%' : '0';
    $('progressText').textContent = m.progress ? m.progress.done + ' / ' + m.progress.total : '';
  }
  if (m.type === 'file') {
    const f = m.file;
    $('fileInfo').innerHTML = f ? '<b>' + esc(f.name) + '</b> — ' + f.count + ' test case' + (f.count === 1 ? '' : 's') + ' · target <b>' + esc(f.target) + '</b>'
      : 'Open a test source file to run its tests (▶ Run appears above each TEST_CASE).';
    for (const id of ['runFile', 'runSubset', 'pickFileTarget']) $(id).disabled = !f;
  }
});

$('preset').onchange = () => send('setPreset', { preset: $('preset').value });
for (const id of ['configure', 'wipeCache', 'deleteBuild', 'openCache', 'editPresets', 'buildAll', 'runFile', 'runSubset', 'pickFileTarget', 'rerunFailed'])
  $(id).onclick = () => send(id);
$('build').onclick = () => selected && send('build', { target: selected });
$('cmakeStop').onclick = () => send('stop', { which: 'cmake' });
$('buildStop').onclick = () => send('stop', { which: 'build' });
document.querySelectorAll('[data-clear]').forEach(b => b.onclick = () => send('clear', { which: b.dataset.clear }));
$('filter').oninput = renderTargets;
$('filter').onkeydown = e => {
  if (e.key !== 'Enter') return;
  const first = $('targets').querySelector('.t.sel') || $('targets').querySelector('.t');
  const name = first?.children[1]?.textContent;
  if (name) send('build', { target: name });
};
$('exesOnly').onchange = () => { ui.exesOnly = $('exesOnly').checked; vscode.setState(ui); renderTargets(); };
setInterval(() => { for (const w of ['cmake', 'build']) if ($(w + 'State').classList.contains('run')) $(w + 'State').textContent = 'running…'; }, 1000);
send('ready');
</script></body></html>`;
};
