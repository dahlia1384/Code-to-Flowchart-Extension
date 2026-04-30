const btn     = document.getElementById('generate-btn');
const warning = document.getElementById('empty-warning');

btn.addEventListener('click', () => {
  const code = document.getElementById('code-input').value.trim();
  const lang = document.getElementById('lang-select').value;

  if (!code) {
    warning.textContent = 'Please paste some code first.';
    document.getElementById('code-input').focus();
    return;
  }

  warning.textContent = '';
  btn.disabled = true;
  btn.textContent = 'Opening…';

  chrome.storage.local.set({ pendingCode: code, forceLang: lang === 'auto' ? null : lang }, () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html') });
    window.close();
  });
});

document.getElementById('code-input').addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    const ta = e.target;
    const start = ta.selectionStart;
    ta.value = ta.value.slice(0, start) + '    ' + ta.value.slice(ta.selectionEnd);
    ta.selectionStart = ta.selectionEnd = start + 4;
  }
});
