// The Python side of Automation Sysadmin, shared by the browser worker
// (py-worker.js) and the Node tests. It boots Pyodide, installs the vendored
// pure-Python libraries and the halcyon_lab package, and runs scripts,
// unittest, single HTTP requests (for curl) and mission checks.
//
// The UI keeps the learner's files; each call writes them into the Python
// file system first and reads them back afterwards, so the worker holds no
// state of its own and can be restarted at any time.

export const LAB = '/home/netops/lab';

// Python libraries installed from ./pylib (see pylib/README.md for sources and licences).
export const PYLIB = [
  { file: 'certifi-2026.4.22-py3-none-any.whl', format: 'wheel', name: 'certifi', version: '2026.4.22' },
  { file: 'charset_normalizer-3.4.7-py3-none-any.whl', format: 'wheel', name: 'charset-normalizer', version: '3.4.7' },
  { file: 'idna-3.11-py3-none-any.whl', format: 'wheel', name: 'idna', version: '3.11' },
  { file: 'urllib3-2.6.3-py3-none-any.whl', format: 'wheel', name: 'urllib3', version: '2.6.3' },
  { file: 'requests-2.33.1-py3-none-any.whl', format: 'wheel', name: 'requests', version: '2.33.1' },
  { file: 'pyyaml-6.0.3-pure.zip', format: 'zip', name: 'PyYAML', version: '6.0.3' },
  { file: 'markupsafe-3.0.3-pure.zip', format: 'zip', name: 'MarkupSafe', version: '3.0.3' },
  { file: 'jinja2-3.1.6-py3-none-any.whl', format: 'wheel', name: 'Jinja2', version: '3.1.6' },
];

export const LAB_PACKAGE = ['__init__.py', 'http.py', 'world.py', 'meraki.py', 'catalyst.py', 'restconf.py', 'webex.py', 'internal.py', 'checks.py', 'mission_checks.py'];

export async function createLab({ loadPyodide, indexURL, readBytes, readText, onOutput }) {
  let sink = onOutput || (() => {});
  const decoders = { out: new TextDecoder(), err: new TextDecoder() };
  const py = await loadPyodide({
    indexURL,
    stdout: () => {}, stderr: () => {},
  });
  const writer = stream => ({ write: buf => { sink(stream, decoders[stream].decode(buf, { stream: true })); return buf.length; }, isatty: false });
  py.setStdout(writer('out'));
  py.setStderr(writer('err'));
  py.setStdin({ error: true });

  const site = py.runPython('import sysconfig; sysconfig.get_paths()["purelib"]');
  for (const lib of PYLIB) {
    py.unpackArchive(await readBytes('pylib/' + lib.file), lib.format, { extractDir: site });
  }
  py.FS.mkdirTree(site + '/halcyon_lab');
  for (const f of LAB_PACKAGE) py.FS.writeFile(site + '/halcyon_lab/' + f, await readText('py/halcyon_lab/' + f));
  py.runPython('import halcyon_lab, halcyon_lab.checks; halcyon_lab.install()');
  const version = py.runPython('import sys; sys.version.split()[0]');

  const mod = py.pyimport('halcyon_lab');
  const checks = py.pyimport('halcyon_lab.checks');

  function clearLab() {
    const walk = dir => {
      for (const name of py.FS.readdir(dir)) {
        if (name === '.' || name === '..') continue;
        const p = dir + '/' + name;
        if (py.FS.isDir(py.FS.stat(p).mode)) { walk(p); py.FS.rmdir(p); } else py.FS.unlink(p);
      }
    };
    py.FS.mkdirTree(LAB);
    walk(LAB);
  }
  function writeFiles(files) {
    clearLab();
    for (const [rel, text] of Object.entries(files || {})) {
      const full = LAB + '/' + rel;
      py.FS.mkdirTree(full.slice(0, full.lastIndexOf('/')));
      py.FS.writeFile(full, text);
    }
  }
  function readFiles() {
    const out = {};
    const walk = (dir, rel) => {
      for (const name of py.FS.readdir(dir)) {
        if (name === '.' || name === '..' || name === '__pycache__') continue;
        const p = dir + '/' + name, r = rel ? rel + '/' + name : name;
        if (py.FS.isDir(py.FS.stat(p).mode)) walk(p, r);
        else {
          try { out[r] = new TextDecoder('utf-8', { fatal: true }).decode(py.FS.readFile(p)); } catch (_) { /* binary files are not shown */ }
        }
      }
    };
    walk(LAB, '');
    return out;
  }
  const flush = () => { for (const s of ['out', 'err']) { const rest = decoders[s].decode(); if (rest) sink(s, rest); } };
  const cwdPath = cwd => (cwd ? LAB + '/' + cwd : LAB);

  function withState(ctx, fn) {
    mod.load(ctx.state || null, py.toPy(ctx.scenario || {}));
    writeFiles(ctx.files);
    let result;
    try { result = fn(); } finally { flush(); }
    return { result, state: mod.dump(), files: readFiles() };
  }

  return {
    version,
    libraries: PYLIB.map(l => `${l.name} ${l.version}`),
    setOutput(fn) { sink = fn || (() => {}); },
    // Run `python <file> [args]` in the lab directory.
    runFile(ctx, file, argv = []) {
      return withState(ctx, () => mod.run_file(file, py.toPy(argv), cwdPath(ctx.cwd), py.toPy(ctx.env || {})));
    },
    // Run `python -m <module> [args]` (for example unittest).
    runModule(ctx, module, argv = []) {
      return withState(ctx, () => mod.run_module(module, py.toPy(argv), cwdPath(ctx.cwd), py.toPy(ctx.env || {})));
    },
    // Run `python -c <code> [args]`.
    runCode(ctx, code, argv = []) {
      return withState(ctx, () => mod.run_code(code, py.toPy(argv), cwdPath(ctx.cwd), py.toPy(ctx.env || {})));
    },
    // The lab's credentials (fake values that only the mocks accept), keyed by environment variable.
    keys: JSON.parse(py.runPython('import json, halcyon_lab.world as w; json.dumps(w.KEYS)')),
    checkIds: JSON.parse(py.runPython('import json, halcyon_lab.checks as c; json.dumps(sorted(c.CHECKS))')),
    // One HTTP request from the lab's curl.
    http(ctx, request) {
      return withState(ctx, () => {
        const res = checks.curl_request(request.method, request.url, py.toPy(request.headers || {}), request.body == null ? undefined : request.body);
        const out = res.toJs({ dict_converter: Object.fromEntries });
        res.destroy();
        return out;
      });
    },
    // Run a mission's checks; returns [{ok, label, detail}] plus output captured from the check runs.
    check(ctx, checkId) {
      mod.load(null, py.toPy(ctx.scenario || {}));
      writeFiles(ctx.files);
      try {
        const raw = checks.run_check(checkId, JSON.stringify({ files: ctx.files, git: ctx.git || null, env: ctx.env || {}, scenario: ctx.scenario || {}, cwd: ctx.cwd || '' }));
        return JSON.parse(raw);
      } finally { flush(); writeFiles(ctx.files); }
    },
    // A fresh world for a mission, as JSON (the UI keeps it between runs).
    freshState(scenario) { mod.reset(py.toPy(scenario || {})); return mod.dump(); },
    runPython(code) { return py.runPython(code); },
  };
}
