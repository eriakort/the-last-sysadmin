/* The Last Sysadmin — scoped, expiring access-code UI.
 * Authorization is always enforced by the access-codes Edge Function and Postgres RPCs.
 */
(function (global) {
  'use strict';
  const SCOPES = [
    ['all', 'Full app — all workspaces'],
    ['linux_sysadmin', 'Linux Sysadmin'],
    ['network_sysadmin', 'Network Sysadmin'],
    ['sql_sysadmin', 'SQL Sysadmin'],
    ['automation', 'Automation'],
    ['ai_security', 'AI Security']
  ];
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[c]);
  let overlay, state = { admin: false, codes: [], scopes: [], busy: false };

  function endpoint() {
    const billing = global.LSABilling;
    const sample = billing && billing.getPrivateQuestionBankEndpoint('linux');
    return sample ? sample.replace(/premium-question-banks\?bank=linux$/, 'access-codes') : null;
  }
  async function request(method, body) {
    const url = endpoint();
    const token = global.LSABilling && await global.LSABilling.getAccessToken();
    if (!url || !token) throw new Error('Sign in to use access codes.');
    const response = await fetch(url, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      cache: 'no-store',
      credentials: 'omit',
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Access-code request failed.');
    return data;
  }
  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'lsaAccessCodesOverlay';
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="lsa-ac-backdrop" data-ac-close></div>
      <section class="lsa-ac-dialog" role="dialog" aria-modal="true" aria-labelledby="lsaAcTitle">
        <header><div><h2 id="lsaAcTitle">Special access</h2><p>Redeem an invitation or manage temporary access for learners and cohorts.</p></div>
          <button type="button" class="lsa-ac-close" data-ac-close aria-label="Close">×</button></header>
        <div id="lsaAcStatus" role="status" aria-live="polite"></div>
        <div id="lsaAcBody"></div>
      </section>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-ac-close]')) close();
      const redeem = ev.target.closest('#lsaAcRedeem');
      if (redeem) redeemCode();
      const create = ev.target.closest('#lsaAcCreate');
      if (create) createCode();
      const revoke = ev.target.closest('[data-ac-revoke]');
      if (revoke) revokeCode(revoke.dataset.acRevoke);
      const copy = ev.target.closest('[data-ac-copy]');
      if (copy) {
        const input = overlay.querySelector('#lsaAcNewCode');
        if (input) { input.select(); navigator.clipboard?.writeText(input.value).catch(() => {}); }
      }
    });
    overlay.addEventListener('change', (ev) => {
      if (ev.target.matches('[name="acScope"]') && ev.target.value === 'all' && ev.target.checked) {
        overlay.querySelectorAll('[name="acScope"]:not([value="all"])').forEach((el) => { el.checked = false; });
      } else if (ev.target.matches('[name="acScope"]') && ev.target.value !== 'all' && ev.target.checked) {
        const all = overlay.querySelector('[name="acScope"][value="all"]');
        if (all) all.checked = false;
      }
    });
    return overlay;
  }
  function close() { if (overlay) overlay.hidden = true; }
  function status(message, kind) {
    const el = overlay && overlay.querySelector('#lsaAcStatus');
    if (el) { el.className = kind || ''; el.textContent = message || ''; }
  }
  function render() {
    const body = overlay.querySelector('#lsaAcBody');
    const active = SCOPES.filter(([key]) => state.scopes.includes(key));
    body.innerHTML = `
      <section class="lsa-ac-card">
        <h3>Redeem an access code</h3>
        <p>Enter the code you received. Your access starts and expires according to the invitation.</p>
        <div class="lsa-ac-row"><input id="lsaAcRedeemInput" autocomplete="off" placeholder="LSA-XXXXX-XXXXX-XXXXX-XXXXX" aria-label="Access code">
          <button type="button" class="btn primary" id="lsaAcRedeem" ${state.busy ? 'disabled' : ''}>Redeem code</button></div>
      </section>
      <section class="lsa-ac-card">
        <h3>Your active special access</h3>
        ${active.length ? '<ul>' + active.map((s) => '<li>' + esc(s[1]) + '</li>').join('') + '</ul>' : '<p>No active access-code grants on this account.</p>'}
      </section>
      ${state.admin ? adminHtml() : ''}`;
  }
  function adminHtml() {
    return `
      <section class="lsa-ac-card">
        <h3>Generate an access code</h3>
        <label>Purpose / recipient group<input id="lsaAcLabel" maxlength="120" placeholder="e.g. January bootcamp cohort"></label>
        <fieldset><legend>Access scope</legend><div class="lsa-ac-scopes">
          ${SCOPES.map(([key,label]) => `<label><input type="checkbox" name="acScope" value="${key}" ${key === 'all' ? 'checked' : ''}> ${esc(label)}</label>`).join('')}
        </div></fieldset>
        <div class="lsa-ac-grid">
          <label>Starts at<input id="lsaAcStarts" type="datetime-local"></label>
          <label>Expires at<input id="lsaAcExpires" type="datetime-local"></label>
          <label>Maximum redemptions<input id="lsaAcMax" type="number" min="1" max="10000" value="1"></label>
          <label>Allowed email addresses (optional)<input id="lsaAcEmails" placeholder="one@example.com, two@example.com"></label>
        </div>
        <p class="lsa-ac-note">Use 1 redemption for an individual. Increase the limit for a cohort. Adding email addresses restricts redemption to those accounts.</p>
        <button type="button" class="btn primary" id="lsaAcCreate" ${state.busy ? 'disabled' : ''}>Generate code</button>
        <div id="lsaAcGenerated"></div>
      </section>
      <section class="lsa-ac-card"><h3>Issued codes</h3>
        ${state.codes.length ? state.codes.map((c) => `
          <article class="lsa-ac-code">
            <div><b>${esc(c.label)}</b><small>${esc(c.scopes.map((s) => SCOPES.find(([k]) => k === s)?.[1] || s).join(', '))}</small>
              <small>${c.redemption_count}/${c.max_redemptions} redeemed · expires ${esc(new Date(c.expires_at).toLocaleString())} ${c.revoked_at ? '· REVOKED' : ''}</small>
            </div>
            ${c.revoked_at ? '' : `<button class="btn" type="button" data-ac-revoke="${esc(c.id)}">Revoke</button>`}
          </article>`).join('') : '<p>No access codes created yet.</p>'}
      </section>`;
  }
  function setGenerated(code) {
    const target = overlay.querySelector('#lsaAcGenerated');
    if (target) target.innerHTML = `<div class="lsa-ac-generated"><b>Copy this code now — it will not be shown again.</b><input id="lsaAcNewCode" readonly value="${esc(code)}"><button type="button" class="btn" data-ac-copy>Copy code</button></div>`;
  }
  async function load() {
    state.busy = true;
    try {
      const [adminData, scopeData] = await Promise.all([
        request('GET'),
        (async () => {
          const token = global.LSABilling && await global.LSABilling.getAccessToken();
          const sample = global.LSABilling && global.LSABilling.getPrivateQuestionBankEndpoint('linux');
          if (!token || !sample) return { data: [] };
          const url = sample.replace(/premium-question-banks\?bank=linux$/, 'rest/v1/rpc/get_my_access_scopes');
          const cfg = url.replace('/functions/v1/rest/v1/rpc/get_my_access_scopes', '');
          const response = await fetch(cfg + '/rest/v1/rpc/get_my_access_scopes', {
            method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: '{}', cache: 'no-store', credentials: 'omit'
          });
          return { data: response.ok ? await response.json() : [] };
        })()
      ]);
      state.admin = Boolean(adminData.isAdmin);
      state.codes = Array.isArray(adminData.codes) ? adminData.codes : [];
      state.scopes = Array.isArray(scopeData.data) ? scopeData.data : [];
    } catch (e) {
      status(e.message, 'error');
      state.admin = false;
      state.codes = [];
      state.scopes = [];
    } finally {
      state.busy = false;
      render();
    }
  }
  async function open() {
    ensureOverlay();
    overlay.hidden = false;
    status('Loading access details…');
    render();
    await load();
    overlay.querySelector('#lsaAcRedeemInput')?.focus();
  }
  async function redeemCode() {
    const code = String(overlay.querySelector('#lsaAcRedeemInput')?.value || '').trim();
    if (!code) return status('Enter the access code first.', 'error');
    state.busy = true; render(); status('Redeeming code…');
    try {
      const result = await request('POST', { action: 'redeem', code });
      status(result.result?.already_redeemed ? 'This account has already redeemed that code.' : 'Access granted. Your entitlements have been refreshed.', 'success');
      await global.LSABilling?.refreshEntitlements?.();
      await load();
    } catch (e) { status(e.message, 'error'); }
    finally { state.busy = false; render(); }
  }
  async function createCode() {
    const label = String(overlay.querySelector('#lsaAcLabel')?.value || '').trim();
    const scopes = [...overlay.querySelectorAll('[name="acScope"]:checked')].map((el) => el.value);
    const maxRedemptions = Number(overlay.querySelector('#lsaAcMax')?.value || 1);
    const localDate = (id) => {
      const value = overlay.querySelector(id)?.value;
      return value ? new Date(value).toISOString() : null;
    };
    const expiresAt = localDate('#lsaAcExpires');
    const startsAt = localDate('#lsaAcStarts');
    const allowedEmails = String(overlay.querySelector('#lsaAcEmails')?.value || '').split(',').map((v) => v.trim()).filter(Boolean);
    if (!label || !scopes.length || !expiresAt) return status('Add a purpose, choose a scope and set an expiry date.', 'error');
    state.busy = true; render(); status('Generating secure code…');
    try {
      const result = await request('POST', { action: 'create', label, scopes, startsAt, expiresAt, maxRedemptions, allowedEmails });
      setGenerated(result.code);
      await load();
      status('Code generated. Copy and share it now; plaintext is never stored.', 'success');
    } catch (e) { status(e.message, 'error'); }
    finally { state.busy = false; render(); }
  }
  async function revokeCode(id) {
    if (!global.confirm('Revoke this access code? Existing grants from this code will stop working immediately.')) return;
    state.busy = true; render(); status('Revoking code…');
    try { await request('POST', { action: 'revoke', id }); await load(); status('Access code revoked.', 'success'); }
    catch (e) { status(e.message, 'error'); }
    finally { state.busy = false; render(); }
  }
  function mount() {
    const billing = document.getElementById('btnBilling') || document.querySelector('#top .hud');
    if (!billing || document.getElementById('btnAccessCodes')) return;
    const button = document.createElement('button');
    button.id = 'btnAccessCodes'; button.type = 'button'; button.className = 'btn';
    button.textContent = '🎟 Access'; button.title = 'Redeem or manage special access';
    button.addEventListener('click', open);
    if (billing.id === 'btnBilling') billing.insertAdjacentElement('afterend', button);
    else billing.appendChild(button);
  }
  function addStyles() {
    if (document.getElementById('lsaAccessCodesStyles')) return;
    const style = document.createElement('style'); style.id = 'lsaAccessCodesStyles';
    style.textContent = `
      #lsaAccessCodesOverlay{position:fixed;inset:0;z-index:10020;display:grid;place-items:center;padding:18px;font:inherit;color:var(--text,#e8edf5)}
      #lsaAccessCodesOverlay[hidden]{display:none}.lsa-ac-backdrop{position:absolute;inset:0;background:#050914cc;backdrop-filter:blur(4px)}
      .lsa-ac-dialog{position:relative;width:min(760px,100%);max-height:min(90vh,900px);overflow:auto;background:var(--panel,#111c2c);border:1px solid var(--line,#34445b);border-radius:16px;padding:22px;box-shadow:0 24px 80px #0008}
      .lsa-ac-dialog header{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.lsa-ac-dialog h2{margin:0 0 5px}.lsa-ac-dialog header p,.lsa-ac-card p{margin:0 0 12px;color:var(--muted,#a8b5c8)}
      .lsa-ac-close{font-size:26px;background:none;border:0;color:inherit;cursor:pointer}.lsa-ac-card{border:1px solid var(--line,#34445b);border-radius:12px;padding:16px;margin:14px 0}
      .lsa-ac-card h3{margin:0 0 10px}.lsa-ac-row{display:flex;gap:8px}.lsa-ac-dialog input:not([type=checkbox]){width:100%;min-width:0;padding:10px;border:1px solid var(--line,#45556d);border-radius:8px;background:var(--bg,#0b1220);color:inherit}
      .lsa-ac-dialog label{display:grid;gap:6px;margin:8px 0}.lsa-ac-dialog fieldset{border:1px solid var(--line,#34445b);border-radius:8px;margin:12px 0}.lsa-ac-scopes{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:7px}.lsa-ac-scopes label{display:flex;align-items:center}
      .lsa-ac-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px}.lsa-ac-note,.lsa-ac-code small{display:block;color:var(--muted,#a8b5c8);font-size:12px}
      .lsa-ac-code{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--line,#34445b)}
      .lsa-ac-generated{margin-top:12px;padding:12px;border:1px solid var(--accent,#6ea8fe);border-radius:8px}.lsa-ac-generated input{margin:8px 0}
      #lsaAcStatus{padding:7px 0;min-height:26px}#lsaAcStatus.error{color:#ff8585}#lsaAcStatus.success{color:#75d6a0}
      @media(max-width:520px){.lsa-ac-dialog{padding:15px}.lsa-ac-row{flex-direction:column}.lsa-ac-code{align-items:flex-start}}
    `;
    document.head.appendChild(style);
  }
  if (typeof document !== 'undefined') {
    addStyles();
    mount();
    document.addEventListener('DOMContentLoaded', mount);
    new MutationObserver(mount).observe(document.documentElement, { childList: true, subtree: true });
  }
})(typeof window !== 'undefined' ? window : globalThis);
