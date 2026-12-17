/* Entitlement-aware client for private exam banks.
 * Does not persist bank payloads; every request uses the current authenticated session.
 */
(function (global) {
  'use strict';

  const BANKS = new Set([
    'linux', 'network', 'ccna', 'ccna-security',
    'ccnp-enterprise', 'ccnp-security', 'sql', 'automation', 'ai-security'
  ]);

  async function load(bank, options) {
    const opts = options || {};
    const billing = opts.billing || global.LSABilling;
    const fetchImpl = opts.fetch || global.fetch;
    if (!BANKS.has(String(bank || ''))) throw new Error('unknown_question_bank');
    if (!billing || typeof billing.getAccessToken !== 'function' ||
        typeof billing.getPrivateQuestionBankEndpoint !== 'function') {
      throw new Error('account_client_unavailable');
    }
    if (typeof fetchImpl !== 'function') throw new Error('fetch_unavailable');

    const token = await billing.getAccessToken();
    if (!token) throw new Error('sign_in_required');
    const endpoint = billing.getPrivateQuestionBankEndpoint(bank);
    if (!endpoint) throw new Error('question_bank_endpoint_unavailable');

    const response = await fetchImpl(endpoint, {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      cache: 'no-store',
      credentials: 'omit'
    });
    let body;
    try { body = await response.json(); } catch (_) { throw new Error('question_bank_response_invalid'); }
    if (!response.ok) {
      const code = body && typeof body.error === 'string' ? body.error : 'question_bank_request_failed';
      const error = new Error(code);
      error.status = response.status;
      throw error;
    }
    if (!body || body.bank !== bank || !Number.isInteger(body.version) ||
        !Array.isArray(body.questions) || body.questions.length === 0) {
      throw new Error('question_bank_response_invalid');
    }
    return { bank: body.bank, version: body.version, questions: body.questions };
  }

  const api = { BANKS: Array.from(BANKS), load };
  global.PrivateQuestionBanks = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
