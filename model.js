'use strict';

// Targets and "which target compiles this file", from the CMake file API
// codemodel in the build directory. The hub drops a query file before every
// configure so the reply is always there afterwards.
const fs = require('node:fs');
const path = require('node:path');

const QUERY = path.join('.cmake', 'api', 'v1', 'query', 'client-cmake-hub', 'query.json');

function writeQuery(buildDir) {
  const file = path.join(buildDir, QUERY);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ requests: [{ kind: 'codemodel', version: 2 }] }));
}

function latestIndex(buildDir) {
  const dir = path.join(buildDir, '.cmake', 'api', 'v1', 'reply');
  try {
    const index = fs.readdirSync(dir).filter(f => /^index-.*\.json$/.test(f)).sort().pop();
    return index && { dir, file: index };
  } catch { return undefined; }
}

async function load(buildDir) {
  const found = latestIndex(buildDir);
  if (!found) return undefined;
  const { dir, file } = found;
  const index = JSON.parse(await fs.promises.readFile(path.join(dir, file), 'utf8'));
  const codemodel = index.reply?.['client-cmake-hub']?.['query.json']?.responses?.find(r => r.kind === 'codemodel')
    || index.objects?.find(o => o.kind === 'codemodel');
  if (!codemodel?.jsonFile) return undefined;
  const model = JSON.parse(await fs.promises.readFile(path.join(dir, codemodel.jsonFile), 'utf8'));
  const source = model.paths.source, build = model.paths.build;
  const config = model.configurations[0];

  const targets = new Map();       // id -> { id, name, type, artifact }
  const owners = new Map();        // abs source path -> Set(target id)
  const dependents = new Map();    // id -> Set(ids that depend on it)
  const entries = config.targets;
  for (let i = 0; i < entries.length; i += 32) {
    await Promise.all(entries.slice(i, i + 32).map(async entry => {
      let t;
      try { t = JSON.parse(await fs.promises.readFile(path.join(dir, entry.jsonFile), 'utf8')); } catch { return; }
      targets.set(t.id, {
        id: t.id, name: t.name, type: t.type,
        artifact: t.artifacts?.[0]?.path ? path.resolve(build, t.artifacts[0].path) : undefined
      });
      for (const s of t.sources || []) {
        if (s.isGenerated) continue;
        const abs = path.resolve(source, s.path);
        if (!owners.has(abs)) owners.set(abs, new Set());
        owners.get(abs).add(t.id);
      }
      for (const d of t.dependencies || []) {
        if (!dependents.has(d.id)) dependents.set(d.id, new Set());
        dependents.get(d.id).add(t.id);
      }
    }));
  }

  // Executables that compile the file directly, or else the closest
  // executables that link the library/object target that compiles it.
  function executablesFor(file) {
    const direct = [...(owners.get(path.resolve(file)) || [])];
    const exe = id => targets.get(id)?.type === 'EXECUTABLE';
    if (direct.some(exe)) return direct.filter(exe).map(id => targets.get(id).name);
    const found = new Set();
    let frontier = direct, seen = new Set(direct);
    for (let depth = 0; depth < 4 && frontier.length && !found.size; depth++) {
      const next = [];
      for (const id of frontier) for (const up of dependents.get(id) || []) {
        if (seen.has(up)) continue;
        seen.add(up);
        if (exe(up)) found.add(targets.get(up).name); else next.push(up);
      }
      frontier = next;
    }
    return [...found];
  }

  return {
    signature: file,
    source, build,
    targets: [...targets.values()].filter(t => t.type !== 'INTERFACE_LIBRARY').sort((a, b) => a.name.localeCompare(b.name)),
    byName: name => [...targets.values()].find(t => t.name === name),
    executablesFor
  };
}

module.exports = { writeQuery, load, latestIndex };
