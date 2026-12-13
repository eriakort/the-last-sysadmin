// The Python files the Automation Sysadmin worker fetches at start-up (see
// lab-core.mjs). public-files.js serves exactly these, and the tests check
// that the lists agree.
'use strict';
const PYLIB = [
  'certifi-2026.4.22-py3-none-any.whl',
  'charset_normalizer-3.4.7-py3-none-any.whl',
  'idna-3.11-py3-none-any.whl',
  'urllib3-2.6.3-py3-none-any.whl',
  'requests-2.33.1-py3-none-any.whl',
  'pyyaml-6.0.3-pure.zip',
  'markupsafe-3.0.3-pure.zip',
  'jinja2-3.1.6-py3-none-any.whl',
];
const LAB_PACKAGE = ['__init__.py', 'http.py', 'world.py', 'meraki.py', 'catalyst.py', 'restconf.py', 'webex.py', 'internal.py', 'checks.py', 'mission_checks.py'];
const PUBLIC = [
  ...PYLIB.map(f => 'automation-trainer/pylib/' + f),
  ...LAB_PACKAGE.map(f => 'automation-trainer/py/halcyon_lab/' + f),
];
module.exports = { PYLIB, LAB_PACKAGE, PUBLIC };
