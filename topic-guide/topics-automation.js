// Topic guide notes for the Automation Sysadmin workspace (CCNA Automation 200-901).
// Format: see topic-guide.js. Every source link was opened and checked when the note was written.
(function (g) {
  'use strict';
  const PY = 'https://docs.python.org/3/library/';
  const T = [
  // ---------------- Data formats and Python ----------------
  {
    id: 'auto-json', group: 'Data formats and Python', title: 'JSON',
    summary: 'The text format almost every REST API sends and receives.',
    keywords: ['json', 'json.loads', 'json.dumps', 'json.load', 'object', 'array', 'dictionary', 'parse', 'payload', 'serialize'],
    what: [
      'JSON (JavaScript Object Notation) writes structured data as text: objects (`{ "key": value }`), arrays (`[ ... ]`), strings, numbers, `true`, `false` and `null`.',
      'Nearly every REST API, Meraki, Catalyst Center and Webex included, sends JSON in responses and expects JSON in request bodies.'
    ],
    how: [
      'In Python the `json` module converts between JSON text and Python values:',
      '- object ↔ `dict`, array ↔ `list`, string ↔ `str`, number ↔ `int`/`float`, `true`/`false` ↔ `True`/`False`, `null` ↔ `None`.',
      '- `json.loads(text)` parses a string; `json.load(file)` reads from an open file.',
      '- `json.dumps(value)` produces a string; `json.dump(value, file)` writes to a file. `indent=2` makes it readable.',
      'With `requests`, `response.json()` parses the body for you, and `requests.post(url, json=data)` encodes a dict and sets the `Content-Type: application/json` header.'
    ],
    steps: [
      '```',
      "import json",
      "with open('inventory.json') as f:",
      "    data = json.load(f)",
      "for dev in data['devices']:",
      "    if dev['site'] == 'MXP':",
      "        print(dev['name'])",
      '```',
      'Read nested data one level at a time: an object gives you keys (`data["devices"]`), an array gives you items to loop over.'
    ],
    why: [
      'Automation is mostly reading data that came from somewhere and sending data somewhere else. If you can walk a JSON structure confidently, you can filter devices, count clients or build a payload for any API.'
    ],
    pitfalls: [
      'JSON needs double quotes around strings and keys; single quotes and trailing commas are invalid.',
      'A missing key raises `KeyError`; use `dev.get("site")` when a field is optional.',
      '`json.dumps` of a Python dict is not the same as `str(dict)`: `str()` prints single quotes and `True`, which is not valid JSON.'
    ],
    related: ['auto-yaml', 'auto-xml', 'auto-requests'],
    links: ['id:au-json', 'id:au-yaml', 'id:au-first-get'],
    sources: [{ title: 'Python: json module', url: PY + 'json.html' }]
  },
  {
    id: 'auto-yaml', group: 'Data formats and Python', title: 'YAML',
    summary: 'The indentation-based format used for Ansible playbooks, CI pipelines and config files.',
    keywords: ['yaml', 'yml', 'pyyaml', 'safe_load', 'indentation', 'ansible', 'list', 'mapping'],
    what: [
      'YAML writes the same kinds of data as JSON (mappings, lists, strings, numbers, booleans) but uses indentation and `key: value` lines instead of braces. Ansible playbooks, GitLab CI files and many config files are YAML.'
    ],
    how: [
      '- `key: value` is a mapping entry; nested mappings are indented under their key.',
      '- `- item` lines form a list.',
      '- Indentation must use spaces, not tabs, and items at the same level must line up.',
      'In Python, PyYAML reads YAML with `yaml.safe_load(text_or_file)` and writes it with `yaml.safe_dump(data)`. The result is ordinary dicts and lists, so you can turn YAML into JSON with `json.dumps(yaml.safe_load(f))`.'
    ],
    steps: [
      '```',
      "import yaml, json",
      "with open('plan.yaml') as f:",
      "    plan = yaml.safe_load(f)",
      "print(json.dumps(plan, indent=2))",
      '```'
    ],
    why: [
      'YAML is easy for people to read and edit, which is why tools that humans configure (Ansible, CI pipelines) use it. Scripts often read a YAML plan and turn it into JSON for an API.'
    ],
    pitfalls: [
      'PyYAML follows YAML 1.1, where unquoted `yes`, `no`, `on` and `off` become booleans. Quote values such as `"no"` or country codes when you mean a string.',
      'Use `yaml.safe_load`, not `yaml.load`, on files you did not write: PyYAML documents that `yaml.load` can build arbitrary Python objects.',
      'A single wrong indent changes the structure without an error; print the parsed result when in doubt.'
    ],
    related: ['auto-json', 'auto-ansible', 'auto-cicd'],
    links: ['id:au-yaml', 'id:au-ansible', 'id:au-cicd'],
    sources: [{ title: 'PyYAML documentation', url: 'https://pyyaml.org/wiki/PyYAMLDocumentation' }]
  },
  {
    id: 'auto-xml', group: 'Data formats and Python', title: 'XML and namespaces',
    summary: 'The tag-based format NETCONF uses, and how to read it with ElementTree.',
    keywords: ['xml', 'elementtree', 'etree', 'namespace', 'xmlns', 'find', 'findall', 'tag', 'element', 'netconf reply'],
    what: [
      'XML represents data as nested elements: `<interface><name>Gi1</name></interface>`. NETCONF sends all its data as XML, and RESTCONF can return XML (`application/yang-data+xml`) as well as JSON.'
    ],
    how: [
      'Elements can have attributes (`<name lang="en">`) and children. A **namespace** (`xmlns="urn:ietf:params:xml:ns:yang:ietf-interfaces"`) says which YANG model a tag belongs to, so two models can both use a tag called `name` without clashing.',
      'Python’s `xml.etree.ElementTree` parses XML into a tree. In ElementTree a namespaced tag is written `{namespace-uri}tag`, or you pass a prefix map to `find`/`findall`.'
    ],
    steps: [
      '```',
      "import xml.etree.ElementTree as ET",
      "ns = {'if': 'urn:ietf:params:xml:ns:yang:ietf-interfaces'}",
      "root = ET.fromstring(xml_text)",
      "for intf in root.findall('.//if:interface', ns):",
      "    print(intf.find('if:name', ns).text)",
      '```'
    ],
    why: [
      'Model-driven device APIs (NETCONF, and RESTCONF in XML mode) speak XML. If you ignore namespaces, `findall("interface")` silently returns nothing.'
    ],
    pitfalls: [
      'An element that has a default namespace (`xmlns="..."`) is namespaced even though its tag has no prefix.',
      '`find()` returns `None` when nothing matches; check before reading `.text`.',
      'Do not parse XML from untrusted sources with the standard library parsers without reading the security notes in the Python docs.'
    ],
    related: ['auto-netconf', 'auto-yang', 'auto-json'],
    links: ['id:au-xml', 'id:au-netconf'],
    sources: [{ title: 'Python: xml.etree.ElementTree', url: PY + 'xml.etree.elementtree.html' }]
  },
  {
    id: 'auto-functions', group: 'Data formats and Python', title: 'Functions and modules',
    summary: 'Write the logic once, import it in every script.',
    keywords: ['function', 'def', 'return', 'module', 'import', 'package', '__name__', '__main__', 'reuse', 'parameter', 'argument'],
    what: [
      'A **function** (`def name(args): ... return value`) packages a piece of logic so it can be called many times. A **module** is a `.py` file; other scripts reuse its functions with `import`.'
    ],
    how: [
      '- `import netutil` runs `netutil.py` once and gives you `netutil.some_function`.',
      '- `from netutil import some_function` imports one name directly.',
      '- Code under `if __name__ == "__main__":` runs only when the file is executed as a script, not when it is imported. That lets one file be both a library and a command.',
      'A function should take what it needs as parameters and **return** a result rather than printing it, so callers (and tests) can use the value.'
    ],
    steps: [
      '```',
      "# netutil.py",
      "def normalise_mac(mac):",
      "    digits = ''.join(c for c in mac.lower() if c in '0123456789abcdef')",
      "    return ':'.join(digits[i:i+2] for i in range(0, 12, 2))",
      "",
      "if __name__ == '__main__':",
      "    print(normalise_mac('AABB.CCDD.EEFF'))",
      '```'
    ],
    why: [
      'Copy-pasted logic drifts: fix a bug in one script and the other five keep it. One function in one module means one place to fix and one place to test.'
    ],
    pitfalls: [
      'A function that prints instead of returning cannot be reused or tested easily.',
      'Naming your file like a standard module (`json.py`, `requests.py`) hides the real module from `import`.',
      'Top-level code in a module runs on import; keep side effects under the `__main__` check.'
    ],
    related: ['auto-unit-tests', 'auto-json'],
    links: ['id:au-functions'],
    sources: [{ title: 'Python tutorial: Modules', url: 'https://docs.python.org/3/tutorial/modules.html' }]
  },
  {
    id: 'auto-unit-tests', group: 'Data formats and Python', title: 'Unit tests and test-driven development',
    summary: 'Small automatic checks that prove a function does what it should, before and after every change.',
    keywords: ['unittest', 'pytest', 'test', 'tdd', 'test driven development', 'assert', 'assertEqual', 'mutation', 'red green refactor', 'testcase'],
    what: [
      'A **unit test** calls one function with known input and checks the output. **Test-driven development (TDD)** writes the test first, watches it fail, then writes just enough code to make it pass ("red, green, refactor").'
    ],
    how: [
      'With Python’s built-in `unittest`, you subclass `unittest.TestCase` and write methods whose names start with `test`. Assertions such as `self.assertEqual(a, b)`, `assertTrue` and `assertRaises` report what was expected and what happened.',
      'Run them with `python -m unittest` (discovers `test*.py` files) or `python -m unittest test_netutil`.',
      'A good test suite fails when the code is wrong. One way to check that is **mutation testing**: change the code on purpose (flip a `<` to `<=`) and see whether a test notices.'
    ],
    steps: [
      '```',
      "import unittest",
      "from netutil import normalise_mac",
      "",
      "class TestMac(unittest.TestCase):",
      "    def test_cisco_dotted(self):",
      "        self.assertEqual(normalise_mac('AABB.CCDD.EEFF'), 'aa:bb:cc:dd:ee:ff')",
      "",
      "if __name__ == '__main__':",
      "    unittest.main()",
      '```',
      'Test the edges too: empty input, boundary values (0, 100 %), invalid input that should raise an error.'
    ],
    why: [
      'Automation changes many devices at once, so a bug is multiplied. Tests catch it on your laptop or in CI instead of on the network, and let you refactor without fear.'
    ],
    pitfalls: [
      'A test that only checks the happy path will not catch an off-by-one at the boundary.',
      'A test that asserts nothing (or catches every exception) always passes and proves nothing.',
      'Tests that depend on a live device or API are integration tests; keep unit tests fast and independent.'
    ],
    related: ['auto-functions', 'auto-cicd'],
    links: ['id:au-tdd', 'id:au-unittest'],
    sources: [{ title: 'Python: unittest', url: PY + 'unittest.html' }]
  },
  {
    id: 'auto-oop-mvc', group: 'Data formats and Python', title: 'Classes, OOP and the MVC pattern',
    summary: 'Bundle state and methods in Python classes, and separate Model, View and Controller layers.',
    keywords: ['class', 'oop', 'object-oriented', 'self', '__init__', 'method', 'mvc', 'model view controller', 'observer', 'design pattern'],
    what: [
      '**Object-oriented programming (OOP)** groups data (attributes) and functions that operate on it (methods) inside a `class`.',
      'Software **design patterns** structure larger scripts: **Model-View-Controller (MVC)** separates data and business rules (**Model**), user output formatting (**View**), and flow coordination (**Controller**), while **Observer** lets interested components subscribe to state-change events.'
    ],
    how: [
      '- Define a Python class with `class Device:` and set initial attributes inside `def __init__(self, ...):` on `self`.',
      '- Add methods taking `self` (such as `is_healthy(self)` and `summary(self)`) so callers do not dig into raw dictionary keys everywhere.',
      '- Keep the Model independent of `print()`: let `load_devices()` return `Device` objects, `format_unhealthy()` format them, and `run_report()` wire the two together.'
    ],
    steps: [
      '```',
      'class Device:',
      '    def __init__(self, hostname, status):',
      '        self.hostname = hostname',
      '        self.status = status',
      '    def is_healthy(self):',
      '        return self.status == "online"',
      '```',
      'Test each layer on its own: construct `Device(...)` instances in unit tests without needing files or API servers.'
    ],
    why: [
      'Passing untyped dicts across five scripts spreads key-name typos and formatting changes everywhere. Clean classes and MVC layers isolate formatting changes from data loading and API calls.'
    ],
    pitfalls: [
      'Forgetting `self` as the first parameter of a method raises a `TypeError` when called.',
      'Printing inside Model or loader functions ties presentation to I/O and prevents unit testing.',
      'Default mutable arguments such as `tags=[]` in `__init__` get shared across instances; use `None` instead.'
    ],
    related: ['auto-functions', 'auto-unit-tests'],
    links: ['id:au-oop', 'id:au-observer'],
    sources: [{ title: 'Python tutorial: Classes', url: 'https://docs.python.org/3/tutorial/classes.html' }]
  },
  // ---------------- Git ----------------
  {
    id: 'auto-git-basics', group: 'Version control with Git', title: 'Git basics: repository, staging and commits',
    summary: 'Record every change to your scripts and configs, with who, when and why.',
    keywords: ['git', 'init', 'add', 'commit', 'status', 'log', 'diff', 'staging area', 'index', 'gitignore', '.gitignore', 'version control'],
    what: [
      'Git is a version control system: it records snapshots (**commits**) of a folder (a **repository**), so you can see what changed, when, by whom and why, and go back to any earlier state.'
    ],
    how: [
      'Files move through three places:',
      '1. the **working tree**, the files you edit;',
      '2. the **staging area** (index), where `git add` puts the exact changes for the next commit;',
      '3. the **repository history**, where `git commit -m "message"` stores the staged snapshot.',
      '`git status` shows which files are modified, staged or untracked. `git diff` shows unstaged changes; `git diff --staged` shows what will be committed. `git log` lists commits.',
      'A `.gitignore` file lists patterns Git should not track, such as `.env`, `*.log` or `__pycache__/`.'
    ],
    steps: [
      '```',
      'git init',
      "printf '.env\\n__pycache__/\\n' > .gitignore",
      'git add .gitignore inventory.py',
      'git status',
      'git commit -m "Add inventory script"',
      'git log --oneline',
      '```'
    ],
    why: [
      'Network changes need an audit trail and a way back. With Git, "what changed in the ACL last Tuesday?" is one command, and code review becomes possible.'
    ],
    pitfalls: [
      '`.gitignore` only affects files Git is not tracking yet. A secret that was already committed stays in the history until it is removed and rotated.',
      '`git add .` stages everything, including files you did not mean to share; check `git status` first.',
      'Write commit messages that say why, not just what.'
    ],
    related: ['auto-git-branches', 'auto-git-remotes', 'auto-secrets'],
    links: ['id:au-git-first', 'id:au-git-rollback'],
    sources: [{ title: 'Pro Git: Recording changes to the repository', url: 'https://git-scm.com/book/en/v2/Git-Basics-Recording-Changes-to-the-Repository' }, { title: 'gitignore reference', url: 'https://git-scm.com/docs/gitignore' }]
  },
  {
    id: 'auto-git-branches', group: 'Version control with Git', title: 'Branches, merges and merge conflicts',
    summary: 'Work on a change in isolation, then combine it, and fix the lines Git cannot combine for you.',
    keywords: ['branch', 'switch', 'checkout', 'merge', 'conflict', 'merge conflict', 'fast-forward', 'conflict markers', '<<<<<<<'],
    what: [
      'A **branch** is a movable name for a line of commits. You create one for a change (`git switch -c ntp-fix`), commit there, and **merge** it back when it is reviewed.'
    ],
    how: [
      '- If the target branch has not moved, the merge is a **fast-forward**: the branch name just moves ahead.',
      '- If both branches have new commits, Git makes a **merge commit** with two parents, combining the changes.',
      '- If both changed the same lines differently, Git stops with a **conflict** and writes both versions into the file between markers:',
      '```',
      '<<<<<<< HEAD',
      'ntp server 10.0.0.1',
      '=======',
      'ntp server 10.0.0.2',
      '>>>>>>> ntp-fix',
      '```',
      'You edit the file to the correct final content, remove the markers, then `git add` the file and `git commit` to finish the merge.'
    ],
    steps: [
      '```',
      'git switch -c ntp-fix',
      '# edit, then',
      'git commit -am "Point NTP at the new server"',
      'git switch main',
      'git merge ntp-fix',
      '# on a conflict: edit the file, then',
      'git add router.cfg && git commit',
      '```'
    ],
    why: [
      'Branches let several people change the same repository without overwriting each other, and keep half-finished work off the branch that gets deployed.'
    ],
    pitfalls: [
      'Do not commit a file that still contains `<<<<<<<` markers; search for them before `git add`.',
      'Resolving a conflict means choosing the right content, which may be neither side as written.',
      '`git merge --abort` returns to the state before the merge if you need to start again.'
    ],
    related: ['auto-git-basics', 'auto-git-remotes', 'auto-diff'],
    links: ['id:au-git-branch', 'id:au-git-conflict'],
    sources: [{ title: 'Pro Git: Basic branching and merging', url: 'https://git-scm.com/book/en/v2/Git-Branching-Basic-Branching-and-Merging' }, { title: 'git merge reference', url: 'https://git-scm.com/docs/git-merge' }]
  },
  {
    id: 'auto-git-remotes', group: 'Version control with Git', title: 'Remotes: clone, fetch, pull and push',
    summary: 'Share commits with a central repository, and what a rejected push means.',
    keywords: ['remote', 'origin', 'clone', 'fetch', 'pull', 'push', 'rejected', 'non-fast-forward', 'upstream', 'github', 'gitlab'],
    what: [
      'A **remote** is another copy of the repository, usually on a server such as GitHub or GitLab, named `origin` by default. You exchange commits with it.'
    ],
    how: [
      '- `git clone <url>` copies the repository and sets up `origin`.',
      '- `git fetch` downloads new commits from the remote into remote-tracking branches like `origin/main`, without changing your files.',
      '- `git pull` is `fetch` followed by a merge (or a rebase, if configured) into your current branch.',
      '- `git push` sends your commits. If someone pushed first, your branch is behind and the push is **rejected** as non-fast-forward: Git refuses to throw their commits away.',
      'The fix is to `git pull` (resolving any conflict), check the result, then push again.'
    ],
    steps: [
      '```',
      'git push            # rejected: the remote has work you do not have',
      'git pull            # merge their commits into yours',
      'git log --oneline --graph',
      'git push',
      '```'
    ],
    why: [
      'A shared remote is how a team (and a CI pipeline) sees one history. Understanding the rejected push stops people reaching for `--force`, which can delete a teammate’s work.'
    ],
    pitfalls: [
      '`git push --force` overwrites the remote branch; avoid it on shared branches.',
      '`git pull` can create a conflict just like a local merge; resolve it the same way.',
      'Fetch first when you only want to look at what changed.'
    ],
    related: ['auto-git-branches', 'auto-cicd'],
    links: ['id:au-git-teammate'],
    sources: [{ title: 'Pro Git: Working with remotes', url: 'https://git-scm.com/book/en/v2/Git-Basics-Working-with-Remotes' }, { title: 'git push reference', url: 'https://git-scm.com/docs/git-push' }]
  },
  // ---------------- APIs ----------------
  {
    id: 'auto-rest', group: 'REST APIs', title: 'REST APIs and HTTP methods',
    summary: 'Resources at URLs, acted on with GET, POST, PUT, PATCH and DELETE.',
    keywords: ['rest', 'api', 'http', 'get', 'post', 'put', 'patch', 'delete', 'idempotent', 'idempotency', 'resource', 'endpoint', 'crud', 'uri'],
    what: [
      'A REST API exposes **resources** (devices, networks, rooms, messages) at URLs and lets you act on them with standard HTTP **methods**. The response carries a status code and usually a JSON body.'
    ],
    how: [
      '- `GET` reads a resource; it should change nothing.',
      '- `POST` creates a new resource (or runs an action) under a collection.',
      '- `PUT` replaces a resource with the body you send.',
      '- `PATCH` changes only the fields you send.',
      '- `DELETE` removes a resource.',
      'HTTP (RFC 9110) defines GET, PUT and DELETE as **idempotent**: sending the same request twice has the same effect as once. POST is not, so retrying a POST after a timeout can create a duplicate. Safe retries for creation need a check first ("does it already exist?") or a server-side duplicate check that answers 409 Conflict.'
    ],
    steps: [
      '1. Find the endpoint and method in the API reference.',
      '2. Send the required headers: authentication, and `Content-Type: application/json` when you send a JSON body.',
      '3. Check the status code before trusting the body.',
      '4. For creation, decide what a retry should do if the first request actually succeeded.'
    ],
    why: [
      'Controllers and cloud dashboards (Meraki, Catalyst Center, Webex) are managed through REST APIs. Picking the right method decides whether a retry is harmless or creates duplicates.'
    ],
    pitfalls: [
      'Using `PUT` when you meant `PATCH` can wipe fields you did not send.',
      'A `GET` with a body is unusual and many servers ignore it; use query parameters.',
      'URLs are case-sensitive in the path; a wrong ID usually gives 404.'
    ],
    related: ['auto-http-status', 'auto-api-auth', 'auto-requests'],
    links: ['id:au-first-get', 'id:au-post', 'id:au-tags', 'id:au-meraki-vlans', 'id:au-restconf-crud'],
    sources: [{ title: 'RFC 9110: HTTP Semantics', url: 'https://www.rfc-editor.org/rfc/rfc9110' }, { title: 'MDN: HTTP request methods', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Methods' }]
  },
  {
    id: 'auto-http-status', group: 'REST APIs', title: 'HTTP status codes',
    summary: 'What 2xx, 3xx, 4xx and 5xx tell you, and which ones you should retry.',
    keywords: ['status code', '200', '201', '202', '204', '301', '400', '401', '403', '404', '405', '406', '409', '415', '429', '500', '502', '503', 'error', 'troubleshoot'],
    what: [
      'Every HTTP response starts with a three-digit status code. The first digit gives the class: 2xx success, 3xx redirection, 4xx the client’s request is wrong, 5xx the server failed.'
    ],
    how: [
      '- **200 OK** with a body; **201 Created** for a new resource; **202 Accepted**: received, not finished; **204 No Content**: success with no body.',
      '- **400 Bad Request**: the body or parameters are malformed.',
      '- **401 Unauthorized**: missing or invalid credentials. **403 Forbidden**: valid credentials, but not allowed to do this.',
      '- **404 Not Found**: wrong URL or ID. **405 Method Not Allowed**: right URL, wrong method.',
      '- **406 Not Acceptable**: the server cannot produce the format in your `Accept` header. **415 Unsupported Media Type**: it cannot read the `Content-Type` you sent.',
      '- **409 Conflict**: clashes with the current state (for example, it already exists).',
      '- **429 Too Many Requests**: slow down (see rate limits).',
      '- **500/502/503**: server-side; often temporary.'
    ],
    steps: [
      '```',
      "r = requests.get(url, headers=h, timeout=10)",
      "if r.status_code == 401:",
      "    raise SystemExit('Check the API key')",
      "r.raise_for_status()   # raises for any 4xx/5xx",
      "data = r.json()",
      '```'
    ],
    why: [
      'The status code tells you whether to fix your request (4xx), wait and retry (429, some 5xx) or carry on (2xx). Reading it first saves hours of debugging the wrong layer.'
    ],
    pitfalls: [
      'Do not retry 4xx errors other than 429: the same request will fail the same way.',
      'A 200 response can still contain an error message in the body for some APIs; read the documentation.',
      '401 versus 403 matters: 401 means "who are you?", 403 means "I know who you are, and no".'
    ],
    related: ['auto-rest', 'auto-rate-limit', 'auto-api-auth', 'auto-async-jobs'],
    links: ['id:au-status', 'id:au-401', 'id:au-troubleshoot', 'id:au-post'],
    sources: [{ title: 'MDN: HTTP response status codes', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Status' }, { title: 'RFC 9110: HTTP Semantics', url: 'https://www.rfc-editor.org/rfc/rfc9110' }]
  },
  {
    id: 'auto-api-auth', group: 'REST APIs', title: 'API authentication: keys, Basic and tokens',
    summary: 'How a script proves who it is: API keys, Bearer tokens, Basic auth and token exchange.',
    keywords: ['authentication', 'auth', 'api key', 'bearer', 'token', 'basic auth', 'authorization header', 'x-auth-token', 'oauth', '401', 'credentials', 'key rotation'],
    what: [
      'An API must know who is calling before it answers. Common schemes:',
      '- **API key or Bearer token** in a header, e.g. `Authorization: Bearer <key>` (Meraki v1, Webex).',
      '- **HTTP Basic**: `Authorization: Basic base64(user:password)` on each request, or once to obtain a token.',
      '- **Token exchange**: log in once, receive a short-lived token, send it on later calls (Catalyst Center: Basic auth to `POST /dna/system/api/v1/auth/token`, then the `X-Auth-Token` header).'
    ],
    how: [
      'The credential travels in a header on every request, so APIs require HTTPS. Base64 in Basic auth is an encoding, not encryption: anyone who sees the header can decode it.',
      'Tokens expire (Catalyst Center documents one hour), so long-running scripts must get a new one when they receive 401.'
    ],
    steps: [
      '```',
      "import os, requests",
      "key = os.environ['MERAKI_API_KEY']",
      "h = {'Authorization': f'Bearer {key}'}",
      "r = requests.get('https://api.meraki.com/api/v1/organizations', headers=h, timeout=10)",
      '```',
      'Keep the key outside the code (environment variable or secrets manager) so rotating it means changing one setting, not every script.'
    ],
    why: [
      'Most "the script stopped working" tickets after a key rotation are a 401 from a hard-coded or stale credential. Knowing the scheme tells you which header to check.'
    ],
    pitfalls: [
      'A typo such as `Bearer` missing, or an extra space or newline in the key, gives 401.',
      'Never print or log the full key or token.',
      'Meraki documents that the old v0 header `X-Cisco-Meraki-API-Key` should not be used with v1; use `Authorization: Bearer`.'
    ],
    related: ['auto-secrets', 'auto-http-status', 'auto-meraki', 'auto-catalyst-center'],
    links: ['id:au-401', 'id:au-catc', 'id:au-first-get', 'id:au-troubleshoot'],
    sources: [
      { title: 'Meraki Dashboard API: Authentication', url: 'https://developer.cisco.com/meraki/api-v1/authorization/' },
      { title: 'Catalyst Center: Authentication', url: 'https://developer.cisco.com/docs/catalyst-center/authentication/' }
    ]
  },
  {
    id: 'auto-requests', group: 'REST APIs', title: 'Calling APIs with Python requests',
    summary: 'params, json, headers, timeouts and raise_for_status: the requests calls you use every day.',
    keywords: ['requests', 'python requests', 'requests.get', 'requests.post', 'params', 'json=', 'headers', 'timeout', 'raise_for_status', 'session', 'response.json'],
    what: [
      '`requests` is the most widely used Python library for HTTP. One call sends the request and returns a `Response` with `status_code`, `headers`, `text` and `json()`.'
    ],
    how: [
      '- `params={...}` builds the query string (`?perPage=100&timespan=7200`).',
      '- `json={...}` encodes a body as JSON and sets `Content-Type: application/json`.',
      '- `headers={...}` adds authentication and `Accept` headers.',
      '- `timeout=10` stops waiting after 10 seconds. The requests documentation states that without a timeout, requests do not time out.',
      '- `r.raise_for_status()` raises `requests.HTTPError` for 4xx/5xx responses.',
      '- `requests.Session()` reuses connections and default headers across calls.'
    ],
    steps: [
      '```',
      "s = requests.Session()",
      "s.headers.update({'Authorization': f'Bearer {key}', 'Accept': 'application/json'})",
      "r = s.get(f'{BASE}/networks/{net}/clients', params={'perPage': 100}, timeout=10)",
      "r.raise_for_status()",
      "for c in r.json():",
      "    print(c['description'], c['usage'])",
      '```'
    ],
    why: [
      'Most automation scripts are a loop of requests calls. Getting parameters, timeouts and error handling right is the difference between a script that hangs, one that silently processes an error page, and one you can trust.'
    ],
    pitfalls: [
      'Building query strings by hand breaks on special characters; use `params`.',
      '`data=` sends form encoding, `json=` sends JSON. APIs that expect JSON usually reject a form body with 400 or 415.',
      '`r.json()` raises an error if the body is not JSON (for example an HTML error page).'
    ],
    related: ['auto-rest', 'auto-http-status', 'auto-pagination', 'auto-curl', 'auto-concurrency'],
    links: ['id:au-first-get', 'id:au-troubleshoot', 'id:au-clients', 'id:au-concurrent'],
    sources: [{ title: 'Requests: Quickstart', url: 'https://requests.readthedocs.io/en/latest/user/quickstart/' }]
  },
  {
    id: 'auto-curl', group: 'REST APIs', title: 'Testing APIs with curl',
    summary: 'Send one request from the terminal to see exactly what the API returns.',
    keywords: ['curl', 'command line', '-H', '-d', '--json', '-X', '-i', '-v', 'header', 'postman'],
    what: [
      '`curl` sends an HTTP request from the command line and prints the response. It is the quickest way to check an endpoint, a header or a credential before writing code.'
    ],
    how: [
      '- `-H "Name: value"` adds a header; `-X PATCH` sets the method.',
      '- `-d "..."` sends a body and makes the request a POST. Plain `-d` sets the form content type (`application/x-www-form-urlencoded`), so for JSON either add `-H "Content-Type: application/json"` or use `--json "..."`, which sets both Content-Type and Accept to JSON.',
      '- `-i` shows response headers; `-v` shows the full conversation; `-f` makes curl exit with an error on HTTP 4xx/5xx.',
      '- `-u user:password` sends Basic authentication.'
    ],
    steps: [
      '```',
      'curl -i -H "Authorization: Bearer $KEY" https://api.example.com/api/v1/organizations',
      'curl --json \'{"name":"lab"}\' -H "Authorization: Bearer $KEY" https://api.example.com/api/v1/networks',
      '```'
    ],
    why: [
      'When a script fails, reproducing the single request with curl separates "the API rejects this" from "my code builds the wrong request".'
    ],
    pitfalls: [
      'Forgetting the JSON Content-Type with `-d` is a classic cause of 400 or 415.',
      'Quote the JSON in single quotes in the shell so the double quotes survive.',
      'Commands with keys end up in shell history; prefer environment variables.'
    ],
    related: ['auto-requests', 'auto-http-status'],
    links: ['id:au-status', 'id:au-troubleshoot'],
    sources: [{ title: 'curl man page', url: 'https://curl.se/docs/manpage.html' }]
  },
  {
    id: 'auto-pagination', group: 'REST APIs', title: 'Pagination',
    summary: 'Large lists come in pages; follow the Link header until there is no next page.',
    keywords: ['pagination', 'paging', 'page', 'link header', 'next', 'perPage', 'startingAfter', 'cursor', 'offset', 'limit', 'rfc 8288'],
    what: [
      'An API that could return thousands of items sends them a page at a time. If you read only the first response, you silently miss the rest.'
    ],
    how: [
      'Common styles: page number and size, offset and limit, or a cursor ("start after this ID").',
      'The Meraki Dashboard API uses `perPage` for the page size and `startingAfter` to continue, and returns the next page’s URL in a `Link` response header (the RFC 8288 web-linking format, `<url>; rel=next`). When there is no `rel=next` link, you have everything.',
      '`requests` parses this header for you into `r.links`, so `r.links.get("next", {}).get("url")` is the next URL or `None`.'
    ],
    steps: [
      '```',
      "items, url, params = [], f'{BASE}/organizations/{org}/devices', {'perPage': 50}",
      "while url:",
      "    r = s.get(url, params=params, timeout=10)",
      "    r.raise_for_status()",
      "    items += r.json()",
      "    url = r.links.get('next', {}).get('url')",
      "    params = None   # the next URL already carries them",
      '```'
    ],
    why: [
      'Inventory, client and event lists are exactly the large lists that get paged. A report built from page one looks plausible and is wrong.'
    ],
    pitfalls: [
      'Check the default page size in the API reference; it is often small.',
      'Do not re-send your original parameters with the next URL if it already contains them.',
      'Paging many pages quickly can hit the rate limit; handle 429 inside the loop.'
    ],
    related: ['auto-rate-limit', 'auto-meraki', 'auto-requests'],
    links: ['id:au-paging', 'id:au-clients'],
    sources: [{ title: 'Meraki Dashboard API: Pagination', url: 'https://developer.cisco.com/meraki/api-v1/pagination/' }, { title: 'RFC 8288: Web Linking', url: 'https://www.rfc-editor.org/rfc/rfc8288' }]
  },
  {
    id: 'auto-rate-limit', group: 'REST APIs', title: 'Rate limits, 429 and backing off',
    summary: 'When an API says "too many requests", wait as long as it asks, then retry.',
    keywords: ['rate limit', 'throttle', 'throttling', '429', 'too many requests', 'retry-after', 'backoff', 'exponential backoff', 'retry'],
    what: [
      'APIs limit how many requests a client may send per second. Over the limit, they answer **429 Too Many Requests** (defined in RFC 6585), often with a `Retry-After` header giving the seconds to wait.'
    ],
    how: [
      'The Meraki Dashboard API documents a limit of 10 requests per second per organization, shared by every application using that organization, with a short burst allowance. Its 429 responses carry `Retry-After`.',
      'A well-behaved client catches 429, sleeps for `Retry-After` seconds (or an increasing delay if there is none: exponential backoff), and retries, giving up after a few attempts.'
    ],
    steps: [
      '```',
      "import time",
      "for attempt in range(5):",
      "    r = s.get(url, timeout=10)",
      "    if r.status_code != 429:",
      "        break",
      "    time.sleep(int(r.headers.get('Retry-After', 2 ** attempt)))",
      "r.raise_for_status()",
      '```'
    ],
    why: [
      'Bulk jobs across many networks will hit the limit. Without backoff, the script fails half-way through; with it, the job finishes a little later.'
    ],
    pitfalls: [
      'Retrying immediately in a tight loop makes the throttling worse.',
      'Retry only 429 and specific temporary errors, never every failure.',
      'The limit is shared: another tool using the same organization reduces your share.'
    ],
    related: ['auto-http-status', 'auto-pagination', 'auto-meraki'],
    links: ['id:au-ratelimit'],
    sources: [{ title: 'Meraki Dashboard API: Rate limit', url: 'https://developer.cisco.com/meraki/api-v1/rate-limit/' }, { title: 'RFC 6585: Additional HTTP Status Codes (429)', url: 'https://www.rfc-editor.org/rfc/rfc6585' }]
  },
  {
    id: 'auto-async-jobs', group: 'REST APIs', title: 'Asynchronous jobs: 202 Accepted and polling',
    summary: 'Long tasks return a job to check on; "accepted" does not mean "done".',
    keywords: ['async', 'asynchronous', '202', 'accepted', 'polling', 'poll', 'job', 'task', 'task id', 'executionid', 'status url'],
    what: [
      'Some operations (deploying a template, running a discovery, pushing config to many devices) take longer than an HTTP request should. The API answers **202 Accepted** with a job or task ID (or a URL) and does the work in the background.'
    ],
    how: [
      'You then **poll**: request the job’s status every few seconds until it reports success or failure, or until your own time limit runs out. Catalyst Center, for example, returns a task ID for many write operations that you look up afterwards.'
    ],
    steps: [
      '```',
      "r = s.post(f'{BASE}/jobs', json=payload, timeout=10)",
      "job = r.json()['jobId']",
      "for _ in range(30):",
      "    st = s.get(f'{BASE}/jobs/{job}', timeout=10).json()",
      "    if st['status'] in ('succeeded', 'failed'):",
      "        break",
      "    time.sleep(2)",
      '```',
      'Field names differ by API; read its reference for the ID field and the status values.'
    ],
    why: [
      'Treating 202 as success is how changes get reported "done" when they actually failed on half the devices.'
    ],
    pitfalls: [
      'Always set a maximum number of polls; a job can get stuck.',
      'Sleep between polls; polling in a tight loop wastes your rate limit.',
      'Check the final status and any per-item errors, not just that the job finished.'
    ],
    related: ['auto-http-status', 'auto-sequence-diagrams', 'auto-catalyst-center'],
    links: ['id:au-async', 'id:au-sequence', 'id:au-catc-task'],
    sources: [{ title: 'MDN: 202 Accepted', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Status/202' }]
  },
  {
    id: 'auto-webhooks', group: 'REST APIs', title: 'Webhooks and signature checks',
    summary: 'The API calls you when something happens; an HMAC signature proves it really was the API.',
    keywords: ['webhook', 'callback', 'event', 'push', 'hmac', 'signature', 'x-spark-signature', 'x-webex-signature', 'secret', 'compare_digest', 'sha1'],
    what: [
      'Polling asks "anything new?" over and over. A **webhook** reverses it: you register a URL, and the platform sends an HTTP POST to it when an event occurs (a message is posted, a device goes down).'
    ],
    how: [
      'Anyone who knows your URL can POST to it, so platforms sign deliveries. You give a **secret** when you create the webhook; each delivery carries an HMAC of the raw body computed with that secret. You compute the same HMAC and compare.',
      'Webex sends the signature in `X-Spark-Signature` as an HMAC-SHA1 of the raw request body when the webhook has a secret. Its developer blog notes that some webhook types also send HMAC-SHA256/SHA512 signatures in `X-Webex-Signature`.'
    ],
    steps: [
      '```',
      "import hmac, hashlib",
      "def valid(raw_body: bytes, signature: str, secret: bytes) -> bool:",
      "    expected = hmac.new(secret, raw_body, hashlib.sha1).hexdigest()",
      "    return hmac.compare_digest(expected, signature or '')",
      '```',
      'Verify before parsing or acting on the body, and reject (for example with 401) when it does not match.'
    ],
    why: [
      'A webhook endpoint that trusts every POST lets anyone trigger your automation, such as a fake "device down" that opens tickets or runs remediation.'
    ],
    pitfalls: [
      'Compute the HMAC over the exact raw bytes received; re-serialising the parsed JSON changes the bytes.',
      'Use `hmac.compare_digest`, not `==`, to avoid timing leaks.',
      'Header names are case-insensitive in HTTP; look them up that way.'
    ],
    related: ['auto-webex', 'auto-secrets', 'auto-sequence-diagrams'],
    links: ['id:au-webhook', 'id:au-webex-webhook', 'id:au-sequence'],
    sources: [
      { title: 'Webex developer blog: Using a webhook secret', url: 'https://developer.webex.com/blog/using-a-webhook-secret' },
      { title: 'Python: hmac module', url: PY + 'hmac.html' }
    ]
  },
  {
    id: 'auto-openapi-oauth', group: 'REST APIs', title: 'OpenAPI specifications and OAuth 2.0 client credentials',
    summary: 'Read machine-readable openapi.yaml contracts and authenticate with short-lived Bearer tokens.',
    keywords: ['openapi', 'swagger', 'openapi.yaml', 'oauth', 'oauth2', 'client_credentials', 'access_token', 'bearer', 'token_expired', 'refresh', '401'],
    what: [
      'An **OpenAPI** file (`openapi.yaml` / JSON) documents an API’s server base URLs, endpoints, parameters, response schemas and security schemes in a format both humans and scripts can parse.',
      '**OAuth 2.0 Client Credentials** lets an automation script exchange its `client_id` and `client_secret` at `tokenUrl` for a short-lived `access_token`, then refresh automatically when the server answers `401`.'
    ],
    how: [
      '- Parse `openapi.yaml` with `yaml.safe_load()` to extract `servers[0]["url"]`, security scheme `tokenUrl`, and path templates rather than hard-coding URLs.',
      '- `POST` form-encoded `grant_type=client_credentials`, `client_id`, and `client_secret` (`data={...}`, not JSON if the auth server expects form data) to receive `{"access_token": ..., "expires_in": ...}`.',
      '- Cache the token across requests and wrap `GET`/`POST` calls so a `401` refreshes the token once and retries cleanly.'
    ],
    steps: [
      '```',
      'spec = yaml.safe_load(open("openapi.yaml"))',
      'tok = requests.post(token_url, data={"grant_type": "client_credentials", "client_id": cid, "client_secret": csec}).json()["access_token"]',
      'r = requests.get(deployments_url, headers={"Authorization": f"Bearer {tok}"})',
      'if r.status_code == 401:',
      '    # refresh token and retry once',
      '```',
      'Keep `client_id` and `client_secret` in environment variables (`os.environ`), never in `openapi.yaml` or Python files.'
    ],
    why: [
      'Short-lived OAuth tokens limit damage if leaked, while OpenAPI contracts keep client URLs and parameter names aligned with API changes.'
    ],
    pitfalls: [
      'Sending `json={...}` to a token endpoint that expects `application/x-www-form-urlencoded` (`data={...}`) causes HTTP 415 or 400.',
      'Not handling token expiry (`401 token_expired`) makes cron jobs and daemons fail halfway through a run.'
    ],
    related: ['auto-api-auth', 'auto-yaml', 'auto-requests'],
    links: ['id:au-openapi-oauth'],
    sources: [
      { title: 'OpenAPI Specification v3', url: 'https://spec.openapis.org/oas/latest.html' },
      { title: 'RFC 6749: OAuth 2.0 Client Credentials Grant', url: 'https://www.rfc-editor.org/rfc/rfc6749#section-4.4' }
    ]
  },
  {
    id: 'auto-rpc', group: 'REST APIs', title: 'JSON-RPC 2.0 and RPC batch calls',
    summary: 'Invoke remote methods over one POST endpoint, batch requests, and match answers by id.',
    keywords: ['rpc', 'json-rpc', 'jsonrpc', 'grpc', 'xml-rpc', 'protobuf', 'batch', 'method', 'params', 'error object', 'system.ping'],
    what: [
      'An **RPC** (Remote Procedure Call) API sends a `method` name and `params` to a single endpoint instead of navigating REST resource URLs. **JSON-RPC 2.0** sends lightweight JSON envelopes over HTTP, while **gRPC** sends binary **Protocol Buffers** over HTTP/2.'
    ],
    how: [
      '- Each JSON-RPC 2.0 request carries `{"jsonrpc": "2.0", "method": "device.checkPort", "params": {...}, "id": 1}`.',
      '- Send a JSON **array** of request objects to execute a **batch** in one HTTP `POST`, matching responses by `"id"`.',
      '- Transport vs. procedure status: JSON-RPC returns **HTTP 200** when the envelope parses cleanly—always inspect `"error"` vs. `"result"` on every response item.'
    ],
    steps: [
      '```',
      'batch = [{"jsonrpc": "2.0", "method": "device.checkPort", "params": {"device": "bgy-dist-01", "port": "Gi1/0/24"}, "id": 1}]',
      'r = requests.post(URL, headers={"X-API-Key": key}, json=batch)',
      'for item in r.json():',
      '    print(item["error"] if "error" in item else item["result"])',
      '```'
    ],
    why: [
      'Batching RPC diagnostics checks dozens of ports or controller actions in a single round trip without brittle URL proliferation.'
    ],
    pitfalls: [
      'Assuming HTTP 200 means every call in a batch succeeded—always check `"error" in item` (for instance `-32002 Unknown port`).',
      'Omitting `"jsonrpc": "2.0"` or reusing non-unique `"id"` values in a batch.'
    ],
    related: ['auto-graphql', 'auto-rest', 'auto-concurrency'],
    links: ['id:au-rpc'],
    sources: [
      { title: 'JSON-RPC 2.0 Specification', url: 'https://www.jsonrpc.org/specification' },
      { title: 'gRPC Introduction', url: 'https://grpc.io/docs/what-is-grpc/introduction/' }
    ]
  },
  {
    id: 'auto-graphql', group: 'REST APIs', title: 'GraphQL vs. REST and RPC',
    summary: 'Query the exact fields and nested relationships you need from one endpoint.',
    keywords: ['graphql', 'query', 'schema', 'over-fetching', 'under-fetching', 'variables', 'rest', 'rpc', 'json-rpc', 'grpc'],
    what: [
      '**GraphQL** is an API query language over HTTP (`POST /graphql`) backed by a strongly typed schema. Instead of exposing separate URLs per resource like **REST** or calling remote action verbs like **RPC** (`JSON-RPC`, `gRPC`), a GraphQL client sends a query describing the exact JSON tree it wants back.'
    ],
    how: [
      '- Ask only for the fields you actually use—no **over-fetching** unused attributes.',
      '- Traverse nested relationships (`sites { code devices(status: "offline") { name model } }`) in **one** request—no **under-fetching** N+1 follow-up calls.',
      '- Pass dynamic filter arguments using typed `$variables` in the POST payload (`{"query": ..., "variables": {...}}`).',
      '- Remember GraphQL usually returns **HTTP 200** even when a query fails validation or resolution; always check whether `"errors"` is present in the JSON body alongside `"data"`.'
    ],
    steps: [
      '```',
      'query = "query ($st: String) { sites { code devices(status: $st) { name model } } }"',
      'r = requests.post(f"{BASE}/graphql", headers=H,',
      '                  json={"query": query, "variables": {"st": "offline"}}, timeout=10)',
      'r.raise_for_status()',
      'payload = r.json()',
      'if payload.get("errors"):',
      '    raise RuntimeError(payload["errors"])',
      '```',
      '1. Pick REST for resource CRUD & caching, RPC for command verbs, and GraphQL when nested graph reads would otherwise take many REST round trips.'
    ],
    why: [
      'Combining site ownership and per-device operational health in REST often takes multiple paged calls (`under-fetching`) returning huge payloads (`over-fetching`). GraphQL collapses those lookups into one tailored response.'
    ],
    pitfalls: [
      'Checking only `r.raise_for_status()` and forgetting to check `payload.get("errors")` on a `200 OK` GraphQL response.',
      'Interpolating Python f-strings directly into a GraphQL query string instead of passing typed `variables`.'
    ],
    related: ['auto-rest', 'auto-requests', 'auto-http-status'],
    links: ['id:au-graphql'],
    sources: [{ title: 'GraphQL: Introduction to queries', url: 'https://graphql.org/learn/queries/' }]
  },
  // ---------------- Cisco platforms ----------------
  {
    id: 'auto-meraki', group: 'Cisco platforms', title: 'Meraki Dashboard API',
    summary: 'The cloud API behind the Meraki dashboard: organizations, networks, devices, clients and tags.',
    keywords: ['meraki', 'dashboard api', 'organization', 'network', 'device', 'client', 'serial', 'tags', 'api.meraki.com'],
    what: [
      'Meraki devices are managed from the cloud dashboard, and the dashboard’s functions are available through the Dashboard API (v1). Its base URI is `https://api.meraki.com/api/v1` for most regions; Meraki documents different base URIs for some countries.'
    ],
    how: [
      'The hierarchy is **organization → network → device**. You usually start with `GET /organizations` to find the organization ID, then list its networks and devices, then drill into one network’s clients or one device by serial number.',
      'Authenticate with `Authorization: Bearer <API key>`. Lists are paged, and requests are rate-limited per organization.',
      'Changes use the same resources: for example, a device’s name, address or `tags` are updated with `PUT /devices/{serial}`. Read the endpoint’s reference for which fields it accepts.'
    ],
    steps: [
      '1. `GET /organizations` → pick the org ID.',
      '2. `GET /organizations/{orgId}/networks` → pick the network.',
      '3. `GET /networks/{networkId}/clients` with `timespan` and `perPage` → follow pagination.',
      '4. Sort or filter the results in Python.'
    ],
    why: [
      'With hundreds of sites, questions such as "which devices are offline?" or "who uses the most bandwidth?" are a short script instead of an afternoon of clicking.'
    ],
    pitfalls: [
      'Endpoints differ in their parameter limits (for example the allowed `timespan`); check each one in the reference.',
      'Write operations act on production networks; test against a sandbox first.',
      'Respect the shared rate limit in bulk scripts.'
    ],
    related: ['auto-api-auth', 'auto-pagination', 'auto-rate-limit', 'auto-concurrency'],
    links: ['id:au-first-get', 'id:au-paging', 'id:au-ratelimit', 'id:au-clients', 'id:au-tags', 'id:au-meraki-vlans', 'id:au-concurrent'],
    sources: [{ title: 'Meraki Dashboard API v1', url: 'https://developer.cisco.com/meraki/api-v1/' }]
  },
  {
    id: 'auto-catalyst-center', group: 'Cisco platforms', title: 'Catalyst Center (formerly DNA Center) API',
    summary: 'Ask the campus controller for inventory, health and tasks instead of logging in to each switch.',
    keywords: ['catalyst center', 'dna center', 'dnac', 'intent api', 'x-auth-token', 'network-device', 'inventory', 'controller', 'sdn'],
    what: [
      'Catalyst Center is Cisco’s campus network controller. It already knows every managed device, its software version, reachability and health, and exposes that through its REST **Intent API**.'
    ],
    how: [
      'Sign in with Basic authentication to `POST /dna/system/api/v1/auth/token`; the JSON response contains a `Token`. Send it as the `X-Auth-Token` header on later requests. Cisco’s API reference says the token remains valid for one hour.',
      'Inventory comes from endpoints such as `GET /dna/intent/api/v1/network-device`. Responses wrap results in a `response` field. Many write operations return a task to check later.'
    ],
    steps: [
      '```',
      "tok = requests.post(f'{BASE}/dna/system/api/v1/auth/token', auth=(user, pw), timeout=10).json()['Token']",
      "h = {'X-Auth-Token': tok}",
      "devs = requests.get(f'{BASE}/dna/intent/api/v1/network-device', headers=h, timeout=10).json()['response']",
      '```'
    ],
    why: [
      'A controller gives one consistent answer for the whole network. Scripting against it is faster and safer than screen-scraping CLI output from hundreds of devices.'
    ],
    pitfalls: [
      'Long scripts must handle the token expiring (a 401 means sign in again).',
      'Lab and sandbox controllers often have self-signed certificates; do not disable certificate checks in production code.',
      'Older releases used `/api/system/v1/auth/token`; check the version you target.'
    ],
    related: ['auto-api-auth', 'auto-async-jobs', 'auto-planes'],
    links: ['id:au-catc', 'id:au-catc-task'],
    sources: [{ title: 'Catalyst Center API: Authentication', url: 'https://developer.cisco.com/docs/catalyst-center/authentication/' }]
  },
  {
    id: 'auto-webex', group: 'Cisco platforms', title: 'Webex messaging API and ChatOps',
    summary: 'Post alerts and reports to a Webex space from a script or bot.',
    keywords: ['webex', 'chatops', 'bot', 'room', 'space', 'message', 'markdown', 'roomid', 'webexapis', 'webexpythonsdk', 'notification'],
    what: [
      '**ChatOps** brings operations into team chat: scripts post alerts and results to a space, and bots can take commands. Webex exposes rooms (spaces), memberships, messages and webhooks through its REST API at `https://webexapis.com/v1/`.'
    ],
    how: [
      'Authenticate with `Authorization: Bearer <access token>` (a bot token for automations).',
      'Find the room ID with `GET /v1/rooms`, then `POST /v1/messages` with `roomId` and `text` or `markdown`.',
      'Cisco’s Python SDK for this API is `webexpythonsdk`, the successor of `webexteamssdk`; plain `requests` works just as well.'
    ],
    steps: [
      '```',
      "h = {'Authorization': f'Bearer {token}'}",
      "rooms = requests.get('https://webexapis.com/v1/rooms', headers=h, timeout=10).json()['items']",
      "room = next(r for r in rooms if r['title'] == 'NetOps Alerts')",
      "requests.post('https://webexapis.com/v1/messages', headers=h,",
      "              json={'roomId': room['id'], 'markdown': '**MXP**: 2 switches offline'}, timeout=10)",
      '```'
    ],
    why: [
      'Alerts that land where the team already talks get seen and discussed; a script that also posts its own results leaves a visible record.'
    ],
    pitfalls: [
      'A bot can only post to spaces it is a member of.',
      'Room titles are not unique; prefer storing the room ID once found.',
      'Do not post secrets or customer data to chat spaces.'
    ],
    related: ['auto-webhooks', 'auto-rest', 'auto-cisco-apis'],
    links: ['id:au-webex', 'id:au-webhook', 'id:au-webex-webhook'],
    sources: [{ title: 'Webex for Developers: REST API basics', url: 'https://developer.webex.com/docs/basics' }]
  },
  {
    id: 'auto-cisco-apis', group: 'Cisco platforms', title: 'Cisco domain APIs, SDKs and DevNet resources',
    summary: 'Compute, Collaboration and Security APIs, vendor SDKs, and where DevNet lets you test them.',
    keywords: ['cisco', 'sdk', 'devnet', 'sandbox', 'learning labs', 'code exchange', 'intersight', 'ucsm', 'axl', 'uds', 'xapi', 'ise', 'ers', 'pxgrid', 'fmc', 'umbrella'],
    what: [
      'Beyond campus networking, Cisco exposes domain-specific APIs across Compute (**Intersight** SaaS REST API and on-prem **UCS Manager** XML API), Collaboration (**CUCM AXL** SOAP provisioning, **UDS** REST directory, **Webex REST** and **RoomOS xAPI**), and Security (**ISE ERS** CRUD, **pxGrid** context exchange, **FMC** firewall REST API, **Umbrella** and **XDR**).'
    ],
    how: [
      '- **Vendor SDKs** (such as `meraki`, `dnacentersdk`, `webexpythonsdk`) wrap the exact same HTTPS APIs in Python objects, handling pagination links, token refresh and 429 retries—you still supply valid credentials and network reachability.',
      '- **Cisco DevNet Sandbox** provides free live and virtual testbeds; **Learning Labs** offer guided walkthroughs; **Code Exchange** curates open-source sample repositories.'
    ],
    steps: [
      '1. Match the requirement to the domain API (for example AXL to add CUCM phones, ISE ERS to update endpoint groups, pxGrid to share threat events).',
      '2. Pick an official SDK if one reduces paging/retry boilerplate, or `requests` when you need thin control.',
      '3. Reserve a DevNet Sandbox before running write scripts against production.'
    ],
    why: [
      'Picking the wrong API or rebuilding pagination and backoff by hand wastes time and invites bugs against shared controllers.'
    ],
    pitfalls: [
      'Confusing CUCM AXL (SOAP/XML provisioning writes) with UDS (REST user directory reads).',
      'Assuming an SDK bypasses HTTPS, authentication or controller rate limits.',
      'Treating DevNet Code Exchange samples as production-ready without security review.'
    ],
    related: ['auto-meraki', 'auto-catalyst-center', 'auto-webex', 'auto-requests'],
    links: ['id:au-cisco-apis', 'id:au-concurrent'],
    sources: [{ title: 'Cisco DevNet Developer Center', url: 'https://developer.cisco.com/' }]
  },
  {
    id: 'auto-restconf', group: 'Model-driven programmability', title: 'RESTCONF',
    summary: 'The router’s YANG data as REST resources: GET to read, PATCH/PUT to change.',
    keywords: ['restconf', 'rfc 8040', 'yang-data+json', 'yang-data+xml', '/restconf/data', 'ietf-interfaces', 'ios xe', 'patch', 'put'],
    what: [
      'RESTCONF (RFC 8040) is an HTTP API for network devices. Instead of typing CLI commands, you read and write the device’s configuration and state as structured data defined by YANG models.'
    ],
    how: [
      'Resources live under `/restconf/data/`, with the path following the YANG model, e.g. `/restconf/data/ietf-interfaces:interfaces/interface=GigabitEthernet1`.',
      'The media types are `application/yang-data+json` and `application/yang-data+xml`; send them in `Accept` (and `Content-Type` for bodies). Wrong ones give 406 or 415.',
      'Per RFC 8040: a plain PATCH merges your fields and returns 200 (with a body) or 204 (without); PUT creates (201) or replaces (204) a resource; POST creates a child resource (201) or answers 409 (`data-exists`). Errors come back in an `ietf-restconf:errors` structure.'
    ],
    steps: [
      '```',
      "h = {'Accept': 'application/yang-data+json', 'Content-Type': 'application/yang-data+json'}",
      "url = f'https://{host}/restconf/data/ietf-interfaces:interfaces/interface=GigabitEthernet2'",
      "r = requests.patch(url, auth=(user, pw), headers=h, json={'ietf-interfaces:interface': {'name': 'GigabitEthernet2', 'enabled': True}}, timeout=10)",
      "print(r.status_code)",
      '```'
    ],
    why: [
      'Structured data does not break when the CLI output format changes, and the same request works on every device that implements the model.'
    ],
    pitfalls: [
      'Interface names in a URL must be URL-encoded if they contain `/` (e.g. `GigabitEthernet1%2F0%2F1`).',
      'PUT replaces the whole resource; use PATCH to change one leaf.',
      'The JSON body’s top-level key includes the module name (`ietf-interfaces:interface`).'
    ],
    related: ['auto-yang', 'auto-netconf', 'auto-http-status'],
    links: ['id:au-restconf-get', 'id:au-restconf-patch', 'id:au-restconf-crud', 'id:au-yang'],
    sources: [{ title: 'RFC 8040: RESTCONF Protocol', url: 'https://www.rfc-editor.org/rfc/rfc8040' }]
  },
  {
    id: 'auto-yang', group: 'Model-driven programmability', title: 'YANG data models',
    summary: 'The schema that says which configuration and state data a device has, and its types.',
    keywords: ['yang', 'model', 'module', 'container', 'list', 'leaf', 'leaf-list', 'key', 'pyang', 'rfc 7950', 'ietf-interfaces', 'openconfig'],
    what: [
      'YANG (RFC 7950) is a language for modelling configuration data, state data, RPCs and notifications. NETCONF and RESTCONF use YANG models to define exactly what you can read and write.'
    ],
    how: [
      '- A **module** has a name and namespace (e.g. `ietf-interfaces`).',
      '- A **container** groups related nodes; a **list** is a set of entries identified by a **key** (an interface list keyed by `name`).',
      '- A **leaf** holds one value with a type (`string`, `boolean`, `uint32`, enumerations); a **leaf-list** holds several.',
      '- `config false` marks operational state that you can read but not set.',
      'The tree you see in `pyang -f tree` maps directly to RESTCONF URLs and JSON/XML payloads.'
    ],
    steps: [
      '1. Find the model the device supports (IETF, OpenConfig or vendor-native).',
      '2. Read its tree: container → list (and its key) → leaves.',
      '3. Build the URL from the path and the payload from the leaves you set, using their types (e.g. `true`, not `"true"`).'
    ],
    why: [
      'The model is the contract: if you can read the tree, you can write a correct payload without guessing, and validation errors make sense.'
    ],
    pitfalls: [
      'Putting a value of the wrong type (a string where a boolean is expected) is rejected.',
      'Trying to write a `config false` leaf fails; it is read-only state.',
      'List entries need their key in the URL or payload.'
    ],
    related: ['auto-restconf', 'auto-netconf', 'auto-xml'],
    links: ['id:au-yang', 'id:au-restconf-get'],
    sources: [{ title: 'RFC 7950: The YANG 1.1 Data Modeling Language', url: 'https://www.rfc-editor.org/rfc/rfc7950' }]
  },
  {
    id: 'auto-netconf', group: 'Model-driven programmability', title: 'NETCONF',
    summary: 'An XML-over-SSH protocol to read and change device configuration, with datastores.',
    keywords: ['netconf', 'rfc 6241', 'ncclient', 'get-config', 'edit-config', 'rpc', 'rpc-reply', 'running', 'candidate', 'startup', 'datastore', '830', 'commit'],
    what: [
      'NETCONF (RFC 6241) is a network management protocol. A client sends XML RPCs over a secure transport (usually SSH, port 830) and the device replies with `<rpc-reply>`.'
    ],
    how: [
      'Base operations include `get`, `get-config`, `edit-config`, `copy-config`, `delete-config`, `lock`, `unlock`, `close-session` and `kill-session`.',
      'Configuration lives in **datastores**: `running` always exists; `candidate` (an optional capability) lets you prepare changes and commit them together; `startup` exists on devices that keep a separate boot configuration.',
      'In Python, the `ncclient` library opens the session and sends RPCs; replies are XML you parse with namespaces.'
    ],
    steps: [
      '```',
      "from ncclient import manager",
      "with manager.connect(host=h, port=830, username=u, password=p, hostkey_verify=False) as m:",
      "    reply = m.get_config(source='running')",
      '```',
      'This lab cannot open SSH sessions, so its NETCONF mission gives you a saved `<rpc-reply>` to parse.'
    ],
    why: [
      'NETCONF adds what CLI scripting lacks: structured data, locking, and (with a candidate datastore) changes that apply all together or not at all.'
    ],
    pitfalls: [
      'Replies are namespaced XML; a search without the namespace finds nothing.',
      '`hostkey_verify=False` is for labs only.',
      'Lock the datastore when several tools might change it at once.'
    ],
    related: ['auto-xml', 'auto-yang', 'auto-restconf', 'auto-ports'],
    links: ['id:au-netconf'],
    sources: [{ title: 'RFC 6241: Network Configuration Protocol (NETCONF)', url: 'https://www.rfc-editor.org/rfc/rfc6241' }]
  },
  // ---------------- Deploying safely ----------------
  {
    id: 'auto-secrets', group: 'Deploying safely', title: 'Keeping secrets out of code',
    summary: 'API keys and passwords belong in environment variables or a vault, never in Git or images.',
    keywords: ['secret', 'secrets', 'password', 'api key', 'token', 'environment variable', 'os.environ', '.env', 'vault', 'leak', 'rotate', 'credential'],
    what: [
      'A secret is anything that grants access: API keys, tokens, passwords, private keys. Keeping secrets out of source code, logs and container images limits who can see them.'
    ],
    how: [
      '- Read secrets at run time: `os.environ["MERAKI_API_KEY"]`, a secrets manager, or the CI system’s protected variables.',
      '- List local secret files such as `.env` in `.gitignore`.',
      '- Never print them; mask them in logs (`key[:4] + "…"`).',
      '- If a secret was committed or logged, assume it is compromised: **rotate it**, then remove it. Deleting the line in a new commit does not remove it from Git history.'
    ],
    steps: [
      '```',
      "import os",
      "key = os.environ.get('MERAKI_API_KEY')",
      "if not key:",
      "    raise SystemExit('Set MERAKI_API_KEY first')",
      '```'
    ],
    why: [
      'Repositories get cloned, shared and sometimes made public; images get pushed to registries; logs get forwarded. A secret in any of them is readable by far more people than intended.'
    ],
    pitfalls: [
      'Printing the request headers while debugging prints the key.',
      'Docker `ARG` and `ENV` values persist in the image (see the Dockerfile topic).',
      'Error messages and exceptions can include URLs with tokens in the query string.'
    ],
    related: ['auto-git-basics', 'auto-docker', 'auto-owasp', 'auto-api-auth'],
    links: ['id:au-secrets', 'id:au-git-first', 'id:au-dockerfile'],
    sources: [{ title: 'Python: os.environ', url: PY + 'os.html#os.environ' }, { title: 'OWASP Top 10', url: 'https://owasp.org/www-project-top-ten/' }]
  },
  {
    id: 'auto-docker', group: 'Deploying safely', title: 'Containers and Dockerfiles',
    summary: 'Package a script with its exact dependencies so it runs the same everywhere.',
    keywords: ['docker', 'container', 'dockerfile', 'image', 'from', 'run', 'copy', 'cmd', 'entrypoint', 'layer', 'build', 'build secret', 'virtual machine'],
    what: [
      'A **container image** bundles an application with its runtime and libraries. A **container** is a running instance of an image, isolated from the host but sharing its kernel, which makes it much lighter than a virtual machine.'
    ],
    how: [
      'A **Dockerfile** is the build recipe; each instruction adds a layer:',
      '- `FROM python:3.12-slim` the base image;',
      '- `WORKDIR /app` the working directory;',
      '- `COPY requirements.txt .` then `RUN pip install -r requirements.txt` the dependencies (copied first so this layer is cached);',
      '- `COPY . .` the code;',
      '- `CMD ["python", "report.py"]` the default command.',
      '`docker build -t report .` builds the image; `docker run --rm -e MERAKI_API_KEY report` runs it, passing the secret at run time.'
    ],
    steps: [
      'Docker’s documentation says build arguments and environment variables are unsuitable for secrets because they persist in the final image. For a secret needed during the build, use a secret mount: `docker build --secret id=token,src=token.txt .` with `RUN --mount=type=secret,id=token ...`.'
    ],
    why: [
      'A container image is a repeatable unit: the same image runs on your laptop, in CI and in production, which removes "works on my machine" problems.'
    ],
    pitfalls: [
      '`ENV API_KEY=...` or `ARG` with a secret leaves it readable in the image.',
      '`COPY . .` can copy `.env` and `.git` into the image; use a `.dockerignore`.',
      'Unpinned base images (`latest`) change under you; pin versions.'
    ],
    related: ['auto-secrets', 'auto-cicd'],
    links: ['id:au-dockerfile'],
    sources: [{ title: 'Dockerfile reference', url: 'https://docs.docker.com/reference/dockerfile/' }, { title: 'Docker: Build secrets', url: 'https://docs.docker.com/build/building/secrets/' }]
  },
  {
    id: 'auto-cicd', group: 'Deploying safely', title: 'CI/CD pipelines',
    summary: 'Every push is tested automatically; deployment happens only after the tests pass.',
    keywords: ['ci', 'cd', 'ci/cd', 'pipeline', 'continuous integration', 'continuous delivery', 'continuous deployment', 'gitlab-ci', '.gitlab-ci.yml', 'github actions', 'jenkins', 'stage', 'job', 'manual', 'rules'],
    what: [
      '**Continuous integration** runs the build and tests on every push. **Continuous delivery/deployment** then releases what passed: delivery leaves the final step to a person, deployment releases automatically.'
    ],
    how: [
      'A pipeline is defined in a file in the repository. In GitLab it is `.gitlab-ci.yml`:',
      '- `stages:` lists the stages in order (for example `test`, then `deploy`);',
      '- each job names its `stage` and the `script` commands to run;',
      '- jobs in a later stage start only when the earlier stage succeeds;',
      '- `rules:` decide when a job runs; `when: manual` inside a rule makes it wait for someone to start it.'
    ],
    steps: [
      '```',
      'stages: [test, deploy]',
      'unit-tests:',
      '  stage: test',
      '  script: python -m unittest',
      'deploy-configs:',
      '  stage: deploy',
      '  script: python deploy.py',
      '  rules:',
      '    - if: $CI_COMMIT_BRANCH == "main"',
      '      when: manual',
      '```'
    ],
    why: [
      'A pipeline makes "tested before deployed" a rule the system enforces, not a habit people remember. For network changes, that is the difference between catching a bad template in CI and on 300 routers.'
    ],
    pitfalls: [
      'A test stage that cannot fail (errors ignored) gives false confidence.',
      'Store secrets as protected CI variables, not in the YAML.',
      'Running deployment on every branch deploys unreviewed work; restrict it with rules.'
    ],
    related: ['auto-unit-tests', 'auto-yaml', 'auto-git-remotes'],
    links: ['id:au-cicd'],
    sources: [{ title: 'GitLab: CI/CD YAML syntax reference', url: 'https://docs.gitlab.com/ci/yaml/' }]
  },
  {
    id: 'auto-owasp', group: 'Deploying safely', title: 'Application security and the OWASP Top 10',
    summary: 'The most common web application risks: injection, broken access control, exposed data and more.',
    keywords: ['owasp', 'owasp top 10', 'injection', 'sql injection', 'xss', 'cross-site scripting', 'access control', 'csrf', 'security', 'vulnerability', 'input validation', 'tls'],
    what: [
      'The OWASP Top 10 is a widely used awareness list of the most critical web application security risks, published by the OWASP Foundation. Internal tools such as a NetOps portal are web applications too.'
    ],
    how: [
      'The 2025 edition lists: A01 Broken Access Control, A02 Security Misconfiguration, A03 Software Supply Chain Failures, A04 Cryptographic Failures, A05 Injection, A06 Insecure Design, A07 Authentication Failures, A08 Software or Data Integrity Failures, A09 Security Logging and Alerting Failures, A10 Mishandling of Exceptional Conditions.',
      'What the most common ones mean in practice:',
      '- **Broken access control**: users can see or do things they should not (missing authorization checks on the server).',
      '- **Injection**: untrusted input is executed as part of a command or query (SQL, shell, template). Prevent it with parameterised queries and by never building commands from input. Cross-site scripting (XSS) is injection into web pages: escape output.',
      '- **Cryptographic failures**: data sent or stored without proper protection (use TLS, hash passwords with a password-hashing function).',
      '- **Security misconfiguration** and **supply chain failures**: default passwords, debug pages left on, outdated or untrusted libraries.'
    ],
    steps: [
      '1. Treat all input (form fields, API bodies, webhook payloads, device output) as untrusted.',
      '2. Check authorization on every request on the server, not only in the UI.',
      '3. Use parameterised queries and escaping provided by your framework.',
      '4. Keep dependencies updated and secrets out of code.'
    ],
    why: [
      'An automation portal often holds credentials to the whole network. One injection or missing access check there is a network-wide incident.'
    ],
    pitfalls: [
      'Hiding a button is not access control; the API behind it must check too.',
      'Client-side validation is for convenience; validate again on the server.',
      'The list is reissued every few years (the 2025 edition is current as these notes were written); check for a newer one.'
    ],
    related: ['auto-secrets', 'auto-webhooks'],
    links: ['id:au-owasp', 'id:au-sqli'],
    sources: [{ title: 'OWASP Top 10', url: 'https://owasp.org/www-project-top-ten/' }, { title: 'OWASP Top 10:2025', url: 'https://top10.owasp.org/2025/' }]
  },
  {
    id: 'auto-bash', group: 'Deploying safely', title: 'Reading Bash scripts',
    summary: 'Variables, quoting, loops, exit codes and set -e: enough Bash to predict what a script does.',
    keywords: ['bash', 'shell script', 'shebang', 'variable', 'quoting', 'for loop', 'if', 'exit code', '$?', 'set -e', 'pipe', 'redirect', '>', '>>', '&&', '||'],
    what: [
      'Bash scripts glue tools together: run commands in order, loop over files or hosts, and react to success or failure. Much automation is still triggered by a short Bash script in CI or cron.'
    ],
    how: [
      '- `#!/usr/bin/env bash` on line 1 picks the interpreter.',
      '- `NAME=value` sets a variable (no spaces around `=`); `"$NAME"` uses it. Double quotes keep spaces inside one argument.',
      '- Every command returns an exit code: `0` means success. `$?` holds the last one.',
      '- `a && b` runs b only if a succeeded; `a || b` runs b only if a failed.',
      '- `set -e` stops the script at the first failing command (with some exceptions, such as commands tested by `if`); `set -u` treats unset variables as errors.',
      '- `>` overwrites a file, `>>` appends, `|` sends output to the next command.',
      '- `for host in r1 r2; do ...; done` loops.'
    ],
    steps: [
      '```',
      '#!/usr/bin/env bash',
      'set -eu',
      'for site in MXP LIN; do',
      '  python report.py "$site" >> report.txt || echo "failed: $site" >&2',
      'done',
      '```'
    ],
    why: [
      'You will be asked to review or debug scripts you did not write. Knowing how exit codes, quoting and `set -e` interact tells you which lines run and what ends up in the output.'
    ],
    pitfalls: [
      'Unquoted variables split on spaces and expand wildcards.',
      '`>` inside a loop overwrites the file each time; you probably wanted `>>`.',
      'A pipeline’s exit code is the last command’s unless `set -o pipefail` is on.'
    ],
    related: ['auto-cicd'],
    links: ['id:au-bash'],
    sources: [{ title: 'GNU Bash Reference Manual', url: 'https://www.gnu.org/software/bash/manual/bash.html' }]
  },
  // ---------------- Infrastructure as code ----------------
  {
    id: 'auto-iac', group: 'Infrastructure as code', title: 'Infrastructure as code, intent and drift',
    summary: 'Keep the desired state in files, compare it with the network, and fix the difference.',
    keywords: ['infrastructure as code', 'iac', 'desired state', 'intent', 'drift', 'reconcile', 'reconciliation', 'source of truth', 'declarative', 'imperative', 'idempotent'],
    what: [
      '**Infrastructure as code** describes the desired network (VLANs, ACLs, interfaces) in version-controlled files. Tools compare that **intent** with the real state and change only what differs.',
      '**Drift** is when the real state no longer matches the files, usually because of a manual change.'
    ],
    how: [
      '- **Declarative** tools (Terraform, most Ansible modules) take the desired end state and work out the steps.',
      '- **Imperative** scripts list the steps themselves.',
      'Reconciliation is: read the current state, compute the difference from the desired state, apply only the changes needed, and report them. Run twice, it should change nothing the second time (idempotent).'
    ],
    steps: [
      '```',
      "desired = {v['id']: v['name'] for v in intent['vlans']}",
      "actual = {v['id']: v['name'] for v in get_vlans(device)}",
      "to_add = desired.keys() - actual.keys()",
      "to_remove = actual.keys() - desired.keys()",
      "to_rename = {i for i in desired.keys() & actual.keys() if desired[i] != actual[i]}",
      '```'
    ],
    why: [
      'Files in Git give the network an audit trail, review and rollback, and drift detection catches the undocumented change before it causes an outage.'
    ],
    pitfalls: [
      'If people keep changing devices by hand, the files stop being the source of truth.',
      'Deciding whether to remove unknown items automatically is a policy choice; report first.',
      'Apply changes in a safe order (add new rules before removing old ones).'
    ],
    related: ['auto-ansible', 'auto-terraform', 'auto-diff', 'auto-git-basics'],
    links: ['id:au-drift', 'id:au-diff'],
    sources: [{ title: 'Ansible: playbooks (declarative tasks)', url: 'https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_intro.html' }]
  },
  {
    id: 'auto-ansible', group: 'Infrastructure as code', title: 'Ansible playbooks',
    summary: 'YAML playbooks that run idempotent tasks on many hosts over SSH, without agents.',
    keywords: ['ansible', 'playbook', 'play', 'task', 'module', 'inventory', 'hosts', 'idempotent', 'changed', 'ok', 'handler', 'agentless', 'ios_config', 'check mode'],
    what: [
      'Ansible automates configuration across many machines and network devices. It is agentless: it connects over SSH (or an API) from a control node, so nothing is installed on the devices.'
    ],
    how: [
      'The Ansible documentation describes a playbook as an ordered list of plays written in YAML; each play runs one or more tasks, and each task calls a module.',
      '- The **inventory** lists hosts and groups (`[branch_routers]`).',
      '- A play targets hosts: `hosts: branch_routers`.',
      '- Modules are idempotent: they report `ok` when the device is already right and `changed` when they had to change something.',
      '- `--check` (check mode) reports what would change without changing it.'
    ],
    steps: [
      '```',
      '- name: Baseline NTP',
      '  hosts: branch_routers',
      '  gather_facts: false',
      '  tasks:',
      '    - name: Set the NTP server',
      '      cisco.ios.ios_config:',
      '        lines:',
      '          - ntp server 10.0.0.1',
      '```',
      'Run it with `ansible-playbook -i inventory.ini ntp.yml --check` first. This lab does not run Ansible; its mission asks you to predict a playbook’s result.'
    ],
    why: [
      'One reviewed playbook applies the same change to every device the same way, and running it again is safe.'
    ],
    pitfalls: [
      'YAML indentation errors change which task an option belongs to.',
      'A raw command module (`command`, `shell`) is not idempotent; it reports `changed` every time.',
      'Tasks run on all hosts of the play; check the `hosts:` pattern.'
    ],
    related: ['auto-yaml', 'auto-iac', 'auto-terraform', 'auto-jinja2'],
    links: ['id:au-ansible'],
    sources: [{ title: 'Ansible playbooks', url: 'https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_intro.html' }]
  },
  {
    id: 'auto-jinja2', group: 'Infrastructure as code', title: 'Jinja2 configuration templates',
    summary: 'Combine structured YAML variables with reusable `.j2` templates in Python and Ansible.',
    keywords: ['jinja', 'jinja2', 'template', 'render', 'variable', 'filter', 'for', 'if', 'trim_blocks', 'lstrip_blocks', 'ansible template'],
    what: [
      '**Jinja2** is the templating engine used by Python automation scripts and Ansible (`ansible.builtin.template`) to generate consistent CLI configurations or YAML/JSON payloads from structured data.'
    ],
    how: [
      '- `{{ expr }}` evaluates an expression and inserts its value (`{{ hostname }}`).',
      '- `{% ... %}` runs control statements such as `{% for srv in ntp_servers %}...{% endfor %}` and `{% if uplink.shutdown %}...{% else %}...{% endif %}`.',
      '- `{# ... #}` writes comments omitted from the rendered output.',
      '- Pipe values through **filters** such as `{{ v.name | upper }}` or `{{ items | length }}`.',
      '- Configure `Environment(loader=FileSystemLoader("templates"), trim_blocks=True, lstrip_blocks=True)` so `{% ... %}` control lines do not emit blank lines or stray spaces.'
    ],
    steps: [
      '```',
      'from jinja2 import Environment, FileSystemLoader',
      'env = Environment(loader=FileSystemLoader("templates"), trim_blocks=True, lstrip_blocks=True)',
      'tpl = env.get_template("router.j2")',
      'cfg = tpl.render(**router_vars)',
      '```',
      'Keep variables in YAML/Git (`host_vars` / `sites.yaml`) and rendering logic in `.j2` files so every router follows the exact same baseline.'
    ],
    why: [
      'Copy-pasting router configs from spreadsheets invites missing `no shutdown` commands and inconsistent NTP or VLAN blocks across sites.'
    ],
    pitfalls: [
      'Confusing `{{ }}` (print value) with `{% %}` (loops and conditionals).',
      'Leaving `trim_blocks` and `lstrip_blocks` off creates jagged indentation and extra blank lines in rendered IOS configs.',
      'Skipping checks for unrendered tags or missing variables when a template fails silently (or using `StrictUndefined` in Python).'
    ],
    related: ['auto-yaml', 'auto-ansible', 'auto-iac'],
    links: ['id:au-jinja'],
    sources: [{ title: 'Jinja2 Template Designer Documentation', url: 'https://jinja.palletsprojects.com/en/stable/templates/' }]
  },
  {
    id: 'auto-terraform', group: 'Infrastructure as code', title: 'Terraform plans',
    summary: 'Read a plan before applying it: + create, - destroy, ~ update, -/+ replace.',
    keywords: ['terraform', 'plan', 'apply', 'state', 'provider', 'resource', 'hcl', 'destroy', 'replace', 'create', 'update in-place', '-/+'],
    what: [
      'Terraform manages infrastructure declaratively. You describe resources in HCL files; Terraform compares them with its **state** (what it created before) and the real infrastructure, then proposes a **plan**.'
    ],
    how: [
      '`terraform plan` shows the proposed changes; `terraform apply` carries them out. HashiCorp’s plan reference describes the symbols:',
      '- `+` create;',
      '- `-` destroy;',
      '- `~` update in place;',
      '- `-/+` destroy and then re-create (replace).',
      'Some attribute changes cannot be made in place and force a replacement; the plan marks them.'
    ],
    steps: [
      '1. Run `terraform plan` (in CI, save it with `-out`).',
      '2. Read the summary line (how many to add, change, destroy) and every `-` and `-/+`.',
      '3. Ask why each destroy or replace happens before approving `terraform apply`.'
    ],
    why: [
      'A replace on a firewall or a VPN gateway means downtime. The plan is your last chance to catch it.'
    ],
    pitfalls: [
      'Renaming a resource in code can look like destroy-and-create.',
      'Changes made outside Terraform show up as differences on the next plan.',
      'State files can contain secrets; store them securely.'
    ],
    related: ['auto-iac', 'auto-ansible', 'auto-diff'],
    links: ['id:au-terraform'],
    sources: [{ title: 'terraform plan command reference', url: 'https://developer.hashicorp.com/terraform/cli/commands/plan' }]
  },
  {
    id: 'auto-diff', group: 'Infrastructure as code', title: 'Reading a unified diff',
    summary: 'What - , + and @@ mean in a change review.',
    keywords: ['diff', 'unified diff', 'diff -u', 'git diff', 'patch', 'hunk', '@@', 'change review', 'pull request', 'merge request'],
    what: [
      'A unified diff shows the difference between two versions of a file. It is what `git diff`, pull requests and `diff -u` show, and what reviewers approve.'
    ],
    how: [
      '- `--- a/file` is the old version, `+++ b/file` the new one.',
      '- Each change is a **hunk** starting `@@ -start,count +start,count @@`: where it begins and how many lines it covers in the old and new file.',
      '- Lines starting with a space are unchanged context; `-` lines were removed; `+` lines were added. A changed line appears as a `-` line followed by a `+` line.'
    ],
    steps: [
      '```',
      '@@ -3,3 +3,4 @@',
      ' permit tcp any host 10.1.1.10 eq 443',
      '-permit tcp any any eq 22',
      '+permit tcp 10.9.0.0 0.0.0.255 any eq 22',
      '+deny   tcp any any eq 22 log',
      ' deny   ip any any',
      '```',
      'Read it as the new file: which rules are added, which removed, and does the order still do what you intend?'
    ],
    why: [
      'Most network changes in an automated shop are approved as a diff. Misreading one line of an ACL diff can open or close access for everyone.'
    ],
    pitfalls: [
      'Context lines are not changes, even if they look important.',
      'Whitespace-only changes can hide in diffs; check them.',
      'For ACLs, order matters: an added line’s position is part of the change.'
    ],
    related: ['auto-iac', 'auto-git-branches'],
    links: ['id:au-diff'],
    sources: [{ title: 'GNU diffutils: Detailed description of unified format', url: 'https://www.gnu.org/software/diffutils/manual/html_node/Detailed-Unified.html' }]
  },
  {
    id: 'auto-sequence-diagrams', group: 'Infrastructure as code', title: 'Sequence diagrams',
    summary: 'Follow who calls whom, in what order, in an API workflow.',
    keywords: ['sequence diagram', 'uml', 'mermaid', 'plantuml', 'lifeline', 'message', 'workflow', 'flow', 'arrow'],
    what: [
      'A sequence diagram shows the participants of a workflow (script, API, controller, webhook receiver) as vertical lifelines and the messages between them as arrows, top to bottom in time order.'
    ],
    how: [
      '- Solid arrows are requests; dashed arrows are replies (in Mermaid, `->>` and `-->>`).',
      '- A message from a system to your endpoint, rather than from your script, is a callback such as a webhook.',
      '- Boxes such as `loop` and `alt` show repetition (polling) and alternatives (success or error).'
    ],
    steps: [
      '```',
      'sequenceDiagram',
      '  Script->>API: POST /jobs',
      '  API-->>Script: 202 Accepted (jobId)',
      '  loop until done',
      '    Script->>API: GET /jobs/{id}',
      '    API-->>Script: 200 {status}',
      '  end',
      '```'
    ],
    why: [
      'API documentation and design reviews use sequence diagrams to describe authentication, async jobs and webhooks. Reading them tells you which request comes first and who waits for whom.'
    ],
    pitfalls: [
      'Time flows downward; arrows higher up happen first.',
      'An arrow back to the caller is a reply, not a new request.'
    ],
    related: ['auto-async-jobs', 'auto-webhooks', 'auto-api-auth'],
    links: ['id:au-sequence'],
    sources: [{ title: 'Mermaid: Sequence diagrams', url: 'https://mermaid.js.org/syntax/sequenceDiagram.html' }]
  },
  // ---------------- Network fundamentals ----------------
  {
    id: 'auto-subnets', group: 'Network fundamentals', title: 'Subnets and address plans in Python',
    summary: 'Check prefixes, overlaps and gateway addresses with the ipaddress module.',
    keywords: ['subnet', 'subnetting', 'cidr', 'prefix', 'netmask', 'ipaddress', 'ip_network', 'overlap', 'gateway', 'rfc 1918', 'private address', 'vlsm'],
    what: [
      'A subnet is a block of addresses written as network/prefix length, e.g. `10.20.4.0/24`. An address plan gives each site and VLAN its own non-overlapping subnet.'
    ],
    how: [
      'The prefix length says how many leading bits are the network: a /24 leaves 8 host bits = 256 addresses, of which the first (network) and last (broadcast) are not usable by hosts in IPv4, leaving 254.',
      'RFC 1918 reserves `10.0.0.0/8`, `172.16.0.0/12` and `192.168.0.0/16` for private networks.',
      'Python’s `ipaddress` module does the arithmetic: `ip_network("10.20.4.0/24")`, `.num_addresses`, `.overlaps(other)`, `ip_address(a) in network`, `.hosts()`.'
    ],
    steps: [
      '```',
      "import ipaddress, itertools",
      "nets = [ipaddress.ip_network(p) for p in plan]",
      "for a, b in itertools.combinations(nets, 2):",
      "    if a.overlaps(b):",
      "        print('overlap:', a, b)",
      '```',
      '`ip_network("10.20.4.1/24")` raises `ValueError` because host bits are set; pass `strict=False` only when you mean to accept that.'
    ],
    why: [
      'An overlapping subnet or a gateway outside its subnet breaks routing for a whole site. Checking a plan in code catches it before deployment.'
    ],
    pitfalls: [
      'A /31 or /32 behaves differently (point-to-point links and single hosts).',
      'Compare networks as `ip_network` objects, not as strings.',
      'IPv6 uses the same module (`ip_network("2001:db8::/64")`).'
    ],
    related: ['auto-ports', 'auto-planes', 'auto-ipv6'],
    links: ['id:au-subnets'],
    sources: [{ title: 'Python: ipaddress module', url: PY + 'ipaddress.html' }, { title: 'RFC 1918: Address Allocation for Private Internets', url: 'https://www.rfc-editor.org/rfc/rfc1918' }]
  },
  {
    id: 'auto-ipv6', group: 'Network fundamentals', title: 'IPv6 addressing and dual-stack validation',
    summary: 'Validate /48 site blocks, /64 LAN prefixes, fe80::/10 link-local next-hops and overlaps in Python.',
    keywords: ['ipv6', 'dual-stack', 'slaac', '/64', '/48', 'fe80', 'link-local', 'subnet_of', 'is_link_local', 'ipaddress', 'anycast'],
    what: [
      'IPv6 expands addresses to 128 bits written in eight 16-bit hex groups (`::` compresses consecutive zero groups once). Enterprise designs commonly assign a `/48` block per site and **`/64`** prefixes to every VLAN so **SLAAC** (64-bit interface IDs) works.'
    ],
    how: [
      '- `fe80::/10`: **link-local unicast**—automatically assigned on every IPv6 interface, non-routable off the link, and standard as routing next-hops.',
      '- `fc00::/7` (mostly `fd00::/8`): Unique Local Addresses (ULA); `ff00::/8`: multicast; `2001:db8::/32`: documentation.',
      '- IPv6 has **no broadcast address** (Neighbor Discovery uses multicast instead), though the all-zeros interface ID (`prefix::`) is reserved as the **subnet-router anycast** address.',
      '- Python’s `ipaddress` validates IPv6 identically: `vlan.prefixlen == 64`, `vlan.subnet_of(site_block)`, `gw != vlan.network_address`, `nh.is_link_local`, and `vlan.overlaps(other)`.'
    ],
    steps: [
      '```',
      'import ipaddress',
      'site = ipaddress.ip_network("2001:db8:11::/48")',
      'vlan = ipaddress.ip_network("2001:db8:11:10::/64")',
      'nh = ipaddress.ip_address("fe80::1")',
      'assert vlan.prefixlen == 64 and vlan.subnet_of(site) and nh.is_link_local',
      '```',
      'Always audit `/64` prefix boundaries and host-bit cleanliness before generating router interfaces.'
    ],
    why: [
      'Mis-typed `/62` VLAN prefixes break SLAAC, prefixes outside a site’s `/48` break summarization, and overlapping `/64`s cause silent blackholes across dual-stack sites.'
    ],
    pitfalls: [
      'Checking `.broadcast_address` on IPv6—IPv6 subnets have no broadcast address, whereas `net.network_address` (`::`) is the reserved subnet-router anycast address.',
      'Putting host bits in a prefix definition such as `2001:db8:15:20::/56` raises `ValueError` in `ip_network()`.'
    ],
    related: ['auto-subnets', 'auto-ports', 'auto-planes'],
    links: ['id:au-ipv6'],
    sources: [{ title: 'Python: ipaddress module', url: PY + 'ipaddress.html' }, { title: 'RFC 4291: IPv6 Addressing Architecture', url: 'https://www.rfc-editor.org/rfc/rfc4291' }]
  },
  {
    id: 'auto-ports', group: 'Network fundamentals', title: 'Ports, protocols and why a script cannot connect',
    summary: 'Which port each management protocol uses, and how firewalls, NAT and DNS get in the way.',
    keywords: ['port', 'ports', 'tcp', 'udp', 'ssh', '22', 'netconf', '830', 'https', '443', 'http', '80', 'snmp', '161', 'dns', '53', 'firewall', 'nat', 'timeout', 'connection refused', 'iana'],
    what: [
      'Each network service listens on a transport protocol and port. A script that "cannot reach the router" is often blocked at one of these layers rather than broken.'
    ],
    how: [
      'Common well-known ports (IANA registry):',
      '- SSH: TCP 22 · NETCONF over SSH: TCP 830',
      '- HTTPS (REST APIs, RESTCONF): TCP 443 · HTTP: TCP 80',
      '- DNS: UDP/TCP 53 · NTP: UDP 123 · SNMP: UDP 161 (traps to UDP 162) · Syslog: UDP 514',
      'How failures look:',
      '- **connection refused**: the host answered but nothing listens on that port (service off).',
      '- **timeout**: no answer at all, typically a firewall dropping packets or no route.',
      '- **name resolution error**: DNS, before any connection is attempted.',
      '- NAT can make the address you connect to differ from the device’s own address.'
    ],
    steps: [
      '1. Does the name resolve? 2. Is there a route? 3. Does a firewall allow that port? 4. Is the service enabled on the device (e.g. `restconf`, `netconf-yang` on IOS XE)? 5. Then check credentials.'
    ],
    why: [
      'Working through the layers in order turns "it doesn’t work" into one specific fix.'
    ],
    pitfalls: [
      'Ping working says nothing about TCP 443 or 830.',
      'A non-standard port must also appear in the URL (`https://host:8443/`).',
      'Management traffic may be allowed only from a management network.'
    ],
    related: ['auto-planes', 'auto-subnets', 'auto-netconf', 'auto-restconf'],
    links: ['id:au-ports'],
    sources: [{ title: 'IANA: Service name and port number registry', url: 'https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml' }]
  },
  {
    id: 'auto-planes', group: 'Network fundamentals', title: 'Management, control and data planes',
    summary: 'The three jobs of a network device, and which one your automation talks to.',
    keywords: ['management plane', 'control plane', 'data plane', 'forwarding plane', 'plane', 'sdn', 'controller', 'out-of-band', 'oob'],
    what: [
      'A network device does three kinds of work:',
      '- the **data plane** forwards user traffic;',
      '- the **control plane** decides how to forward it (routing protocols such as OSPF and BGP, spanning tree, ARP);',
      '- the **management plane** is how people and tools configure and monitor it (SSH, SNMP, NETCONF, RESTCONF, APIs).'
    ],
    how: [
      'Automation scripts and controllers work through the management plane. Software-defined networking centralises parts of the control plane in a controller, which then programs the devices.',
      'Management traffic is often kept on a separate network (out-of-band) and protected by ACLs, so a script must run from an allowed source.'
    ],
    steps: [
      'When something fails, ask which plane it is: users cannot reach a server (data), a route is missing (control), your script cannot log in or connect (management).'
    ],
    why: [
      'Knowing the plane narrows the search: a management-plane ACL blocking your script does not affect user traffic, and vice versa.'
    ],
    pitfalls: [
      'Overloading the control plane (for example with too many polling requests on the device CPU) can affect routing.',
      'Out-of-band management only helps if the script runs where it can reach that network.'
    ],
    related: ['auto-ports', 'auto-catalyst-center'],
    links: ['id:au-ports'],
    sources: [{ title: 'RFC 7426: SDN Layers and Architecture Terminology', url: 'https://www.rfc-editor.org/rfc/rfc7426' }]
  },
  {
    id: 'auto-sdlc', group: 'Deploying safely', title: 'Software delivery: Waterfall, Agile and Lean',
    summary: 'Compare sequential Waterfall planning, iterative Agile sprints, and waste-cutting Lean flow.',
    keywords: ['agile', 'lean', 'waterfall', 'sdlc', 'software development', 'sprint', 'iteration', 'waste', 'feedback'],
    what: [
      'Software delivery frameworks shape how NetOps teams build and ship automation:',
      '- **Waterfall**: sequential phases (requirements → design → implementation → verification) decided upfront.',
      '- **Agile**: short iterations shipping working increments with frequent stakeholder feedback.',
      '- **Lean**: focuses on smooth end-to-end flow by eliminating waste (queues, handoffs, unused features).'
    ],
    how: [
      '- Pick **Agile** when requirements evolve or APIs need live feedback every sprint.',
      '- Apply **Lean** principles to find bottlenecks in change pipelines—such as weeks spent waiting for manual approvals.',
      '- Reserve strict sequential gates for fixed regulatory deliverables where scope never changes mid-flight.'
    ],
    steps: [
      '1. Deliver a thin vertical slice (e.g. read-only report) in the first sprint against a sandbox.',
      '2. Automate testing and review in CI so feedback arrives in minutes rather than release week.',
      '3. Measure wait queues between commit and production to trim Lean waste.'
    ],
    why: [
      'Building four months of automation against assumptions before calling a router API leads to painful cutover surprises.'
    ],
    pitfalls: [
      'Confusing Agile sprints with skipping design, Git review or unit tests.',
      'Measuring code volume instead of working increments shipped to operators.'
    ],
    related: ['auto-cicd', 'auto-edge-cloud'],
    links: ['id:au-hosting', 'id:au-cicd'],
    sources: [{ title: 'Agile Manifesto', url: 'https://agilemanifesto.org/' }]
  },
  {
    id: 'auto-edge-cloud', group: 'Deploying safely', title: 'Edge compute and cloud hosting models',
    summary: 'Place workloads at the network edge (Cisco IOx), in private, public or hybrid cloud.',
    keywords: ['edge computing', 'iox', 'app hosting', 'hybrid cloud', 'private cloud', 'public cloud', 'container', 'vm', 'deployment'],
    what: [
      '**Edge computing** executes code close to data sources—such as **Cisco IOx** app-hosting containers directly on Catalyst switches or IR routers—to reduce WAN bandwidth and latency.',
      'Cloud deployment models determine who owns and operates infrastructure: **private** (single-organisation), **public** (multi-tenant cloud), or **hybrid** (connecting both).'
    ],
    how: [
      '- Run lightweight collectors and pre-filters in an edge container on a branch switch before forwarding summaries.',
      '- Keep sensitive compliance/PII workloads on private infrastructure while running burst analytics in public cloud over VPN/SD-WAN (**hybrid cloud**).',
      '- Containers share the host kernel (compact, fast start for edge nodes); VMs boot separate guest OS kernels.'
    ],
    steps: [
      '1. Check latency and WAN cost: filter raw camera/scanner frames at the edge.',
      '2. Map compliance boundaries: private on-premises vs elastic public cloud.',
      '3. Package services cleanly in containers so they run identically in CI and edge/cloud targets.'
    ],
    why: [
      'Streaming raw branch telemetry over 4G WAN links saturates uplinks; placing workloads in the right tier controls both cost and reliability.'
    ],
    pitfalls: [
      'Forgetting switch/router CPU and flash limits when deploying containers onto Cisco IOx.',
      'Treating edge hosts as unmanaged boxes instead of patching them through CI/CD.'
    ],
    related: ['auto-docker', 'auto-sdlc'],
    links: ['id:au-hosting', 'id:au-dockerfile'],
    sources: [{ title: 'Cisco IOS XE App Hosting & IOx', url: 'https://developer.cisco.com/docs/iox/' }]
  },
  {
    id: 'auto-cml-telemetry', group: 'Model-driven programmability', title: 'CML simulation, pyATS and streaming telemetry',
    summary: 'Validate topology changes in Cisco Modeling Labs + pyATS, and stream YANG operational data.',
    keywords: ['cml', 'cisco modeling labs', 'pyats', 'genie', 'telemetry', 'mdt', 'gnmi', 'grpc', 'dial-out', 'dial-in', 'config false'],
    what: [
      '**Cisco Modeling Labs (CML)** runs virtual IOS XE/NX-OS topologies so CI pipelines can test automation before touching production. **pyATS / Genie** turns device output into structured Python state and diffs before/after snapshots.',
      '**Model-driven telemetry (MDT)** streams YANG operational data (`config false` / `ro` leaves) over gRPC/gNMI instead of heavy SSH or SNMP polling.'
    ],
    how: [
      '- In CI: spin up the CML virtual lab via API, capture a `pyATS` baseline (`learn bgp interface`), push automation changes, and assert no unexpected diff.',
      '- In **dial-out** telemetry, routers initiate connections to the telemetry collector and push data on a sample cadence or on-change.',
      '- In **dial-in** telemetry (such as gNMI `Subscribe`), the collector connects into the router.'
    ],
    steps: [
      '1. Check the YANG tree: `rw` nodes accept config writes; `ro` (`config false`) nodes report telemetry counters.',
      '2. Test template/RESTCONF changes in CML + pyATS before approving merge-to-main deploys.'
    ],
    why: [
      'Sub-minute SNMP or SSH scraping overloads device CPUs, while untested routing changes cause site outages.'
    ],
    pitfalls: [
      'Confusing dial-out (device → collector) with dial-in (collector → device).',
      'Attempting to write `config false` (`+--ro`) telemetry counters over RESTCONF.'
    ],
    related: ['auto-yang', 'auto-netconf', 'auto-cicd'],
    links: ['id:au-telemetry'],
    sources: [{ title: 'Cisco Modeling Labs API & pyATS', url: 'https://developer.cisco.com/docs/modeling-labs/' }]
  },
  {
    id: 'auto-concurrency', group: 'Infrastructure as code', title: 'Batch endpoints, sessions and parallel execution',
    summary: 'Cut chatty N-call loops using bulk endpoints, Session pooling and bounded concurrency.',
    keywords: ['concurrency', 'parallel', 'sequential', 'threadpool', 'asyncio', 'session', 'requests.session', 'batch', 'latency', '429'],
    what: [
      'Looping sequentially over N devices or networks multiplies round-trip latency (`N * RTT`). You reduce total runtime by calling bulk org-wide endpoints first, reusing HTTP connections with `requests.Session()`, and overlapping remaining independent waits via **bounded** parallel execution (`ThreadPoolExecutor` / `asyncio`).'
    ],
    how: [
      '- Replace per-network loops with org-level collection endpoints (e.g. `GET /organizations/{id}/devices?perPage=50`).',
      '- Instantiate one `requests.Session()` with shared auth headers so TCP/TLS handshakes are reused.',
      '- Against shared cloud controllers (Meraki), cap parallel worker count and obey `429 Retry-After` so concurrent bursts do not fail.'
    ],
    steps: [
      '```',
      'class MerakiClient:',
      '    def __init__(self, key):',
      '        self.s = requests.Session()',
      '        self.s.headers["Authorization"] = f"Bearer {key}"',
      '```',
      '1. Consolidate N calls into paged org endpoints where available. 2. Reuse a `Session()`. 3. Bound concurrency against independent device endpoints.'
    ],
    why: [
      'A script making 120 sequential requests over a WAN link stalls for seconds or triggers rate-limit errors needlessly.'
    ],
    pitfalls: [
      'Launching unbounded threads against a 10 req/s Meraki org instantly triggers 429 failures.',
      'Using parallel requests when call B depends on the response from call A.'
    ],
    related: ['auto-requests', 'auto-rate-limit', 'auto-meraki'],
    links: ['id:au-concurrent'],
    sources: [{ title: 'Requests: Session objects', url: 'https://requests.readthedocs.io/en/latest/user/advanced/' }]
  },
  {
    id: 'auto-switching-mac', group: 'Network fundamentals', title: 'Ethernet MAC addresses, OUIs and 802.1Q trunks',
    summary: 'Audit 48-bit MAC OUIs and trunk native or allowed VLAN mismatches between switches.',
    keywords: ['mac', 'mac address', 'oui', 'vlan', 'trunk', '802.1q', 'native vlan', 'allowed vlans', 'switch', 'layer 2'],
    what: [
      'An **Ethernet MAC address** is 48 bits (12 hex digits); its first 24 bits (first 3 bytes, such as `a4:5e:60`) form the vendor **OUI**.',
      'An **802.1Q trunk** carries frames for multiple VLANs over one switch link; both switches must match on the untagged **native VLAN** and the **allowed VLAN list**.'
    ],
    how: [
      '- Normalise MAC spellings (`AABB.CCDD.EEFF`, `aa-bb-cc-dd-ee-ff`, `aa:bb:cc:dd:ee:ff`) to lowercase hex digits before validating length (12) and slicing the 24-bit OUI.',
      '- On trunks, compare `set(a_allowed) ^ set(b_allowed)` (symmetric difference) and `a_native != b_native` across link pairs.'
    ],
    steps: [
      '```',
      'diff = sorted(set(link["a_allowed"]) ^ set(link["b_allowed"]))',
      'oui = ":".join(digits[i:i+2] for i in range(0, 6, 2))',
      '```'
    ],
    why: [
      'An allowed-VLAN omission silently drops traffic on one VLAN across an otherwise up link, and native VLAN mismatches leak traffic between VLANs.'
    ],
    pitfalls: [
      'Different vendors print MACs with dots, hyphens or colons; strip separators and validate all hex digits before grouping by OUI.',
      'Treating a link as healthy just because Layer 1/interface status is up.'
    ],
    related: ['auto-subnets', 'auto-functions'],
    links: ['id:au-trunks', 'id:au-functions'],
    sources: [{ title: 'IEEE 802.1Q VLAN Bridges Standard', url: 'https://1.ieee802.org/tsn/802-1q/' }]
  }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = T; else g.TopicGuide.register('automation', T);
})(typeof window !== 'undefined' ? window : globalThis);
