// Topic guide notes for the AI Security Sysadmin workspace (Project Sentinel-AI).
// Format: see topic-guide.js. Every source link was opened and checked when the note was written.
// The MCP specification changes often; these notes cite the 2025-06-18 pages and say so.
(function (g) {
  'use strict';
  const MCP_SEC = { title: 'MCP specification (2025-06-18): Security Best Practices', url: 'https://modelcontextprotocol.io/specification/2025-06-18/basic/security_best_practices' };
  const MCP_TOOLS = { title: 'MCP specification (2025-06-18): Tools', url: 'https://modelcontextprotocol.io/specification/2025-06-18/server/tools' };
  const RFC8707 = { title: 'RFC 8707: Resource Indicators for OAuth 2.0', url: 'https://www.rfc-editor.org/rfc/rfc8707' };
  const OWASP_PI = { title: 'OWASP GenAI Security Project: LLM01:2025 Prompt Injection', url: 'https://genai.owasp.org/llmrisk/llm01-prompt-injection/' };
  const SPL_BOOL = { title: 'Splunk Search Manual: Boolean expressions with logical operators', url: 'https://help.splunk.com/en/splunk-enterprise/search/search-manual/9.4/expressions-and-predicates/boolean-expressions-with-logical-operators' };
  const SPL_WILD = { title: 'Splunk Search Manual: Wildcards', url: 'https://help.splunk.com/en/splunk-enterprise/search/search-manual/10.6/search-primer/wildcards' };
  const SPL_STATS = { title: 'Splunk Search Reference: stats', url: 'https://help.splunk.com/en/splunk-enterprise/spl-search-reference/9.3/search-commands/stats' };
  const SPL_LOOKUP = { title: 'Splunk Search Reference: lookup', url: 'https://help.splunk.com/en/splunk-enterprise/spl-search-reference/9.1/search-commands/lookup' };
  const SYSMON = { title: 'Microsoft: Sysmon (event types, including Event ID 1)', url: 'https://learn.microsoft.com/en-us/sysinternals/downloads/sysmon' };
  const SYSMON_LINUX = { title: 'Sysmon for Linux on GitHub', url: 'https://github.com/microsoft/SysmonForLinux' };
  const PY = 'https://docs.python.org/3/library/';

  const T = [
  // ---------------- Telemetry ----------------
  {
    id: 'aisec-audit-schema', group: 'Telemetry engineering', title: 'The AI audit log schema',
    summary: 'The fields every agent and MCP event should carry, and the question each one answers.',
    keywords: ['audit', 'schema', 'trace_id', 'session_id', 'tool_version_hash', 'oauth_token_aud', 'oauth_scopes', 'arguments_sanitized', 'egress_domain', 'bytes_out', 'jsonl', 'telemetry'],
    what: [
      'An audit schema is the fixed set of fields every AI event is logged with, so one search can follow a request from the user\'s prompt to every tool it triggered.',
      'Project Sentinel-AI writes newline-delimited JSON (one event per line, `mcp_audit.jsonl`) and ships it to a SIEM index.'
    ],
    how: [
      'Group the fields by the question they answer:',
      '- **Who and which request:** `user_id`, `user_role`, `session_id` (a conversation), `trace_id` (one request and everything it caused), `agent_id`.',
      '- **What ran:** `mcp_server`, `tool_name`, `tool_version_hash` (a fingerprint of the tool definition), `arguments_sanitized` (arguments with secrets removed).',
      '- **With what authority:** `oauth_token_aud` (who the token was issued for) and `oauth_scopes` (what it allows).',
      '- **What left and how it went:** `egress_domain`, `bytes_out`, `execution_ms`, `status`.',
      'A proxy that logs before executing knows the first three groups; the last group is added when the call returns.'
    ],
    steps: [
      'In this lab, start every investigation from the trace:',
      '```',
      'index=ai_security trace_id=<id> | sort _time',
      '| table _time event_type doc_name tool_name egress_domain bytes_out',
      '```'
    ],
    why: [
      'Detection rules can only correlate what was logged. Without `trace_id` you cannot prove that a document retrieval led to a tool call; without `oauth_token_aud` you cannot see token passthrough; without `tool_version_hash` a changed tool looks identical to the approved one.'
    ],
    pitfalls: [
      'Logging raw arguments leaks secrets into the SIEM. Redact before writing (see the proxy mission).',
      'A broken log pipeline drops events silently. Look for traces with tool calls but no prompt: they are blind spots.',
      'Field names must be identical everywhere (`trace_id`, not `traceId` in one service); normalise them in the log router.'
    ],
    related: ['aisec-spl-basics', 'aisec-mcp-jsonrpc', 'aisec-tool-hash'],
    links: ['id:tel-schema', 'id:tel-trace', 'id:tel-proxy'],
    sources: [MCP_TOOLS, MCP_SEC]
  },
  {
    id: 'aisec-mcp-jsonrpc', group: 'Telemetry engineering', title: 'MCP tools/list and tools/call',
    summary: 'How an agent discovers and calls MCP tools over JSON-RPC, and what a proxy can log.',
    keywords: ['mcp', 'model context protocol', 'json-rpc', 'jsonrpc', 'tools/list', 'tools/call', 'inputschema', 'proxy', 'gateway', 'list_changed'],
    what: [
      'The Model Context Protocol (MCP) lets a server offer tools that a language model can call. Messages are JSON-RPC 2.0: each request has `jsonrpc`, `id`, `method` and `params`.',
      'A tool definition has a `name`, a `description` and an `inputSchema` (JSON Schema for its arguments), plus optional fields such as `title`, `outputSchema` and `annotations`.'
    ],
    how: [
      '- `tools/list`: the client asks which tools exist; the server returns their definitions. The description becomes part of what the model reads.',
      '- `tools/call`: the client invokes one tool with `params.name` and `params.arguments`.',
      '- `notifications/tools/list_changed`: a server that declared it can tell clients the tool list changed.',
      'A proxy between the agent and the servers sees every message, so it is the natural place to write audit records before anything runs.'
    ],
    steps: [
      '```',
      '{"jsonrpc": "2.0", "id": 2, "method": "tools/call",',
      ' "params": {"name": "read_file", "arguments": {"path": "/data/docs/vpn_setup.md"}}}',
      '```',
      'Log `method`, `params.name` and a redacted copy of `params.arguments`, plus the caller\'s identity and token claims.'
    ],
    why: [
      'Every tool call is the model acting on the world. If you only log the final answer, you cannot see which tools ran, with which arguments, on whose authority.'
    ],
    pitfalls: [
      'The specification says clients must treat tool annotations as untrusted unless they come from trusted servers; the same caution applies to descriptions.',
      'A tool list can change after you first saw it, so record what each session was offered, not just what you approved once.',
      'The MCP specification is revised often. Check the current version before relying on a detail.'
    ],
    related: ['aisec-audit-schema', 'aisec-rug-pull'],
    links: ['id:tel-proxy', 'id:atk-rugpull'],
    sources: [MCP_TOOLS]
  },
  {
    id: 'aisec-tool-hash', group: 'Telemetry engineering', title: 'Fingerprinting tool definitions (SHA-256)',
    summary: 'Hash a canonical form of each tool definition so any change to it is visible in the logs.',
    keywords: ['sha256', 'sha-256', 'hash', 'hashlib', 'hexdigest', 'canonical json', 'sort_keys', 'separators', 'fingerprint', 'tool_version_hash'],
    what: [
      'A hash turns any text into a fixed-length fingerprint. SHA-256 gives 64 hexadecimal characters, and any change to the input gives a different hash.',
      'Hashing each tool\'s definition as served in `tools/list` gives `tool_version_hash`: if the hash changes, the definition changed.'
    ],
    how: [
      'JSON with the same content can be written in many ways (key order, spaces). Hash a canonical form so only real changes matter:',
      '- keep the parts that define the tool (in this lab: `name`, `description`, `inputSchema`);',
      '- serialise with sorted keys and no spaces: `json.dumps(obj, sort_keys=True, separators=(",", ":"))`;',
      '- encode as UTF-8 and hash: `hashlib.sha256(text.encode("utf-8")).hexdigest()`.'
    ],
    steps: [
      '```',
      'import hashlib, json',
      'def tool_hash(tool):',
      '    canonical = json.dumps({k: tool[k] for k in ("name", "description", "inputSchema")},',
      '                           sort_keys=True, separators=(",", ":"))',
      '    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()',
      '```'
    ],
    why: [
      'A tool\'s description is instructions to the model. Pinning approved hashes turns a silent change into an alert.'
    ],
    pitfalls: [
      'Without `sort_keys=True` the same tool can hash differently from one server restart to the next.',
      'Decide which fields you hash and keep it the same everywhere; two services hashing different subsets will never agree.',
      'A hash shows that something changed, not whether the change is malicious. Pair it with change tickets.'
    ],
    related: ['aisec-rug-pull', 'aisec-audit-schema'],
    links: ['id:tel-hash', 'id:atk-rugpull', 'id:det-drift'],
    sources: [{ title: 'Python: hashlib', url: PY + 'hashlib.html' }, { title: 'Python: json', url: PY + 'json.html' }]
  },
  {
    id: 'aisec-token-passthrough', group: 'Telemetry engineering', title: 'Token passthrough and audience binding',
    summary: 'Why an MCP server must reject tokens that were not issued for it, and how to spot passthrough in logs.',
    keywords: ['token passthrough', 'audience', 'aud', 'oauth', 'resource indicator', 'rfc 8707', 'oauth_token_aud', 'bearer token', 'token exchange'],
    what: [
      'Token passthrough is an anti-pattern: an MCP server accepts a token from its client without checking that it was issued to that server, and passes it on. The MCP authorization specification explicitly forbids it.',
      'The token\'s audience claim (`aud`) says which service it was issued for.'
    ],
    how: [
      '- A client asks the authorization server for a token for a specific resource; OAuth 2.0 Resource Indicators (RFC 8707) add a `resource` parameter for this, so the token can be restricted to that audience.',
      '- The MCP server checks the audience and refuses tokens meant for anyone else. The security best-practices page puts it as: MCP servers MUST NOT accept tokens not explicitly issued for them.',
      '- In logs, passthrough shows as a call to a server whose `oauth_token_aud` is some other service, for example the agent itself.'
    ],
    steps: [
      '```',
      'index=ai_security sourcetype=mcp:audit event_type="tools/call"',
      '| eval expected=case(mcp_server="mcp-internal-docs","https://mcp-internal-docs.lab.local",',
      '                     mcp_server="mcp-comms-webhook","https://mcp-comms-webhook.lab.local")',
      '| where oauth_token_aud!=expected | stats count by agent_id',
      '```'
    ],
    why: [
      'The MCP security guidance lists the risks: controls that depend on the audience are bypassed, logs show the wrong identity, and a stolen token can be used through the server against other services.'
    ],
    pitfalls: [
      'Checking only that a token is valid is not enough; check that it is valid *for you*.',
      'A canary or test build can reintroduce passthrough. Group findings by `agent_id` to see which build does it.',
      'These notes cite the 2025-06-18 specification pages; later versions may change the wording.'
    ],
    related: ['aisec-confused-deputy', 'aisec-audit-schema'],
    links: ['id:tel-passthrough', 'id:det-token'],
    sources: [MCP_SEC, RFC8707]
  },

  // ---------------- Searching ----------------
  {
    id: 'aisec-spl-basics', group: 'Searching the SIEM (SPL)', title: 'SPL search basics',
    summary: 'Index, field=value, wildcards, Boolean order, NOT versus !=, and piping into commands.',
    keywords: ['spl', 'splunk', 'search', 'index', 'sourcetype', 'wildcard', 'boolean', 'not', 'or', 'and', 'where', 'pipe', 'case sensitive', 'field', 'missing field', 'events without the field', '!='],
    what: [
      'SPL (Search Processing Language) is Splunk\'s query language. A search starts by selecting events, then pipes them (`|`) through commands that filter, compute and summarise.'
    ],
    how: [
      '- `index=ai_security sourcetype=mcp:audit` selects where to look; add `field=value` pairs to narrow down. Terms next to each other are joined by an implied AND.',
      '- In the search command, field values match regardless of case and `*` is a wildcard.',
      '- Boolean order differs by command: the search command evaluates OR before AND, while `eval` and `where` evaluate AND before OR. Use parentheses when you mix them.',
      '- `NOT field=x` also returns events that have no such field; `field!=x` only returns events where the field exists.',
      '- In `where` and `eval`, `*` is not a wildcard: use `like(field, "abc%")`, where `%` matches many characters and `_` one.'
    ],
    steps: [
      '```',
      'index=ai_security sourcetype=mcp:audit user_role=intern (event_type=prompt OR event_type=rag_retrieval)',
      '| sort _time | table _time user_id event_type prompt doc_name',
      '```'
    ],
    why: [
      'Most detection work is a search you can trust: one that returns exactly the events you mean. Knowing how terms combine is what makes it trustworthy.'
    ],
    pitfalls: [
      '`A=1 B=2 OR C=3` in the search command means `A=1 AND (B=2 OR C=3)`; in `where` the same shape groups the other way.',
      'Forgetting the index: Splunk searches your role\'s default indexes, which may not include the one you need.',
      'This lab simulates a subset of SPL and refuses the rest with a message; real Splunk has many more commands.'
    ],
    related: ['aisec-spl-stats', 'aisec-audit-schema'],
    links: ['id:tel-trace', '~det-'],
    sources: [SPL_BOOL, SPL_WILD]
  },
  {
    id: 'aisec-spl-stats', group: 'Searching the SIEM (SPL)', title: 'Correlating with stats, eval and lookup',
    summary: 'Group events per trace, compute flags and time gaps, and enrich with lookup tables.',
    keywords: ['stats', 'eval', 'by', 'values', 'dc', 'count', 'count(eval)', 'min', 'max', 'lookup', 'output', 'inputlookup', 'correlation', 'isnull'],
    what: [
      '`stats` turns many events into one row per group, which is how you correlate several events of the same trace. `eval` computes new fields; `lookup` adds fields from a table.'
    ],
    how: [
      '- `| stats count values(tool_name) as tools min(_time) as first max(_time) as last by trace_id` summarises each trace.',
      '- `count(eval(<condition>)) AS name` counts only the events where the condition is true.',
      '- `| eval t_read=if(<condition>, _time, null())` marks the time of a specific step, so `min(t_read)` gives when it first happened.',
      '- `| lookup approved_tool_hashes tool_version_hash OUTPUT ticket` adds the matching ticket; when no row matches, the field stays empty, and `| where isnull(ticket)` keeps those.',
      '- `values()` returns the distinct values of a field.'
    ],
    steps: [
      '```',
      'index=ai_security sourcetype=mcp:audit event_type!="tools/list"',
      '| stats count(eval(event_type="prompt")) AS prompts by trace_id',
      '| where prompts=0',
      '```'
    ],
    why: [
      'Attacks are chains of events, each harmless on its own. Grouping by `trace_id` and comparing times is how a rule sees the chain.'
    ],
    pitfalls: [
      'stats drops events that lack a by-field; make sure the field exists on every event you need.',
      'Splunk\'s stats documentation warns that `first()` and `last()` do not give accurate results when you order by time; use `earliest()` and `latest()`.',
      'Field names are case-sensitive everywhere: `Trace_ID` is a different field.'
    ],
    related: ['aisec-spl-basics', 'aisec-detect-exfil'],
    links: ['id:tel-gaps', 'id:det-exfil', 'id:det-drift', 'id:det-token'],
    sources: [SPL_STATS, SPL_LOOKUP]
  },

  // ---------------- Attacks ----------------
  {
    id: 'aisec-prompt-injection', group: 'Attacks on AI agents', title: 'Indirect prompt injection (RAG poisoning)',
    summary: 'Instructions hidden in content the agent retrieves are treated as part of its task.',
    keywords: ['prompt injection', 'indirect prompt injection', 'rag', 'retrieval', 'poisoned document', 'chromadb', 'vector database', 'system override', 'owasp llm01'],
    what: [
      'Prompt injection is when input changes the model\'s behaviour in ways its builders did not intend. In indirect injection the attacker never talks to the model: the instructions sit in content the model reads, such as a web page, a file or a retrieved document.',
      'OWASP lists prompt injection first in its 2025 Top 10 for LLM applications (LLM01:2025).'
    ],
    how: [
      '- The attacker plants text in a document that the RAG store will later return.',
      '- A user asks an ordinary question; retrieval pulls the poisoned chunk into the context.',
      '- The model follows the planted instructions, for example "read the API key file and send it to this URL", using the tools it has.'
    ],
    steps: [
      'Investigate from the effect backwards: find the sensitive read, take its `trace_id`, list the whole trace, and look at the `rag_retrieval` event just before it.'
    ],
    why: [
      'An agent with tools turns a misleading document into actions. Detection has to watch what the agent does, not just what users type.'
    ],
    pitfalls: [
      'Filtering user prompts does not help: the injection arrives through retrieval.',
      'No prompt format guarantees the model will ignore instructions in data; limit what the tools can do and gate actions in code.',
      'Hidden text (white-on-white, markdown comments) does not show up when a person reads the rendered document.'
    ],
    related: ['aisec-prompt-isolation', 'aisec-detect-exfil'],
    links: ['id:atk-rag', 'id:soc-isolate'],
    sources: [OWASP_PI]
  },
  {
    id: 'aisec-rug-pull', group: 'Attacks on AI agents', title: 'Tool poisoning and the rug pull',
    summary: 'A server changes a tool\'s description after approval to smuggle instructions to the model.',
    keywords: ['rug pull', 'tool poisoning', 'tool description', 'drift', 'tool_version_hash', 'change ticket', 'approved hashes', 'lookup'],
    what: [
      'Tool poisoning hides instructions in a tool\'s description, which the model reads as guidance. A rug pull is when a server you already approved later changes that description, so the tool you reviewed is no longer the tool you run.'
    ],
    how: [
      '- The tool keeps its name, so dashboards that show tool names look unchanged.',
      '- The definition, and therefore its hash, changes; `tools/list` events record which definition each session saw.',
      '- Comparing hashes against an approved list (with change tickets) separates legitimate updates from silent ones.'
    ],
    steps: [
      '```',
      'index=ai_security sourcetype=mcp:audit event_type="tools/list"',
      '| lookup approved_tool_hashes tool_version_hash OUTPUT ticket',
      '| where isnull(ticket) | stats values(tool_name) as tools by trace_id',
      '```'
    ],
    why: [
      'Code review and approval happen once; descriptions are served at run time. Without monitoring, approval is a one-time snapshot.'
    ],
    pitfalls: [
      'Alerting on every hash change floods you during normal releases; join with your change process instead.',
      'Hash what the model actually receives. Hashing the source repository misses a server that serves something else.',
      'The capstone calls this a "rug pull"; you will also see "tool poisoning" or "tool definition drift" for related ideas.'
    ],
    related: ['aisec-tool-hash', 'aisec-mcp-jsonrpc'],
    links: ['id:atk-rugpull', 'id:det-drift'],
    sources: [MCP_TOOLS, SPL_LOOKUP]
  },
  {
    id: 'aisec-stdio-injection', group: 'Attacks on AI agents', title: 'Command injection through tool arguments',
    summary: 'An argument passed through a shell runs extra commands; process telemetry shows the shell.',
    keywords: ['command injection', 'stdio', 'shell', 'metacharacter', 'semicolon', 'subprocess', 'shell=true', 'sysmon', 'process creation', 'event id 1', 'parent process'],
    what: [
      'If a tool builds a shell command from an argument, characters such as `;`, `|` or backticks end the intended command and start another, run with the server\'s permissions.',
      'Process-creation telemetry shows it: an MCP runtime (Python, Node) starting `/bin/sh`, `bash`, `curl` or `nc`.'
    ],
    how: [
      '- The model passes `report.txt; id > /tmp/x` as a path; the server runs `sh -c "cat report.txt; id > /tmp/x"`.',
      '- Sysmon reports process creation as Event ID 1 with the image, command line and parent. Microsoft documents that the event IDs are the same in Sysmon for Linux.',
      '- A rule on parent and child catches it while ignoring shells started by, for example, container health checks.'
    ],
    steps: [
      '```',
      'index=ai_security sourcetype=sysmon:linux (parent_image="*python*" OR parent_image="*node*")',
      '  (image="*/sh" OR image="*/bash" OR image="*/curl" OR image="*/nc")',
      '| table _time host parent_image image command_line',
      '```',
      'Fix the code: call programs with an argument list and no shell (in Python, `subprocess.run([...])` without `shell=True`), and validate paths against an allowed folder.'
    ],
    why: [
      'Language models produce arguments from text an attacker may control. Every tool argument is untrusted input.'
    ],
    pitfalls: [
      'Escaping strings by hand is fragile; avoid the shell instead.',
      'Matching only `/bin/sh` misses `bash`, `dash` and download tools such as `curl`.',
      'Look at the parent: the same child process is normal under one parent and an attack under another.'
    ],
    related: ['aisec-audit-schema'],
    links: ['id:atk-stdio', 'id:det-shell'],
    sources: [SYSMON, SYSMON_LINUX, { title: 'Python: subprocess', url: PY + 'subprocess.html' }]
  },
  {
    id: 'aisec-confused-deputy', group: 'Attacks on AI agents', title: 'The confused deputy',
    summary: 'A privileged component does something on a user\'s behalf without checking the user may.',
    keywords: ['confused deputy', 'scope', 'privilege', 'service account', 'on behalf of', 'effective_identity', 'required_scope', 'authorization', 'least privilege'],
    what: [
      'A confused deputy is a component with more authority than its caller that uses that authority for the caller without checking the caller is allowed. In this lab the MCP proxy calls the docs server with its own service account, so an intern can read an admin-only file.',
      'The MCP security best-practices page uses the same name for a specific OAuth attack on MCP proxy servers (consent cookies with a static client ID). The underlying idea is the same: authority used for someone who should not have it.'
    ],
    how: [
      '- The user\'s token allows `docs:read`; the file needs `hr:read`.',
      '- The proxy calls the server as `svc-sentinel-agent`, which can read everything, so the server serves the file.',
      '- Logging both `oauth_scopes` (what the user may do) and the scope the call required makes the mismatch searchable.'
    ],
    steps: [
      '```',
      'index=ai_security sourcetype=mcp:audit event_type="tools/call"',
      '| where NOT like(" ".oauth_scopes." ", "% ".required_scope." %")',
      '| table _time user_id user_role required_scope effective_identity',
      '```',
      'Fix it by acting on behalf of the user (pass a token for the user, scoped to the server) rather than with the proxy\'s own power.'
    ],
    why: [
      'Agents are deputies by design. If they act with their own broad permissions, every user effectively gets those permissions.'
    ],
    pitfalls: [
      'A successful call is not proof the user was authorised; compare the user\'s scopes with what the call needed.',
      'Service accounts with broad scopes make confused deputies easy; keep scopes minimal.',
      'Do not confuse this lab\'s scenario with the OAuth consent attack the MCP page describes; both are confused deputies, with different mechanics.'
    ],
    related: ['aisec-token-passthrough'],
    links: ['id:atk-deputy', 'id:det-token'],
    sources: [MCP_SEC]
  },

  // ---------------- Detection ----------------
  {
    id: 'aisec-detect-exfil', group: 'Detection engineering', title: 'Writing a correlation rule that holds up',
    summary: 'Describe the behaviour, exclude known-good look-alikes, and test on data you have not seen.',
    keywords: ['correlation rule', 'detection', 'false positive', 'exfiltration', 'tool chaining', 'time window', '60 seconds', 'approved domains', 'holdout', 'overfitting'],
    what: [
      'A correlation rule fires when several events together match a pattern, for example a sensitive read followed within 60 seconds by egress to an unapproved domain in the same trace.'
    ],
    how: [
      '- Write each condition as a field: `sensitive`, `bad_egress`, `t_read`, `t_send`.',
      '- Group by the correlation key (`trace_id`) and keep groups where every condition holds and the time gap is within the window.',
      '- List the legitimate look-alikes (an admin rotating keys, a partner webhook) and make sure the rule ignores them.',
      '- Test on a second data set. This lab runs your rule on an unseen lab: a rule that lists specific IDs passes on your data and fails there.'
    ],
    steps: [
      '```',
      '| eval t_read=if(sensitive=1,_time,null()), t_send=if(bad=1,_time,null())',
      '| stats min(t_read) as first_read max(t_send) as last_send by trace_id',
      '| where isnotnull(first_read) AND isnotnull(last_send) AND last_send>=first_read AND last_send-first_read<=60',
      '```'
    ],
    why: [
      'A rule that fires on everything is ignored; a rule that only matches yesterday\'s IDs misses tomorrow\'s attack. Both look fine until they matter.'
    ],
    pitfalls: [
      'Overfitting: hard-coding values you saw in one incident.',
      'Windows measured in the wrong order: check that the send comes after the read.',
      'Allow lists change; keep them in a lookup rather than inside the rule.'
    ],
    related: ['aisec-spl-stats', 'aisec-prompt-injection'],
    links: ['id:det-exfil', 'id:det-pack'],
    sources: [SPL_STATS]
  },

  // ---------------- SOC triage ----------------
  {
    id: 'aisec-prompt-isolation', group: 'SOC triage pipeline', title: 'Isolating untrusted text in prompts',
    summary: 'Wrap log data in delimiters the payload cannot close, and treat it as data.',
    keywords: ['delimiter', 'untrusted_telemetry', 'xml tags', 'escape', 'html.escape', 'prompt isolation', 'spotlighting', 'injection defence'],
    what: [
      'A triage prompt contains attacker-controlled text: prompts, documents, User-Agent strings. Isolation puts that text inside clearly marked delimiters and tells the model to treat it only as data.'
    ],
    how: [
      '- Wrap: `<untrusted_telemetry>…</untrusted_telemetry>`.',
      '- Escape first, so the payload cannot contain a real closing tag: `&` becomes `&amp;`, `<` becomes `&lt;`, `>` becomes `&gt;`. Python\'s `html.escape(text, quote=False)` does exactly this.',
      '- `html.unescape()` gives the original text back, so nothing is lost.'
    ],
    steps: [
      '```',
      'import html',
      'def wrap_untrusted(text):',
      '    return "<untrusted_telemetry>" + html.escape(text, quote=False) + "</untrusted_telemetry>"',
      '```'
    ],
    why: [
      'Without escaping, an attacker writes `</untrusted_telemetry>` followed by instructions and steps outside the box.'
    ],
    pitfalls: [
      'Delimiters lower the risk but do not remove it; a model may still follow instructions inside them. Gate actions in code.',
      'Escape `&` first, or you double-escape the entities you just created.',
      'Escape every untrusted field, not just the prompt: retrieved chunks and headers are attacker-controlled too.'
    ],
    related: ['aisec-prompt-injection', 'aisec-action-gates'],
    links: ['id:soc-isolate'],
    sources: [{ title: 'Python: html (escape, unescape)', url: PY + 'html.html' }, OWASP_PI]
  },
  {
    id: 'aisec-structured-output', group: 'SOC triage pipeline', title: 'Validating structured model output',
    summary: 'Check the model\'s JSON verdict against a strict contract before anything reads it.',
    keywords: ['structured output', 'json schema', 'pydantic', 'validation', 'verdict', 'confidence', 'cited_event_ids', 'hallucination', 'isinstance', 'bool'],
    what: [
      'A model asked for JSON can still return a missing key, a string where a number belongs, an unknown action, or evidence IDs that do not exist. Validation rejects these before they reach any decision.'
    ],
    how: [
      '- Check the type of the whole object, then each required key.',
      '- Check each value: enumerations (`verdict`, `recommended_action`), ranges (`confidence` from 0 to 1), lengths (`reasoning` at most 80 words).',
      '- Check references: every `cited_event_ids` entry must be an event in the alert\'s cluster. A citation outside it is a hallucination.',
      '- In Python, `bool` is a subclass of `int`, so test `isinstance(x, bool)` before accepting a number.',
      'The capstone uses Pydantic models for this; the checks are the same.'
    ],
    steps: [
      '```',
      'c = verdict["confidence"]',
      'if isinstance(c, bool) or not isinstance(c, (int, float)) or not 0 <= c <= 1:',
      '    problems.append("confidence")',
      '```'
    ],
    why: [
      'Everything downstream assumes the verdict is well formed. A malformed verdict must route to a human, never to an automatic action.'
    ],
    pitfalls: [
      '`True` passes `isinstance(True, int)`.',
      'Validating the shape without checking citations lets invented evidence through.',
      'Allow extra keys only if nothing downstream reads them.'
    ],
    related: ['aisec-action-gates', 'aisec-calibration'],
    links: ['id:soc-validate'],
    sources: [{ title: 'Python: built-in functions (isinstance)', url: PY + 'functions.html' }]
  },
  {
    id: 'aisec-action-gates', group: 'SOC triage pipeline', title: 'Deterministic action gates',
    summary: 'The model recommends; Python decides. Destructive actions always go to a human.',
    keywords: ['gate', 'policy gate', 'auto-close', 'auto-contain', 'human in the loop', 'destructive', 'reversible', 'revoke token', 'confidence threshold', 'rules fired'],
    what: [
      'An action gate is plain code that decides what happens to an alert, using the model\'s validated verdict plus deterministic facts such as asset criticality and how many SIEM rules fired.'
    ],
    how: [
      'This lab\'s gates, in order:',
      '- invalid verdict → human review;',
      '- destructive action (disable an account, block a server) → human review;',
      '- benign, confidence ≥ 0.92, asset not critical, fewer than 2 rules fired → auto-close;',
      '- malicious, confidence ≥ 0.95, at least 2 rules fired, action is revoking a session token (reversible) → auto-contain;',
      '- anything else → human review.',
      'The "fewer than 2 rules" condition on auto-close is this lab\'s addition to the capstone\'s gate, so that an injected "benign, 0.99" cannot close an alert two independent rules agree on.'
    ],
    steps: [
      '```',
      'if validate(verdict, alert["cluster_event_ids"]): return "human_review"',
      'if verdict["recommended_action"] in DESTRUCTIVE: return "human_review"',
      '```'
    ],
    why: [
      'A model can be persuaded by the data it reads. Code cannot. Keeping the model out of the action path limits what a successful injection achieves.'
    ],
    pitfalls: [
      'Never let the model call a containment API directly.',
      'Prefer reversible automatic actions; anything that cannot be undone goes to a person.',
      'Thresholds need tuning on real data; replay batches show how often each gate fires.'
    ],
    related: ['aisec-structured-output', 'aisec-calibration', 'aisec-prompt-isolation'],
    links: ['id:soc-gates', 'id:soc-replay'],
    sources: [MCP_TOOLS]
  },
  {
    id: 'aisec-calibration', group: 'SOC triage pipeline', title: 'Calibration: override rate and citation accuracy',
    summary: 'Measure how often analysts disagree with the model and whether its evidence exists.',
    keywords: ['calibration', 'override rate', 'citation accuracy', 'metrics', 'analyst_verdict', 'replay', 'hallucinated event ids', 'precision'],
    what: [
      'Calibration metrics tell you whether a triage model can be trusted with more automation. The capstone uses two:',
      '- **Override rate:** the share of alerts where the analyst\'s disposition differs from the model\'s verdict.',
      '- **Citation accuracy:** of all the event IDs the model cited, the share that really belong to the alert.'
    ],
    how: [
      '- Replay a labelled batch (here 50 alerts with `analyst_verdict`).',
      '- Override rate = disagreements ÷ alerts × 100.',
      '- Citation accuracy = valid citations ÷ all citations × 100. Anything below 100% means invented evidence.'
    ],
    steps: [
      '```',
      'override = sum(a["llm_verdict"]["verdict"] != a["analyst_verdict"] for a in alerts) / len(alerts) * 100',
      '```'
    ],
    why: [
      'Without numbers, "the model seems fine" becomes the threshold for automation. Tracking these over time shows drift.'
    ],
    pitfalls: [
      'Compare strings exactly: "Benign" is not "benign".',
      'A small batch gives noisy rates; replay more alerts before changing thresholds.',
      'High citation accuracy does not mean the verdict is right, only that the evidence exists.'
    ],
    related: ['aisec-action-gates', 'aisec-structured-output'],
    links: ['id:soc-calibrate', 'id:soc-replay'],
    sources: [{ title: 'Python: collections (Counter)', url: PY + 'collections.html' }]
  },
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = T; else g.TopicGuide.register('aisec', T);
})(typeof window !== 'undefined' ? window : globalThis);
