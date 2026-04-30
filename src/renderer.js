// Layout constants
const PW = 180, PH = 42;        // process box
const TW = 160, TH = 42;        // terminal (start/end)
const DW = 180, DH = 80;        // decision diamond
const IOW = 180, IOH = 42;      // IO parallelogram
const VGAP = 36;                 // vertical gap between nodes
const HGAP = 50;                 // horizontal gap between parallel branches
const MIN_BRANCH_W = 220;        // min width for each branch column
const LOOP_BACK_MARGIN = 30;     // extra right-side margin for loop back arrow

// ─── Entry ────────────────────────────────────────────────────────────────────

export function render(ast, lang) {
  const padding = 50;
  const startNode = { type: 'terminal', label: 'Start', style: 'start' };
  const endNode   = { type: 'terminal', label: 'End',   style: 'end' };

  const syntheticSeq = {
    type: 'sequence',
    items: [startNode, ...flattenTopLevel(ast), endNode]
  };

  // First pass: measure width needed so we can pick a safe cx
  const measureResult = layoutNode(syntheticSeq, 0, 0);
  // cx must be large enough that cx - halfWidth >= 0
  const halfW = measureResult.width / 2 + padding;
  const cx = halfW;

  const result = layoutNode(syntheticSeq, cx, padding);

  const totalW = result.width + padding * 2;
  const totalH = result.exitY + padding;

  return `<svg xmlns="http://www.w3.org/2000/svg"
    width="${totalW}" height="${totalH}"
    viewBox="0 0 ${totalW} ${totalH}"
    font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif">
  <defs>
    <marker id="ah" markerWidth="9" markerHeight="6" refX="9" refY="3" orient="auto">
      <polygon points="0 0,9 3,0 6" fill="#555"/>
    </marker>
  </defs>
  <rect width="${totalW}" height="${totalH}" fill="#f9f9fb"/>
  ${result.svg.join('')}
</svg>`;
}

function flattenTopLevel(ast) {
  if (!ast) return [];
  if (ast.type === 'sequence') return ast.items;
  return [ast];
}

// ─── Layout dispatcher ────────────────────────────────────────────────────────

// Returns: { svg: string[], width, height, entryX, entryY, exitX, exitY }
function layoutNode(node, cx, topY) {
  switch (node.type) {
    case 'sequence': return layoutSequence(node.items, cx, topY);
    case 'if':       return layoutIf(node, cx, topY);
    case 'while':
    case 'for':      return layoutLoop(node, cx, topY, false);
    case 'dowhile':  return layoutLoop(node, cx, topY, true);
    case 'function': return layoutFunction(node, cx, topY);
    case 'terminal': return layoutTerminal(node, cx, topY);
    case 'process':  return layoutProcess(node.label, cx, topY);
    case 'io':       return layoutIO(node.label, cx, topY);
    case 'return':   return layoutTerminal({ label: `return ${node.label}`, style: 'return' }, cx, topY);
    case 'break':    return layoutTerminal({ label: 'break', style: 'break' }, cx, topY);
    case 'continue': return layoutTerminal({ label: 'continue', style: 'continue' }, cx, topY);
    default:         return layoutProcess(node.label || '?', cx, topY);
  }
}

// ─── Sequence ─────────────────────────────────────────────────────────────────

function layoutSequence(items, cx, topY) {
  if (!items || items.length === 0) return emptyResult(cx, topY);

  const svg = [];
  let currentY = topY;
  let prevExitX = cx, prevExitY = topY;
  let maxWidth = 0;
  let first = true;

  for (const item of items) {
    const result = layoutNode(item, cx, currentY);
    if (!first) {
      svg.push(arrow(prevExitX, prevExitY, result.entryX, result.entryY));
    }
    svg.push(...result.svg);
    maxWidth = Math.max(maxWidth, result.width);
    prevExitX = result.exitX;
    prevExitY = result.exitY;
    currentY = result.exitY + VGAP;
    first = false;
  }

  return {
    svg,
    width: maxWidth,
    height: currentY - VGAP - topY,
    entryX: cx, entryY: topY,
    exitX: prevExitX, exitY: prevExitY
  };
}

// ─── If / elif / else ─────────────────────────────────────────────────────────

function layoutIf(node, cx, topY) {
  const svg = [];

  // Decision diamond
  const decResult = diamond(cx, topY, node.condition);
  svg.push(...decResult.svg);
  const decBottomY = topY + DH;
  const decCenterY = topY + DH / 2;

  // Measure branch widths first (dry run to get sizes)
  const thenItems = node.then ? flattenSeq(node.then) : [];
  const elseItems = node.else ? flattenSeq(node.else) : [];

  const hasBothBranches = thenItems.length > 0 && elseItems.length > 0;
  const branchW = Math.max(MIN_BRANCH_W, PW + HGAP);

  const leftCx  = cx - branchW / 2;
  const rightCx = cx + branchW / 2;
  const branchTopY = decBottomY + VGAP;

  // Render branches
  let thenResult = emptyResult(leftCx, branchTopY);
  let elseResult = emptyResult(rightCx, branchTopY);

  if (thenItems.length > 0) {
    thenResult = layoutSequence(thenItems, leftCx, branchTopY);
    svg.push(...thenResult.svg);
    // Yes arrow from left of diamond
    svg.push(arrowLabel(cx - DW / 2, decCenterY, leftCx + PW / 2, branchTopY, 'Yes'));
    svg.push(arrow(cx - DW / 2, decCenterY, leftCx, branchTopY));
  }

  if (elseItems.length > 0) {
    elseResult = layoutSequence(elseItems, rightCx, branchTopY);
    svg.push(...elseResult.svg);
    // No arrow from right of diamond
    svg.push(arrowLabel(cx + DW / 2, decCenterY, rightCx, branchTopY, 'No'));
    svg.push(arrow(cx + DW / 2, decCenterY, rightCx, branchTopY));
  } else {
    // No else: "No" arrow bypasses to merge
  }

  // Merge Y
  const mergeY = Math.max(thenResult.exitY, elseResult.exitY, branchTopY) + VGAP;

  // Merge arrows back to center
  if (thenItems.length > 0) {
    svg.push(mergeArrow(thenResult.exitX, thenResult.exitY, cx, mergeY));
  }
  if (elseItems.length > 0) {
    svg.push(mergeArrow(elseResult.exitX, elseResult.exitY, cx, mergeY));
  }
  if (!hasBothBranches) {
    // No arrow goes directly right and down to merge
    const bypassX = cx + branchW / 2 + LOOP_BACK_MARGIN;
    svg.push(elbow(cx + DW / 2, decCenterY, bypassX, mergeY, 'No'));
  }

  const totalWidth = branchW + HGAP * 2 + LOOP_BACK_MARGIN;
  return {
    svg,
    width: totalWidth,
    height: mergeY - topY,
    entryX: cx, entryY: topY,
    exitX: cx, exitY: mergeY
  };
}

// ─── Loop (while / for / do-while) ────────────────────────────────────────────

function layoutLoop(node, cx, topY, isDoWhile) {
  const svg = [];
  const bodyItems = node.body ? flattenSeq(node.body) : [];
  const condition = node.condition || node.header || '...';
  const backX = cx + DW / 2 + LOOP_BACK_MARGIN;

  if (!isDoWhile) {
    // Normal loop: condition first
    const decResult = diamond(cx, topY, condition);
    svg.push(...decResult.svg);
    const decBottomY = topY + DH;
    const decCenterY = topY + DH / 2;

    const bodyTopY = decBottomY + VGAP;
    let bodyResult = emptyResult(cx, bodyTopY);
    if (bodyItems.length > 0) {
      bodyResult = layoutSequence(bodyItems, cx, bodyTopY);
      svg.push(...bodyResult.svg);
    }

    // "Yes" (loop body) arrow straight down
    svg.push(arrowLabel(cx, decBottomY, cx, bodyTopY, 'Yes'));

    // Back arrow: body exit → right → up → loop top
    const loopBackY = topY + DH / 2;
    svg.push(loopBackArrow(bodyResult.exitX, bodyResult.exitY, backX, loopBackY, cx + DW / 2));

    // "No" (exit) arrow: left side of diamond, then down to exit point
    const exitY = bodyResult.exitY + VGAP;
    const leftExitX = cx - DW / 2 - LOOP_BACK_MARGIN;
    svg.push(elbow(cx - DW / 2, decCenterY, leftExitX, exitY, 'No'));
    // Bring exit back to center for cleaner connection to next node
    svg.push(`<path d="M${r(leftExitX)},${r(exitY)} L${r(cx)},${r(exitY)}" fill="none" stroke="#555" stroke-width="1.5"/>`);

    return {
      svg,
      width: DW + LOOP_BACK_MARGIN * 2 + HGAP,
      height: exitY - topY,
      entryX: cx, entryY: topY,
      exitX: cx, exitY
    };
  } else {
    // Do-while: body first, then condition
    const bodyTopY = topY;
    let bodyResult = emptyResult(cx, bodyTopY);
    if (bodyItems.length > 0) {
      bodyResult = layoutSequence(bodyItems, cx, bodyTopY);
      svg.push(...bodyResult.svg);
    }

    const condY = bodyResult.exitY + VGAP;
    const decResult = diamond(cx, condY, condition);
    svg.push(...decResult.svg);
    svg.push(arrow(bodyResult.exitX, bodyResult.exitY, cx, condY));

    const decCenterY = condY + DH / 2;

    // "Yes" back to top
    svg.push(loopBackArrow(cx + DW / 2, decCenterY, backX, topY, cx + DW / 2 + 5));

    // "No" exit
    const exitY = condY + DH + VGAP;
    svg.push(arrowLabel(cx, condY + DH, cx, exitY, 'No'));

    return {
      svg,
      width: DW + LOOP_BACK_MARGIN * 2,
      height: exitY - topY,
      entryX: cx, entryY: topY,
      exitX: cx, exitY
    };
  }
}

// ─── Function ─────────────────────────────────────────────────────────────────

function layoutFunction(node, cx, topY) {
  const svg = [];
  const headerLabel = `${node.name}(${(node.params || '').trim()})`;
  const headerResult = layoutTerminal({ label: headerLabel, style: 'function' }, cx, topY);
  svg.push(...headerResult.svg);

  const bodyItems = node.body ? flattenSeq(node.body) : [];
  if (bodyItems.length === 0) {
    return { ...headerResult, entryY: topY };
  }

  const bodyResult = layoutSequence(bodyItems, cx, headerResult.exitY + VGAP);
  svg.push(arrow(headerResult.exitX, headerResult.exitY, bodyResult.entryX, bodyResult.entryY));
  svg.push(...bodyResult.svg);

  return {
    svg,
    width: Math.max(headerResult.width, bodyResult.width),
    height: bodyResult.exitY - topY,
    entryX: cx, entryY: topY,
    exitX: bodyResult.exitX, exitY: bodyResult.exitY
  };
}

// ─── Basic shapes ─────────────────────────────────────────────────────────────

function layoutTerminal(node, cx, topY) {
  const label = node.label || '';
  const style = node.style || 'end';
  const colors = {
    start:    { fill: '#c8e6c9', stroke: '#388e3c' },
    end:      { fill: '#ffcdd2', stroke: '#c62828' },
    return:   { fill: '#ffe0b2', stroke: '#e65100' },
    break:    { fill: '#f3e5f5', stroke: '#7b1fa2' },
    continue: { fill: '#e3f2fd', stroke: '#1565c0' },
    function: { fill: '#e8eaf6', stroke: '#3949ab' },
  };
  const c = colors[style] || colors.end;
  const x = cx - TW / 2;
  const mid = topY + TH / 2;
  const svg = [
    `<rect x="${x}" y="${topY}" width="${TW}" height="${TH}" rx="${TH / 2}" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.5"/>`,
    svgText(cx, mid + 5, truncate(label, 22), 13, '#333')
  ];
  return { svg, width: TW, height: TH, entryX: cx, entryY: topY, exitX: cx, exitY: topY + TH };
}

function layoutProcess(label, cx, topY) {
  const x = cx - PW / 2;
  const mid = topY + PH / 2;
  const lines = wrapText(label, 26);
  const h = Math.max(PH, lines.length * 18 + 12);
  const svg = [
    `<rect x="${x}" y="${topY}" width="${PW}" height="${h}" rx="4" fill="#fff" stroke="#555" stroke-width="1.5"/>`,
    ...lines.map((l, i) => svgText(cx, topY + 14 + i * 18, l, 12, '#333'))
  ];
  return { svg, width: PW, height: h, entryX: cx, entryY: topY, exitX: cx, exitY: topY + h };
}

function layoutIO(label, cx, topY) {
  const x = cx - IOW / 2;
  const skew = 12;
  const pts = `${x + skew},${topY} ${x + IOW},${topY} ${x + IOW - skew},${topY + IOH} ${x},${topY + IOH}`;
  const svg = [
    `<polygon points="${pts}" fill="#e3f2fd" stroke="#1565c0" stroke-width="1.5"/>`,
    svgText(cx, topY + IOH / 2 + 5, truncate(label, 24), 12, '#333')
  ];
  return { svg, width: IOW, height: IOH, entryX: cx, entryY: topY, exitX: cx, exitY: topY + IOH };
}

function diamond(cx, topY, label) {
  const hw = DW / 2, hh = DH / 2;
  const pts = `${cx},${topY} ${cx + hw},${topY + hh} ${cx},${topY + DH} ${cx - hw},${topY + hh}`;
  const lines = wrapText(label, 20);
  const svg = [
    `<polygon points="${pts}" fill="#fff9c4" stroke="#f57f17" stroke-width="1.5"/>`,
    ...lines.map((l, i) => svgText(cx, topY + hh + (i - (lines.length - 1) / 2) * 16 + 5, l, 12, '#333'))
  ];
  return { svg };
}

// ─── Arrow helpers ────────────────────────────────────────────────────────────

function arrow(x1, y1, x2, y2) {
  if (x1 === x2) {
    return `<line x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2)}" y2="${r(y2 - 6)}" stroke="#555" stroke-width="1.5" marker-end="url(#ah)"/>`;
  }
  const mx = (x1 + x2) / 2;
  return `<path d="M${r(x1)},${r(y1)} C${r(mx)},${r(y1)} ${r(mx)},${r(y2)} ${r(x2)},${r(y2 - 6)}" fill="none" stroke="#555" stroke-width="1.5" marker-end="url(#ah)"/>`;
}

function arrowLabel(x1, y1, x2, y2, label) {
  const tx = (x1 + x2) / 2 + (x2 > x1 ? 6 : -6);
  const ty = (y1 + y2) / 2 - 4;
  return `<text x="${r(tx)}" y="${r(ty)}" font-size="11" fill="#388e3c" font-weight="600">${xml(label)}</text>`;
}

function mergeArrow(fromX, fromY, toX, toY) {
  // L-shaped merge: go horizontal then vertical
  return `<path d="M${r(fromX)},${r(fromY)} L${r(toX)},${r(fromY)} L${r(toX)},${r(toY - 6)}" fill="none" stroke="#555" stroke-width="1.5" marker-end="url(#ah)"/>`;
}

function elbow(x1, y1, x2, y2, label) {
  const svg = `<path d="M${r(x1)},${r(y1)} L${r(x2)},${r(y1)} L${r(x2)},${r(y2 - 6)}" fill="none" stroke="#555" stroke-width="1.5" marker-end="url(#ah)"/>`;
  const labelSvg = label ? `<text x="${r(x1 + (x2 - x1) / 2)}" y="${r(y1 - 4)}" font-size="11" fill="#c62828" font-weight="600">${xml(label)}</text>` : '';
  return svg + labelSvg;
}

function loopBackArrow(exitX, exitY, backX, loopTopY, entryX) {
  return `<path d="M${r(exitX)},${r(exitY)} L${r(backX)},${r(exitY)} L${r(backX)},${r(loopTopY)} L${r(entryX + 6)},${r(loopTopY)}" fill="none" stroke="#555" stroke-width="1.5" marker-end="url(#ah)"/>`;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function emptyResult(cx, y) {
  return { svg: [], width: 0, height: 0, entryX: cx, entryY: y, exitX: cx, exitY: y };
}

function flattenSeq(node) {
  if (!node) return [];
  if (node.type === 'sequence') return node.items || [];
  return [node];
}

function svgText(cx, y, text, size, fill) {
  return `<text x="${r(cx)}" y="${r(y)}" text-anchor="middle" font-size="${size}" fill="${fill}">${xml(text)}</text>`;
}

function truncate(str, maxLen) {
  str = String(str || '');
  return str.length > maxLen ? str.slice(0, maxLen - 1) + '…' : str;
}

function wrapText(str, charsPerLine) {
  str = String(str || '');
  if (str.length <= charsPerLine) return [str];
  const words = str.split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > charsPerLine) {
      if (current) lines.push(current);
      current = word.slice(0, charsPerLine);
    } else {
      current = (current + ' ' + word).trim();
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3); // max 3 lines
}

function xml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function r(n) { return Math.round(n * 10) / 10; }
