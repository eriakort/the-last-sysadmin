/* The Last Sysadmin — scoped access-code UI.
 * Authorization is always enforced by the access-codes Edge Function and
 * PostgreSQL; this file only renders the management and redemption workflow. */
(function () {
  'use strict';
  const SCOPES = [
    ['full_app', 'Full app'],
    ['linux_sysadmin', 'Linux Sysadmin'],
    ['network_sysadmin', 'Network Sysadmin'],
    ['sql_sysadmin', 'SQL Sysadmin'],
    ['automation', 'Automation'],
    ['ai_security', 'AI Security']
  ];
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  let overlay, status = { admin: false, scopes: [] }, codes = [], busy = false, oneTimeCode = '';
  const scopeLabel = (s) => SCOPES.find((x) => x[0] === s)?.[1] || s;
  const dateLabel = (s) => s ? new Date(s).toLocaleString() : '—';
  const api = () => window.LSABilling;

  function ensureStyles() {
    if (document.getElementById('lsaAccessCodeStyles')) return;
    const style = document.createElement('style');
    style.id = 'lsaAccessCodeStyles';
    style.textContent = `
      #lsaAccessCodeModal[hidden]{display:none}#lsaAccessCodeModal{position:fixed;inset:0;z-index:100000;background:#05080dcc;display:grid;place-items:center;padding:18px}
      #lsaAccessCodeDialog{width:min(820px,100%);max-height:min(90vh,900px);overflow:auto;background:#151c27;color:#e3e8f0;border:1px solid #39465b;border-radius:14px;padding:22px;box-shadow:0 20px 70px #000b;font:14px/1.5 system-ui,sans-serif}
      #lsaAccessCodeDialog h2,#lsaAccessCodeDialog h3{margin:0 0 8px}#lsaAccessCodeDialog p{color:#aab6c9}
      #lsaAccessCodeDialog input,#lsaAccessCodeDialog select{box-sizing:border-box;max-width:100%;width:100%;padding:10px;border:1px solid #46536a;border-radius:7px;background:#0d131d;color:#eef3fb}
      #lsaAccessCodeDialog button{border:1px solid #52627a;border-radius:7px;padding:9px 13px;background:#202b3b;color:#f2f5fa;cursor:pointer}
      #lsaAccessCodeDialog button.primary{background:#e8a93f;color:#211706;border-color:#e8a93f;font-weight:700}
      #lsaAccessCodeDialog button:disabled{opacity:.55;cursor:wait}
      #lsaAccessCodeDialog .ac-head,#lsaAccessCodeDialog .ac-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
      #lsaAccessCodeDialog .ac-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      #lsaAccessCodeDialog .ac-field{display:grid;gap:5px;margin:10px 0}
      #lsaAccessCodeDialog .ac-scopes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:8px 0}
      #lsaAccessCodeDialog .ac-scope{display:flex;align-items:center;gap:8px;background:#0d131d;padding:8px;border-radius:7px}
      #lsaAccessCodeDialog .ac-scope input{width:auto}
      #lsaAccessCodeDialog .ac-card{border:1px solid #39465b;border-radius:10px;padding:14px;margin:14px 0}
      #lsaAccessCodeDialog .ac-list{display:grid;gap:8px}#lsaAccessCodeDialog .ac-code{font:600 19px/1.5 ui-monospace,monospace;letter-spacing:.08em;overflow-wrap:anywhere;background:#0b111a;padding:12px;border-radius:8px}
      #lsaAccessCodeDialog .ac-muted{font-size:12px;color:#aab6c9}#lsaAccessCodeDialog .ac-badge{display:inline-block;padding:2px 7px;border-radius:20px;background:#263a32;color:#9ce0b5;font-size:12px}
      #lsaAccessCodeDialog .ac-error{color:#ff9b8e}#lsaAccessCodeDialog .ac-success{color:#9ce0b5}
      @media(max-width:600px){#lsaAccessCodeDialog .ac-grid,#lsaAccessCodeDialog .ac-scopes{grid-template-columns:1fr}}
    `;
    document.head.appendChild(style);
  }

  function ensureOverlay() {
    if (overlay) return overlay;
    ensureStyles();
    overlay = document.createElement('div');
    overlay.id = 'lsaAccessCodeModal';
    overlay.hidden = true;
    overlay.innerHTML = '<section id="lsaAccessCodeDialog" role="dialog" aria-modal="true" aria-labelledby="lsaAccessCodeTitle"><div id="lsaAccessCodeContent"></div></section>';
    overlay.addEventListener('click', (event) => { if (event.target === overlay) close(); });
    overlay.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
    document.body.appendChild(overlay);
    return overlay;
  }
  function close() { if (overlay) overlay.hidden = true; }
  function flash(message, kind) {
    return message ? '<p class="' + (kind === 'error' ? 'ac-error' : 'ac-success') + '" role="status">' + esc(message) + '</p>' : '';
  }
  function activeScopesHtml() {
    if (status.admin) return '<p>This account issues access codes, so a redeemed code does not limit it.</p>';
    if (!status.scopes.length) return '<p>No temporary access grants are currently active on this account. A signed-in account with no grant has the full app.</p>';
    return '<ul>' + status.scopes.map((s) => '<li>' + esc(scopeLabel(s)) + '</li>').join('') + '</ul>'
      + '<p><button type="button" id="lsaReleaseMine">Remove my access codes</button></p><p class="ac-muted">Removing them returns this account to the full app.</p>';
  }
  function render(message, kind) {
    const root = ensureOverlay().querySelector('#lsaAccessCodeContent');
    const signedIn = api() && api().getEntitlements().authenticated;
    root.innerHTML = `
      <div class="ac-head"><div><h2 id="lsaAccessCodeTitle">Special access</h2><p>Redeem a code or manage time-limited access for individuals and groups.</p></div><button type="button" id="lsaAccessClose" aria-label="Close">✕</button></div>
      ${flash(message, kind)}
      ${!signedIn ? '<div class="ac-card"><b>Sign in required</b><p>Sign in to your Last Sysadmin account before redeeming an access code.</p><button type="button" id="lsaGoSignIn">Open account sign-in</button></div>' : `
        <div class="ac-card"><h3>My active special access</h3>${activeScopesHtml()}</div>
        <div class="ac-card"><h3>Redeem an access code</h3><div class="ac-row"><input id="lsaRedeemCode" aria-label="Access code" placeholder="LSA-XXXX-XXXX-XXXX" autocomplete="off" style="flex:1;min-width:220px;text-transform:uppercase"><button type="button" class="primary" id="lsaRedeemBtn" ${busy ? 'disabled' : ''}>Redeem code</button></div><p class="ac-muted">Your access is attached to your signed-in account and expires automatically.</p></div>
        ${status.admin ? adminHtml() : ''}
      `}
    `;
    root.querySelector('#lsaAccessClose')?.addEventListener('click', close);
    root.querySelector('#lsaGoSignIn')?.addEventListener('click', () => { close(); api()?.openAccountModal(); });
    root.querySelector('#lsaRedeemBtn')?.addEventListener('click', redeem);
    root.querySelector('#lsaReleaseMine')?.addEventListener('click', releaseMine);
    root.querySelector('#lsaCreateBtn')?.addEventListener('click', createCode);
    root.querySelectorAll('[data-revoke-code]').forEach((btn) => btn.addEventListener('click', () => revokeCode(btn.dataset.revokeCode)));
    root.querySelector('#lsaCopyCode')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(oneTimeCode); root.querySelector('#lsaCopyCode').textContent = 'Copied'; } catch (_) {}
    });
  }
  function adminHtml() {
    const rows = codes.map((c) => {
      const revoked = Boolean(c.revoked_at);
      const expired = new Date(c.expires_at).getTime() <= Date.now();
      const exhausted = c.redemption_count >= c.max_redemptions;
      const state = revoked ? 'Revoked' : expired ? 'Expired' : exhausted ? 'Fully redeemed' : 'Active';
      return `<div class="ac-card"><div class="ac-row"><b>${esc(c.label)}</b><span class="ac-badge">${esc(state)}</span></div>
        <div>${(c.scopes || []).map((s) => esc(scopeLabel(s))).join(' · ')}</div>
        <div class="ac-muted">Uses: ${Number(c.redemption_count)}/${Number(c.max_redemptions)} · Expires: ${esc(dateLabel(c.expires_at))}</div>
        ${c.allowed_emails?.length ? '<div class="ac-muted">Restricted to: ' + esc(c.allowed_emails.join(', ')) + '</div>' : ''}
        ${!revoked && !expired ? '<button type="button" data-revoke-code="' + esc(c.id) + '">Revoke code and its grants</button>' : ''}
      </div>`;
    }).join('');
    return `
      <div class="ac-card"><h3>Generate an access code</h3>
        <div class="ac-field"><label for="lsaCodeLabel">Person or group label</label><input id="lsaCodeLabel" maxlength="100" placeholder="e.g. March bootcamp cohort"></div>
        <b>Access scope</b><div class="ac-scopes">${SCOPES.map(([id,label]) => `<label class="ac-scope"><input type="checkbox" name="lsaCodeScope" value="${id}" > ${esc(label)}</label>`).join('')}</div>
        <div class="ac-grid">
          <div class="ac-field"><label for="lsaCodeMax">Maximum redemptions</label><input id="lsaCodeMax" type="number" min="1" max="10000" value="1"></div>
          <div class="ac-field"><label for="lsaCodeExpires">Access ends (required)</label><input id="lsaCodeExpires" type="datetime-local" required></div>
        </div>
        <div class="ac-field"><label for="lsaCodeEmails">Restrict to email addresses (optional)</label><input id="lsaCodeEmails" placeholder="person@example.com, person2@example.com"><span class="ac-muted">Leave blank for a shareable cohort code. Set maximum redemptions to control group size.</span></div>
        <button type="button" class="primary" id="lsaCreateBtn" ${busy ? 'disabled' : ''}>Generate code</button>
        ${oneTimeCode ? '<div class="ac-card"><b>Copy this code now — it is only shown once.</b><div class="ac-code">' + esc(oneTimeCode) + '</div><button type="button" id="lsaCopyCode">Copy code</button></div>' : ''}
      </div>
      <div class="ac-card"><div class="ac-row"><h3>Issued codes</h3><button type="button" id="lsaReloadCodes">Refresh</button></div><div class="ac-list">${rows || '<p>No codes have been generated yet.</p>'}</div></div>
    `;
  }
  async function loadStatus() {
    const result = await api().accessCodeRequest({ action: 'status' });
    status = { admin: Boolean(result.admin), scopes: Array.isArray(result.scopes) ? result.scopes : [] };
    if (status.admin) {
      const data = await api().accessCodeRequest({ action: 'list' });
      codes = Array.isArray(data.codes) ? data.codes : [];
    }
  }
  async function open() {
    ensureOverlay().hidden = false;
    oneTimeCode = '';
    status = { admin: false, scopes: [] };
    render();
    try { await loadStatus(); render(); }
    catch (error) { render(error.message || 'Could not load access information.', 'error'); }
    overlay.querySelector('#lsaAccessClose')?.focus();
  }
  async function releaseMine() {
    if (busy || !window.confirm('Remove every access code on this account and return to the full app?')) return;
    busy = true; render();
    try {
      await api().accessCodeRequest({ action: 'release' });
      await loadStatus();
      render('Access codes removed. This account has the full app.', 'success');
    } catch (error) { render(error.message || 'Could not remove the access codes.', 'error'); }
    finally { busy = false; }
  }
  async function redeem() {
    if (busy) return;
    const input = overlay.querySelector('#lsaRedeemCode');
    const code = String(input?.value || '').trim();
    if (!code) return render('Enter an access code.', 'error');
    busy = true; render(''); 
    try {
      const result = await api().accessCodeRequest({ action: 'redeem', code });
      await api().refreshEntitlements();
      await loadStatus();
      const until = dateLabel(result.grant?.expires_at);
      const note = status.admin
        ? 'Code accepted. This operator account keeps the full app.'
        : (result.grant?.already_redeemed ? 'This account already has this active grant.' : 'This account is limited to the code until ' + until + '.');
      render(note, 'success');
    } catch (error) { render(error.message || 'Code could not be redeemed.', 'error'); }
    finally { busy = false; }
  }
  async function createCode() {
    if (busy) return;
    const root = overlay.querySelector('#lsaAccessCodeContent');
    const scopes = [...root.querySelectorAll('input[name="lsaCodeScope"]:checked')].map((el) => el.value);
    const expiresRaw = root.querySelector('#lsaCodeExpires')?.value;
    const expiresDate = expiresRaw ? new Date(expiresRaw) : null;
    if (!expiresDate || !Number.isFinite(expiresDate.getTime())) return render('Set an access end date.', 'error');
    const expires = expiresDate.toISOString();
    const emailsRaw = String(root.querySelector('#lsaCodeEmails')?.value || '');
    const allowed_emails = emailsRaw.split(',').map((v) => v.trim()).filter(Boolean);
    const payload = {
      action: 'create',
      label: root.querySelector('#lsaCodeLabel')?.value || '',
      scopes,
      max_redemptions: Number(root.querySelector('#lsaCodeMax')?.value || 1),
      expires_at: expires,
      allowed_emails
    };
    busy = true; render();
    try {
      const result = await api().accessCodeRequest(payload);
      oneTimeCode = result.code;
      await loadStatus();
      render('Code generated. Copy and share it securely.', 'success');
    } catch (error) { render(error.message || 'Could not generate access code.', 'error'); }
    finally { busy = false; }
  }
  async function revokeCode(id) {
    if (busy || !window.confirm('Revoke this code and all access grants issued through it?')) return;
    busy = true; render();
    try { await api().accessCodeRequest({ action: 'revoke', id }); await loadStatus(); render('Access code and its grants revoked.', 'success'); }
    catch (error) { render(error.message || 'Could not revoke access code.', 'error'); }
    finally { busy = false; }
  }
  function mountButton() {
    if (!document.body || document.getElementById('btnAccessCodes')) return;
    const billing = document.getElementById('btnBilling');
    if (!billing) return;
    const button = document.createElement('button');
    button.id = 'btnAccessCodes'; button.type = 'button'; button.className = billing.className || 'btn';
    button.textContent = 'Access codes'; button.title = 'Redeem or manage special access';
    button.addEventListener('click', open);
    billing.insertAdjacentElement('afterend', button);
  }
  function init() {
    mountButton();
    const observer = new MutationObserver(mountButton);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', (event) => {
      if (event.target?.id === 'lsaAccessClose') close();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
