import { parse } from './src/parser.js';
import { render } from './src/renderer.js';

let currentScale = 1;
const SCALE_STEP = 0.15;
const MIN_SCALE = 0.2;
const MAX_SCALE = 3;

const chart     = document.getElementById('chart');
const loading   = document.getElementById('loading');
const errorDiv  = document.getElementById('error');
const codeDisp  = document.getElementById('code-display');
const badge     = document.getElementById('lang-badge');
const canvas    = document.getElementById('canvas');
const zoomLabel = document.getElementById('zoom-label');

function setScale(s) {
  currentScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, s));
  canvas.style.transform = `scale(${currentScale})`;
  zoomLabel.textContent = Math.round(currentScale * 100) + '%';
}

function fitToWindow() {
  const wrap = document.getElementById('canvas-wrap');
  const svg = chart.querySelector('svg');
  if (!svg) return;
  const svgW = parseFloat(svg.getAttribute('width') || svg.viewBox.baseVal.width);
  const svgH = parseFloat(svg.getAttribute('height') || svg.viewBox.baseVal.height);
  const availW = wrap.clientWidth - 40;
  const availH = wrap.clientHeight - 40;
  const s = Math.min(availW / svgW, availH / svgH, 1);
  setScale(s);
}

document.getElementById('zoom-in').addEventListener('click', () => setScale(currentScale + SCALE_STEP));
document.getElementById('zoom-out').addEventListener('click', () => setScale(currentScale - SCALE_STEP));
document.getElementById('zoom-fit').addEventListener('click', fitToWindow);

document.getElementById('download-btn').addEventListener('click', () => {
  const svg = chart.querySelector('svg');
  if (!svg) return;
  const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'flowchart.svg';
  a.click();
  URL.revokeObjectURL(url);
});

const codePanel = document.getElementById('code-panel');
const toggleBtn = document.getElementById('toggle-code');
toggleBtn.addEventListener('click', () => {
  const hidden = codePanel.classList.toggle('hidden');
  toggleBtn.textContent = hidden ? 'Show' : 'Hide';
});

// Mouse wheel zoom
document.getElementById('canvas-wrap').addEventListener('wheel', (e) => {
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    setScale(currentScale - e.deltaY * 0.001);
  }
}, { passive: false });

// Load code and generate
chrome.storage.local.get(['pendingCode', 'forceLang'], ({ pendingCode, forceLang }) => {
  if (!pendingCode) {
    loading.textContent = 'No code found. Please use the extension popup or right-click a selection.';
    return;
  }

  chrome.storage.local.remove(['pendingCode', 'forceLang']);
  codeDisp.textContent = pendingCode;

  try {
    const { lang, ast } = parse(pendingCode, forceLang || null);
    badge.textContent = lang.charAt(0).toUpperCase() + lang.slice(1);

    const svgStr = render(ast, lang);
    loading.style.display = 'none';
    chart.innerHTML = svgStr;

    // Auto-fit after render
    requestAnimationFrame(() => fitToWindow());

  } catch (err) {
    loading.style.display = 'none';
    errorDiv.style.display = 'block';
    errorDiv.textContent = 'Error generating flowchart: ' + err.message;
    console.error(err);
  }
});
