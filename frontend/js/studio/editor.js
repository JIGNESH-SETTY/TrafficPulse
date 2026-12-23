// Inline request editing
function parameters() {
  const raw = draft.url.split('?').slice(1).join('?').split('#')[0];
  return [...new URLSearchParams(raw)];
}
function updateCounts() {
  const params = parameters().length;
  $('param-count').textContent = params;
  $('param-count').hidden = !params;
  $('header-count').textContent = draft.headers.length;
  $('header-count').hidden = !draft.headers.length;
  $('body-indicator').hidden = !draft.body;
  $('auth-indicator').hidden = !draft.headers.some(
    ([k, v]) => k.toLowerCase() === 'authorization' && v
  );
}
function setPane(key) {
  pane = key;
  $('controls').hidden = false;
  $('collapse').classList.remove('collapsed');
  $('collapse').ariaLabel = $('collapse').title = 'Collapse editor';
  all('[data-pane]').forEach((el) => el.setAttribute('aria-pressed', el.dataset.pane === key));
  $('profile-pane').hidden = pane !== 'profile';
  $('inline-editor').hidden = pane === 'profile';
  paintEditor();
}
function pairRow(k = '', v = '') {
  return (
    '<div class="pair"><input aria-label="Key" placeholder="Key" spellcheck="false" value="' +
    escapeHTML(k) +
    '"><input aria-label="Value" placeholder="Value" spellcheck="false" value="' +
    escapeHTML(v) +
    '">' +
    button('delete-pair', icon('delete'), 'iconbtn', 'aria-label="Remove row"') +
    '</div>'
  );
}
function paintEditor() {
  const box = $('inline-editor');
  if (pane === 'profile') {
    box.innerHTML = '';
    return;
  }
  if (['params', 'headers'].includes(pane)) {
    const values = pane === 'params' ? parameters() : draft.headers;
    box.innerHTML =
      '<div id="pairs">' +
      (values.map((v) => pairRow(...v)).join('') || pairRow()) +
      '</div><div class="line-heading">' +
      button('add-pair', icon('plus') + 'Add row', 'btn small') +
      '<span class="sub">Use sample values only.</span></div>';
  } else if (pane === 'body') {
    box.innerHTML =
      '<div class="line-heading"><label for="raw">Raw JSON</label>' +
      button('format', 'Format JSON', 'link') +
      '</div><textarea rows="5" id="raw" class="code" spellcheck="false" placeholder="Enter a JSON body">' +
      escapeHTML(draft.body) +
      '</textarea>' +
      '<span class="sub">' +
      (draft.method === 'GET'
        ? 'GET ignores request bodies. Choose another method to use this body.'
        : 'JSON bodies are cleared on refresh.') +
      '</span>';
    $('raw').oninput = () => {
      draft.body = $('raw').value;
      updateCounts();
    };
  } else {
    const value = draft.headers.find(([k]) => k.toLowerCase() === 'authorization')?.[1] || '';
    const type = value.startsWith('Bearer ') ? 'Bearer token' : value ? 'Custom' : 'No auth';
    box.innerHTML =
      '<div class="auth"><div class="selectwrap"><select aria-label="Authorization type" id="auth-type"><option>No auth</option><option>Bearer token</option><option>Custom</option></select>' +
      icon('down') +
      '</div><input type="password" autocomplete="off" id="auth-value" aria-label="Authorization value" placeholder="Sample credential only" value="' +
      escapeHTML(value.replace(/^Bearer /, '')) +
      '"></div><p class="sub">The Authorization header is edited here. Its value is cleared on refresh.</p>';
    const choice = $('auth-type'),
      cred = $('auth-value');
    choice.value = type;
    cred.disabled = type === 'No auth';
    function apply() {
      cred.disabled = choice.value === 'No auth';
      draft.headers = draft.headers.filter(([k]) => k.toLowerCase() !== 'authorization');
      if (!cred.disabled && cred.value)
        draft.headers.push([
          'Authorization',
          (choice.value === 'Bearer token' ? 'Bearer ' : '') + cred.value,
        ]);
      updateCounts();
    }
    choice.onchange = () => {
      apply();
      if (!cred.disabled) cred.focus();
    };
    cred.oninput = apply;
  }
}
function syncRows() {
  const values = all('.pair')
    .map((row) => Array.from(row.querySelectorAll('input'), (el) => el.value))
    .filter(([k, v]) => k || v);
  if (pane === 'headers') draft.headers = values;
  if (pane === 'params') {
    const query = new URLSearchParams(values.filter(([k]) => k)).toString();
    $('url').value = draft.url.split('?')[0] + (query ? '?' + query : '');
    updateTarget();
  }
  updateCounts();
}
$('inline-editor').addEventListener('input', (e) => {
  if (e.target.closest('.pair')) syncRows();
});
function validate() {
  if (!updateTarget(true)) {
    if (!$('url-error').hidden) $('url').focus();
    else {
      setPane('profile');
      $('users').focus();
    }
    return false;
  }
  if (draft.headers.some(([key]) => !/^[!#$%&'*+.^_\x60|~0-9a-z-]+$/i.test(key))) {
    setPane('headers');
    notify('Enter a valid name for each header.');
    return false;
  }
  if (draft.body.trim() && draft.method !== 'GET') {
    try {
      JSON.parse(draft.body);
    } catch {
      setPane('body');
      $('raw').focus();
      notify('Enter valid JSON or clear the body.');
      return false;
    }
  }
  return true;
}
