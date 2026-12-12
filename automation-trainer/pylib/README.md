# Python libraries for Automation Sysadmin

These pure-Python packages are installed into Pyodide when the Automation tab
starts (see `../lab-core.mjs`). They are the unmodified upstream releases, so
learners use the real `requests` and `yaml` APIs. They are committed because
npm cannot supply them and the site must not depend on a third-party CDN.

| File | Source | SHA-256 | Licence |
|---|---|---|---|
| `requests-2.33.1-py3-none-any.whl` | PyPI | `4e6d1ef462f3626a1f0a0a9c42dd93c63bad33f9f1c1937509b8c5c8718ab56a` | Apache-2.0 |
| `urllib3-2.6.3-py3-none-any.whl` | PyPI | `bf272323e553dfb2e87d9bfd225ca7b0f467b919d7bbd355436d3fd37cb0acd4` | MIT |
| `idna-3.11-py3-none-any.whl` | PyPI | `771a87f49d9defaf64091e6e6fe9c18d4833f140bd19464795bc32d966ca37ea` | BSD-3-Clause |
| `certifi-2026.4.22-py3-none-any.whl` | PyPI | `3cb2210c8f88ba2318d29b0388d1023c8492ff72ecdde4ebdaddbb13a31b1c4a` | MPL-2.0 |
| `charset_normalizer-3.4.7-py3-none-any.whl` | PyPI | `3dce51d0f5e7951f8bb4900c257dad282f49190fdbebecd4ba99bcc41fef404d` | MIT |
| `pyyaml-6.0.3-pure.zip` | built from the PyPI source release `pyyaml-6.0.3.tar.gz` (SHA-256 `d76623373421df22fb4cf8817020cbb7ef15c725b9d5e45f17e189bfc384190f`) | `33fd74bdee6bc37baf3ce27c29fd4672ebc1e62ea8c58aba03ba4bc1539e6241` | MIT |

The versions are the ones listed in the `pyodide-lock.json` of Pyodide 314.0.8
(Python 3.14.2). Each wheel carries its licence in its `.dist-info` folder.

`pyyaml-6.0.3-pure.zip` holds the source release's `lib/yaml` package and its
`LICENSE`, unchanged: PyYAML's optional C accelerator (libyaml) is not
included, so `yaml.__with_libyaml__` is `False` and `yaml.CLoader` is not
available. `yaml.safe_load`, `yaml.safe_dump` and the pure-Python loaders work
as on any other platform.

To update a library, download the new release from PyPI, check its SHA-256,
replace the file, and update this table and `PYLIB` in `../lab-core.mjs`.
