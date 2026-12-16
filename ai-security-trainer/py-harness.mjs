// The Python side of AI Security Sysadmin, shared by the browser worker
// (aisec-worker.js) and the Node tests. It reuses the Pyodide runtime that
// Automation Sysadmin vendors, with the standard library only (no Pydantic:
// that needs a compiled extension this site does not ship).
//
// The page keeps the learner's files; every call writes them, plus the lab's
// data files, into the Python file system first, so the worker holds no state
// and can be restarted at any time (for example after an endless loop).

export const LAB = '/home/analyst/sentinel';

const RUNNER = `
import builtins, json, os, sys, traceback, runpy
LAB = ${JSON.stringify(LAB)}

def _forget():
    for name, mod in list(sys.modules.items()):
        f = getattr(mod, "__file__", None) or ""
        if f.startswith(LAB):
            del sys.modules[name]

def _no_input(prompt=""):
    raise EOFError("input() is not available here: scripts cannot read from the keyboard.")
builtins.input = _no_input

def _prepare(cwd):
    os.makedirs(LAB, exist_ok=True)
    os.chdir(cwd)
    _forget()
    sys.path[:] = [p for p in sys.path if not (p.startswith(LAB) or p in ("", "."))]
    sys.path.insert(0, cwd)

def _print_exception(exc):
    tb = traceback.TracebackException.from_exception(exc)
    keep = [f for f in tb.stack if f.filename.startswith(LAB) or f.filename == "<string>"]
    tb.stack = traceback.StackSummary.from_list(keep or tb.stack[-1:])
    sys.stderr.write("".join(tb.format()))

def run_file(path, argv):
    _prepare(LAB)
    sys.argv = [path, *argv]
    try:
        runpy.run_path(path, run_name="__main__")
        return 0
    except SystemExit as e:
        if e.code is None: return 0
        if isinstance(e.code, int): return e.code
        sys.stderr.write(str(e.code) + "\\n"); return 1
    except BaseException as e:
        _print_exception(e); return 1
    finally:
        sys.stdout.flush(); sys.stderr.flush()

def run_check(test_code, payload_json):
    """Run a mission's hidden test. It reads PAYLOAD and appends to RESULTS:
    {"ok": bool, "label": str, "detail": str}."""
    _prepare(LAB)
    sys.argv = ["check"]
    ns = {"__name__": "__check__", "PAYLOAD": json.loads(payload_json), "RESULTS": []}
    try:
        exec(compile(test_code, "<check>", "exec"), ns)
    except BaseException as e:
        tb = traceback.TracebackException.from_exception(e)
        keep = [f for f in tb.stack if f.filename.startswith(LAB)]
        where = ""
        if keep:
            f = keep[-1]
            where = " (" + os.path.basename(f.filename) + ", line " + str(f.lineno) + ")"
        ns["RESULTS"].append({"ok": False, "label": "Your code ran without errors", "detail": type(e).__name__ + ": " + str(e) + where})
    finally:
        sys.stdout.flush(); sys.stderr.flush()
    return json.dumps(ns["RESULTS"])
`;

export async function createRunner({ loadPyodide, indexURL, onOutput }) {
  let sink = onOutput || (() => {});
  const decoders = { out: new TextDecoder(), err: new TextDecoder() };
  const py = await loadPyodide({ indexURL, stdout: () => {}, stderr: () => {} });
  const writer = stream => ({ write: buf => { sink(stream, decoders[stream].decode(buf, { stream: true })); return buf.length; }, isatty: false });
  py.setStdout(writer('out'));
  py.setStderr(writer('err'));
  py.setStdin({ error: true });
  py.runPython(RUNNER);
  const runFileFn = py.globals.get('run_file');
  const runCheckFn = py.globals.get('run_check');
  const version = py.runPython('import sys; sys.version.split()[0]');

  function clear(dir) {
    for (const name of py.FS.readdir(dir)) {
      if (name === '.' || name === '..') continue;
      const p = dir + '/' + name;
      if (py.FS.isDir(py.FS.stat(p).mode)) { clear(p); py.FS.rmdir(p); } else py.FS.unlink(p);
    }
  }
  function write(files) {
    py.FS.mkdirTree(LAB);
    clear(LAB);
    for (const [rel, text] of Object.entries(files || {})) {
      const full = LAB + '/' + rel;
      py.FS.mkdirTree(full.slice(0, full.lastIndexOf('/')));
      py.FS.writeFile(full, text);
    }
  }
  function readBack(names) {
    // Files the learner owns (not the lab's data/ folder) come back, so a script can write output files.
    const out = {};
    const walk = (dir, rel) => {
      for (const name of py.FS.readdir(dir)) {
        if (name === '.' || name === '..' || name === '__pycache__') continue;
        const p = dir + '/' + name, r = rel ? rel + '/' + name : name;
        if (r === 'data' || r.startsWith('data/')) continue;
        if (py.FS.isDir(py.FS.stat(p).mode)) walk(p, r);
        else { try { out[r] = new TextDecoder('utf-8', { fatal: true }).decode(py.FS.readFile(p)); } catch (_) { /* binary output is not shown */ } }
      }
    };
    walk(LAB, '');
    return out;
  }
  const flush = () => { for (const s of ['out', 'err']) { const rest = decoders[s].decode(); if (rest) sink(s, rest); } };

  return {
    version,
    setOutput(fn) { sink = fn || (() => {}); },
    // `python <file> [args]` in the lab folder. files: learner files plus data/… files.
    run(files, file, argv = []) {
      write(files);
      let code;
      try { code = runFileFn(file, py.toPy(argv)); } finally { flush(); }
      return { code, files: readBack() };
    },
    // A mission's hidden test; returns [{ok, label, detail}].
    check(files, test, payload) {
      write(files);
      try { return JSON.parse(runCheckFn(test, JSON.stringify(payload))); } finally { flush(); }
    },
  };
}
