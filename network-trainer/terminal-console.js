// Device console presentation: native prompts per operating system and mode,
// syntax colouring for typed commands, and a live-coloured input line.
// Loaded as an external script (window.NetTerminal) and unit-tested in Node.
(function (global) {
  'use strict';

  const IOS_SUFFIX = {
    user: '>', privileged: '#', config: '(config)#', interface: '(config-if)#', vlan: '(config-vlan)#',
    acl: '(config-ext-nacl)#', acl6: '(config-ipv6-acl)#', 'erspan-src': '(config-mon-erspan-src)#', 'erspan-dst': '(config-mon-erspan-src-dst)#', eem: '(config-applet)#', 'dhcp-pool': '(dhcp-config)#', 'router-ospf': '(config-router)#',
    'router-bgp': '(config-router)#', pki: '(ca-trustpoint)#', 'route-map': '(config-route-map)#', 'router-eigrp': '(config-router)#', 'router-eigrp-named': '(config-router)#', 'router-eigrp-af': '(config-router-af)#', 'router-eigrp-af-if': '(config-router-af-interface)#', 'router-eigrp-af-topo': '(config-router-af-topology)#', keychain: '(config-keychain)#', 'keychain-key': '(config-keychain-key)#', 'ip-sla': '(config-ip-sla)#', 'ip-sla-echo': '(config-ip-sla-echo)#', track: '(config-track)#', vrf: '(config-vrf)#', 'vrf-af': '(config-vrf-af)#', 'router-ospf6': '(config-rtr)#', 'router-eigrp6': '(config-rtr)#', line: '(config-line)#', 'router-ospf-vrf': '(config-router)#', 'router-bgp-af': '(config-router-af)#', 'qos-cmap': '(config-cmap)#', 'qos-pmap': '(config-pmap)#', 'qos-pclass': '(config-pmap-c)#', 'qos-record': '(config-flow-record)#', 'qos-exporter': '(config-flow-exporter)#', 'qos-monitor': '(config-flow-monitor)#', 'mst-cfg': '(config-mst)#'
  };
  const ASA_SUFFIX = {
    user: '>', privileged: '#', config: '(config)#', interface: '(config-if)#',
    object: '(config-network-object)#', 'object-group': '(config-network-object-group)#'
  };

  // state: { host, kind, family, active, iosMode, asaMode, cfgMode }
  // `active` is false when the CLI is attached to another device; the engine
  // resets every mode when it switches devices, so the prompt starts in user mode.
  // Returns { text, sep } where sep is what separates the prompt from the command.
  function prompt(state) {
    const s = state || {}, host = s.host || 'Router', active = !!s.active;
    const ios = active && s.iosMode || 'user', asa = active && s.asaMode || 'user', cfg = active && !!s.cfgMode;
    const endpoint = s.kind === 'host' || s.kind === 'server' || s.kind === 'firewall';
    switch (s.family) {
      case 'asa': return { text: host + (ASA_SUFFIX[asa] || '>'), sep: '' };
      case 'junos': return { text: 'admin@' + host + (cfg ? '#' : '>'), sep: ' ' };
      case 'panos': return { text: 'admin@' + host + (cfg ? '#' : '>'), sep: ' ' };
      case 'snort3': return { text: 'admin@' + host + ':~$', sep: ' ' };
      case 'ios': return { text: host + (IOS_SUFFIX[ios] || '>'), sep: '' };
      default:
        // Generic devices: hosts, servers and Linux firewalls are Linux shells;
        // routers and switches run IOS.
        if (endpoint) return { text: 'admin@' + host + ':~$', sep: ' ' };
        return { text: host + (IOS_SUFFIX[ios] || '>'), sep: '' };
    }
  }

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?$/;
  const IPV6 = /^(?=.*:.*:)[0-9a-f:]+(?:\/\d{1,3})?$/i;
  const MAC = /^(?:[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}|(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2})$/i;
  const IFACE = /^(?:gigabitethernet|gi|g|fastethernet|fa|f|tengigabitethernet|te|ethernet|eth|et|e|ge-|xe-|et-|loopback|lo|vlan|port-channel|po|tunnel|tu|serial|se|mgmt|ae|p|ens|enp)\d[\d/.:-]*$/i;
  const NUMBER = /^\d+(?:[,-]\d+)*$/;

  function tokenClass(token) {
    if (token === '|' || token === '>' || token === '>>') return 't-pipe';
    if (token[0] === '"' || token[0] === "'") return 't-str';
    if (IPV4.test(token) || MAC.test(token) || (IPV6.test(token) && /[0-9a-f]/i.test(token.replace(/:/g, '')))) return 't-addr';
    if (IFACE.test(token)) return 't-if';
    if (NUMBER.test(token)) return 't-num';
    return '';
  }

  // Colour a typed command: words stay plain (rendered white by the console
  // stylesheet); values such as numbers, addresses and interfaces are picked out.
  function highlight(line) {
    let out = '';
    String(line || '').replace(/("[^"]*"?|'[^']*'?)|(\s+)|([^\s"']+)/g, (m, quoted, space, word) => {
      if (space) { out += space; return m; }
      const cls = tokenClass(m);
      out += cls ? '<span class="' + cls + '">' + esc(m) + '</span>' : esc(m);
      return m;
    });
    return out;
  }

  // One output block. Each block ends in a newline inside its span so that the
  // console's textContent (copy, download, evidence) stays plain, line-based text.
  function line(text, kind) {
    const t = String(text == null ? '' : text);
    const k = kind || (/^—/.test(t) ? 'sys' : 'out');
    return '<span class="tl tl-' + k + '">' + esc(t) + '\n</span>';
  }

  function command(p, cmd) {
    const pr = p || { text: '', sep: '' };
    return '<span class="tl tl-cmd"><span class="t-prompt">' + esc(pr.text) + '</span>' + esc(pr.sep) +
      '<span class="t-cmd">' + highlight(cmd) + '</span>\n</span>';
  }

  // Overlay a coloured mirror behind a transparent-text <input>, so the command
  // is coloured while it is typed. Returns a function that re-syncs the mirror.
  function attachInput(input) {
    if (!input || input.dataset.consoleInput) return () => {};
    input.dataset.consoleInput = '1';
    const wrap = document.createElement('span'), mirror = document.createElement('span');
    wrap.className = 'tin-wrap'; mirror.className = 'tin-mirror'; mirror.setAttribute('aria-hidden', 'true');
    input.parentNode.insertBefore(wrap, input); wrap.append(mirror, input);
    const sync = () => { mirror.innerHTML = highlight(input.value); mirror.style.transform = 'translateX(' + (-input.scrollLeft) + 'px)'; };
    const later = () => requestAnimationFrame(sync);
    ['input', 'keydown', 'keyup', 'scroll', 'focus', 'click', 'select'].forEach(e => input.addEventListener(e, later));
    sync();
    return sync;
  }

  const api = { prompt, highlight, tokenClass, line, command, attachInput };
  global.NetTerminal = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
