// The AI assistant Edge Function (Deno) cannot run in CI, so its key string handling is
// checked here from the source: the bearer-token regex, the base-URL trim and the line
// breaks in the prompt must be real escapes, not doubled backslashes.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const src = fs.readFileSync(require('node:path').join(__dirname, 'supabase/functions/ai-assist/index.ts'), 'utf8');

assert.ok(!/\\\\/.test(src), 'ai-assist/index.ts contains a doubled backslash (an over-escaped regex or string)');
const bearer = src.match(/auth\.replace\((\/[^\n]*?\/i), ""\)/);
assert.ok(bearer, 'bearer-token replace not found');
const re = new Function(`return ${bearer[1]};`)();
assert.equal('Bearer abc.def'.replace(re, ''), 'abc.def', 'the bearer prefix is stripped');
assert.equal('bearer  xyz'.replace(re, ''), 'xyz');
const trim = src.match(/AI_API_BASE"\) \|\| "[^"]+"\)\.replace\((\/[^\n]*?\/), ""\)/);
assert.ok(trim, 'base-URL trim not found');
assert.equal('https://api.example/v1/'.replace(new Function(`return ${trim[1]};`)(), ''), 'https://api.example/v1');
console.log('  ✓ ai-assist: bearer token, base URL and prompt line breaks are escaped correctly');
console.log('AI assist source tests passed.');
