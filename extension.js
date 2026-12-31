'use strict';

// Full-page CMake hub plus Catch2 test CodeLens for the open folder.
const vscode = require('vscode');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const presetsFile = require('./presets');
const fileApi = require('./model');
const tests = require('./tests');
const page = require('./page');
const { window, workspace, commands, languages, Uri, ViewColumn, EventEmitter, ThemeColor, Range, Position } = vscode;

// Rocky's toolchain lives behind ets-devtools; ~/.local/bin carries cmake on Ubuntu.
const ENV = 'export PATH="$HOME/.local/bin:$PATH"; f=/etc/profile.d/ets-devtools.sh; [ -f "$f" ] && . "$f" >/dev/null 2>&1; exec "$@"';
const LOG_LIMIT = 600000;
const DIAGNOSTIC = /^(.*?):(\d+):(\d+):\s+(fatal error|error|warning):\s+(.*)$/;

function activate(context) {
  const root = workspace.workspaceFolders?.[0]?.uri;
  if (!root) return;
  const rootPath = root.fsPath;
  if (!fs.existsSync(path.join(rootPath, 'CMakeLists.txt'))) return;

  // --- Saved state (per folder) ------------------------------------------------
  const saved = { preset: undefined, target: undefined, favorites: [], fileTargets: {}, ...context.workspaceState.get('cmakeHub', {}) };
  const save = () => context.workspaceState.update('cmakeHub', saved);

  let presets = presetsFile.load(rootPath);
  const preset = () => presets.configurePresets.find(p => p.name === saved.preset) || presets.configurePresets[0];
  const buildDir = () => preset()?.binaryDir || path.join(rootPath, 'build');
  const buildPreset = () => {
    const p = preset();
    if (!p) return undefined;
    const matching = presets.buildPresets.filter(b => b.configurePreset === p.name);
    return matching.find(b => b.name === p.name) || matching[0];
  };

  // --- Logs & processes -----------------------------------------------------
  const logs = { cmake: { text: '', state: 'idle' }, build: { text: '', state: 'idle' } };
  const procs = {};
  let progress;
  function append(which, chunk) {
    const log = logs[which];
    log.text = (log.text + chunk).slice(-LOG_LIMIT);
    post({ type: 'append', which, chunk });
  }
  function setLog(which, state, extra = {}) {
    Object.assign(logs[which], { state, ...extra });
    post({ type: 'logState', which, state, started: logs[which].started, ended: logs[which].ended });
    updateStatus();
  }

  function exec(which, args, { header, onLine } = {}) {
    return new Promise(resolve => {
      if (procs[which]) { window.showWarningMessage(`A ${which} is already running.`); return resolve(false); }
      append(which, `\n\x1b[1m▶ ${header || args.join(' ')}\x1b[0m\n`);
      setLog(which, 'running', { started: Date.now(), ended: undefined });
      const child = spawn('bash', ['-c', ENV, 'cmake-hub', ...args], {
        cwd: rootPath, detached: true, env: { ...process.env, CLICOLOR_FORCE: '1', CMAKE_COLOR_DIAGNOSTICS: 'ON' }
      });
      procs[which] = child;
      let partial = '';
      const feed = data => {
        const text = data.toString();
        append(which, text);
        if (!onLine) return;
        const lines = (partial + text).split('\n');
        partial = lines.pop();
        for (const line of lines) onLine(line.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''));
      };
      child.stdout.on('data', feed);
      child.stderr.on('data', feed);
      child.on('error', error => append(which, `\n${error.message}\n`));
      child.on('close', (code, signal) => {
        if (partial && onLine) onLine(partial.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''));
        delete procs[which];
        const ok = code === 0;
        append(which, `\x1b[${ok ? '32' : '31'}m■ ${ok ? 'done' : signal ? `stopped (${signal})` : `failed (exit ${code})`}\x1b[0m\n`);
        setLog(which, ok ? 'ok' : 'failed', { ended: Date.now() });
        resolve(ok);
      });
    });
  }
  function stop(which) {
    const child = procs[which];
    if (child) try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill(); }
  }

  // --- Targets (CMake file API) ------------------------------------------------
  let model, loadingModel;
  async function loadModel() {
    loadingModel = true; pushState();
    try { model = await fileApi.load(buildDir()); }
    catch (error) { model = undefined; append('cmake', `\nCould not read the CMake file API reply: ${error.message}\n`); }
    loadingModel = false;
    post({ type: 'targets', targets: targetList() });
    pushState(); refreshFileFor();
  }
  const targetList = () => (model?.targets || []).map(t => ({ name: t.name, type: t.type }));

  // --- CMake ------------------------------------------------------------------
  async function configure() {
    const p = preset();
    if (!p) return window.showErrorMessage('No configure presets found in CMakePresets.json.');
    fs.mkdirSync(p.binaryDir, { recursive: true });
    fileApi.writeQuery(p.binaryDir);
    const ok = await exec('cmake', ['cmake', '--preset', p.name, '-DCMAKE_EXPORT_COMPILE_COMMANDS=ON']);
    if (ok) await loadModel();
    return ok;
  }
  async function wipeCache() {
    const dir = buildDir();
    append('cmake', `\nWiping ${path.join(dir, 'CMakeCache.txt')} and ${path.join(dir, 'CMakeFiles')}\n`);
    fs.rmSync(path.join(dir, 'CMakeCache.txt'), { force: true });
    fs.rmSync(path.join(dir, 'CMakeFiles'), { recursive: true, force: true });
    return configure();
  }
  async function deleteBuildDir() {
    const dir = buildDir();
    const choice = await window.showWarningMessage(`Delete the whole build directory?\n${dir}`, { modal: true }, 'Delete and reconfigure');
    if (choice !== 'Delete and reconfigure') return;
    if (procs.build) stop('build');
    append('cmake', `\nDeleting ${dir}\n`);
    await fs.promises.rm(dir, { recursive: true, force: true });
    model = undefined; post({ type: 'targets', targets: [] });
    return configure();
  }

  // --- Build ------------------------------------------------------------------
  const diagnostics = languages.createDiagnosticCollection('cmake-hub');
  function buildArgs(target) {
    const bp = buildPreset();
    return ['cmake', '--build', ...(bp ? ['--preset', bp.name] : [buildDir()]), ...(target ? ['--target', target] : [])];
  }
  async function build(target, { log = 'build', echo } = {}) {
    if (!fs.existsSync(path.join(buildDir(), 'CMakeCache.txt'))) {
      append('build', '\nNot configured yet; configuring first.\n');
      if (!await configure()) return false;
    }
    diagnostics.clear();
    const found = new Map();
    progress = undefined;
    const ok = await exec(log, buildArgs(target), {
      header: target ? `build ${target}` : 'build all',
      onLine: line => {
        echo?.(line);
        const p = /^\[(\d+)\/(\d+)\]/.exec(line);
        if (p) { progress = { done: +p[1], total: +p[2] }; post({ type: 'progress', progress }); updateStatus(); }
        const d = DIAGNOSTIC.exec(line);
        if (!d) return;
        const file = path.resolve(buildDir(), d[1]);
        const at = new Position(Math.max(0, d[2] - 1), Math.max(0, d[3] - 1));
        const severity = d[4] === 'warning' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Error;
        if (!found.has(file)) found.set(file, []);
        found.get(file).push(new vscode.Diagnostic(new Range(at, at), d[5], severity));
      }
    });
    for (const [file, list] of found) diagnostics.set(Uri.file(file), list);
    progress = undefined; post({ type: 'progress' }); updateStatus();
    return ok;
  }

  // --- Tests ------------------------------------------------------------------
  const results = new Map();         // test name -> passed
  const lensChanged = new EventEmitter();
  let term, termWrite, termQueue = [], termOpen = false;
  function testTerminal() {
    if (!term || term.exitStatus) {
      const out = new EventEmitter();
      termOpen = false; termQueue = [];
      termWrite = text => {
        const data = text.replace(/\r?\n/g, '\r\n');
        if (termOpen) out.fire(data); else termQueue.push(data);
      };
      term = window.createTerminal({ name: 'Tests', iconPath: new vscode.ThemeIcon('beaker'), pty: {
        onDidWrite: out.event,
        open: () => { termOpen = true; for (const d of termQueue.splice(0)) out.fire(d); },
        close: () => { stop('test'); term = undefined; },
        handleInput: data => { if (data === '\x03') { stop('test'); stop('build'); } }
      } });
    }
    term.show(true);
    return termWrite;
  }

  async function targetForFile(file, { ask } = {}) {
    if (!model) {
      if (!fs.existsSync(path.join(buildDir(), 'CMakeCache.txt'))) { await configure(); }
      else await loadModel();
      if (!model) { window.showErrorMessage('No CMake target information yet. Configure first.'); return undefined; }
    }
    const candidates = model.executablesFor(file);
    const remembered = saved.fileTargets[file];
    if (!ask && candidates.length === 1) return candidates[0];
    if (!ask && remembered && (candidates.includes(remembered) || !candidates.length)) return remembered;
    const list = candidates.length ? candidates : model.targets.filter(t => t.type === 'EXECUTABLE').map(t => t.name);
    const pick = await window.showQuickPick(list.map(name => ({ label: name, description: name === remembered ? 'last used' : '' })), {
      placeHolder: candidates.length ? `${path.basename(file)} is built into several executables — which one runs its tests?`
        : `No executable compiles ${path.basename(file)} directly — pick its test executable`
    });
    if (!pick) return undefined;
    saved.fileTargets[file] = pick.label; save(); refreshFileFor();
    return pick.label;
  }

  let testsRunning = false;
  async function runTests(file, names, { label } = {}) {
    if (testsRunning || procs.test) return window.showWarningMessage('Tests are already running. Ctrl+C in the Tests terminal stops them.');
    const target = await targetForFile(file);
    if (!target) return;
    testsRunning = true;
    try {
      const write = testTerminal();
      write(`\x1b[2J\x1b[H\x1b[1m▶ ${label || names.join(', ')}  ·  ${target}\x1b[0m\n`);
      for (const n of names) results.delete(n);
      lensChanged.fire();
      const built = await build(target, { echo: line => write(`${line}\n`) });
      if (!built) { write('\x1b[31mBuild failed — see the Build log or Problems.\x1b[0m\n'); return; }
      const jobs = workspace.getConfiguration('cmakeHub').get('testJobs', 1);
      await runCtest(['--output-on-failure', '-j', String(jobs), '-R', tests.regex(names)], write);
    } finally { testsRunning = false; }
  }
  function runCtest(args, write) {
    return new Promise(resolve => {
      write(`\x1b[2m$ ctest ${args.join(' ')}\x1b[0m\n`);
      const child = spawn('bash', ['-c', ENV, 'cmake-hub', 'ctest', '--test-dir', buildDir(), ...args],
        { cwd: rootPath, detached: true, env: { ...process.env, CLICOLOR_FORCE: '1' } });
      procs.test = child;
      let partial = '';
      const feed = data => {
        const text = data.toString();
        write(text);
        const lines = (partial + text).split('\n');
        partial = lines.pop();
        for (const line of lines) {
          const r = tests.result(line);
          if (r) { results.set(r.name, r.passed && results.get(r.name) !== false); lensChanged.fire(); }
        }
      };
      child.stdout.on('data', feed);
      child.stderr.on('data', feed);
      child.on('close', code => {
        delete procs.test;
        write(`\x1b[${code === 0 ? '32' : '31'}m■ ${code === 0 ? 'all passed' : `exit ${code}`}\x1b[0m\n`);
        updateStatus();
        resolve(code === 0);
      });
      updateStatus();
    });
  }

  const casesIn = doc => tests.cases(doc.getText());
  async function runFile(uri) {
    const doc = uri ? await workspace.openTextDocument(uri) : window.activeTextEditor?.document;
    const found = doc && casesIn(doc);
    if (!found?.length) return window.showInformationMessage('No TEST_CASEs in this file.');
    return runTests(doc.uri.fsPath, found.map(c => c.name), { label: `${path.basename(doc.uri.fsPath)} (${found.length} tests)` });
  }
  async function runSubset(uri) {
    const doc = uri ? await workspace.openTextDocument(uri) : window.activeTextEditor?.document;
    const found = doc && casesIn(doc);
    if (!found?.length) return window.showInformationMessage('No TEST_CASEs in this file.');
    const picks = await window.showQuickPick(found.map(c => ({
      label: c.name, description: `line ${c.line + 1}${results.has(c.name) ? results.get(c.name) ? '  ✓' : '  ✗ failed last run' : ''}`,
      picked: results.get(c.name) === false
    })), { canPickMany: true, placeHolder: 'Tick the tests to run', matchOnDescription: true });
    if (picks?.length) return runTests(doc.uri.fsPath, picks.map(p => p.label));
  }
  async function rerunFailed() {
    const write = testTerminal();
    write('\x1b[2J\x1b[H\x1b[1m▶ rerun failed\x1b[0m\n');
    return runCtest(['--output-on-failure', '--rerun-failed'], write);
  }

  context.subscriptions.push(languages.registerCodeLensProvider([{ language: 'cpp' }, { language: 'c' }], {
    onDidChangeCodeLenses: lensChanged.event,
    provideCodeLenses: doc => {
      const found = casesIn(doc);
      if (!found.length) return [];
      const lenses = [
        new vscode.CodeLens(new Range(0, 0, 0, 0), { title: `$(run-all) Run all ${found.length} in file`, command: 'cmakeHub.runFile', arguments: [doc.uri] }),
        new vscode.CodeLens(new Range(0, 0, 0, 0), { title: '$(checklist) Run subset…', command: 'cmakeHub.runSubset', arguments: [doc.uri] })
      ];
      for (const c of found) {
        const r = results.get(c.name);
        const icon = r === undefined ? '$(play)' : r ? '$(pass-filled)' : '$(error)';
        lenses.push(new vscode.CodeLens(new Range(c.line, 0, c.line, 0),
          { title: `${icon} Run`, command: 'cmakeHub.runTest', arguments: [doc.uri, c.name], tooltip: c.name }));
      }
      return lenses;
    }
  }));

  // --- Page ---------------------------------------------------------------------
  let panel, lastFile;
  function post(message) { panel?.webview.postMessage(message); }
  function pushState() {
    post({ type: 'state', state: {
      presets: presets.configurePresets.map(p => ({ name: p.name, label: p.displayName, description: p.description })),
      preset: preset()?.name, buildDir: buildDir(), buildPreset: buildPreset()?.name, presetErrors: presets.errors,
      configured: fs.existsSync(path.join(buildDir(), 'CMakeCache.txt')), loadingModel, hasModel: !!model,
      target: saved.target, favorites: saved.favorites,
      running: { cmake: !!procs.cmake, build: !!procs.build, test: !!procs.test }
    } });
  }
  async function show() {
    if (panel) panel.reveal(ViewColumn.One);
    else {
      panel = window.createWebviewPanel('cmakeHub', 'CMake', ViewColumn.One, { enableScripts: true, retainContextWhenHidden: true });
      panel.iconPath = Uri.joinPath(context.extensionUri, 'anvil.svg');
      panel.webview.html = page(panel.webview);
      panel.onDidDispose(() => { panel = undefined; });
      panel.webview.onDidReceiveMessage(handle);
    }
    for (const command of ['workbench.action.closeSidebar', 'workbench.action.closeAuxiliaryBar', 'workbench.action.closePanel']) {
      await commands.executeCommand(command).then(undefined, () => {});
    }
  }
  async function handle(m) {
    switch (m.type) {
      case 'ready':
        pushState();
        post({ type: 'targets', targets: targetList() });
        post({ type: 'logs', logs });
        post({ type: 'file', file: lastFile });
        return refreshFileFor(lastEditor);
      case 'setPreset':
        saved.preset = m.preset; save(); model = undefined;
        post({ type: 'targets', targets: [] }); pushState();
        if (fileApi.latestIndex(buildDir())) loadModel();
        return;
      case 'configure': return configure();
      case 'wipeCache': return wipeCache();
      case 'deleteBuild': return deleteBuildDir();
      case 'selectTarget': saved.target = m.target; save(); updateStatus(); return pushState();
      case 'toggleFavorite':
        saved.favorites = saved.favorites.includes(m.target) ? saved.favorites.filter(t => t !== m.target) : [...saved.favorites, m.target];
        save(); return pushState();
      case 'build': if (m.target) { saved.target = m.target; save(); } return build(m.target || saved.target);
      case 'buildAll': return build(undefined);
      case 'stop': return stop(m.which);
      case 'clear': logs[m.which].text = ''; return post({ type: 'logs', logs });
      case 'open': {
        const file = path.isAbsolute(m.file) ? m.file : path.resolve(buildDir(), m.file);
        const editor = await window.showTextDocument(Uri.file(file), { viewColumn: ViewColumn.Beside, preview: true });
        const at = new Position(Math.max(0, (m.line || 1) - 1), Math.max(0, (m.col || 1) - 1));
        editor.selection = new vscode.Selection(at, at);
        editor.revealRange(new Range(at, at), vscode.TextEditorRevealType.InCenter);
        return;
      }
      case 'runFile': return lastEditor && runFile(lastEditor.document.uri);
      case 'runSubset': return lastEditor && runSubset(lastEditor.document.uri);
      case 'pickFileTarget': return lastEditor && targetForFile(lastEditor.document.uri.fsPath, { ask: true });
      case 'rerunFailed': return rerunFailed();
      case 'openCache': return window.showTextDocument(Uri.file(path.join(buildDir(), 'CMakeCache.txt')), { viewColumn: ViewColumn.Beside });
      case 'editPresets': return window.showTextDocument(Uri.file(path.join(rootPath, 'CMakePresets.json')), { viewColumn: ViewColumn.Beside });
    }
  }

  // The page reports on the last real source editor, not on itself.
  let lastEditor;
  function refreshFileFor(editor) {
    if (editor) lastEditor = editor;
    const prev = window.activeTextEditor;
    if (!lastEditor) return;
    const doc = lastEditor.document;
    const count = /^(c|cpp)$/.test(doc.languageId) ? casesIn(doc).length : 0;
    if (prev === lastEditor) commands.executeCommand('setContext', 'cmakeHub.testFile', count > 0);
    const file = doc.uri.fsPath;
    const detected = count && model ? model.executablesFor(file) : [];
    lastFile = count ? {
      name: path.relative(rootPath, file), count,
      target: saved.fileTargets[file] && (detected.includes(saved.fileTargets[file]) || !detected.length) ? saved.fileTargets[file]
        : detected.length === 1 ? detected[0] : detected.length ? `${detected.length} candidates` : model ? 'unknown' : 'configure first'
    } : undefined;
    post({ type: 'file', file: lastFile });
  }

  // --- Status bar ------------------------------------------------------------------
  const status = window.createStatusBarItem(vscode.StatusBarAlignment.Left, 400);
  status.command = 'cmakeHub.show';
  function updateStatus() {
    const p = preset()?.name || 'no preset';
    if (procs.cmake) status.text = `$(sync~spin) CMake: configuring ${p}`;
    else if (procs.build) status.text = `$(sync~spin) Building${progress ? ` ${progress.done}/${progress.total}` : ''}`;
    else if (procs.test) status.text = '$(beaker~spin) Testing';
    else status.text = `$(tools) ${p}${saved.target ? ` · ${saved.target}` : ''}`;
    status.backgroundColor = logs.build.state === 'failed' || logs.cmake.state === 'failed' ? new ThemeColor('statusBarItem.errorBackground') : undefined;
    status.tooltip = 'Open the CMake hub';
    status.show();
  }

  const launcher = window.createTreeView('cmakeHub.launch', { treeDataProvider: { getChildren: () => [], getTreeItem: x => x } });
  const presetWatcher = workspace.createFileSystemWatcher(new vscode.RelativePattern(root, 'CMake*Presets*.json'));
  const reloadPresets = () => { presets = presetsFile.load(rootPath); pushState(); };

  context.subscriptions.push(diagnostics, status, launcher, presetWatcher, lensChanged,
    presetWatcher.onDidChange(reloadPresets), presetWatcher.onDidCreate(reloadPresets), presetWatcher.onDidDelete(reloadPresets),
    launcher.onDidChangeVisibility(e => e.visible && show()),
    window.onDidChangeActiveTextEditor(e => e && e.document.uri.scheme !== 'output' && refreshFileFor(e)),
    workspace.onDidSaveTextDocument(doc => lastEditor?.document === doc && refreshFileFor()),
    { dispose: () => { for (const which of Object.keys(procs)) stop(which); } },
    commands.registerCommand('cmakeHub.show', show),
    commands.registerCommand('cmakeHub.configure', configure),
    commands.registerCommand('cmakeHub.wipeCache', wipeCache),
    commands.registerCommand('cmakeHub.build', async () => {
      if (!saved.target) {
        if (!model) await loadModel();
        const pick = await window.showQuickPick((model?.targets || []).map(t => ({ label: t.name, description: t.type.toLowerCase().replace('_', ' ') })), { placeHolder: 'Target to build' });
        if (!pick) return;
        saved.target = pick.label; save();
      }
      return build(saved.target);
    }),
    commands.registerCommand('cmakeHub.buildAll', () => build(undefined)),
    commands.registerCommand('cmakeHub.stop', () => { for (const which of Object.keys(procs)) stop(which); }),
    commands.registerCommand('cmakeHub.runTest', (uri, name) => runTests(uri.fsPath, [name])),
    commands.registerCommand('cmakeHub.runFile', runFile),
    commands.registerCommand('cmakeHub.runSubset', runSubset),
    commands.registerCommand('cmakeHub.rerunFailed', rerunFailed));

  refreshFileFor(window.activeTextEditor);
  updateStatus();
  if (fileApi.latestIndex(buildDir())) loadModel();
  if (launcher.visible) show();
}

module.exports = { activate };
