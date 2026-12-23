// Demo ownership workflow. Nothing here performs a DNS or HTTP lookup.
function renderDomains() {
  $('domains').innerHTML =
    `<div class="pagehead"><h1>Domains</h1>${button('add-domain', icon('plus') + 'Add domain', 'btn primary')}</div>
    <div class="notice">Verification is simulated. Unverified domains allow up to 20 virtual users. Verified domains allow up to 500.</div>
    <div class="panel list">${
      domains
        .map(
          (host, i) => `<div class="list-item"><div><h3>${escapeHTML(host)}</h3>
      <div class="sub">500 virtual users</div></div><div class="actions">${pill('Verified', 'good dot')}${button('use-domain', 'Use domain', 'btn small', 'data-index="' + i + '"')}
      ${button('remove-domain', icon('delete'), 'iconbtn', 'aria-label="Remove domain" data-index="' + i + '"')}</div></div>`
        )
        .join('') || '<p class="empty">No verified domains yet.</p>'
    }</div>`;
}
function domainEditor() {
  showDialog(
    'Add domain',
    '<label>Domain name<input id="domain" autofocus placeholder="api.example.com" autocomplete="off"></label><p class="sub">Enter the exact hostname that you plan to test.</p>',
    () => {
      const name = $('domain').value.trim();
      const { host, error } = Simulation.inspect('https://' + name);
      if (error || /[/:?#@]/.test(name))
        return problem('Enter a public domain without a path, scheme or port.');
      if (domains.includes(host)) return problem('This domain is already verified in the demo.');
      verify(host);
    },
    'Continue'
  );
}
function verify(host) {
  if (!host) return;
  if (host.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    showDialog(
      'Domain required',
      '<p>Use a domain name to simulate verification. Public IP addresses are limited to 20 virtual users.</p>'
    );
    return;
  }
  if (domains.includes(host)) {
    showDialog(
      'Verified domain',
      `<p><strong>${escapeHTML(host)}</strong> allows up to 500 simulated users.</p>${button('domains', 'Manage domains')}`
    );
    return;
  }
  const value =
    'trafficpulse-verification=' +
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
      x.toString(16).padStart(2, '0')
    ).join('');
  const field = (name, val) =>
    `<div><p class="sub">${name}</p><div class="copy combo"><code>${escapeHTML(val)}</code>${button('copy', icon('copy'), 'iconbtn', 'aria-label="Copy ' + name + '"')}</div></div>`;
  showDialog(
    'Verify ' + host,
    `<div class="notice">Demo only. No DNS or file checks are performed. You can try this flow without changing your domain.</div>
    <div class="choices"><button type="button" id="dns" aria-pressed="true">DNS TXT</button><button type="button" id="file" aria-pressed="false">Hosted file</button></div>
    <div id="where"></div>${field('Verification value', value)}`,
    () => {
      if (!domains.includes(host)) domains.push(host);
      persist();
      modal.close();
      updateTarget(false, true);
      if (screen === 'domains') renderDomains();
      notify('Demo verification complete. Up to 500 users available.');
    },
    'Simulate verification',
    true
  );
  function switchType(dns) {
    $('dns').setAttribute('aria-pressed', dns);
    $('file').setAttribute('aria-pressed', !dns);
    $('where').innerHTML = dns
      ? field('TXT record name', '_trafficpulse.' + host)
      : field('File location', 'https://' + host + '/.well-known/trafficpulse.txt');
  }
  $('dns').onclick = () => switchType(true);
  $('file').onclick = () => switchType(false);
  switchType(true);
}
async function copy(el) {
  const code = el.previousElementSibling;
  try {
    await navigator.clipboard.writeText(code.textContent);
    el.innerHTML = icon('check');
  } catch {
    const range = document.createRange();
    range.selectNodeContents(code);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    problem('Text selected. Copy it using your keyboard.');
  }
}
