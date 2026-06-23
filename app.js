/* ═══════════════════════════════════════════════════════════════
   JARVIS-OS Dashboard — app.js (Cloud / Vercel)
   Lee registry.json estático — sin dependencia de localhost:8000
   ═══════════════════════════════════════════════════════════════ */

// ── STATE ────────────────────────────────────────────────────────
let _agents      = [];
let _skills      = [];
let _repos       = [];
let _agentsPage  = 0;
let _skillsPage  = 0;
let _currentAgentFilter = null;
let _currentSkillFilter = null;
let _searchItems = [];
const PAGE_SIZE  = 24;

// ── THREE.JS ──────────────────────────────────────────────────────
function initThreeJS() {
  const canvas = document.getElementById('bg-canvas');
  if (!canvas || typeof THREE === 'undefined') return;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  const scene  = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth/window.innerHeight, .1, 1000);
  camera.position.z = 80;
  const count = 800, pos = new Float32Array(count*3), col = new Float32Array(count*3);
  const palette = [[.39,.40,.95],[.55,.36,.98],[.02,.71,.83],[1,1,1]];
  for (let i = 0; i < count; i++) {
    pos[i*3]=(Math.random()-.5)*200; pos[i*3+1]=(Math.random()-.5)*200; pos[i*3+2]=(Math.random()-.5)*200;
    const c=palette[Math.floor(Math.random()*4)], b=.3+Math.random()*.7;
    col[i*3]=c[0]*b; col[i*3+1]=c[1]*b; col[i*3+2]=c[2]*b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos,3));
  geo.setAttribute('color',    new THREE.BufferAttribute(col,3));
  const mat = new THREE.PointsMaterial({size:.6,vertexColors:true,transparent:true,opacity:.75,sizeAttenuation:true});
  const pts = new THREE.Points(geo, mat);
  scene.add(pts);
  let mx=0, my=0;
  window.addEventListener('mousemove', e => { mx=(e.clientX/window.innerWidth-.5)*2; my=(e.clientY/window.innerHeight-.5)*2; });
  window.addEventListener('resize', () => { camera.aspect=window.innerWidth/window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth,window.innerHeight); });
  (function loop() { requestAnimationFrame(loop); pts.rotation.y+=.0003; pts.rotation.x+=.0001; camera.position.x+=(mx*12-camera.position.x)*.02; camera.position.y+=(-my*8-camera.position.y)*.02; camera.lookAt(scene.position); renderer.render(scene,camera); })();
}

// ── TILT ──────────────────────────────────────────────────────────
function addTilt(card) {
  card.addEventListener('mousemove', e => {
    const r=card.getBoundingClientRect(), x=(e.clientX-r.left)/r.width-.5, y=(e.clientY-r.top)/r.height-.5;
    card.style.transform = `perspective(600px) rotateY(${x*12}deg) rotateX(${-y*12}deg) translateY(-3px)`;
  });
  card.addEventListener('mouseleave', () => { card.style.transform=''; });
}

// ── INIT ──────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  initThreeJS();
  await loadRegistry();

  const inp = document.getElementById('global-search');
  let deb;
  inp.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => runSearch(inp.value.trim()), 280); });
  document.addEventListener('click', e => { if (!e.target.closest('.search-bar') && !e.target.closest('.search-overlay')) closeSearch(); });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey||e.metaKey) && e.key==='k') { e.preventDefault(); inp.focus(); }
    if (e.key==='Escape') { closeModal(); closeSearch(); }
  });
});

// ── LOAD REGISTRY ─────────────────────────────────────────────────
async function loadRegistry() {
  try {
    const res  = await fetch('./registry.json');
    const data = await res.json();

    _agents = data.agents || [];
    _skills = data.skills || [];
    _repos  = buildReposFromSources(_agents, _skills);

    const meta = data.metadata || {};
    const tot  = meta.totales  || {};

    // Stats
    document.getElementById('stat-agents').textContent = _agents.length;
    document.getElementById('stat-skills').textContent = _skills.length;
    document.getElementById('stat-repos').textContent  = _repos.length;
    document.getElementById('stat-tools').textContent  = tot.herramientas || '—';

    document.getElementById('agents-count').textContent = _agents.length + ' agentes';
    document.getElementById('skills-count').textContent = _skills.length + ' skills';
    document.getElementById('repos-count').textContent  = _repos.length  + ' repos';

    // Updated label
    if (meta.generado) {
      const d = new Date(meta.generado);
      document.getElementById('updated-label').textContent = 'Actualizado: ' + d.toLocaleDateString('es-CL');
    }

    // Registry meta tab
    document.getElementById('registry-meta').innerHTML = `
      <strong>Registry snapshot</strong> &nbsp;·&nbsp; ${meta.generado || '—'}<br>
      Agentes: <strong>${_agents.length}</strong> &nbsp;·&nbsp;
      Skills: <strong>${_skills.length}</strong> &nbsp;·&nbsp;
      Repos origen: <strong>${_repos.length}</strong><br>
      <span style="color:var(--text3);font-size:12px">
        Para actualizar: correr <code style="background:rgba(99,102,241,.15);color:var(--accent);padding:1px 6px;border-radius:4px">JARVIS-DEPLOY.bat</code> en tu PC
      </span>
    `;

    // Category chips
    const cats = [...new Set(_agents.map(a=>a.category).filter(Boolean))].sort();
    const cw = document.getElementById('category-filters');
    cw.innerHTML = '<button class="chip active" onclick="filterAgents(null,this)">Todos</button>';
    cats.forEach(c => { const b=document.createElement('button'); b.className='chip'; b.textContent=c; b.onclick=()=>filterAgents(c,b); cw.appendChild(b); });

    // Source chips
    const srcs = [...new Set(_skills.map(s=>(s.source||'').split('/')[0]).filter(Boolean))].sort();
    const sw = document.getElementById('source-filters');
    sw.innerHTML = '<button class="chip active" onclick="filterSkills(null,this)">Todas</button>';
    srcs.forEach(s => { const b=document.createElement('button'); b.className='chip'; b.textContent=s; b.onclick=()=>filterSkills(s,b); sw.appendChild(b); });

    renderAgentsPage(_agents);
    renderSkillsPage(_skills);
    renderRepos(_repos);

  } catch(err) {
    console.error(err);
    showToast('Error cargando registry.json', true);
  }
}

// ── BUILD REPOS ───────────────────────────────────────────────────
function buildReposFromSources(agents, skills) {
  const map = {};
  agents.forEach(a => { const src=a.source||'unknown'; if(!map[src]) map[src]={source:src,agents:[],skills:[]}; map[src].agents.push(a); });
  skills.forEach(s => { const src=s.source||'unknown'; if(!map[src]) map[src]={source:src,agents:[],skills:[]}; map[src].skills.push(s); });
  return Object.values(map).map(r => {
    const parts=r.source.split('/'), name=parts[parts.length-1];
    let prio='normal';
    if(r.source.startsWith('PROMPT/'))  prio='alta';
    if(r.source.startsWith('HERMES/')||r.source.startsWith('InitCore/')) prio='critica';
    if(r.source.startsWith('AGENTS/'))  prio='alta';
    let desc = `${r.agents.length} agentes · ${r.skills.length} skills`;
    if(r.source.startsWith('PROMPT/')) desc='Kit propio · '+(r.skills.length?r.skills.length+' skill(s) ':'')+( r.agents.length?r.agents.length+' agente(s)':'');
    else if(r.source==='ProjectIT/awesome-claude-code-toolkit') desc='Toolkit principal · '+r.agents.length+' agentes especializados';
    return { source:r.source, name, description:desc.trim(), prioridad:prio, agents:[...r.agents].sort((a,b)=>(a.name||'').localeCompare(b.name||'')), skills:[...r.skills].sort((a,b)=>(a.name||'').localeCompare(b.name||'')), type:'repo' };
  }).sort((a,b) => ({critica:0,alta:1,normal:2,baja:3}[a.prioridad]||2) - ({critica:0,alta:1,normal:2,baja:3}[b.prioridad]||2));
}

// ── RENDER AGENTS ─────────────────────────────────────────────────
function renderAgentsPage(list) { _agentsPage=0; document.getElementById('agents-grid').innerHTML=''; renderAgentsChunk(list); }
function renderAgentsChunk(list) {
  const grid=document.getElementById('agents-grid'), start=_agentsPage*PAGE_SIZE;
  list.slice(start,start+PAGE_SIZE).forEach(a => grid.appendChild(buildAgentCard(a)));
  _agentsPage++;
  const btn=document.getElementById('agents-load-more'), more=_agentsPage*PAGE_SIZE<list.length;
  btn.classList.toggle('visible',more);
  if(more) btn.onclick=()=>renderAgentsChunk(list);
}
window.loadMoreAgents = function() { renderAgentsChunk(getCurrentAgentList()); };
function getCurrentAgentList() { return _currentAgentFilter?_agents.filter(a=>a.category===_currentAgentFilter):_agents; }
window.filterAgents = function(cat,btn) {
  _currentAgentFilter=cat;
  document.querySelectorAll('#category-filters .chip').forEach(c=>c.classList.remove('active')); btn.classList.add('active');
  const list=getCurrentAgentList(); renderAgentsPage(list); document.getElementById('agents-count').textContent=list.length+' agentes';
};
function buildAgentCard(a) {
  const card=document.createElement('div'); card.className='item-card type-agent';
  card.innerHTML=`<div class="card-type-badge">Agente</div><div class="card-name">${esc(a.name||'—')}</div><div class="card-desc">${esc(a.description||'Sin descripción')}</div><div class="card-meta"><span class="card-category">${esc(a.category||'general')}</span><span class="card-action-hint">Ver detalles →</span></div>`;
  card.addEventListener('click',()=>openAgentModal(a)); addTilt(card); return card;
}

// ── RENDER SKILLS ─────────────────────────────────────────────────
function renderSkillsPage(list) { _skillsPage=0; document.getElementById('skills-grid').innerHTML=''; renderSkillsChunk(list); }
function renderSkillsChunk(list) {
  const grid=document.getElementById('skills-grid'), start=_skillsPage*PAGE_SIZE;
  list.slice(start,start+PAGE_SIZE).forEach(s=>grid.appendChild(buildSkillCard(s)));
  _skillsPage++;
  const btn=document.getElementById('skills-load-more'), more=_skillsPage*PAGE_SIZE<list.length;
  btn.classList.toggle('visible',more); if(more) btn.onclick=()=>renderSkillsChunk(list);
}
window.loadMoreSkills = function() { renderSkillsChunk(getCurrentSkillList()); };
function getCurrentSkillList() { return _currentSkillFilter?_skills.filter(s=>(s.source||'').startsWith(_currentSkillFilter)):_skills; }
window.filterSkills = function(src,btn) {
  _currentSkillFilter=src;
  document.querySelectorAll('#source-filters .chip').forEach(c=>c.classList.remove('active')); btn.classList.add('active');
  const list=getCurrentSkillList(); renderSkillsPage(list); document.getElementById('skills-count').textContent=list.length+' skills';
};
function buildSkillCard(s) {
  const card=document.createElement('div'); card.className='item-card type-skill';
  card.innerHTML=`<div class="card-type-badge">Skill</div><div class="card-name">${esc(s.name||'—')}</div><div class="card-desc">${esc(s.description||'Sin descripción')}</div><div class="card-meta"><span class="card-category">${esc((s.source||'').split('/')[0]||'local')}</span><span class="card-action-hint">Ver detalles →</span></div>`;
  card.addEventListener('click',()=>openSkillModal(s)); addTilt(card); return card;
}

// ── RENDER REPOS ──────────────────────────────────────────────────
function renderRepos(list) {
  const grid=document.getElementById('repos-grid'); grid.innerHTML='';
  list.forEach(r=>grid.appendChild(buildRepoCard(r)));
}
function buildRepoCard(r) {
  const card=document.createElement('div'); card.className='item-card type-repo';
  const prio=(r.prioridad||'normal').toLowerCase();
  card.innerHTML=`<div class="card-type-badge">Repositorio</div><div class="card-name">${esc(r.name||'—')}</div><div class="card-desc">${esc(r.description||'')}</div><div class="card-meta"><span class="priority-badge priority-${prio}">${prio}</span><span class="card-action-hint">${r.agents.length+r.skills.length} componentes →</span></div>`;
  card.addEventListener('click',()=>openRepoModal(r)); addTilt(card); return card;
}

// ── MODALS ────────────────────────────────────────────────────────
function openModal(html) { document.getElementById('modal-content').innerHTML=html; document.getElementById('modal-overlay').classList.add('open'); document.body.style.overflow='hidden'; }
window.closeModal = function() { document.getElementById('modal-overlay').classList.remove('open'); document.body.style.overflow=''; };

function openAgentModal(a) {
  const name=a.name||'—', desc=a.description||'Sin descripción.', cat=a.category||'general', src=a.source||'—';
  const tags=parseTags(a.tags), repoName=src.split('/').pop();
  const prompt=`Eres ${name}, un agente especializado en ${cat}.\n\n${desc}\n\nTu objetivo es ayudar con tareas de ${cat}. Sé directo, preciso y orientado a resultados accionables.`;
  openModal(`
    <div class="modal-type-badge" style="background:rgba(99,102,241,.15);color:#6366f1">Agente</div>
    <div class="modal-title">${esc(name)}</div>
    <div class="modal-subtitle">Fuente: ${esc(src)}</div>
    <div class="modal-desc">${esc(desc)}</div>
    ${tags.length?`<div class="modal-tags">${tags.map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</div>`:''}
    <div class="modal-divider"></div>
    <div class="modal-info-grid">
      <div class="modal-info-item"><span class="modal-info-label">Categoría</span><span class="modal-info-value">${esc(cat)}</span></div>
      <div class="modal-info-item"><span class="modal-info-label">Repositorio</span><span class="modal-info-value">${esc(repoName)}</span></div>
    </div>
    <div class="modal-prompt-box">
      <div class="modal-prompt-label">System Prompt — copiar a Claude / ChatGPT / Ollama</div>
      <div class="modal-prompt-text">${esc(prompt)}</div>
    </div>
    <div class="modal-actions">
      <button class="btn-primary" id="copy-btn">⎘ Copiar Prompt</button>
      <button class="btn-secondary" id="sim-btn">◈ Ver similares (${esc(cat)})</button>
      <button class="btn-secondary" id="repo-btn">◻ Ver repo</button>
    </div>`);
  document.getElementById('copy-btn').addEventListener('click', ()=>copyText(prompt,'Prompt copiado'));
  document.getElementById('sim-btn').addEventListener('click', ()=>{ closeModal(); const chip=[...document.querySelectorAll('#category-filters .chip')].find(c=>c.textContent===cat); if(chip) filterAgents(cat,chip); goToTab('agents'); });
  document.getElementById('repo-btn').addEventListener('click', ()=>{ closeModal(); const repo=_repos.find(r=>r.source===src); if(repo){goToTab('repos');setTimeout(()=>openRepoModal(repo),300);} });
}

function openSkillModal(s) {
  const name=s.name||'—', desc=s.description||'Sin descripción.', src=s.source||'—', stat=s.status||'activo';
  const tags=parseTags(s.tags), repoName=src.split('/').pop();
  const instruction=`Activar skill: ${name}\n\nDescripción: ${desc}\n\nFuente: ${src}\nEstado: ${stat}\n\nUso: Indicar al agente que use esta skill antes de comenzar.`;
  openModal(`
    <div class="modal-type-badge" style="background:rgba(16,185,129,.15);color:#10b981">Skill</div>
    <div class="modal-title">${esc(name)}</div>
    <div class="modal-subtitle">Fuente: ${esc(src)}</div>
    <div class="modal-desc">${esc(desc)}</div>
    ${tags.length?`<div class="modal-tags">${tags.map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</div>`:''}
    <div class="modal-divider"></div>
    <div class="modal-info-grid">
      <div class="modal-info-item"><span class="modal-info-label">Estado</span><span class="modal-info-value">${esc(stat)}</span></div>
      <div class="modal-info-item"><span class="modal-info-label">Repositorio</span><span class="modal-info-value">${esc(repoName)}</span></div>
    </div>
    <div class="modal-prompt-box">
      <div class="modal-prompt-label">Instrucción de uso</div>
      <div class="modal-prompt-text">${esc(instruction)}</div>
    </div>
    <div class="modal-actions">
      <button class="btn-primary" id="copy-skill-btn">⎘ Copiar Instrucción</button>
      <button class="btn-secondary" id="repo-skill-btn">◻ Ver repo (${esc(repoName)})</button>
    </div>`);
  document.getElementById('copy-skill-btn').addEventListener('click', ()=>copyText(instruction,'Instrucción copiada'));
  document.getElementById('repo-skill-btn').addEventListener('click', ()=>{ closeModal(); const repo=_repos.find(r=>r.source===src); if(repo){goToTab('repos');setTimeout(()=>openRepoModal(repo),300);} });
}

function openRepoModal(r) {
  const name=r.name||'—', src=r.source||'—', agents=r.agents||[], skills=r.skills||[], prio=r.prioridad||'normal';
  const isKit=src.startsWith('PROMPT/');
  const orderNote=isKit&&skills.length?`<div class="order-note">💡 Kit propio: ejecutar skills en orden numérico (01 → 02 → 03). La skill activa el contexto antes de usar los agentes.</div>`:skills.length&&agents.length?`<div class="order-note">💡 Tip: activar primero una skill del repo configura el contexto. Luego seleccionar el agente específico para la tarea.</div>`:'';
  const skillRows=skills.sort((a,b)=>(a.name||'').localeCompare(b.name||'')).map((s,i)=>{
    const nm=(s.name||'').match(/^(\d+)/), step=nm?nm[1]:i+1;
    return `<div class="repo-item" data-si="${_skills.indexOf(s)}"><span class="repo-item-step">${step}</span><span class="repo-item-icon skill-icon">◇</span><div class="repo-item-info"><span class="repo-item-name">${esc(s.name||'—')}</span><span class="repo-item-desc">${esc((s.description||'').substring(0,70))}</span></div><span class="repo-item-type skill-t">SKILL</span></div>`;
  }).join('');
  const agentRows=agents.slice(0,20).map(a=>`<div class="repo-item" data-an="${esc(a.name)}"><span class="repo-item-step">—</span><span class="repo-item-icon agent-icon">◈</span><div class="repo-item-info"><span class="repo-item-name">${esc(a.name||'—')}</span><span class="repo-item-desc">${esc((a.description||'').substring(0,70))}</span></div><span class="repo-item-type agent-t">AGENTE</span></div>`).join('');
  const more=agents.length>20?`<div style="text-align:center;padding:8px;font-size:12px;color:var(--text3)">... y ${agents.length-20} agentes más</div>`:'';
  openModal(`
    <div class="modal-type-badge" style="background:rgba(245,158,11,.15);color:#f59e0b">Repositorio</div>
    <div class="modal-title">${esc(name)}</div>
    <div class="modal-subtitle">${esc(src)}</div>
    <div class="modal-info-grid" style="margin-bottom:16px">
      <div class="modal-info-item"><span class="modal-info-label">Prioridad</span><span class="modal-info-value">${esc(prio)}</span></div>
      <div class="modal-info-item"><span class="modal-info-label">Componentes</span><span class="modal-info-value">${agents.length} agentes · ${skills.length} skills</span></div>
    </div>
    ${orderNote}
    ${skills.length?`<div class="modal-section-label">Skills (orden de ejecución)</div><div class="repo-items-list" id="rsl">${skillRows}</div>`:''}
    ${agents.length?`<div class="modal-section-label" style="margin-top:16px">Agentes</div><div class="repo-items-list" id="ral">${agentRows}${more}</div>`:''}`);
  // Attach events after modal is in DOM
  document.querySelectorAll('#rsl .repo-item').forEach(el=>{
    el.addEventListener('click',()=>{ const si=parseInt(el.dataset.si); if(_skills[si]){closeModal();setTimeout(()=>openSkillModal(_skills[si]),50);} });
  });
  document.querySelectorAll('#ral .repo-item').forEach(el=>{
    el.addEventListener('click',()=>{ const a=_agents.find(ag=>ag.name===el.dataset.an); if(a){closeModal();setTimeout(()=>openAgentModal(a),50);} });
  });
}

// ── SEARCH ────────────────────────────────────────────────────────
function runSearch(q) {
  const overlay=document.getElementById('search-overlay'), results=document.getElementById('search-results');
  if(!q||q.length<2){overlay.classList.add('hidden');return;}
  overlay.classList.remove('hidden');
  const all=[..._agents,..._skills];
  const ql=q.toLowerCase();
  _searchItems=all.filter(i=>(i.name||'').toLowerCase().includes(ql)||(i.description||'').toLowerCase().includes(ql)||(i.category||'').toLowerCase().includes(ql)).slice(0,15);
  if(!_searchItems.length){results.innerHTML=`<div class="search-no-results">Sin resultados para "<strong>${esc(q)}</strong>"</div>`;return;}
  const icons={agent:'◈',skill:'◇',repo:'◻',tool:'▸'};
  results.innerHTML=_searchItems.map((item,i)=>{
    const type=item.type||'agent';
    return `<div class="search-result-item" data-search-idx="${i}"><div class="search-result-icon icon-${type}">${icons[type]||'◈'}</div><div class="search-result-info"><div class="search-result-name">${esc(item.name||'—')}</div><div class="search-result-desc">${esc((item.description||'').substring(0,80))}</div></div><div class="search-result-type type-c-${type}">${type.toUpperCase()}</div></div>`;
  }).join('');
  results.querySelectorAll('.search-result-item').forEach(el=>{
    el.addEventListener('click',()=>{
      const item=_searchItems[parseInt(el.dataset.searchIdx)]; if(!item)return;
      closeSearch(); document.getElementById('global-search').value='';
      if(item.type==='skill') openSkillModal(item); else openAgentModal(item);
    });
  });
}
function closeSearch(){document.getElementById('search-overlay').classList.add('hidden');}

// ── NAV ───────────────────────────────────────────────────────────
window.setTab=function(tab){
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  document.querySelectorAll('.tab-content').forEach(s=>s.classList.toggle('active',s.id==='tab-'+tab));
  document.getElementById('filters-agents').classList.toggle('hidden',tab!=='agents');
  document.getElementById('filters-skills').classList.toggle('hidden',tab!=='skills');
};
window.goToTab=function(tab){setTab(tab);const nav=document.querySelector('.tab-nav');if(nav)window.scrollTo({top:nav.offsetTop-70,behavior:'smooth'});};

// ── HELPERS ───────────────────────────────────────────────────────
function parseTags(t){if(Array.isArray(t))return t.filter(Boolean);if(typeof t==='string')return t.split(',').map(x=>x.trim()).filter(Boolean);return[];}
function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
function copyText(text,msg){navigator.clipboard.writeText(text).then(()=>showToast(msg||'Copiado'));}
let _tt;
function showToast(msg,isError){const t=document.getElementById('toast');t.textContent=msg;t.style.borderColor=isError?'var(--red)':'var(--accent)';t.classList.remove('hidden');clearTimeout(_tt);_tt=setTimeout(()=>t.classList.add('hidden'),3000);}
