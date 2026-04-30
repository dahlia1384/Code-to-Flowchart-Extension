// AST node types:
// { type: 'sequence', items }
// { type: 'function', name, params, body }
// { type: 'process', label }
// { type: 'io', label }
// { type: 'return', label }
// { type: 'break' } | { type: 'continue' }
// { type: 'if', condition, then, else }
// { type: 'while', condition, body }
// { type: 'for', header, body }
// { type: 'dowhile', condition, body }

export function parse(code, forceLang) {
  const lang = forceLang || detectLanguage(code);
  const lines = code.split('\n');

  let ast;
  if (lang === 'python') {
    ast = parsePython(lines);
  } else if (lang === 'java' || lang === 'c') {
    ast = parseBraced(lines);
  } else {
    ast = parsePseudo(lines);
  }

  return { lang, ast };
}

// ─── Language Detection ──────────────────────────────────────────────────────

export function detectLanguage(code) {
  const pythonScore =
    ((code.match(/\bdef\s+\w+\s*\(/g) || []).length * 4) +
    ((code.match(/\belif\b/g) || []).length * 4) +
    ((code.match(/^\s*print\s*\(/mg) || []).length * 2) +
    ((code.match(/:\s*$/mg) || []).length * 1) -
    ((code.match(/;/g) || []).length * 1);

  const javaScore =
    ((code.match(/\b(public|private|protected|static|void|class)\b/g) || []).length * 2) +
    ((code.match(/\bSystem\.out\b/g) || []).length * 4) +
    ((code.match(/;/g) || []).length) +
    ((code.match(/[{}]/g) || []).length);

  const cScore =
    ((code.match(/#include/g) || []).length * 6) +
    ((code.match(/\b(printf|scanf|malloc|free)\s*\(/g) || []).length * 4) +
    ((code.match(/;/g) || []).length) +
    ((code.match(/[{}]/g) || []).length);

  const pseudoScore =
    ((code.match(/\b(BEGIN|THEN|ENDIF|ENDWHILE|ENDFOR|NEXT|OUTPUT|DISPLAY|ALGORITHM|PROCEDURE)\b/gi) || []).length * 4) +
    ((code.match(/\b(PRINT|INPUT|READ|WRITE)\b/gi) || []).length * 2);

  const scores = { python: pythonScore, java: javaScore, c: cScore, pseudocode: pseudoScore };
  return Object.entries(scores).sort((a, b) => b[1] - a[1])[0][0];
}

// ─── Python Parser ───────────────────────────────────────────────────────────

function getIndent(text) {
  const match = text.match(/^(\s*)/);
  const raw = match ? match[1] : '';
  // Normalize tabs to 4 spaces
  return raw.replace(/\t/g, '    ').length;
}

function parsePython(rawLines) {
  const lines = rawLines
    .map((text, idx) => ({ text, indent: getIndent(text), idx }))
    .filter(l => {
      const t = l.text.trim();
      return t && !t.startsWith('#');
    });

  const result = parsePyBlock(lines, 0, 0);
  return { type: 'sequence', items: wrapFunctions(result.items) };
}

function wrapFunctions(items) {
  // If top level has a single function wrapping everything, unwrap for cleaner chart
  if (items.length === 1 && items[0].type === 'function') return items;
  return items;
}

function parsePyBlock(lines, startIdx, baseIndent) {
  const items = [];
  let i = startIdx;

  while (i < lines.length) {
    const line = lines[i];
    if (line.indent < baseIndent) break;

    const text = line.text.trim();

    // Function definition
    const defMatch = text.match(/^def\s+(\w+)\s*\(([^)]*)\)\s*:/);
    if (defMatch) {
      const bodyResult = parsePyBlock(lines, i + 1, line.indent + 1);
      items.push({ type: 'function', name: defMatch[1], params: defMatch[2], body: { type: 'sequence', items: bodyResult.items } });
      i = bodyResult.nextIdx;
      continue;
    }

    // if / elif chain
    const ifMatch = text.match(/^if\s+(.+):/);
    if (ifMatch) {
      const condition = stripTrailingColon(ifMatch[1]);
      const bodyResult = parsePyBlock(lines, i + 1, line.indent + 1);
      const { elseBranch, nextIdx } = parsePyElseChain(lines, bodyResult.nextIdx, line.indent);
      items.push({ type: 'if', condition, then: { type: 'sequence', items: bodyResult.items }, else: elseBranch });
      i = nextIdx;
      continue;
    }

    // while
    const whileMatch = text.match(/^while\s+(.+):/);
    if (whileMatch) {
      const bodyResult = parsePyBlock(lines, i + 1, line.indent + 1);
      items.push({ type: 'while', condition: stripTrailingColon(whileMatch[1]), body: { type: 'sequence', items: bodyResult.items } });
      i = bodyResult.nextIdx;
      continue;
    }

    // for
    const forMatch = text.match(/^for\s+(.+):/);
    if (forMatch) {
      const bodyResult = parsePyBlock(lines, i + 1, line.indent + 1);
      items.push({ type: 'for', header: stripTrailingColon(forMatch[1]), body: { type: 'sequence', items: bodyResult.items } });
      i = bodyResult.nextIdx;
      continue;
    }

    // return
    if (text.startsWith('return')) {
      items.push({ type: 'return', label: text.replace(/^return\s*/, '') || '(none)' });
      i++; continue;
    }
    if (text === 'break') { items.push({ type: 'break' }); i++; continue; }
    if (text === 'continue') { items.push({ type: 'continue' }); i++; continue; }

    // IO
    if (/^(print|input)\s*\(/.test(text)) {
      items.push({ type: 'io', label: text });
      i++; continue;
    }

    // Skip class, decorator, pass
    if (/^(class\s|@|\s*pass$)/.test(text)) { i++; continue; }

    // Generic process
    items.push({ type: 'process', label: text });
    i++;
  }

  return { items, nextIdx: i };
}

function parsePyElseChain(lines, startIdx, targetIndent) {
  let i = startIdx;
  while (i < lines.length) {
    const line = lines[i];
    if (line.indent !== targetIndent) break;
    const text = line.text.trim();

    const elifMatch = text.match(/^elif\s+(.+):/);
    if (elifMatch) {
      const condition = stripTrailingColon(elifMatch[1]);
      const bodyResult = parsePyBlock(lines, i + 1, targetIndent + 1);
      const { elseBranch: innerElse, nextIdx } = parsePyElseChain(lines, bodyResult.nextIdx, targetIndent);
      return {
        elseBranch: { type: 'if', condition, then: { type: 'sequence', items: bodyResult.items }, else: innerElse },
        nextIdx
      };
    }

    if (/^else\s*:/.test(text)) {
      const bodyResult = parsePyBlock(lines, i + 1, targetIndent + 1);
      return { elseBranch: { type: 'sequence', items: bodyResult.items }, nextIdx: bodyResult.nextIdx };
    }

    break;
  }
  return { elseBranch: null, nextIdx: i };
}

function stripTrailingColon(s) { return s.replace(/:$/, '').trim(); }

// ─── Java / C Parser (brace-based) ───────────────────────────────────────────

function parseBraced(rawLines) {
  // Flatten into a token stream: strip comments, join into single string, then re-parse
  const cleaned = rawLines
    .map(l => l.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, ''))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  const tokens = tokenizeBraced(cleaned);
  const result = parseBracedBlock(tokens, 0, true);
  return { type: 'sequence', items: result.items };
}

function tokenizeBraced(code) {
  // Split on braces/semicolons while keeping delimiters
  const parts = [];
  let buf = '';

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === '{' || ch === '}' || ch === ';') {
      const t = buf.trim();
      if (t) parts.push({ text: t, type: 'stmt' });
      parts.push({ text: ch, type: 'delim' });
      buf = '';
    } else {
      buf += ch;
    }
  }
  const t = buf.trim();
  if (t) parts.push({ text: t, type: 'stmt' });
  return parts;
}

function parseBracedBlock(tokens, startIdx, isRoot) {
  const items = [];
  let i = startIdx;

  while (i < tokens.length) {
    const tok = tokens[i];

    if (tok.type === 'delim' && tok.text === '}') {
      i++;
      break;
    }

    if (tok.type === 'stmt') {
      const text = tok.text.trim();
      if (!text) { i++; continue; }

      // Skip declarations/imports/includes that aren't interesting
      if (/^(#include|#define|import |package |public class|class |private |protected )/.test(text) && !/{/.test(text)) {
        i++; continue;
      }

      // Method/function declaration — look ahead for {
      const methodMatch = text.match(/(?:public|private|protected|static|void|int|float|double|String|bool|char|\w+)\s+(\w+)\s*\(([^)]*)\)\s*$/);
      if (methodMatch && i + 1 < tokens.length && tokens[i + 1].text === '{') {
        const bodyResult = parseBracedBlock(tokens, i + 2, false);
        items.push({ type: 'function', name: methodMatch[1], params: methodMatch[2], body: { type: 'sequence', items: bodyResult.items } });
        i = bodyResult.nextIdx;
        continue;
      }

      // if statement
      const ifMatch = text.match(/\bif\s*\((.+)\)\s*$/);
      if (ifMatch) {
        const condition = ifMatch[1].trim();
        let bodyItems = [];
        let nextI = i + 1;
        if (nextI < tokens.length && tokens[nextI].text === '{') {
          const bodyResult = parseBracedBlock(tokens, nextI + 1, false);
          bodyItems = bodyResult.items;
          nextI = bodyResult.nextIdx;
        } else {
          // Single-line if (no braces)
          if (nextI < tokens.length && tokens[nextI].type === 'stmt') {
            bodyItems = [stmtToNode(tokens[nextI].text)];
            nextI++;
          }
        }

        // Check for else
        let elseBranch = null;
        if (nextI < tokens.length && tokens[nextI].type === 'stmt' && /^\s*else\s*if\s*\(/.test(tokens[nextI].text)) {
          const elifResult = parseBracedBlock(tokens, nextI, false);
          elseBranch = { type: 'sequence', items: elifResult.items };
          nextI = elifResult.nextIdx;
        } else if (nextI < tokens.length && tokens[nextI].type === 'stmt' && /^\s*else\s*$/.test(tokens[nextI].text)) {
          nextI++;
          if (nextI < tokens.length && tokens[nextI].text === '{') {
            const elseResult = parseBracedBlock(tokens, nextI + 1, false);
            elseBranch = { type: 'sequence', items: elseResult.items };
            nextI = elseResult.nextIdx;
          }
        }

        items.push({ type: 'if', condition, then: { type: 'sequence', items: bodyItems }, else: elseBranch });
        i = nextI;
        continue;
      }

      // else if (encountered as its own stmt after if block)
      const elseIfMatch = text.match(/^\s*else\s+if\s*\((.+)\)\s*$/);
      if (elseIfMatch) {
        // Treat as another if; will be attached by parent context
        const condition = elseIfMatch[1].trim();
        let bodyItems = [];
        let nextI = i + 1;
        if (nextI < tokens.length && tokens[nextI].text === '{') {
          const bodyResult = parseBracedBlock(tokens, nextI + 1, false);
          bodyItems = bodyResult.items;
          nextI = bodyResult.nextIdx;
        }
        let elseBranch = null;
        if (nextI < tokens.length && tokens[nextI].type === 'stmt' && /^\s*else\b/.test(tokens[nextI].text)) {
          nextI++;
          if (nextI < tokens.length && tokens[nextI].text === '{') {
            const er = parseBracedBlock(tokens, nextI + 1, false);
            elseBranch = { type: 'sequence', items: er.items };
            nextI = er.nextIdx;
          }
        }
        items.push({ type: 'if', condition, then: { type: 'sequence', items: bodyItems }, else: elseBranch });
        i = nextI;
        continue;
      }

      // while
      const whileMatch = text.match(/\bwhile\s*\((.+)\)\s*$/);
      if (whileMatch && !(text.trimStart().startsWith('}'))) {
        const condition = whileMatch[1].trim();
        let bodyItems = [];
        let nextI = i + 1;
        if (nextI < tokens.length && tokens[nextI].text === '{') {
          const bodyResult = parseBracedBlock(tokens, nextI + 1, false);
          bodyItems = bodyResult.items;
          nextI = bodyResult.nextIdx;
        }
        items.push({ type: 'while', condition, body: { type: 'sequence', items: bodyItems } });
        i = nextI;
        continue;
      }

      // for
      const forMatch = text.match(/\bfor\s*\((.+)\)\s*$/);
      if (forMatch) {
        const header = forMatch[1].trim();
        let bodyItems = [];
        let nextI = i + 1;
        if (nextI < tokens.length && tokens[nextI].text === '{') {
          const bodyResult = parseBracedBlock(tokens, nextI + 1, false);
          bodyItems = bodyResult.items;
          nextI = bodyResult.nextIdx;
        }
        items.push({ type: 'for', header, body: { type: 'sequence', items: bodyItems } });
        i = nextI;
        continue;
      }

      // do-while
      if (/^\s*do\s*$/.test(text)) {
        let bodyItems = [];
        let nextI = i + 1;
        if (nextI < tokens.length && tokens[nextI].text === '{') {
          const bodyResult = parseBracedBlock(tokens, nextI + 1, false);
          bodyItems = bodyResult.items;
          nextI = bodyResult.nextIdx;
        }
        // expect } while (cond);
        let condition = 'true';
        if (nextI < tokens.length && tokens[nextI].type === 'stmt') {
          const dwMatch = tokens[nextI].text.match(/\}\s*while\s*\((.+)\)/);
          if (dwMatch) { condition = dwMatch[1].trim(); nextI++; }
        }
        items.push({ type: 'dowhile', condition, body: { type: 'sequence', items: bodyItems } });
        i = nextI;
        continue;
      }

      // return
      const retMatch = text.match(/\breturn\s*(.*)/);
      if (retMatch) {
        items.push({ type: 'return', label: retMatch[1].trim() || '(void)' });
        i++; continue;
      }

      if (/\bbreak\b/.test(text)) { items.push({ type: 'break' }); i++; continue; }
      if (/\bcontinue\b/.test(text)) { items.push({ type: 'continue' }); i++; continue; }

      // IO
      if (/\b(System\.out\.(print|println)|printf|fprintf|cout\s*<<|scanf|cin\s*>>)\b/.test(text)) {
        items.push({ type: 'io', label: text.trim() });
        i++; continue;
      }

      // Generic
      const node = stmtToNode(text);
      if (node) items.push(node);
      i++;
      continue;
    }

    if (tok.type === 'delim' && tok.text === '{') {
      // Anonymous block — just parse contents
      const bodyResult = parseBracedBlock(tokens, i + 1, false);
      items.push(...bodyResult.items);
      i = bodyResult.nextIdx;
      continue;
    }

    i++;
  }

  return { items, nextIdx: i };
}

function stmtToNode(text) {
  const t = text.trim();
  if (!t || t === '{' || t === '}') return null;
  if (/^(public|private|protected|class|#include|#define|import|package)\b/.test(t)) return null;
  return { type: 'process', label: t.replace(/;$/, '').trim() };
}

// ─── Pseudocode Parser ────────────────────────────────────────────────────────

function parsePseudo(rawLines) {
  const lines = rawLines
    .map((text, idx) => ({ text: text.trim(), idx }))
    .filter(l => l.text && !l.text.startsWith('//') && !l.text.startsWith('--'));

  const result = parsePseudoBlock(lines, 0);
  return { type: 'sequence', items: result.items };
}

function parsePseudoBlock(lines, startIdx, stopKeywords = []) {
  const items = [];
  let i = startIdx;

  while (i < lines.length) {
    const text = lines[i].text;
    const UP = text.toUpperCase();

    if (stopKeywords.some(kw => UP.startsWith(kw))) break;

    // Function/Procedure
    const fnMatch = text.match(/^(?:FUNCTION|PROCEDURE|ALGORITHM|SUBROUTINE)\s+(\w+)\s*(?:\(([^)]*)\))?/i);
    if (fnMatch) {
      const result = parsePseudoBlock(lines, i + 1, ['END FUNCTION', 'END PROCEDURE', 'END ALGORITHM', 'RETURN', 'END']);
      items.push({ type: 'function', name: fnMatch[1], params: fnMatch[2] || '', body: { type: 'sequence', items: result.items } });
      i = result.nextIdx;
      if (i < lines.length) {
        const endUp = lines[i].text.toUpperCase();
        if (/^END\s*(FUNCTION|PROCEDURE|ALGORITHM)?/.test(endUp)) i++;
      }
      continue;
    }

    // BEGIN/END block at root
    if (/^BEGIN$/i.test(text)) { i++; continue; }
    if (/^END$/i.test(text)) break;

    // IF
    const ifMatch = text.match(/^IF\s+(.+?)\s+THEN\s*$/i) || text.match(/^IF\s+(.+)/i);
    if (ifMatch) {
      const condition = ifMatch[1].replace(/\s+THEN\s*$/i, '').trim();
      const bodyResult = parsePseudoBlock(lines, i + 1, ['ELSE', 'ELSE IF', 'ELSIF', 'ELIF', 'ENDIF', 'END IF']);
      let elseBranch = null;
      let nextI = bodyResult.nextIdx;

      if (nextI < lines.length) {
        const nextUp = lines[nextI].text.toUpperCase();
        if (/^ELSE\s+IF\b|^ELSIF\b|^ELIF\b/.test(nextUp)) {
          const nestedResult = parsePseudoBlock(lines, nextI, ['ENDIF', 'END IF']);
          elseBranch = { type: 'sequence', items: nestedResult.items };
          nextI = nestedResult.nextIdx;
        } else if (/^ELSE\b/.test(nextUp)) {
          const elseResult = parsePseudoBlock(lines, nextI + 1, ['ENDIF', 'END IF']);
          elseBranch = { type: 'sequence', items: elseResult.items };
          nextI = elseResult.nextIdx;
        }
        if (nextI < lines.length && /^END\s*IF$/i.test(lines[nextI].text)) nextI++;
      }

      items.push({ type: 'if', condition, then: { type: 'sequence', items: bodyResult.items }, else: elseBranch });
      i = nextI;
      continue;
    }

    // WHILE
    const whileMatch = text.match(/^WHILE\s+(.+?)\s+DO\s*$/i) || text.match(/^WHILE\s+(.+)/i);
    if (whileMatch) {
      const condition = whileMatch[1].replace(/\s+DO\s*$/i, '').trim();
      const bodyResult = parsePseudoBlock(lines, i + 1, ['ENDWHILE', 'END WHILE', 'WEND']);
      if (bodyResult.nextIdx < lines.length) bodyResult.nextIdx++;
      items.push({ type: 'while', condition, body: { type: 'sequence', items: bodyResult.items } });
      i = bodyResult.nextIdx;
      continue;
    }

    // FOR
    const forMatch = text.match(/^FOR\s+(.+?)\s+DO\s*$/i) || text.match(/^FOR\s+(.+)/i);
    if (forMatch) {
      const header = forMatch[1].replace(/\s+DO\s*$/i, '').trim();
      const bodyResult = parsePseudoBlock(lines, i + 1, ['ENDFOR', 'END FOR', 'NEXT', 'END LOOP']);
      if (bodyResult.nextIdx < lines.length) bodyResult.nextIdx++;
      items.push({ type: 'for', header, body: { type: 'sequence', items: bodyResult.items } });
      i = bodyResult.nextIdx;
      continue;
    }

    // REPEAT / DO-WHILE style
    if (/^REPEAT$/i.test(text) || /^DO$/i.test(text)) {
      const bodyResult = parsePseudoBlock(lines, i + 1, ['UNTIL', 'WHILE']);
      let condition = 'condition';
      let nextI = bodyResult.nextIdx;
      if (nextI < lines.length) {
        const m = lines[nextI].text.match(/^(?:UNTIL|WHILE)\s+(.+)/i);
        if (m) { condition = m[1].trim(); nextI++; }
      }
      items.push({ type: 'dowhile', condition, body: { type: 'sequence', items: bodyResult.items } });
      i = nextI;
      continue;
    }

    // RETURN
    const retMatch = text.match(/^RETURN\s*(.*)/i);
    if (retMatch) {
      items.push({ type: 'return', label: retMatch[1].trim() || '(none)' });
      i++; continue;
    }

    if (/^BREAK$/i.test(text)) { items.push({ type: 'break' }); i++; continue; }
    if (/^CONTINUE$/i.test(text)) { items.push({ type: 'continue' }); i++; continue; }

    // IO
    if (/^(PRINT|OUTPUT|DISPLAY|WRITE|WRITELN)\b/i.test(text) || /^(INPUT|READ|GET)\b/i.test(text)) {
      items.push({ type: 'io', label: text });
      i++; continue;
    }

    // Generic process
    items.push({ type: 'process', label: text });
    i++;
  }

  return { items, nextIdx: i };
}
