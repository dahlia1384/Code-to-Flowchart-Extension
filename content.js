let btn = null;
let hideTimer = null;

function removeBtn() {
  if (btn) { btn.remove(); btn = null; }
}

document.addEventListener('mouseup', (e) => {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (text.length < 10) { removeBtn(); return; }

    removeBtn();
    btn = document.createElement('button');
    btn.id = 'ctf-btn';
    btn.innerHTML = '&#9644; Flowchart';
    btn.title = 'Generate flowchart from selected code';

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    const scrollX = window.scrollX || window.pageXOffset;
    const scrollY = window.scrollY || window.pageYOffset;

    btn.style.top = (rect.bottom + scrollY + 8) + 'px';
    btn.style.left = (rect.left + scrollX) + 'px';

    btn.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      chrome.runtime.sendMessage({ type: 'open-flowchart', code: text });
      removeBtn();
    });

    document.body.appendChild(btn);
  }, 100);
});

document.addEventListener('mousedown', (e) => {
  if (btn && !btn.contains(e.target)) {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(removeBtn, 150);
  }
});
