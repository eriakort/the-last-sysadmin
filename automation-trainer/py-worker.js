// Web Worker that runs Python (Pyodide) for Automation Sysadmin. Long or
// endless scripts only block this worker: the page can terminate it and
// start a new one, because the page keeps the files and the lab state.
import { loadPyodide } from './vendor/pyodide/pyodide.mjs';
import { createLab } from './lab-core.mjs';

const base = new URL('./', import.meta.url);
let lab = null;
const post = (msg) => self.postMessage(msg);

async function boot() {
  const t0 = performance.now();
  lab = await createLab({
    loadPyodide,
    indexURL: new URL('vendor/pyodide/', base).href,
    readBytes: async p => { const r = await fetch(new URL(p, base)); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return new Uint8Array(await r.arrayBuffer()); },
    readText: async p => { const r = await fetch(new URL(p, base)); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.text(); },
    onOutput: (stream, text) => post({ type: 'output', stream, text }),
  });
  post({ type: 'ready', version: lab.version, libraries: lab.libraries, keys: lab.keys, ms: Math.round(performance.now() - t0) });
}

const started = boot().catch(e => post({ type: 'fatal', message: String(e && e.message || e) }));

self.onmessage = async ev => {
  const { id, op, ctx, args } = ev.data;
  await started;
  if (!lab) return post({ id, type: 'error', message: 'Python did not start' });
  try {
    let result;
    if (op === 'runFile') result = lab.runFile(ctx, args.file, args.argv);
    else if (op === 'runModule') result = lab.runModule(ctx, args.module, args.argv);
    else if (op === 'runCode') result = lab.runCode(ctx, args.code, args.argv);
    else if (op === 'http') result = lab.http(ctx, args.request);
    else if (op === 'check') result = { checks: lab.check(ctx, args.checkId) };
    else if (op === 'fresh') result = { state: lab.freshState(args.scenario) };
    else throw new Error('unknown operation ' + op);
    post({ id, type: 'result', result });
  } catch (e) {
    post({ id, type: 'error', message: String(e && e.message || e) });
  }
};
