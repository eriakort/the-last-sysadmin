// Web Worker that runs Python for AI Security Sysadmin. It reuses the Pyodide
// runtime that Automation Sysadmin vendors. A long or endless script only
// blocks this worker: the page terminates it and starts a new one.
import { loadPyodide } from '../automation-trainer/vendor/pyodide/pyodide.mjs';
import { createRunner } from './py-harness.mjs';

let runner = null;
const post = msg => self.postMessage(msg);

const started = (async () => {
  const t0 = performance.now();
  runner = await createRunner({
    loadPyodide,
    indexURL: new URL('../automation-trainer/vendor/pyodide/', import.meta.url).href,
    onOutput: (stream, text) => post({ type: 'output', stream, text }),
  });
  post({ type: 'ready', version: runner.version, ms: Math.round(performance.now() - t0) });
})().catch(e => post({ type: 'fatal', message: String((e && e.message) || e) }));

self.onmessage = async ev => {
  const { id, op, files, file, argv, test, payload } = ev.data;
  await started;
  if (!runner) return post({ id, type: 'error', message: 'Python did not start' });
  try {
    let result;
    if (op === 'run') result = runner.run(files, file, argv || []);
    else if (op === 'check') result = { checks: runner.check(files, test, payload) };
    else throw new Error('unknown operation ' + op);
    post({ id, type: 'result', result });
  } catch (e) {
    post({ id, type: 'error', message: String((e && e.message) || e) });
  }
};
