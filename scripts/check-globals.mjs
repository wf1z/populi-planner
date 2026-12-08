#!/usr/bin/env node
/**
 * ============================================================================
 * Populi Planner Pre-Deploy Global Declaration Scanner
 * ============================================================================
 * Scans all classic script files loaded in index.html for duplicate top-level
 * declarations (let, const, var, function, class) to prevent fatal V8
 * "SyntaxError: Identifier has already been declared" errors before deployment.
 *
 * Usage:
 *   node scripts/check-globals.mjs [path/to/populi-planner]
 * ============================================================================
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const targetDir = process.argv[2] || path.resolve(__dirname, '..');
const indexPath = path.resolve(targetDir, 'index.html');

if (!fs.existsSync(indexPath)) {
  console.error(`Error: index.html not found at: ${indexPath}`);
  process.exit(1);
}

const indexHtml = fs.readFileSync(indexPath, 'utf8');

// Extract local script files in load order
const scriptRegex = /<script\s+src="([^"]+)"><\/script>/g;
let match;
const scriptPaths = [];
while ((match = scriptRegex.exec(indexHtml)) !== null) {
  const src = match[1];
  if (!src.startsWith('http://') && !src.startsWith('https://') && !src.startsWith('//')) {
    scriptPaths.push(src);
  }
}

console.log('==================================================');
console.log('POPULI PLANNER PRE-DEPLOY SCRIPT SCANNER');
console.log('==================================================');
console.log(`Target directory : ${targetDir}`);
console.log(`Scripts found in index.html (${scriptPaths.length}):`);
scriptPaths.forEach((s, idx) => console.log(`  ${String(idx + 1).padStart(2, ' ')}. ${s}`));

function isWordBoundary(code, pos) {
  if (pos < 0) return true;
  return !/[a-zA-Z0-9_$]/.test(code[pos]);
}

function extractVarNames(declStr) {
  const names = [];
  let cur = '';
  let bDepth = 0, pDepth = 0, brDepth = 0;

  function processOneVar(part) {
    const trimmed = part.trim();
    if (!trimmed) return;
    const eqIdx = trimmed.indexOf('=');
    const target = eqIdx !== -1 ? trimmed.slice(0, eqIdx).trim() : trimmed;
    const idMatch = target.match(/^([a-zA-Z0-9_$]+)$/);
    if (idMatch) {
      names.push(idMatch[1]);
    } else {
      const ids = target.match(/[a-zA-Z0-9_$]+/g) || [];
      ids.forEach(id => {
        if (!['true', 'false', 'null', 'undefined', 'var', 'let', 'const'].includes(id)) {
          names.push(id);
        }
      });
    }
  }

  for (let i = 0; i < declStr.length; i++) {
    const c = declStr[i];
    if (c === '{') bDepth++;
    else if (c === '}') { if (bDepth > 0) bDepth--; }
    else if (c === '(') pDepth++;
    else if (c === ')') { if (pDepth > 0) pDepth--; }
    else if (c === '[') brDepth++;
    else if (c === ']') { if (brDepth > 0) brDepth--; }
    else if (c === ',' && bDepth === 0 && pDepth === 0 && brDepth === 0) {
      processOneVar(cur);
      cur = '';
      continue;
    }
    cur += c;
  }
  processOneVar(cur);
  return names;
}

function extractTopLevelDeclarations(code, filename) {
  const decls = [];
  let i = 0;
  const len = code.length;
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;

  function getLineNumber(pos) {
    let line = 1;
    for (let j = 0; j < pos; j++) {
      if (code[j] === '\n') line++;
    }
    return line;
  }

  while (i < len) {
    const ch = code[i];

    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < len && code[i] !== '\n') i++;
      continue;
    }

    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      i++;
      while (i < len) {
        if (code[i] === '\\') { i += 2; continue; }
        if (code[i] === quote) { i++; break; }
        if (quote === '`' && code[i] === '$' && code[i + 1] === '{') {
          i += 2;
          let tempBrace = 1;
          while (i < len && tempBrace > 0) {
            if (code[i] === '\\') { i += 2; continue; }
            if (code[i] === '{') tempBrace++;
            else if (code[i] === '}') tempBrace--;
            i++;
          }
          continue;
        }
        i++;
      }
      continue;
    }

    if (ch === '{') { braceDepth++; i++; continue; }
    if (ch === '}') { if (braceDepth > 0) braceDepth--; i++; continue; }
    if (ch === '(') { parenDepth++; i++; continue; }
    if (ch === ')') { if (parenDepth > 0) parenDepth--; i++; continue; }
    if (ch === '[') { bracketDepth++; i++; continue; }
    if (ch === ']') { if (bracketDepth > 0) bracketDepth--; i++; continue; }

    if (braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
      const sub = code.slice(i);

      let m = sub.match(/^(?:async\s+)?function\s*(\*)?\s+([a-zA-Z0-9_$]+)/);
      if (m && isWordBoundary(code, i - 1)) {
        decls.push({ type: 'function', name: m[2], line: getLineNumber(i), file: filename });
        i += m[0].length;
        continue;
      }

      m = sub.match(/^class\s+([a-zA-Z0-9_$]+)/);
      if (m && isWordBoundary(code, i - 1)) {
        decls.push({ type: 'class', name: m[1], line: getLineNumber(i), file: filename });
        i += m[0].length;
        continue;
      }

      m = sub.match(/^(let|const|var)\s+/);
      if (m && isWordBoundary(code, i - 1)) {
        const kind = m[1];
        const startPos = i;
        i += m[0].length;

        let declStr = '';
        let bDepth = 0, pDepth = 0, brDepth = 0;
        while (i < len) {
          const c = code[i];
          if (c === '/' && code[i + 1] === '/') {
            while (i < len && code[i] !== '\n') i++;
            continue;
          }
          if (c === '/' && code[i + 1] === '*') {
            i += 2;
            while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i++;
            i += 2;
            continue;
          }
          if (c === '"' || c === "'" || c === '`') {
            const q = c;
            i++;
            while (i < len) {
              if (code[i] === '\\') { i += 2; continue; }
              if (code[i] === q) { i++; break; }
              i++;
            }
            continue;
          }
          if (c === '{') bDepth++;
          else if (c === '}') { if (bDepth > 0) bDepth--; }
          else if (c === '(') pDepth++;
          else if (c === ')') { if (pDepth > 0) pDepth--; }
          else if (c === '[') brDepth++;
          else if (c === ']') { if (brDepth > 0) brDepth--; }

          if (bDepth === 0 && pDepth === 0 && brDepth === 0) {
            if (c === ';' || c === '\n') break;
          }
          declStr += c;
          i++;
        }

        extractVarNames(declStr).forEach(name => {
          decls.push({ type: kind, name, line: getLineNumber(startPos), file: filename });
        });
        continue;
      }
    }

    i++;
  }

  return decls;
}

const fileDecls = new Map();
const allDecls = [];

for (const scriptFile of scriptPaths) {
  const fullPath = path.resolve(targetDir, scriptFile);
  const code = fs.readFileSync(fullPath, 'utf8');
  const decls = extractTopLevelDeclarations(code, scriptFile);
  fileDecls.set(scriptFile, decls);
  allDecls.push(...decls);
}

console.log('\nTop-level declarations summary:');
for (const [file, decls] of fileDecls.entries()) {
  const byType = {};
  decls.forEach(d => byType[d.type] = (byType[d.type] || 0) + 1);
  const summary = Object.entries(byType).map(([k, v]) => `${v} ${k}`).join(', ') || '0 (enclosed in IIFE)';
  console.log(`  - ${file.padEnd(20, ' ')}: ${decls.length.toString().padStart(3, ' ')} declarations (${summary})`);
}

const byName = new Map();
for (const d of allDecls) {
  if (!byName.has(d.name)) byName.set(d.name, []);
  byName.get(d.name).push(d);
}

const fatalCollisions = [];
const nonFatalCollisions = [];

for (const [name, occurrences] of byName.entries()) {
  if (occurrences.length > 1) {
    const hasLexical = occurrences.some(o => o.type === 'let' || o.type === 'const' || o.type === 'class');
    if (hasLexical) {
      fatalCollisions.push({ name, occurrences });
    } else {
      nonFatalCollisions.push({ name, occurrences });
    }
  }
}

if (fatalCollisions.length > 0) {
  console.log(`\n❌ FATAL SYNTAX ERRORS: Found ${fatalCollisions.length} lexical duplicate declarations!`);
  fatalCollisions.forEach(c => {
    console.log(`\n   Identifier: '${c.name}'`);
    c.occurrences.forEach(occ => console.log(`     -> [${occ.type}] ${occ.file}:${occ.line}`));
  });
} else {
  console.log('\n✅ PASS: No fatal lexical duplicate declarations across classic scripts.');
}

if (nonFatalCollisions.length > 0) {
  console.log(`\n⚠️  NOTICE: ${nonFatalCollisions.length} duplicate function/var declaration(s) (window overwrite):`);
  nonFatalCollisions.forEach(c => {
    console.log(`   - '${c.name}' declared in: ${c.occurrences.map(o => `${o.file}:${o.line}`).join(', ')}`);
  });
}

console.log('\n==================================================');
if (fatalCollisions.length > 0) {
  console.log('VERDICT: FAILED - Do not deploy until fatal collisions are resolved.');
  console.log('==================================================');
  process.exit(1);
} else {
  console.log('VERDICT: PASSED - Scripts are clean for deployment.');
  console.log('==================================================');
  process.exit(0);
}
