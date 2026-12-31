'use strict';

// CMake presets: CMakePresets.json + CMakeUserPresets.json and everything
// they include, with `inherits` resolved for the fields this hub needs.
const fs = require('node:fs');
const path = require('node:path');

function load(root) {
  const configure = new Map(), build = new Map(), seen = new Set();
  const errors = [];
  function read(file) {
    file = path.resolve(file);
    if (seen.has(file) || !fs.existsSync(file)) return;
    seen.add(file);
    let json;
    try { json = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (error) { errors.push(`${path.basename(file)}: ${error.message}`); return; }
    for (const p of json.configurePresets || []) if (!configure.has(p.name)) configure.set(p.name, p);
    for (const p of json.buildPresets || []) if (!build.has(p.name)) build.set(p.name, p);
    for (const inc of json.include || []) read(path.resolve(path.dirname(file), inc));
  }
  read(path.join(root, 'CMakePresets.json'));
  read(path.join(root, 'CMakeUserPresets.json'));

  const field = (map, name, key, depth = 0) => {
    const p = map.get(name);
    if (!p || depth > 20) return undefined;
    if (p[key] !== undefined) return p[key];
    for (const parent of [].concat(p.inherits || [])) {
      const value = field(map, parent, key, depth + 1);
      if (value !== undefined) return value;
    }
    return undefined;
  };
  const expand = (value, name) => String(value)
    .replace(/\$\{sourceDir\}/g, root)
    .replace(/\$\{sourceParentDir\}/g, path.dirname(root))
    .replace(/\$\{sourceDirName\}/g, path.basename(root))
    .replace(/\$\{presetName\}/g, name)
    .replace(/\$\{generator\}/g, field(configure, name, 'generator') || '')
    .replace(/\$\{hostSystemName\}/g, { linux: 'Linux', darwin: 'Darwin', win32: 'Windows' }[process.platform] || process.platform)
    .replace(/\$\{dollar\}/g, '$')
    .replace(/\$p?env\{([^}]+)\}/g, (_, v) => process.env[v] || '');

  const configurePresets = [...configure.values()]
    .filter(p => !p.hidden)
    .map(p => {
      const dir = field(configure, p.name, 'binaryDir');
      return {
        name: p.name,
        displayName: p.displayName || p.name,
        description: p.description || '',
        generator: field(configure, p.name, 'generator') || '',
        binaryDir: dir ? path.resolve(root, expand(dir, p.name)) : path.join(root, `cmake-build-${p.name}`)
      };
    });
  const buildPresets = [...build.values()].filter(p => !p.hidden).map(p => ({
    name: p.name, configurePreset: field(build, p.name, 'configurePreset')
  }));
  return { configurePresets, buildPresets, errors };
}

module.exports = { load };
