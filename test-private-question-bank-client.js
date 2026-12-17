const assert = require('node:assert/strict');
const client = require('./private-question-bank-client.js');

(async () => {
  const calls = [];
  const billing = {
    async getAccessToken() { return 'verified-session-token'; },
    getPrivateQuestionBankEndpoint(bank) { return 'https://project.supabase.co/functions/v1/premium-question-banks?bank=' + bank; }
  };
  const question = { id: 'linux-1', q: 'What does pwd show?', options: ['Path', 'User', 'Time', 'Size'], answer: 0, because: 'It prints the working directory.' };
  const result = await client.load('linux', {
    billing,
    fetch: async (url, options) => {
      calls.push({ url, options });
      return { ok: true, status: 200, json: async () => ({ bank: 'linux', version: 1, questions: [question] }) };
    }
  });
  assert.deepEqual(result, { bank: 'linux', version: 1, questions: [question] });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /bank=linux$/);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer verified-session-token');
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.credentials, 'omit');

  await assert.rejects(() => client.load('unknown', { billing }), /unknown_question_bank/);
  await assert.rejects(() => client.load('linux', {
    billing: { ...billing, getAccessToken: async () => null },
    fetch: async () => { throw new Error('must not fetch without a session'); }
  }), /sign_in_required/);
  await assert.rejects(() => client.load('linux', {
    billing,
    fetch: async () => ({ ok: false, status: 403, json: async () => ({ error: 'premium_entitlement_required' }) })
  }), error => error.message === 'premium_entitlement_required' && error.status === 403);
  await assert.rejects(() => client.load('linux', {
    billing,
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ bank: 'ccna', version: 1, questions: [question] }) })
  }), /question_bank_response_invalid/);
  console.log('Private question-bank client tests passed.');
})().catch(error => { console.error(error); process.exit(1); });
