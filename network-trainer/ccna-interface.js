(function (global) {
  'use strict';
  global.createCCNAInterface = function (chapters, PROG, esc, rankFor, reloadMission, showWorkspaceView, $) {
function ccnaDomainGroups() {
  const groups = new Map();
  chapters.forEach((mission, index) => {
    const domain = mission.domain || mission.chapter || 'CCNA practice';
    if (!groups.has(domain)) groups.set(domain, []);
    groups.get(domain).push({ mission, index });
  });
  return [...groups.entries()].map(([name, missions]) => ({ name, missions }));
}
function ccnaMissionCard(item) {
  const mission = item.mission, index = item.index, done = !!PROG.done[mission.id];
  return `<article class="ccna-mission-card"><div class="ccna-mission-meta"><span>${esc(mission.ticket && mission.ticket.id || 'PRACTICE')}</span><span class="ccna-state ${done ? 'is-done' : ''}">${done ? 'Completed' : 'Not completed'}</span></div><h3>${esc(mission.title)}</h3><p>${esc(mission.objective || mission.story || '')}</p><button class="btn sm ${done ? '' : 'primary'}" data-ccna-mission="${index}">${done ? 'Review lab' : 'Start lab'} →</button></article>`;
}
function wireCCNAMissionButtons(root) {
  root.querySelectorAll('[data-ccna-mission]').forEach(button => button.addEventListener('click', () => {
    const index = Number(button.dataset.ccnaMission);
    if (Number.isInteger(index) && chapters[index]) reloadMission(index);
  }));
}
function renderCCNADashboard() {
  const root = $('#overview'); if (!root) return;
  const groups = ccnaDomainGroups(), done = chapters.filter(m => PROG.done[m.id]).length;
  const next = chapters.findIndex(m => !PROG.done[m.id]), pct = chapters.length ? Math.round(done / chapters.length * 100) : 0;
  root.innerHTML = `
    <div class="ccna-page">
      <header class="ccna-hero"><div><span class="ccna-kicker">Cisco Certified Network Associate · 200-301</span><h1>CCNA Learning Centre</h1><p>A dedicated exam-preparation environment: study the exam domains, practise configuration and troubleshooting, and track your progress through hands-on labs.</p></div><div class="ccna-hero-mark" aria-hidden="true">CCNA</div></header>
      <section class="ccna-summary"><article><span>Practice labs completed</span><strong>${done}<small> / ${chapters.length}</small></strong></article><article><span>Overall lab progress</span><strong>${pct}%</strong><div class="ccna-progress"><i style="width:${pct}%"></i></div></article><article><span>Learning points</span><strong>${PROG.xp} XP</strong><small>${esc(rankFor(PROG.xp))}</small></article></section>
      <div class="ccna-actions"><button class="btn primary" id="ccnaContinue">${next >= 0 ? 'Continue learning →' : 'Review completed labs →'}</button><button class="btn" id="ccnaDomains">Explore exam domains</button><button class="btn" id="ccnaLabs">Browse practice labs</button></div>
      <section class="ccna-section"><div class="ccna-section-head"><div><span class="ccna-kicker">Exam curriculum</span><h2>Exam domains</h2></div><button class="text-action" id="ccnaAllDomains">View all →</button></div><div class="ccna-domain-grid">${groups.map(group => { const complete = group.missions.filter(x => PROG.done[x.mission.id]).length; const total = group.missions.length; return `<article class="ccna-domain-card"><span class="ccna-domain-count">${complete}/${total} labs</span><h3>${esc(group.name)}</h3><div class="ccna-progress"><i style="width:${total ? Math.round(complete / total * 100) : 0}%"></i></div><p>${total} hands-on practice ${total === 1 ? 'lab' : 'labs'} in this domain</p></article>`; }).join('')}</div></section>
      <section class="ccna-section"><div class="ccna-section-head"><div><span class="ccna-kicker">Recommended next</span><h2>${next >= 0 ? 'Pick up where you left off' : 'All current labs completed'}</h2></div></div><div class="ccna-featured">${next >= 0 ? ccnaMissionCard({mission:chapters[next],index:next}) : '<p>You have completed every currently available CCNA lab. Revisit any exercise to strengthen your skills.</p>'}</div></section>
    </div>`;
  root.querySelector('#ccnaContinue')?.addEventListener('click', () => reloadMission(next >= 0 ? next : 0));
  ['ccnaDomains','ccnaAllDomains'].forEach(id => root.querySelector('#'+id)?.addEventListener('click', () => showWorkspaceView('ccna-domains')));
  root.querySelector('#ccnaLabs')?.addEventListener('click', () => showWorkspaceView('ccna-labs'));
  wireCCNAMissionButtons(root);
}
function renderCCNADomains() {
  const root = $('#ccnaDomainsView'); if (!root) return;
  const groups = ccnaDomainGroups();
  root.innerHTML = `<div class="ccna-page"><header class="ccna-page-heading"><span class="ccna-kicker">CCNA 200-301 curriculum</span><h1>Exam domains</h1><p>Work through the exam objectives using practical, simulator-based exercises.</p></header>${groups.map(group => { const complete = group.missions.filter(x => PROG.done[x.mission.id]).length; return `<section class="ccna-section"><div class="ccna-section-head"><div><h2>${esc(group.name)}</h2><p>${complete} of ${group.missions.length} labs completed</p></div></div><div class="ccna-mission-grid">${group.missions.map(ccnaMissionCard).join('')}</div></section>`; }).join('')}</div>`;
  wireCCNAMissionButtons(root);
}
function renderCCNALabs() {
  const root = $('#ccnaLabsView'); if (!root) return;
  const done = chapters.filter(m => PROG.done[m.id]).length;
  root.innerHTML = `<div class="ccna-page"><header class="ccna-page-heading"><span class="ccna-kicker">Hands-on simulator practice</span><h1>Practice labs</h1><p>Choose an exercise, investigate the scenario, configure the devices and verify the outcome.</p></header><div class="ccna-lab-toolbar"><span>${chapters.length} available labs</span><span>${done} completed</span></div><div class="ccna-mission-grid">${chapters.map((mission,index)=>ccnaMissionCard({mission,index})).join('')}</div></div>`;
  wireCCNAMissionButtons(root);
}
    return { renderCCNADashboard, renderCCNADomains, renderCCNALabs };
  };
})(window);
