'use strict';

// Catch2 test cases in a source file, and the CTest regex that selects them.
// catch_discover_tests registers each TEST_CASE under its own name.
const CASE = /^[ \t]*(TEST_CASE|TEST_CASE_METHOD|TEMPLATE_TEST_CASE|SCENARIO|METHOD_AS_TEST_CASE)\s*\(\s*(?:[^,"()]+,\s*)?"((?:[^"\\]|\\.)*)"/gm;

function cases(text) {
  const out = [];
  for (const m of text.matchAll(CASE)) {
    const name = (m[1] === 'SCENARIO' ? 'Scenario: ' : '') + m[2].replace(/\\(.)/g, '$1');
    out.push({ name, line: text.slice(0, m.index).split('\n').length - 1 });
  }
  return out;
}

const escape = name => name.replace(/[\\^$.|?*+()[\]{}]/g, '\\$&');
// Sections and template instances can add " - ..." to the registered name.
const regex = names => `^(${names.map(escape).join('|')})( - .*)?$`;

// "  3/12 Test  #45: someName ...........   Passed    0.04 sec"
const RESULT = /^\s*\d+\/\d+\s+Test\s+#\d+:\s+(.+?)\s+\.{2,}\s*(\*{0,3}\s*)?(Passed|Failed|Not Run|Timeout|Exception|Subprocess aborted|SEGFAULT|Child aborted|\S+)/;
function result(line) {
  const m = RESULT.exec(line);
  if (!m) return undefined;
  return { name: m[1].replace(/ - .*$/, ''), passed: m[3] === 'Passed' };
}

module.exports = { cases, regex, result };
