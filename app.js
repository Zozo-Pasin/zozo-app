'use strict';
/* ===== Armazenamento ===== */
const KEY = 'zozo-data-v1';
const uid = () => Math.random().toString(36).slice(2, 10);
const today = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD local
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
const fmtDate = d => d ? d.split('-').reverse().slice(0, 2).join('/') : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function defaults() {
  return {
    rotina: { itens: ['Acordar e beber água', 'Leitura'], checks: {}, dicaIdx: 0 },
    treino: {
      dias: [
        { id: uid(), nome: 'Treino A', exercicios: [{ id: uid(), nome: 'Supino reto', series: '4x10', carga: 40 }, { id: uid(), nome: 'Remada curvada', series: '4x10', carga: 35 }] },
        { id: uid(), nome: 'Treino B', exercicios: [{ id: uid(), nome: 'Agachamento', series: '4x10', carga: 60 }, { id: uid(), nome: 'Leg press', series: '4x12', carga: 120 }] },
        { id: uid(), nome: 'Treino C', exercicios: [{ id: uid(), nome: 'Desenvolvimento', series: '4x10', carga: 20 }, { id: uid(), nome: 'Rosca direta', series: '3x12', carga: 12 }] }
      ],
      historico: [], // {data, diaId, cargas:{exId:carga}}
      notas: [], // {id, texto, data}
      sugestoes: ['Beber 500 ml de água antes do treino', 'Aquecer 5 a 10 min', 'Aumentar a carga quando completar todas as repetições com folga']
    },
    skin: { produtos: [{ id: uid(), nome: 'Hidratante', periodo: 'Manhã e noite', usosTotais: 60, usados: 0 }, { id: uid(), nome: 'Protetor solar', periodo: 'Manhã', usosTotais: 50, usados: 0 }, { id: uid(), nome: 'Sérum noturno', periodo: 'Noite', usosTotais: 40, usados: 0 }] },
    conhecimento: { itens: [], listas: ['Quero ver', 'Quero ler'] },
    closet: { roupas: [], looks: [] }
  };
}
let D;
try { D = JSON.parse(localStorage.getItem(KEY)) || defaults(); } catch { D = defaults(); }
const save = () => localStorage.setItem(KEY, JSON.stringify(D));
// Migrações: adaptam dados antigos sem perder nada
function migrar() {
  D.skin.produtos.forEach(p => { if (!p.agenda) { const per = p.periodo || ''; p.agenda = {}; for (let d = 0; d < 7; d++) p.agenda[d] = { am: per.startsWith('Manhã'), pm: per === 'Noite' || per === 'Manhã e noite' }; } });
  D.skin.produtos.forEach(p => { if (p.nivel == null) { const l = p.usosTotais ? Math.max(0, 1 - (p.usados || 0) / p.usosTotais) : 1; p.nivel = Math.round(l * 20) * 5; } });
  D.treino.dias.forEach(d => d.exercicios.forEach(e => { e.notas = e.notas || []; }));
  D.rotina.itens = D.rotina.itens.map(t => ({ '💧 Acordar e beber água': 'Acordar e beber água', '📖 Leitura': 'Leitura' })[t] || t);
  D.conhecimento.itens.forEach(i => { i.frases = i.frases || []; if (i.status === 'concluido' && !i.concluidoEm) i.concluidoEm = i.atualizado || today(); });
  D.closet.roupas.forEach(r => {
    if (!r.parte) r.parte = parteDeCat(r.categoria);
    if (r.categoria === 'Calçado') r.categoria = 'Tênis'; if (r.categoria === 'Acessório') r.categoria = 'Outro';
    if (r.nota == null) r.nota = r.qualidade || 0;
    r.estilos = r.estilos || []; r.motivos = r.motivos || []; r.descricao = r.descricao || ''; r.caimento = r.caimento || '';
    if (r.cor && !COR[r.cor]) { const k = lerDescricao(r.cor).cor; if (!k) r.descricao = (r.descricao + ' cor: ' + r.cor).trim(); r.cor = k || ''; }
  });
  D.closet.looks.forEach(l => { if (!l.slots) { l.slots = {}; l.roupas.forEach(id => { const r = D.closet.roupas.find(x => x.id === id); if (r && !l.slots[r.parte]) l.slots[r.parte] = id; }); } });
  D.versao = 6; save();
}

/* Fotos em IndexedDB */
const idb = new Promise((res, rej) => {
  const r = indexedDB.open('zozo-fotos', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('fotos');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const fotoTx = async (mode, fn) => { const db = await idb; return new Promise((res, rej) => { const t = db.transaction('fotos', mode); const req = fn(t.objectStore('fotos')); t.oncomplete = () => res(req && req.result); t.onerror = () => rej(t.error); }); };
const putFoto = (id, data) => fotoTx('readwrite', s => s.put(data, id));
const getFoto = id => fotoTx('readonly', s => s.get(id));
const delFoto = id => fotoTx('readwrite', s => s.delete(id));
const allFotos = () => fotoTx('readonly', s => s.getAllKeys()).then(async keys => { const o = {}; for (const k of keys) o[k] = await getFoto(k); return o; });
const fotoCache = {};
async function fotoURL(id) { if (!id) return null; if (!(id in fotoCache)) fotoCache[id] = await getFoto(id); return fotoCache[id]; }
function resizeImage(file, max = 900) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); res(c.toDataURL('image/jpeg', .82)); };
    img.onerror = rej; img.src = URL.createObjectURL(file);
  });
}

/* ===== UI base ===== */
const $ = s => document.querySelector(s);
const view = $('#view');
let tab = 'rotina';
const sub = { treino: 'hoje', conhecimento: 'andamento', closet: 'pecas' };
const titles = { rotina: 'Cotidiano', treino: 'Crescimento', skin: 'Cuidados com a pele', conhecimento: 'Conhecimento', closet: 'Closet' };

document.querySelectorAll('[data-ic]').forEach(el => el.innerHTML = ic(el.dataset.ic));
$('#menuBtn').innerHTML = ic('ellipsis');
document.querySelectorAll('.tabbar button').forEach(b => b.onclick = () => { tab = b.dataset.tab; document.querySelectorAll('.tabbar button').forEach(x => x.classList.toggle('active', x === b)); render(); window.scrollTo(0, 0); });
function openSheet(html, onMount) { $('#sheet').innerHTML = html; $('#modal').classList.remove('hidden'); onMount && onMount($('#sheet')); }
function closeSheet() { $('#modal').classList.add('hidden'); $('#sheet').innerHTML = ''; }
function closeAndRefresh() { closeSheet(); render(); }
$('#modal').onclick = e => { if (e.target.id === 'modal') closeAndRefresh(); };
const render = () => { $('#title').textContent = titles[tab]; ({ rotina: rRotina, treino: rTreino, skin: rSkin, conhecimento: rConh, closet: rCloset })[tab](); };
function seg(key, opts) { return `<div class="seg">${opts.map(([v, l]) => `<button data-seg="${key}" data-v="${v}" class="${sub[key] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
view.addEventListener('click', e => { const b = e.target.closest('[data-seg]'); if (b) { sub[b.dataset.seg] = b.dataset.v; render(); } });

/* ===== Assistente (dicas por regras, sem internet) ===== */
function dropLevel(p) { return Math.max(0, Math.min(1, (p.nivel ?? 100) / 100)); }
function usoInfo(r) { const ult = r.usos.length ? r.usos[r.usos.length - 1] : null; const desde = daysBetween(ult || r.criado, today()); const em90 = r.usos.filter(d => daysBetween(d, today()) <= 90).length; return { ult, desde, em90 }; }
function motivosDoacao(r) {
  const m = []; const u = usoInfo(r);
  if (u.desde >= 60) m.push(`sem uso há ${u.desde} dias`);
  if (r.nota && r.nota <= 2) m.push('nota ' + fmtNota(r.nota) + (r.motivos?.length ? ' (' + r.motivos.map(x => x === 'Outros' && r.motivoOutro ? r.motivoOutro : x).join(', ').toLowerCase() + ')' : ''));
  if (r.naoCombina) m.push('não combina com o resto');
  return m;
}
function treinoDoDia() {
  const dias = D.treino.dias; if (!dias.length) return null;
  const hoje = D.treino.historico.find(h => h.data === today()); if (hoje) return dias.find(d => d.id === hoje.diaId) || dias[0];
  if (D.treino.proximo && dias.find(d => d.id === D.treino.proximo)) return dias.find(d => d.id === D.treino.proximo);
  const last = D.treino.historico[D.treino.historico.length - 1]; if (!last) return dias[0];
  const i = dias.findIndex(d => d.id === last.diaId); return dias[(i + 1) % dias.length];
}
function streak(kind) { let n = 0; const d = new Date(); for (;;) { const k = d.toLocaleDateString('sv-SE'); if (kind === 'skin' ? (D.rotina.checks[k]?.skinAM && D.rotina.checks[k]?.skinPM) : D.rotina.checks[k]?.[kind]) { n++; d.setDate(d.getDate() - 1); } else if (n === 0 && k === today()) { d.setDate(d.getDate() - 1); } else break; } return n; }
// Sequência semanal: a semana (seg a dom) conta se tiver pelo menos `meta` treinos
function inicioSemana(d) { const x = new Date(d); const k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); x.setHours(12, 0, 0, 0); return x; }
function treinosNaSemana(ini) { let n = 0; const x = new Date(ini); for (let i = 0; i < 7; i++) { if (D.rotina.checks[x.toLocaleDateString('sv-SE')]?.treino) n++; x.setDate(x.getDate() + 1); } return n; }
function seqSemanas() {
  const meta = D.treino.metaSemana || 3; const atual = inicioSemana(new Date());
  const feitosAtual = treinosNaSemana(atual);
  let n = feitosAtual >= meta ? 1 : 0; const w = new Date(atual);
  for (;;) { w.setDate(w.getDate() - 7); if (treinosNaSemana(w) >= meta) n++; else break; if (n > 520) break; }
  return { semanas: n, feitosAtual, meta, atual };
}
function dicas() {
  const t = [];
  // treino
  const sq = seqSemanas(); const falta = sq.meta - sq.feitosAtual; const diasRest = 7 - ((new Date().getDay() + 6) % 7);
  if (falta > 0 && falta <= diasRest && sq.semanas > 0) t.push(['🔥 Sequência', `Faltam ${falta} treino(s) esta semana para manter sua sequência de ${sq.semanas} semana(s).`]);
  else if (falta <= 0) t.push(['🔥 Sequência', `Meta da semana batida (${sq.feitosAtual}/${sq.meta})! Sequência de ${sq.semanas} semana(s).`]);
  const ultTreino = [...D.treino.historico].reverse()[0];
  if (ultTreino && daysBetween(ultTreino.data, today()) >= 4) t.push(['🏋️ Crescimento', `Seu último treino foi há ${daysBetween(ultTreino.data, today())} dias. Que tal o ${treinoDoDia()?.nome || 'treino'} hoje?`]);
  for (const d of D.treino.dias) for (const ex of d.exercicios) {
    const regs = D.treino.historico.filter(h => h.cargas && ex.id in h.cargas);
    if (regs.length >= 4) { const ult = regs.slice(-4).map(h => +h.cargas[ex.id]); if (ult.every(c => c === ult[0])) t.push(['📈 Progressão', `${ex.nome} está com ${ult[0]} kg nos últimos 4 treinos. Se estiver fácil, tente subir um pouco a carga.`]); }
  }
  const rec = recordesHoje(); if (rec.length) { const nomes = D.treino.dias.flatMap(d => d.exercicios).filter(e => rec.includes(e.id)).map(e => e.nome); t.unshift(['🏆 Recorde', `Novo recorde pessoal hoje em ${nomes.join(', ')}! Mandou bem.`]); }
  // skin
  for (const p of D.skin.produtos) { const l = dropLevel(p); if (l <= REPOR) t.push(['💧 Cuidado', `${p.nome} está acabando. Já pode colocar na lista de compras.`]); }
  const sSk = streak('skin'); if (sSk >= 7) t.push(['✨ Cuidado', `${sSk} dias seguidos de skin care. Constância é o que mais dá resultado!`]);
  // closet
  const doar = D.closet.roupas.filter(r => motivosDoacao(r).length); if (doar.length) t.push(['👕 Closet', `${doar.length} peça(s) com sugestão de doação. Veja na aba Closet → Doar.`]);
  const parada = D.closet.roupas.filter(r => { const u = usoInfo(r); return u.desde >= 30 && u.desde < 60; }).sort((a, b) => usoInfo(b).desde - usoInfo(a).desde)[0];
  if (parada) t.push(['👕 Closet', `Você não usa "${parada.nome}" há ${usoInfo(parada).desde} dias. Que tal usar essa semana?`]);
  // conhecimento
  const and = D.conhecimento.itens.filter(i => i.status === 'andamento');
  const esquecido = and.find(i => i.atualizado && daysBetween(i.atualizado, today()) >= 14);
  if (esquecido) t.push(['📚 Conhecimento', `Você parou "${esquecido.titulo}" em ${esquecido.progresso || 'algum ponto'} há ${daysBetween(esquecido.atualizado, today())} dias. Continuar ou abandonar?`]);
  if (!and.length && D.conhecimento.itens.some(i => i.status === 'quero')) { const q = D.conhecimento.itens.find(i => i.status === 'quero'); t.push(['📚 Conhecimento', `Nada em andamento agora. Que tal começar "${q.titulo}" da sua lista?`]); }
  // dicas gerais: 2 por dia, sorteadas, para sempre ter algo novo
  const GERAIS = [
    ['💧 Cuidado', 'Protetor solar todo dia, mesmo nublado ou em casa perto da janela. Reaplique a cada 2 a 3 horas se ficar no sol.'],
    ['💧 Cuidado', 'Aplique os produtos do mais leve para o mais denso: sérum antes do hidratante, e protetor solar por último de manhã.'],
    ['💧 Cuidado', 'Ácidos e retinol costumam ir à noite, porque deixam a pele mais sensível ao sol.'],
    ['💧 Cuidado', 'Produto novo? Teste antes numa área pequena, como atrás da orelha, por 1 ou 2 dias.'],
    ['🏋️ Crescimento', 'Sono é parte do treino: é dormindo que o músculo se recupera. Tente manter de 7 a 9 horas.'],
    ['🏋️ Crescimento', 'Progressão aos poucos: quando completar todas as séries com folga, suba um pouco a carga.'],
    ['🏋️ Crescimento', 'Beba água antes, durante e depois do treino, principalmente no calor.'],
    ['🏋️ Crescimento', 'Execução vale mais que carga. Se a forma piorar no fim da série, diminua o peso.'],
    ['🏋️ Crescimento', 'Um aquecimento de 5 a 10 minutos reduz o risco de lesão e melhora o rendimento.'],
    ['📚 Conhecimento', 'Leu ou assistiu algo marcante? Salve a frase favorita, que ela pode aparecer aqui na tela inicial.'],
    ['📚 Conhecimento', 'Dez páginas por dia dão mais de 12 livros por ano.'],
    ['📚 Conhecimento', 'Dê nota logo depois de terminar, enquanto a impressão ainda está fresca.'],
    ['👕 Closet', 'Regra dos 30 usos: antes de comprar uma peça, pense se vai usar ela pelo menos 30 vezes.'],
    ['👕 Closet', 'Peças neutras (preto, branco, cinza, bege, jeans) combinam entre si e multiplicam seus looks.'],
    ['👕 Closet', 'Marque "usei hoje" nas roupas para o app saber o que você realmente usa e sugerir melhor.'],
    ['✨ Bem-estar', 'Pequenas vitórias contam: cada check de hoje é um passo a mais.'],
  ];
  const rnd = seedRand('dica:' + today()); const g1 = Math.floor(rnd() * GERAIS.length); let g2 = Math.floor(rnd() * GERAIS.length); if (g2 === g1) g2 = (g2 + 1) % GERAIS.length;
  t.push(GERAIS[g1], GERAIS[g2]);
  return t;
}

/* ===== ROTINA ===== */
function seedRand(seed) { let h = 2166136261; for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }; }
function fraseDoDia() {
  const todas = D.conhecimento.itens.flatMap(it => (it.frases || []).map(f => ({ f, it })));
  if (!todas.length) return null;
  const k = D.rotina.fraseExtra || 0;
  return todas[Math.floor(seedRand(today() + ':' + k)() * todas.length)];
}
function recordesHoje() {
  const h = D.treino.historico.find(x => x.data === today()); if (!h) return [];
  const prev = D.treino.historico.filter(x => x.data < today());
  return Object.entries(h.cargas || {}).filter(([id, c]) => { const ant = prev.filter(x => x.cargas && id in x.cargas).map(x => +x.cargas[id]); return ant.length && +c > Math.max(...ant); }).map(([id]) => id);
}
const REPOR = .2;
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const dowHoje = () => new Date().getDay();
function goTo(t, subv) { if (subv) Object.assign(sub, subv); document.querySelector(`.tabbar [data-tab=${t}]`).click(); }
function produtosDe(dow, per) { return D.skin.produtos.filter(p => p.agenda?.[dow]?.[per]); }
function rRotina() {
  const c = D.rotina.checks[today()] || {};
  const ds = dicas(); const i = (D.rotina.dicaIdx || 0) % ds.length; const [dt, dx] = ds[i]; const EMO = { '🏆': 'trophy', '✨': 'sparkles', '🔥': 'flame', '🏋️': 'dumbbell', '📈': 'trending-up', '💧': 'droplet', '✨': 'sparkles', '👕': 'shirt', '📚': 'library', '💡': 'lightbulb' }; const dtH = esc(dt).replace(/^(\S+)\s/u, (m, e) => EMO[e] ? ic(EMO[e]) + ' ' : m);
  const td = treinoDoDia(); const dow = dowHoje();
  const am = produtosDe(dow, 'am'), pm = produtosDe(dow, 'pm');
  const lendo = D.conhecimento.itens.filter(x => x.status === 'andamento').slice(0, 3);
  const look = lookDoDia();
  const repor = D.skin.produtos.filter(p => dropLevel(p) <= REPOR);
  const fr = fraseDoDia();
  const fraseH = fr ? `<figure class="frase" id="frase"><blockquote>${esc(fr.f)}</blockquote><figcaption>— ${fr.it.tipo === 'livro' && fr.it.autor ? esc(fr.it.autor) + ', ' : ''}${esc(fr.it.titulo)}</figcaption></figure>` : '';
  const feitos = [c.treino, c.skinAM, c.skinPM].filter(Boolean).length;
  const box = (k, on) => `<button class="ckbox ${on ? 'on' : ''}" data-ck="${k}" aria-label="Marcar">${on ? ic('check') : ''}</button>`;
  view.innerHTML = `
  <div class="row between"><p class="muted" style="margin:6px 0">${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p><span class="chip ${feitos === 3 ? 'ok' : ''}">${feitos}/3 hoje</span></div>
  <div class="prog"><div style="width:${feitos / 3 * 100}%"></div></div>

  <div class="tile t-treino ${c.treino ? 'done' : ''}" data-go="treino">
    <div class="tile-ic">${ic('dumbbell')}</div>
    <div class="grow"><b>${td ? esc(td.nome) : 'Treino'}</b><div class="muted small">${td ? td.exercicios.length + ' exercícios' : 'Cadastre suas fichas'} · ${ic('flame')} ${seqSemanas().semanas} sem. · ${seqSemanas().feitosAtual}/${seqSemanas().meta}</div></div>
    ${box('treino', c.treino)}
  </div>

  <div class="tile t-skin ${c.skinAM && c.skinPM ? 'done' : ''}" data-go="skin">
    <div class="tile-ic">${ic('droplet')}</div>
    <div class="grow"><b>Cuidados com a pele</b>
      <div class="skin-line"><span>${ic('sun')} ${am.length ? am.map(p => esc(p.nome)).join(', ') : 'nada hoje'}</span>${box('skinAM', c.skinAM)}</div>
      <div class="skin-line"><span>${ic('moon')} ${pm.length ? pm.map(p => esc(p.nome)).join(', ') : 'nada hoje'}</span>${box('skinPM', c.skinPM)}</div>
      ${repor.length ? `<div class="repor">${ic('flask-conical')} Repor: ${repor.map(p => esc(p.nome)).join(', ')}</div>` : ''}
    </div>
  </div>

  ${fraseH}
  <div class="tip"><b class="row" style="gap:6px">${dtH}</b>${esc(dx)}<div class="row between" style="margin-top:8px"><span class="muted small">${i + 1} de ${ds.length}</span><button class="btn-sm" id="nextTip">Próxima dica →</button></div></div>

  <div class="two">
    <div class="tile mini" data-go="conhecimento"><div class="tile-ic">${ic('library')}</div><div class="grow"><b>Continuar</b>${lendo.length ? lendo.map(x => `<div class="muted small ell">${esc(x.titulo)}${x.progresso ? ' · ' + esc(x.progresso) : ''}</div>`).join('') : '<div class="muted small">Nada em andamento</div>'}</div></div>
    <div class="tile mini" data-go="closet"><div class="tile-ic">${ic('shirt')}</div><div class="grow"><b>Look do dia</b>${look.length ? look.map(x => `<div class="muted small ell">${esc(x.nome)}</div>`).join('') : '<div class="muted small">Adicione suas roupas</div>'}</div></div>
  </div>
`;
  view.querySelectorAll('[data-ck]').forEach(b => b.onclick = e => { e.stopPropagation(); toggleCheck(b.dataset.ck); });
  view.querySelectorAll('[data-go]').forEach(t => t.onclick = () => goTo(t.dataset.go));
  const fe = $('#frase'); if (fe) fe.onclick = () => { D.rotina.fraseExtra = (D.rotina.fraseExtra || 0) + 1; save(); rRotina(); };
  $('#nextTip').onclick = () => { D.rotina.dicaIdx = (i + 1); save(); rRotina(); };
}
function toggleCheck(kind) {
  const k = today(); const c = D.rotina.checks[k] = D.rotina.checks[k] || {};
  c[kind] = !c[kind];
  if (kind === 'skinAM' || kind === 'skinPM') produtosDe(dowHoje(), kind === 'skinAM' ? 'am' : 'pm').forEach(p => { const g = p.gasto ?? 2; p.nivel = Math.max(0, Math.min(100, (p.nivel ?? 100) + (c[kind] ? -g : g))); });
  if (kind === 'treino') {
    if (c.treino) { const td = treinoDoDia(); if (td && !D.treino.historico.some(h => h.data === k)) { const cargas = {}; td.exercicios.forEach(e => cargas[e.id] = +e.carga || 0); D.treino.historico.push({ data: k, diaId: td.id, cargas }); } D.treino.proximo = null; }
    else D.treino.historico = D.treino.historico.filter(h => h.data !== k);
  }
  save(); render();
}

/* ===== TREINO ===== */
function rTreino() {
  if (sub.treino !== 'hoje' && sub.treino !== 'graficos' && sub.treino !== 'fichas') sub.treino = 'hoje';
  view.innerHTML = seg('treino', [['hoje', 'Hoje'], ['graficos', 'Evolução'], ['fichas', 'Fichas']]) + '<div id="tv"></div>';
  const tv = $('#tv');
  const s = sub.treino;
  if (s === 'hoje') {
    const td = treinoDoDia(); const feito = D.rotina.checks[today()]?.treino; const recs = recordesHoje();
    if (!td) { tv.innerHTML = `<div class="empty">Crie sua primeira ficha em "Fichas".</div>`; return; }
    const sq = seqSemanas(); const dd = new Date(sq.atual); const hojeK = today();
    const bolas = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((l, k) => { const key = dd.toLocaleDateString('sv-SE'); dd.setDate(dd.getDate() + 1); const on = D.rotina.checks[key]?.treino; return `<span class="wk ${on ? 'on' : ''} ${key === hojeK ? 'hoje' : ''}">${on ? ic('check') : l}</span>`; }).join('');
    const seqH = `<div class="card seq"><div class="row between"><div class="row grow" style="gap:10px"><span class="seq-ic">${ic('flame')}</span><div><b style="font-size:20px">${sq.semanas}</b> <span class="muted small">${sq.semanas === 1 ? 'semana' : 'semanas'}</span><div class="muted small">${sq.feitosAtual}/${sq.meta} nesta semana</div></div></div>
      <select id="meta" class="meta-sel">${[2, 3, 4, 5, 6].map(n => `<option value="${n}" ${n === sq.meta ? 'selected' : ''}>meta ${n}x</option>`).join('')}</select></div>
      <div class="wk-row">${bolas}</div></div>`;
    tv.innerHTML = seqH + `<div class="card"><h2>${esc(td.nome)} ${feito ? '<span class="chip ok">Feito hoje</span>' : ''}</h2>
      <p class="muted small">Toque no exercício para ver notas, dicas e evolução. Ajuste a carga aqui se mudou.</p>
      ${td.exercicios.map(e => `<div class="ex-row" style="padding:8px 0;border-bottom:1px solid var(--line)"><div data-exo="${e.id}" style="cursor:pointer"><b>${esc(e.nome)}</b> <span class="muted">›</span>${recs.includes(e.id) ? ` <span class="chip rec">${ic('trophy')} Recorde</span>` : ''}<div class="muted small">${esc(e.series)}${e.notas?.length ? ' · ' + ic('notebook-pen') + ' ' + e.notas.length : ''}</div></div><div class="row"><input class="pill-input" type="number" inputmode="decimal" data-ex="${e.id}" value="${e.carga ?? ''}"> kg</div></div>`).join('')}
      <div class="row" style="margin-top:12px;gap:8px"><button class="${feito ? '' : 'btn-acc'}" id="done" style="flex:1">${feito ? 'Desmarcar' : ic('check') + ' Treinei'}</button>
      ${D.treino.dias.length > 1 && !feito ? `<select id="trocar" style="flex:1;margin:0"><option value="">Trocar treino…</option>${D.treino.dias.map(d => `<option value="${d.id}">${esc(d.nome)}</option>`).join('')}</select>` : ''}</div></div>`;
    tv.querySelectorAll('[data-ex]').forEach(inp => inp.onchange = () => { const e = td.exercicios.find(x => x.id === inp.dataset.ex); e.carga = +inp.value; const h = D.treino.historico.find(x => x.data === today()); if (h) { h.cargas[e.id] = e.carga; save(); rTreino(); } else save(); });
    tv.querySelectorAll('[data-exo]').forEach(el => el.onclick = () => abrirExercicio(td.exercicios.find(x => x.id === el.dataset.exo)));
    tv.querySelector('#done').onclick = () => toggleCheck('treino');
    tv.querySelector('#meta').onchange = e => { D.treino.metaSemana = +e.target.value; save(); rTreino(); };
    const tr = tv.querySelector('#trocar'); if (tr) tr.onchange = () => { if (tr.value) { D.treino.proximo = tr.value; save(); rTreino(); } };
  }
  if (s === 'graficos') {
    const dias = D.treino.dias; if (!dias.length) { tv.innerHTML = '<div class="empty">Sem fichas ainda.</div>'; return; }
    if (!dias.find(d => d.id === sub.evo)) sub.evo = dias[0].id;
    const d = dias.find(x => x.id === sub.evo);
    const freq = {}; D.treino.historico.forEach(h => { const w = h.data.slice(0, 7); freq[w] = (freq[w] || 0) + 1; });
    tv.innerHTML = `<div class="seg">${dias.map(x => `<button data-evo="${x.id}" class="${x.id === d.id ? 'on' : ''}">${esc(x.nome)}</button>`).join('')}</div>` +
      (d.exercicios.map(e => { const pts = D.treino.historico.filter(h => h.cargas && e.id in h.cargas).map(h => [h.data, +h.cargas[e.id]]); return `<div class="card" data-exo="${e.id}" style="cursor:pointer"><h2>${esc(e.nome)} <span class="muted">›</span></h2>${pts.length < 2 ? '<p class="muted small">Dê check em pelo menos 2 treinos para ver o gráfico.</p>' : lineChart(pts)}</div>`; }).join('') || '<div class="empty">Sem exercícios nessa ficha.</div>') +
      `<div class="card"><h2>Treinos por mês <span class="muted small">todas as fichas</span></h2>${barChart(Object.entries(freq).slice(-6))}</div>`;
    tv.querySelectorAll('[data-evo]').forEach(b => b.onclick = () => { sub.evo = b.dataset.evo; rTreino(); });
    tv.querySelectorAll('[data-exo]').forEach(el => el.onclick = () => abrirExercicio(d.exercicios.find(x => x.id === el.dataset.exo)));
  }
  if (s === 'fichas') {
    tv.innerHTML = D.treino.dias.map(d => `<div class="card"><h2>${esc(d.nome)} <button class="btn-sm" data-edit="${d.id}">Editar</button></h2><ul class="list">${d.exercicios.map(e => `<li data-exo="${e.id}" style="cursor:pointer"><span class="grow">${esc(e.nome)}</span><span class="muted small">${esc(e.series)} · ${e.carga ?? '-'} kg ›</span></li>`).join('')}</ul></div>`).join('') + `<button class="btn-acc" id="novo" style="width:100%">+ Nova ficha</button>`;
    tv.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editFicha(D.treino.dias.find(d => d.id === b.dataset.edit)));
    tv.querySelectorAll('[data-exo]').forEach(el => el.onclick = () => abrirExercicio(D.treino.dias.flatMap(d => d.exercicios).find(x => x.id === el.dataset.exo)));
    tv.querySelector('#novo').onclick = () => editFicha(null);
  }
}
function abrirExercicio(e) {
  if (!e) return; e.notas = e.notas || [];
  const draw = s => {
    const pts = D.treino.historico.filter(h => h.cargas && e.id in h.cargas).map(h => [h.data, +h.cargas[e.id]]);
    s.innerHTML = `<h2>${esc(e.nome)}</h2><p class="muted small" style="margin-top:-6px">${esc(e.series)} · ${e.carga ?? '-'} kg</p>
    ${pts.length >= 2 ? lineChart(pts) : '<p class="muted small">O gráfico aparece depois de 2 treinos com check.</p>'}
    <h3>Notas e dicas</h3>
    ${e.notas.length ? `<ul class="list">${[...e.notas].reverse().map(n => `<li><div class="grow"><div style="white-space:pre-wrap">${esc(n.texto)}</div><div class="muted small">${fmtDate(n.data)}</div></div><button class="btn-sm btn-del" data-del="${n.id}">${ic('x')}</button></li>`).join('')}</ul>` : '<p class="muted small">Nenhuma nota ainda. Ex: "pegada mais fechada", "subir para 45 kg semana que vem".</p>'}
    <textarea id="nt" placeholder="Nova nota ou dica…" style="min-height:70px"></textarea>
    <button class="btn-acc" id="add" style="width:100%">Salvar nota</button>`;
    s.querySelector('#add').onclick = () => { const v = s.querySelector('#nt').value.trim(); if (v) { e.notas.push({ id: uid(), texto: v, data: today() }); save(); draw(s); } };
    s.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { e.notas = e.notas.filter(n => n.id !== b.dataset.del); save(); draw(s); });
  };
  openSheet('', draw);
}
function editFicha(d) {
  const novo = !d; d = d ? JSON.parse(JSON.stringify(d)) : { id: uid(), nome: '', exercicios: [] };
  const draw = s => {
    s.innerHTML = `<h2>${novo ? 'Nova ficha' : 'Editar ficha'}</h2><label>Nome</label><input id="fn" value="${esc(d.nome)}" placeholder="Ex: Treino A - Peito">
    <label>Exercícios</label>${d.exercicios.map((e, i) => `<div class="card" style="margin:6px 0;padding:10px"><input data-f="nome" data-i="${i}" value="${esc(e.nome)}" placeholder="Exercício"><div class="row"><input data-f="series" data-i="${i}" value="${esc(e.series)}" placeholder="4x10" style="margin:0"><input data-f="carga" data-i="${i}" type="number" inputmode="decimal" value="${e.carga ?? ''}" placeholder="kg" style="margin:0"><button class="btn-sm btn-del" data-rm="${i}">${ic('x')}</button></div></div>`).join('')}
    <button id="addEx" style="width:100%;margin-bottom:10px">+ Exercício</button>
    <button class="btn-acc" id="ok" style="width:100%">Salvar</button>${novo ? '' : '<button class="btn-del" id="del" style="width:100%;margin-top:8px">Apagar ficha</button>'}`;
    s.querySelector('#fn').oninput = e => d.nome = e.target.value;
    s.querySelectorAll('[data-f]').forEach(inp => inp.oninput = () => { const e = d.exercicios[+inp.dataset.i]; e[inp.dataset.f] = inp.dataset.f === 'carga' ? +inp.value : inp.value; });
    s.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { d.exercicios.splice(+b.dataset.rm, 1); draw(s); });
    s.querySelector('#addEx').onclick = () => { d.exercicios.push({ id: uid(), nome: '', series: '', carga: '' }); draw(s); };
    s.querySelector('#ok').onclick = () => { d.nome = d.nome.trim() || 'Treino'; d.exercicios = d.exercicios.filter(e => e.nome.trim()); const i = D.treino.dias.findIndex(x => x.id === d.id); if (i >= 0) D.treino.dias[i] = d; else D.treino.dias.push(d); save(); closeSheet(); render(); };
    const del = s.querySelector('#del'); if (del) del.onclick = () => { if (confirm('Apagar esta ficha?')) { D.treino.dias = D.treino.dias.filter(x => x.id !== d.id); save(); closeSheet(); render(); } };
  };
  openSheet('', draw);
}
function lineChart(pts) {
  const W = 320, H = 160, P = 28; const ys = pts.map(p => p[1]); let mn = Math.min(...ys), mx = Math.max(...ys); if (mn === mx) { mn -= 5; mx += 5; }
  const x = i => P + i * (W - P - 10) / (pts.length - 1), y = v => H - 22 - (v - mn) / (mx - mn) * (H - 40);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const first = ys[0], last = ys[ys.length - 1], diff = last - first;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}"><text x="2" y="${y(mx) + 4}" style="fill:var(--muted)" font-size="10">${mx}</text><text x="2" y="${y(mn) + 4}" style="fill:var(--muted)" font-size="10">${mn}</text>
  <path d="${path}" fill="none" style="stroke:var(--acc)" stroke-width="2.5" stroke-linejoin="round"/>${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p[1])}" r="3.5" style="fill:var(--acc)"/>`).join('')}
  <text x="${P}" y="${H - 4}" style="fill:var(--muted)" font-size="10">${fmtDate(pts[0][0])}</text><text x="${W - 10}" y="${H - 4}" style="fill:var(--muted)" font-size="10" text-anchor="end">${fmtDate(pts[pts.length - 1][0])}</text></svg>
  <p class="small" style="margin:4px 0 0;color:${diff > 0 ? 'var(--ok)' : 'var(--muted)'}">${diff > 0 ? '▲ +' : diff < 0 ? '▼ ' : ''}${diff} kg desde o início · atual ${last} kg</p>`;
}
function barChart(entries) {
  if (!entries.length) return '<p class="muted small">Dê check nos treinos para ver aqui.</p>';
  const mx = Math.max(...entries.map(e => e[1])); const W = 320, H = 140, bw = (W - 20) / entries.length;
  const meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" style="height:140px">${entries.map(([m, v], i) => { const h = v / mx * (H - 40); return `<rect x="${10 + i * bw + bw * .2}" y="${H - 20 - h}" width="${bw * .6}" height="${h}" rx="5" style="fill:var(--acc)"/><text x="${10 + i * bw + bw / 2}" y="${H - 24 - h}" style="fill:var(--text)" font-size="11" text-anchor="middle">${v}</text><text x="${10 + i * bw + bw / 2}" y="${H - 5}" style="fill:var(--muted)" font-size="10" text-anchor="middle">${meses[+m.slice(5) - 1]}</text>`; }).join('')}</svg>`;
}

/* ===== SKIN CARE ===== */
// Cor da gota muda a cada 20%: azul (cheia) → verde-água → verde (últimos 20%, com +)
const DROP_CORES = ['#4cd38a', '#2ec9a6', '#2bbfc6', '#3aaee6', '#5a9dff'];
function dropSVG(level) {
  const lvl = Math.max(0, Math.min(1, level)); const faixa = Math.min(4, Math.floor(lvl * 5 - 1e-9)); const col = DROP_CORES[Math.max(0, faixa)]; const id = 'g' + uid();
  const fim = lvl <= .2;
  return `<svg class="drop" viewBox="0 0 38 38"><defs><clipPath id="${id}"><path d="M15 2 C15 2 3 16 3 24 a12 12 0 0 0 24 0 C27 16 15 2 15 2Z"/></clipPath></defs>
  <rect x="0" y="${38 - 36 * lvl}" width="30" height="38" fill="${col}" clip-path="url(#${id})"/><path d="M15 2 C15 2 3 16 3 24 a12 12 0 0 0 24 0 C27 16 15 2 15 2Z" fill="none" stroke="${col}" stroke-width="2"/>
  ${fim ? `<path d="M32 3v9M27.5 7.5h9" stroke="${col}" stroke-width="3" stroke-linecap="round"/>` : ''}</svg>`;
}
function nivelTxt(l) { return l <= .05 ? 'Vazio' : l <= .2 ? 'Quase vazio' : l <= .5 ? 'Meio cheio' : l <= .85 ? 'Quase cheio' : 'Cheio'; }
function prodMini(p) { const l = dropLevel(p); return `<li>${dropSVG(l)}<div class="grow"><b>${esc(p.nome)}</b></div></li>`; }
function resumoAgenda(p) {
  const a = p.agenda || {}; const am = [], pm = [];
  for (let d = 0; d < 7; d++) { if (a[d]?.am) am.push(d); if (a[d]?.pm) pm.push(d); }
  const f = l => l.length === 7 ? 'todo dia' : l.length ? l.map(d => DIAS[d]).join(', ') : '';
  if (am.length && am.join() === pm.join()) return ic('sun-moon') + ' ' + f(am);
  return [am.length ? ic('sun') + ' ' + f(am) : '', pm.length ? ic('moon') + ' ' + f(pm) : ''].filter(Boolean).join(' · ') || 'Sem dias marcados';
}
function rSkin() {
  if (sub.skinDia == null) sub.skinDia = dowHoje();
  const d = sub.skinDia;
  view.innerHTML = `<div class="seg seg-dias">${DIAS.map((n, i) => `<button data-dia="${i}" class="${i === d ? 'on' : ''}">${n}${i === dowHoje() ? '<i class="dot"></i>' : ''}</button>`).join('')}<button data-dia="p" class="prod ${d === 'p' ? 'on' : ''}">${ic('flask-conical')}<small>Produtos</small></button></div><div id="sv"></div>`;
  view.querySelectorAll('[data-dia]').forEach(b => b.onclick = () => { sub.skinDia = b.dataset.dia === 'p' ? 'p' : +b.dataset.dia; rSkin(); });
  const sv = $('#sv');
  if (d !== 'p') {
    const ehHoje = d === dowHoje(); const c = D.rotina.checks[today()] || {};
    const per = (k, icone, nome) => { const l = produtosDe(d, k); const ck = k === 'am' ? 'skinAM' : 'skinPM';
      return `<div class="card"><h2><span class="row">${ic(icone)} ${nome}</span> ${ehHoje ? `<button class="ckbox ${c[ck] ? 'on' : ''}" data-ck="${ck}">${c[ck] ? ic('check') : ''}</button>` : ''}</h2><ul class="list">${l.map(prodMini).join('') || '<li class="muted small">Nenhum produto nesse turno</li>'}</ul></div>`; };
    sv.innerHTML = per('am', 'sun', 'Manhã') + per('pm', 'moon', 'Noite');
    sv.querySelectorAll('[data-ck]').forEach(b => b.onclick = () => toggleCheck(b.dataset.ck));
  } else {
    sv.innerHTML = `<button class="btn-acc" id="novo" style="width:100%;margin:8px 0">+ Adicionar produto</button>
    <div class="card"><ul class="list">${D.skin.produtos.map(p => { const l = dropLevel(p); return `<li><span data-p="${p.id}" style="cursor:pointer" class="row grow">${dropSVG(l)}<span class="grow"><b>${esc(p.nome)}</b>${l <= REPOR ? ' <span class="chip ok">Repor</span>' : ''}<div class="muted small">${resumoAgenda(p)}</div></span></span><button class="btn-sm" data-menos="${p.id}">−5%</button></li>`; }).join('') || '<li class="muted">Adicione seus produtos</li>'}</ul></div>
    <p class="muted small">Toque no produto para escolher os dias, os turnos e quanto ele gasta por uso. A cada check, a gota desce sozinha. O botão −5% serve para ajustes manuais.</p>`;
    sv.querySelector('#novo').onclick = () => editProduto(null);
    sv.querySelectorAll('[data-p]').forEach(li => li.onclick = () => editProduto(D.skin.produtos.find(p => p.id === li.dataset.p)));
    sv.querySelectorAll('[data-menos]').forEach(b => b.onclick = () => { const p = D.skin.produtos.find(x => x.id === b.dataset.menos); p.nivel = Math.max(0, (p.nivel ?? 100) - 5); save(); rSkin(); });
  }
}
function editProduto(p) {
  const novo = !p; p = p ? { ...p, agenda: JSON.parse(JSON.stringify(p.agenda || {})) } : { id: uid(), nome: '', ml: '', nivel: 100, gasto: 2, agenda: {} };
  const draw = s => {
    s.innerHTML = `<h2>${novo ? 'Novo produto' : esc(p.nome)}</h2>
    <div class="row">${dropSVG((p.nivel ?? 100) / 100)}<div class="grow"><label>Quanto ainda tem: <b id="lv">${p.nivel}%</b><span id="mlr" class="muted"></span></label><input id="nv" type="range" min="0" max="100" step="5" value="${p.nivel}"></div></div>
    <div class="row"><div class="grow"><label>Nome</label><input id="n" value="${esc(p.nome)}" placeholder="Ex: Sérum vitamina C"></div><div style="width:110px"><label>Tamanho (ml)</label><input id="ml" type="number" inputmode="decimal" value="${p.ml ?? ''}" placeholder="30"></div></div>
    <label>Quanto gasta por uso: <b id="gv">${p.gasto ?? 2}%</b> <span class="muted small" id="gu"></span></label><input id="gs" type="range" min="0.5" max="10" step="0.5" value="${p.gasto ?? 2}">
    <label>Dias e turnos em que usa</label>
    <div class="agenda"><span></span><span class="muted small">${ic('sun')} Manhã</span><span class="muted small">${ic('moon')} Noite</span>
    ${DIAS.map((n, i) => `<span>${n}</span><button data-ag="${i}-am" class="${p.agenda[i]?.am ? 'on' : ''}">${p.agenda[i]?.am ? ic('check') : ''}</button><button data-ag="${i}-pm" class="${p.agenda[i]?.pm ? 'on' : ''}">${p.agenda[i]?.pm ? ic('check') : ''}</button>`).join('')}</div>
    <div class="row" style="gap:6px;margin:8px 0 12px"><button class="btn-sm" data-all="am">Toda manhã</button><button class="btn-sm" data-all="pm">Toda noite</button><button class="btn-sm" data-all="x">Limpar</button></div>
    <button class="btn-acc" id="ok" style="width:100%">Salvar</button>${novo ? '' : `<button id="refil" style="width:100%;margin-top:8px">${ic('refresh-cw')} Comprei um novo (100%)</button><button class="btn-del" id="del" style="width:100%;margin-top:8px">Apagar produto</button>`}`;
    const mlTxt = () => { const ml = +s.querySelector('#ml').value; s.querySelector('#mlr').textContent = ml ? ` · ~${Math.round(ml * p.nivel / 100)} ml` : ''; };
    const grab = () => { p.nome = s.querySelector('#n').value; p.ml = +s.querySelector('#ml').value || ''; p.nivel = +s.querySelector('#nv').value; p.gasto = +s.querySelector('#gs').value; };
    const gTxt = () => { const g = +s.querySelector('#gs').value; s.querySelector('#gv').textContent = g + '%'; s.querySelector('#gu').textContent = `(dura ~${Math.round(100 / g)} usos)`; };
    gTxt(); s.querySelector('#gs').oninput = gTxt;
    mlTxt(); s.querySelector('#ml').oninput = mlTxt;
    s.querySelector('#nv').oninput = e => { p.nivel = +e.target.value; s.querySelector('#lv').textContent = p.nivel + '%'; s.querySelector('.drop').outerHTML = dropSVG(p.nivel / 100); mlTxt(); };
    s.querySelectorAll('[data-ag]').forEach(b => b.onclick = () => { grab(); const [d, k] = b.dataset.ag.split('-'); p.agenda[d] = p.agenda[d] || {}; p.agenda[d][k] = !p.agenda[d][k]; draw(s); });
    s.querySelectorAll('[data-all]').forEach(b => b.onclick = () => { grab(); const k = b.dataset.all; for (let d = 0; d < 7; d++) { p.agenda[d] = p.agenda[d] || {}; if (k === 'x') p.agenda[d] = {}; else p.agenda[d][k] = true; } draw(s); });
    s.querySelector('#ok').onclick = () => { grab(); p.nome = p.nome.trim() || 'Produto'; const i = D.skin.produtos.findIndex(x => x.id === p.id); if (i >= 0) D.skin.produtos[i] = p; else D.skin.produtos.push(p); save(); closeSheet(); render(); };
    const r = s.querySelector('#refil'); if (r) r.onclick = () => { grab(); p.nivel = 100; draw(s); };
    const d = s.querySelector('#del'); if (d) d.onclick = () => { if (confirm('Apagar produto?')) { D.skin.produtos = D.skin.produtos.filter(x => x.id !== p.id); save(); closeSheet(); render(); } };
  };
  openSheet('', draw);
}

/* ===== CONHECIMENTO ===== */
const TIPOS = { livro: ['book-open', 'Livro'], filme: ['film', 'Filme'], serie: ['tv', 'Série'] };
const tipos = Object.fromEntries(Object.entries(TIPOS).map(([k, [i, n]]) => [k, ic(i) + ' ' + n]));
const stars = n => n ? `<span class="stars">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>` : '';
async function fillImgs(root) { for (const el of root.querySelectorAll('[data-img]')) { const u = await fotoURL(el.dataset.img); if (u) el.innerHTML = `<img src="${u}" alt="">`; } }
function rConh() {
  const s = sub.conhecimento; const C = D.conhecimento;
  if (!sub.conhTipos) sub.conhTipos = ['livro', 'filme', 'serie'];
  if (sub.busca == null) sub.busca = '';
  const filtrado = sub.conhTipos.length < 3;
  view.innerHTML = seg('conhecimento', [['concluido', 'Concluídos'], ['andamento', 'Andamento'], ['listas', 'Listas'], ['retro', 'Retrospectiva']]) +
    (s === 'retro' ? '' : `<div class="busca-row"><label class="busca">${ic('search')}<input id="busca" type="search" placeholder="Pesquisar pelo título" value="${esc(sub.busca)}"></label><button id="filtroBtn" class="filtro ${filtrado ? 'on' : ''}" aria-label="Filtros">${ic('filter')}${filtrado ? '<i class="dot"></i>' : ''}</button></div>
    <div id="filtroBox" class="filtro-box hidden">${Object.entries(TIPOS).map(([k, [i, n]]) => `<label class="row"><input type="checkbox" data-ft="${k}" ${sub.conhTipos.includes(k) ? 'checked' : ''}> ${ic(i)} ${n === 'Série' ? 'Séries' : n + 's'}</label>`).join('')}</div>`) +
    `<div id="cv"></div>${s === 'retro' ? '' : '<button class="btn-acc" id="novo" style="width:100%;margin-top:6px">+ Adicionar</button>'}`;
  const cv = $('#cv');
  const card = (i, mostrarStatus) => `<li data-i="${i.id}" style="cursor:pointer"><div class="capa" ${i.capaId ? `data-img="${i.capaId}"` : ''}>${ic(TIPOS[i.tipo][0])}</div><div class="grow"><b>${esc(i.titulo)}</b><div class="muted small">${tipos[i.tipo]}${i.autor ? ' · ' + esc(i.autor) : ''}${i.frases?.length ? ' · ' + ic('notebook-pen') + ' ' + i.frases.length : ''}${i.progresso && i.status === 'andamento' ? ' · parei em ' + esc(i.progresso) : ''}</div>${stars(i.nota)}${mostrarStatus ? `<div><span class="chip">${{ quero: 'Quero', andamento: 'Em andamento', concluido: 'Concluído' }[i.status]}</span></div>` : ''}</div></li>`;
  const lista = () => {
    const q = sub.busca.trim().toLowerCase();
    const itens = C.itens.filter(i => sub.conhTipos.includes(i.tipo));
    if (q && s !== 'retro') {
      const l = itens.filter(i => i.titulo.toLowerCase().includes(q) || (i.autor || '').toLowerCase().includes(q));
      cv.innerHTML = `<div class="card"><h2>Resultados <span class="muted small">${l.length}</span></h2><ul class="list">${l.map(i => card(i, true)).join('') || '<li class="muted">Nada encontrado</li>'}</ul></div>`;
    } else if (s === 'andamento' || s === 'concluido') {
      const l = itens.filter(i => i.status === s); cv.innerHTML = `<div class="card"><ul class="list">${l.map(i => card(i)).join('') || '<li class="muted">Nada aqui ainda</li>'}</ul></div>`;
    } else if (s === 'listas') {
      cv.innerHTML = C.listas.map(nome => { const l = itens.filter(i => i.status === 'quero' && i.lista === nome); return `<div class="card"><h2>${esc(nome)} <button class="btn-sm btn-del" data-dl="${esc(nome)}">Apagar lista</button></h2><ul class="list">${l.map(i => card(i)).join('') || '<li class="muted">Vazia</li>'}</ul></div>`; }).join('') +
        `<div class="row"><input id="nl" placeholder="Nova lista (ex: Férias)" style="margin:0"><button id="addL">Criar</button></div>`;
      cv.querySelector('#addL').onclick = () => { const v = cv.querySelector('#nl').value.trim(); if (v && !C.listas.includes(v)) { C.listas.push(v); save(); rConh(); } };
      cv.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => { if (confirm('Apagar a lista? Os itens dela voltam para a primeira lista.')) { C.listas = C.listas.filter(x => x !== b.dataset.dl); C.itens.forEach(i => { if (i.lista === b.dataset.dl) i.lista = C.listas[0] || ''; }); save(); rConh(); } });
    } else if (s === 'retro') {
      const base = new Date(); base.setDate(1); base.setMonth(base.getMonth() + (sub.retroOff || 0));
      const mes = base.toLocaleDateString('sv-SE').slice(0, 7);
      const nomeMes = base.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase());
      const l = C.itens.filter(i => i.status === 'concluido' && (i.concluidoEm || i.atualizado || '').startsWith(mes)).sort((a, b) => (b.nota || 0) - (a.nota || 0));
      const cont = t => l.filter(i => i.tipo === t).length; const notas = l.filter(i => i.nota).map(i => i.nota);
      const media = notas.length ? (notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1) : '-';
      cv.innerHTML = `<div class="row between" style="margin:8px 0"><button class="btn-sm" id="mPrev">‹</button><b>${nomeMes}</b><button class="btn-sm" id="mNext" ${!sub.retroOff ? 'disabled style="opacity:.3"' : ''}>›</button></div>
      <div class="stats"><div><b>${cont('livro')}</b><span>${ic('book-open')} livros</span></div><div><b>${cont('filme')}</b><span>${ic('film')} filmes</span></div><div><b>${cont('serie')}</b><span>${ic('tv')} séries</span></div><div><b>${media}</b><span>★ média</span></div></div>
      ${l.length ? `<div class="card"><h2>Concluídos no mês</h2><ul class="list">${l.map(i => card(i)).join('')}</ul></div>` : '<div class="empty">Nada concluído nesse mês ainda.</div>'}
      ${l[0]?.nota ? `<p class="muted small">Destaque do mês: <b>${esc(l[0].titulo)}</b></p>` : ''}`;
      cv.querySelector('#mPrev').onclick = () => { sub.retroOff = (sub.retroOff || 0) - 1; rConh(); };
      cv.querySelector('#mNext').onclick = () => { if ((sub.retroOff || 0) < 0) { sub.retroOff++; rConh(); } };
    }
    cv.querySelectorAll('[data-i]').forEach(li => li.onclick = () => editItem(C.itens.find(i => i.id === li.dataset.i)));
    fillImgs(cv);
  };
  lista();
  const bi = $('#busca'); if (bi) bi.oninput = () => { sub.busca = bi.value; lista(); };
  const fb = $('#filtroBtn'); if (fb) fb.onclick = () => $('#filtroBox').classList.toggle('hidden');
  view.querySelectorAll('[data-ft]').forEach(cb => cb.onchange = () => { const k = cb.dataset.ft; sub.conhTipos = cb.checked ? [...new Set([...sub.conhTipos, k])] : sub.conhTipos.filter(x => x !== k); const on = sub.conhTipos.length < 3; fb.classList.toggle('on', on); fb.innerHTML = ic('filter') + (on ? '<i class="dot"></i>' : ''); lista(); });
  const nv = $('#novo'); if (nv) nv.onclick = () => editItem(null);
}
function editItem(it) {
  const C = D.conhecimento; const novo = !it;
  it = it ? { ...it, frases: [...(it.frases || [])] } : { id: uid(), tipo: 'livro', titulo: '', autor: '', frases: [], status: ['listas', 'retro'].includes(sub.conhecimento) ? 'quero' : sub.conhecimento, nota: 0, progresso: '', lista: C.listas[0] || '', comentario: '' };
  let novaCapa = null;
  const draw = async s => {
    s.innerHTML = `<h2>${novo ? 'Adicionar' : 'Editar'}</h2>
    <div class="seg">${Object.entries(tipos).map(([v, l]) => `<button data-t="${v}" class="${it.tipo === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="row" style="align-items:flex-start;gap:12px"><label class="capa big" id="capaBox" ${it.capaId && !novaCapa ? `data-img="${it.capaId}"` : ''}>${novaCapa ? `<img src="${novaCapa}">` : ic('camera') + '<span class="small">Capa</span>'}<input type="file" accept="image/*" id="cf" style="display:none"></label>
    <div class="grow"><label>Título</label><input id="ti" value="${esc(it.titulo)}">${it.tipo === 'livro' ? `<label>Autor</label><input id="au" value="${esc(it.autor || '')}" placeholder="Ex: Clarice Lispector">` : ''}</div></div>
    <label>Status</label><div class="seg">${[['quero', 'Quero'], ['andamento', 'Em andamento'], ['concluido', 'Concluído']].map(([v, l]) => `<button data-s="${v}" class="${it.status === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${it.status === 'quero' ? `<label>Lista</label><select id="li">${C.listas.map(l => `<option ${it.lista === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : ''}
    ${it.status === 'andamento' ? `<label>Onde parei</label><input id="pr" value="${esc(it.progresso)}" placeholder="${it.tipo === 'livro' ? 'Pág. 120' : it.tipo === 'serie' ? 'T2 E5' : '1h10min'}">` : ''}
    ${it.status !== 'quero' ? `<label>Minha nota</label><div class="star-pick">${[1, 2, 3, 4, 5].map(n => `<button data-n="${n}" class="${it.nota >= n ? 'on' : ''}">★</button>`).join('')}</div>` : ''}
    <label>Comentário</label><textarea id="co" placeholder="O que achei…">${esc(it.comentario)}</textarea>
    <label>Frases favoritas <span class="muted small">(uma delas aparece no Cotidiano)</span></label>
    ${it.frases.map((f, k) => `<div class="frase-ed"><i>${esc(f)}</i><button class="btn-sm btn-del" data-fx="${k}">${ic('x')}</button></div>`).join('')}
    <div class="row" style="margin-bottom:12px"><textarea id="nf" placeholder="Escreva um trecho ou fala marcante…" style="min-height:52px;margin:0"></textarea><button id="addF">+</button></div>
    <button class="btn-acc" id="ok" style="width:100%">Salvar</button>${novo ? '' : '<button class="btn-del" id="del" style="width:100%;margin-top:8px">Apagar</button>'}`;
    const grab = () => { it.titulo = s.querySelector('#ti').value; const au = s.querySelector('#au'); if (au) it.autor = au.value; const nf = s.querySelector('#nf').value.trim(); if (nf) { it.frases.push(nf); s.querySelector('#nf').value = ''; } it.comentario = s.querySelector('#co').value; const pr = s.querySelector('#pr'); if (pr) it.progresso = pr.value; const li = s.querySelector('#li'); if (li) it.lista = li.value; };
    s.querySelector('#addF').onclick = () => { grab(); draw(s); };
    s.querySelectorAll('[data-fx]').forEach(b => b.onclick = () => { grab(); it.frases.splice(+b.dataset.fx, 1); draw(s); });
    s.querySelector('#cf').onchange = async e => { const f = e.target.files[0]; if (f) { grab(); novaCapa = await resizeImage(f, 600); draw(s); } };
    s.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { grab(); it.tipo = b.dataset.t; draw(s); });
    s.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { grab(); it.status = b.dataset.s; draw(s); });
    s.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { grab(); it.nota = it.nota === +b.dataset.n ? 0 : +b.dataset.n; draw(s); });
    s.querySelector('#ok').onclick = async () => { grab(); if (!it.titulo.trim()) return alert('Coloque um título'); if (novaCapa) { if (it.capaId) await delFoto(it.capaId); it.capaId = uid(); await putFoto(it.capaId, novaCapa); fotoCache[it.capaId] = novaCapa; } it.atualizado = today(); if (it.status === 'concluido' && !it.concluidoEm) it.concluidoEm = today(); if (it.status !== 'concluido') delete it.concluidoEm; const i = C.itens.findIndex(x => x.id === it.id); if (i >= 0) C.itens[i] = it; else C.itens.push(it); save(); closeSheet(); render(); };
    const d = s.querySelector('#del'); if (d) d.onclick = async () => { if (confirm('Apagar?')) { if (it.capaId) await delFoto(it.capaId); C.itens = C.itens.filter(x => x.id !== it.id); save(); closeSheet(); render(); } };
    fillImgs(s);
  };
  openSheet('', draw);
}

/* ===== CLOSET ===== */
const PARTES = [
  ['superior', 'Parte de cima', ['Camiseta', 'Camisa', 'Polo', 'Regata', 'Blusa/Moletom', 'Outro']],
  ['inferior', 'Parte de baixo', ['Calça', 'Bermuda/Short', 'Outro']],
  ['sobreposicao', 'Sobreposição', ['Jaqueta', 'Casaco', 'Moletom aberto', 'Camisa aberta', 'Cardigã', 'Colete', 'Outro']],
  ['calcado', 'Calçado', ['Tênis', 'Sapato', 'Bota', 'Chinelo/Sandália', 'Outro']],
  ['acessorio', 'Acessório', ['Boné', 'Relógio', 'Óculos', 'Cinto', 'Bolsa/Mochila', 'Corrente', 'Outro']]
];
const PARTE_NOME = Object.fromEntries(PARTES.map(p => [p[0], p[1]]));
const PARTE_CURTA = { superior: 'Cima', inferior: 'Baixo', sobreposicao: 'Sobreposição', calcado: 'Calçados', acessorio: 'Acessórios' };
const parteDeCat = c => ({ Jaqueta: 'sobreposicao', 'Calça': 'inferior', 'Bermuda/Short': 'inferior', 'Calçado': 'calcado', 'Acessório': 'acessorio' })[c] || 'superior';
// [chave, nome, cor, família]  família 'n' = neutro (combina com quase tudo)
const CORES = [
  ['preto', 'Preto', '#111318', 'n'], ['branco', 'Branco', '#f7f7f5', 'n'], ['cinza', 'Cinza', '#8b9099', 'n'], ['offwhite', 'Off-white', '#ece4d3', 'n'],
  ['bege', 'Bege', '#cdb28c', 'n'], ['marrom', 'Marrom', '#74492b', 'n'], ['marinho', 'Azul-marinho', '#1d2b4f', 'n'], ['jeans', 'Jeans', '#4b6d9e', 'n'],
  ['oliva', 'Verde-oliva', '#66733a', 'n'], ['azul', 'Azul', '#2f7de1', 'azul'], ['verde', 'Verde', '#2e9e5b', 'verde'], ['vermelho', 'Vermelho', '#d23a3a', 'vermelho'],
  ['vinho', 'Vinho', '#6e1f33', 'vermelho'], ['rosa', 'Rosa', '#ef8fb5', 'rosa'], ['roxo', 'Roxo', '#7b4bc4', 'roxo'], ['amarelo', 'Amarelo', '#f2c230', 'amarelo'],
  ['laranja', 'Laranja', '#f07a2a', 'laranja'], ['estampa', 'Estampada', 'conic-gradient(#f07a2a 0 25%,#2f7de1 0 50%,#f7f7f5 0 75%,#2e9e5b 0)', 'estampa']
];
const COR = Object.fromEntries(CORES.map(c => [c[0], { nome: c[1], hex: c[2], fam: c[3] }]));
const CAIMENTOS = [['justo', 'Justo'], ['regular', 'Regular'], ['largo', 'Largo / oversized']];
const ESTILOS = [['basico', 'Básico'], ['casual', 'Casual'], ['social', 'Social'], ['esportivo', 'Esportivo'], ['streetwear', 'Streetwear']];
const ESTILO_NOME = Object.fromEntries(ESTILOS);
const MOTIVOS = ['Qualidade', 'Tecido', 'Tamanho', 'Caimento', 'Conforto', 'Estilo', 'Cor', 'Odor', 'Durabilidade', 'Versatilidade', 'Preço', 'Outros'];

/* Lê a descrição e tira cor, caimento e estilo */
const semAcento = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const DIC_COR = [['azul marinho', 'marinho'], ['marinho', 'marinho'], ['verde oliva', 'oliva'], ['verde militar', 'oliva'], ['oliva', 'oliva'], ['off white', 'offwhite'], ['offwhite', 'offwhite'], ['creme', 'offwhite'], ['gelo', 'offwhite'],
  ['estampad', 'estampa'], ['listrad', 'estampa'], ['xadrez', 'estampa'], ['floral', 'estampa'], ['camuflad', 'estampa'], ['tie dye', 'estampa'],
  ['jeans', 'jeans'], ['denim', 'jeans'], ['pret', 'preto'], ['black', 'preto'], ['branc', 'branco'], ['white', 'branco'], ['cinza', 'cinza'], ['grafite', 'cinza'], ['mescla', 'cinza'],
  ['bege', 'bege'], ['areia', 'bege'], ['caqui', 'bege'], ['khaki', 'bege'], ['nude', 'bege'], ['marrom', 'marrom'], ['caramelo', 'marrom'], ['chocolate', 'marrom'], ['cafe', 'marrom'],
  ['vinho', 'vinho'], ['bordo', 'vinho'], ['vermelh', 'vermelho'], ['rosa', 'rosa'], ['roxo', 'roxo'], ['roxa', 'roxo'], ['lilas', 'roxo'], ['amarel', 'amarelo'], ['mostarda', 'amarelo'],
  ['laranja', 'laranja'], ['terracota', 'laranja'], ['azul', 'azul'], ['verde', 'verde']];
const DIC_CAI = [['oversized', 'largo'], ['oversize', 'largo'], ['larg', 'largo'], ['folgad', 'largo'], ['baggy', 'largo'], ['wide', 'largo'], ['pantalona', 'largo'], ['boxy', 'largo'],
  ['slim', 'justo'], ['skinny', 'justo'], ['just', 'justo'], ['ajustad', 'justo'], ['colad', 'justo'], ['regular', 'regular'], ['reta', 'regular'], ['tradicional', 'regular']];
const DIC_EST = [['social', 'social'], ['alfaiataria', 'social'], ['formal', 'social'], ['blazer', 'social'], ['esport', 'esportivo'], ['dry fit', 'esportivo'], ['academia', 'esportivo'], ['treino', 'esportivo'], ['corrida', 'esportivo'],
  ['street', 'streetwear'], ['skate', 'streetwear'], ['basic', 'basico'], ['lis', 'basico'], ['casual', 'casual'], ['dia a dia', 'casual']];
function lerDescricao(txt) {
  const t = ' ' + semAcento(txt).replace(/[^a-z0-9 ]/g, ' ') + ' ';
  const achar = dic => { let best = null, pos = Infinity; for (const [k, v] of dic) { const i = t.indexOf(' ' + k); if (i >= 0 && i < pos) { pos = i; best = v; } } return best; };
  const estilos = [...new Set(DIC_EST.filter(([k]) => t.includes(' ' + k)).map(x => x[1]))];
  return { cor: achar(DIC_COR), caimento: achar(DIC_CAI), estilos };
}
// atributos usados no cálculo: o que você marcou, ou o que o app entendeu da descrição
function attr(r) {
  const d = lerDescricao((r.descricao || '') + ' ' + (r.nome || ''));
  return { cor: r.cor || d.cor, caimento: r.caimento || d.caimento, estilos: r.estilos?.length ? r.estilos : d.estilos };
}

/* Chance de o look ficar bom, por princípios básicos de moda */
const PAR_CORES = { 'azul|laranja': [6, 'Azul e laranja são complementares'], 'azul|verde': [5, 'Azul e verde são cores vizinhas e harmonizam'], 'azul|roxo': [5, 'Azul e roxo são cores vizinhas'],
  'azul|rosa': [4, 'Azul com rosa fica leve e equilibrado'], 'amarelo|azul': [4, 'Azul e amarelo fazem um contraste alegre'], 'amarelo|roxo': [2, 'Roxo e amarelo são complementares, mas chamativos'],
  'verde|vermelho': [-8, 'Vermelho com verde costuma brigar (lembra Natal)'], 'rosa|vermelho': [-6, 'Vermelho e rosa disputam atenção'], 'laranja|rosa': [-6, 'Laranja e rosa disputam atenção'],
  'laranja|vermelho': [-4, 'Vermelho e laranja juntos pesam'], 'laranja|roxo': [-6, 'Roxo e laranja costumam brigar'], 'roxo|verde': [-4, 'Verde e roxo juntos são difíceis'] };
function lookScore(L, parcial = false) {
  const pecas = Object.values(L).filter(Boolean); const pros = [], cons = []; const falta = [];
  if (!L.superior) falta.push('parte de cima'); if (!L.inferior) falta.push('parte de baixo');
  if (falta.length && !parcial) return { score: null, pros, cons, falta };
  if (!Object.values(L).some(Boolean)) return { score: null, pros, cons, falta };
  let s = 62; const A = Object.fromEntries(Object.entries(L).filter(([, r]) => r).map(([k, r]) => [k, attr(r)]));
  const add = (v, txt) => { s += v; (v >= 0 ? pros : cons).push(txt); };
  // cores
  const cores = Object.entries(A).filter(([k]) => k !== 'acessorio').map(([, a]) => a.cor).filter(Boolean);
  const fortes = [...new Set(cores.filter(c => COR[c] && COR[c].fam !== 'n' && COR[c].fam !== 'estampa').map(c => COR[c].fam))];
  const estampas = cores.filter(c => c === 'estampa').length;
  if (cores.length >= 2) {
    if (!fortes.length) {
      add(12, 'Só cores neutras: combinação segura');
      if (cores.includes('preto') && (cores.includes('branco') || cores.includes('offwhite'))) add(5, 'Preto com branco é um clássico');
      else if (new Set(cores).size === 1 && cores[0] === 'preto') add(4, 'Look todo preto: monocromático e elegante');
    } else if (fortes.length === 1) {
      const n = cores.filter(c => COR[c]?.fam === fortes[0]).length;
      if (n >= 2 && cores.length > n) add(10, 'Tom sobre tom com neutros');
      else add(14, 'Uma cor de destaque com neutros: equilíbrio ideal');
    } else if (fortes.length === 2) {
      const [v, txt] = PAR_CORES[[...fortes].sort().join('|')] || [-3, 'Duas cores fortes: equilibre com peças neutras'];
      add(v, txt);
    } else add(-18, `Cores fortes demais juntas (${fortes.length}). Troque alguma por uma neutra`);
    if (estampas === 1) add(3, 'Uma estampa com o resto liso');
    if (estampas >= 2) add(-15, 'Duas estampas competem entre si');
    const jeansCima = [A.superior, A.sobreposicao].some(a => a?.cor === 'jeans');
    if (jeansCima && A.inferior?.cor === 'jeans') add(-4, 'Jeans com jeans só funciona com tons bem diferentes');
    if (A.calcado && ['preto', 'branco', 'offwhite'].includes(A.calcado.cor)) add(3, 'Calçado neutro combina com tudo');
  }
  // caimento
  const cs = A.superior?.caimento, ci = A.inferior?.caimento; const street = pecas.some(r => attr(r).estilos.includes('streetwear'));
  if (cs && ci) {
    if ((cs === 'justo' && ci === 'largo') || (cs === 'largo' && ci === 'justo')) add(12, 'Peça justa com peça larga: equilíbrio de volumes');
    else if (cs === 'largo' && ci === 'largo') street ? add(3, 'Oversized total, típico do streetwear') : add(-6, 'Tudo largo pode deixar a silhueta pesada');
    else if (cs === 'justo' && ci === 'justo') add(-5, 'Tudo justo pode marcar demais');
    else add(6, 'Caimentos que conversam bem');
  }
  if (A.sobreposicao?.caimento && cs) {
    if (A.sobreposicao.caimento === 'justo' && cs === 'largo') add(-6, 'Sobreposição justa por cima de peça larga embola');
    else if (A.sobreposicao.caimento !== 'justo' || cs === 'justo') add(3, 'Camadas no caimento certo');
  }
  // estilo
  const comEst = pecas.map(r => attr(r).estilos).filter(e => e.length);
  if (comEst.length >= 2) {
    const tem = e => x => e.includes(x);
    const conflito = comEst.some(a => comEst.some(b => a.includes('social') && !a.includes('esportivo') && b.includes('esportivo') && !b.includes('social') && !b.includes('basico')));
    const comuns = ESTILOS.map(e => e[0]).filter(e => e !== 'basico' && comEst.every(x => x.includes(e) || x.includes('basico')));
    if (conflito) add(-14, 'Peça social com peça esportiva não combina');
    else if (comuns.length) add(9, `Todas as peças conversam no estilo ${ESTILO_NOME[comuns[0]].toLowerCase()}`);
    else if (comEst.every(x => x.includes('basico'))) add(6, 'Peças básicas: fácil de acertar');
    else add(-3, 'Estilos diferentes: veja se conversam');
  }
  // notas das peças
  const notas = pecas.map(r => r.nota).filter(n => n > 0);
  if (notas.length) { const m = notas.reduce((a, b) => a + b, 0) / notas.length; if (m >= 4.25) add(4, 'Peças que você avaliou bem'); else if (m <= 2.5) add(-6, 'Peças com nota baixa puxam o look para baixo'); }
  if (!L.calcado) falta.push('calçado');
  const semInfo = pecas.filter(r => { const a = attr(r); return !a.cor || (['superior', 'inferior'].includes(r.parte) && !a.caimento); }).length;
  return { score: Math.max(8, Math.min(97, Math.round(s))), pros, cons, falta, semInfo };
}
const rotuloScore = s => s >= 82 ? 'Combina muito' : s >= 68 ? 'Boa combinação' : s >= 52 ? 'Pode funcionar' : 'Arriscado';
const corScore = s => s >= 68 ? 'var(--ok)' : s >= 52 ? 'var(--warn)' : 'var(--bad)';

function lookDoDia(extra = D.closet.lookExtra || 0) {
  const R = D.closet.roupas.filter(x => !x.naoCombina);
  const por = p => R.filter(x => x.parte === p);
  if (!por('superior').length || !por('inferior').length) return [];
  const rnd = seedRand('look:' + today() + ':' + extra);
  // peças menos usadas têm mais chance
  const sortear = l => { if (!l.length) return null; const pesos = l.map(x => 1 / (1 + usoInfo(x).em90)); let v = rnd() * pesos.reduce((a, b) => a + b, 0); for (let i = 0; i < l.length; i++) { v -= pesos[i]; if (v <= 0) return l[i]; } return l[l.length - 1]; };
  let best = null, bs = -1;
  for (let i = 0; i < 40; i++) {
    const L = { superior: sortear(por('superior')), inferior: sortear(por('inferior')), calcado: sortear(por('calcado')) };
    const sc = lookScore(L).score + rnd() * 12; if (sc > bs) { bs = sc; best = L; }
  }
  return [best.superior, best.inferior, best.calcado].filter(Boolean);
}

function estrelas(n) { return `<span class="stx">${[1, 2, 3, 4, 5].map(i => `<span class="st">${ic('star')}<span class="st-fill" style="width:${n >= i ? 100 : n >= i - .5 ? 50 : 0}%">${ic('star')}</span></span>`).join('')}</span>`; }
const fmtNota = n => String(n).replace('.', ',');
const corDot = c => c && COR[c] ? `<span class="dot" style="background:${COR[c].hex}"></span>` : '';
const fotoOuPh = async r => { const u = await fotoURL(r.fotoId); return u ? `<img src="${u}" alt="">` : `<div class="ph">${ic(r.parte === 'calcado' ? 'footprints' : r.parte === 'sobreposicao' ? 'layers' : 'shirt')}</div>`; };

let lookMont = {}; let slotAtivo = 'superior';
async function clothCard(r, extra = '') {
  const a = attr(r);
  const meta = [corDot(a.cor), a.caimento ? CAIMENTOS.find(c => c[0] === a.caimento)[1].split(' ')[0] : ''].filter(Boolean).join(' ');
  return `<div class="cloth" data-r="${r.id}">${await fotoOuPh(r)}${r.usos.includes(today()) ? '<span class="chip ok badge">hoje</span>' : ''}<div class="info"><div class="nm">${esc(r.nome)}</div><div class="meta">${meta}<span class="grow"></span>${r.nota ? estrelas(r.nota) : ''}</div>${extra}</div></div>`;
}
async function rCloset() {
  const s = sub.closet; const R = D.closet.roupas;
  view.innerHTML = seg('closet', [['pecas', 'Peças'], ['looks', 'Montar look'], ['uso', 'Uso'], ['doar', 'Doar']]) + '<div id="cv"></div>';
  const cv = $('#cv');
  if (s === 'pecas') {
    const ordem = D.closet.ordem || 'nome'; const fechados = D.closet.fechados || [];
    const corIdx = r => { const c = attr(r).cor; const i = CORES.findIndex(x => x[0] === c); return i < 0 ? 99 : i; };
    const ultimo = r => usoInfo(r).desde;
    const ORD = { nome: ['Nome (A a Z)', (a, b) => a.nome.localeCompare(b.nome)],
      uso_antigo: ['Sem usar há mais tempo', (a, b) => ultimo(b) - ultimo(a)], uso_recente: ['Usadas mais recentemente', (a, b) => ultimo(a) - ultimo(b)],
      nota_maior: ['Maior nota primeiro', (a, b) => (b.nota || 0) - (a.nota || 0)], nota_menor: ['Menor nota primeiro', (a, b) => (a.nota || 0) - (b.nota || 0)],
      cor: ['Por cor', (a, b) => corIdx(a) - corIdx(b)] };
    const cmp = (a, b) => ORD[ordem][1](a, b) || a.nome.localeCompare(b.nome);
    let html = `<div class="ptools"><label class="ord">${ic('arrow-up-down')}<select id="ordem">${Object.entries(ORD).map(([k, [l]]) => `<option value="${k}" ${k === ordem ? 'selected' : ''}>${l}</option>`).join('')}</select></label><button class="btn-acc" id="novo">${ic('plus')} Nova peça</button></div>`;
    if (!R.length) html += '<div class="empty">Adicione suas roupas com foto e uma descrição curta. O app usa isso para montar e avaliar looks.</div>';
    for (const [p] of PARTES) {
      const l = R.filter(r => r.parte === p).sort(cmp); if (!l.length) continue;
      const aberto = !fechados.includes(p);
      html += `<button class="gtog ${aberto ? 'on' : ''}" data-g="${p}">${ic(aberto ? 'chevron-down' : 'chevron-right')}<span class="grow">${PARTE_NOME[p]}</span><span class="gc">${l.length}</span></button>`;
      if (aberto) html += `<div class="grid2">${(await Promise.all(l.map(r => clothCard(r)))).join('')}</div>`;
    }
    if (R.length) html += `<button class="gall" id="todas">${fechados.length ? 'Abrir todas' : 'Fechar todas'}</button>`;
    cv.innerHTML = html;
    cv.querySelector('#ordem').onchange = e => { D.closet.ordem = e.target.value; save(); rCloset(); };
    cv.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const g = b.dataset.g; D.closet.fechados = fechados.includes(g) ? fechados.filter(x => x !== g) : [...fechados, g]; save(); rCloset(); });
    const td = cv.querySelector('#todas'); if (td) td.onclick = () => { D.closet.fechados = fechados.length ? [] : PARTES.map(p => p[0]); save(); rCloset(); };
    cv.querySelector('#novo').onclick = () => editRoupa(null);
    cv.querySelectorAll('[data-r]').forEach(el => el.onclick = () => editRoupa(R.find(r => r.id === el.dataset.r)));
  }
  if (s === 'uso') {
    const tot = R.length; const usadas = R.filter(r => usoInfo(r).em90 > 0).length;
    const ord = [...R].sort((a, b) => usoInfo(b).em90 - usoInfo(a).em90);
    cv.innerHTML = `<div class="card"><h2>Taxa de uso (90 dias)</h2><p style="font-size:30px;margin:0;font-weight:700">${tot ? Math.round(usadas / tot * 100) : 0}%</p><p class="muted small">${usadas} de ${tot} peças usadas nos últimos 90 dias</p></div>
    <div class="card"><h2>Mais e menos usadas</h2><ul class="list">${ord.map(r => { const u = usoInfo(r); return `<li data-r="${r.id}"><span class="grow">${esc(r.nome)}<div class="muted small">${u.ult ? 'último uso ' + fmtDate(u.ult) : 'nunca marcada'}</div></span><span class="chip ${u.desde >= 60 ? 'bad' : u.desde >= 30 ? 'warn' : 'ok'}">${u.em90}x</span></li>`; }).join('') || '<li class="muted">Sem peças</li>'}</ul></div>`;
    cv.querySelectorAll('[data-r]').forEach(el => el.onclick = () => editRoupa(R.find(r => r.id === el.dataset.r)));
  }
  if (s === 'looks') await rMontar(cv);
  if (s === 'doar') {
    const l = R.map(r => [r, motivosDoacao(r)]).filter(x => x[1].length);
    cv.innerHTML = `<p class="muted small">Sugestões por desuso (60+ dias), nota baixa (2 estrelas ou menos) ou por você ter marcado que não combina com o resto.</p>` +
      (l.length ? `<div class="grid2">${(await Promise.all(l.map(([r, m]) => clothCard(r, `<div class="chips" style="margin-top:6px">${m.map(x => `<span class="chip bad">${x}</span>`).join('')}</div>`)))).join('')}</div>` : '<div class="empty">Nenhuma sugestão de doação agora</div>');
    cv.querySelectorAll('[data-r]').forEach(el => el.onclick = () => editRoupa(R.find(r => r.id === el.dataset.r)));
  }
}
const SLOTS = [['sobreposicao', 'Sobreposição'], ['superior', 'Parte de cima'], ['inferior', 'Parte de baixo'], ['calcado', 'Calçado'], ['acessorio', 'Acessório']];
const pegar = id => D.closet.roupas.find(r => r.id === id);
const montado = () => Object.fromEntries(SLOTS.map(([k]) => [k, lookMont[k] ? pegar(lookMont[k]) : null]));
function completarLook() {
  for (const k of ['superior', 'inferior', 'calcado']) {
    if (lookMont[k]) continue;
    const ops = D.closet.roupas.filter(r => r.parte === k && !r.naoCombina); if (!ops.length) continue;
    const base = montado();
    const nota = r => lookScore({ ...base, [k]: r }, true).score + Math.random() * 8;
    lookMont[k] = ops.map(r => [r, nota(r)]).sort((a, b) => b[1] - a[1])[0][0].id;
  }
}
async function slotHTML(k, nome) {
  const r = lookMont[k] && pegar(lookMont[k]);
  const cls = `slot s-${k} ${slotAtivo === k ? 'on' : ''} ${r ? 'cheio' : ''}`;
  return `<div class="${cls}" data-slot="${k}">${r ? await fotoOuPh(r) + `<span class="sl-nm">${esc(r.nome)}</span>` : `<div class="sl-vazio">${ic('plus')}<span>${nome}</span></div>`}</div>`;
}
async function rMontar(cv) {
  const R = D.closet.roupas;
  if (!R.length) { cv.innerHTML = '<div class="empty">Adicione peças na aba Peças para montar looks.</div>'; return; }
  Object.keys(lookMont).forEach(k => { if (lookMont[k] && !pegar(lookMont[k])) delete lookMont[k]; });
  const L = montado(); const res = lookScore(L); const vazio = !Object.values(lookMont).some(Boolean);
  let html = '';
  const ldd = lookDoDia();
  if (vazio && ldd.length >= 2) html += `<div class="card sug"><div class="row between"><div><b>Sugestão do dia</b><div class="muted small">${ldd.map(x => esc(x.nome)).join(' + ')}</div></div><span class="row" style="gap:6px"><button class="btn-sm" id="lookOutro">${ic('refresh-cw')}</button><button class="btn-sm btn-acc" id="lookUsar">Montar</button></span></div></div>`;
  html += `<div class="card"><div class="board">${(await Promise.all(SLOTS.map(([k, n]) => slotHTML(k, n)))).join('')}</div>`;
  if (res.score != null) {
    html += `<div class="score"><div class="ring" style="--p:${res.score};--c:${corScore(res.score)}"><b>${res.score}%</b></div><div class="grow"><b>${rotuloScore(res.score)}</b><div class="muted small">chance de ficar bom, pelas regras básicas de moda</div></div></div><ul class="why">${res.pros.map(t => `<li class="pro">${ic('circle-plus')}${t}</li>`).join('')}${res.cons.map(t => `<li class="con">${ic('circle-minus')}${t}</li>`).join('')}${res.falta.length ? `<li class="nt">${ic('lightbulb')}Falta: ${res.falta.join(', ')}</li>` : ''}${res.semInfo ? `<li class="nt">${ic('lightbulb')}${res.semInfo} peça(s) sem cor ou caimento. Complete a descrição para uma nota mais precisa</li>` : ''}</ul>`;
  } else html += `<p class="muted small" style="margin:10px 2px 0">${vazio ? 'Toque em cada parte para escolher a peça, ou deixe o app completar.' : 'Escolha ' + res.falta.join(' e ') + ' para ver a chance de ficar bom.'}</p>`;
  html += `<div class="row" style="margin-top:12px;gap:8px"><button id="completar" style="flex:1">${ic('wand-sparkles')} Completar</button>${vazio ? '' : `<button id="limpar">${ic('x')}</button>`}</div>`;
  if (res.score != null) html += `<div class="row" style="margin-top:8px;gap:8px"><button class="btn-acc" id="salvarLook" style="flex:1">${ic('save')} Salvar look</button><button id="usarLook" style="flex:1">${ic('check')} Usei hoje</button></div>`;
  html += '</div>';
  // escolher peça para o espaço ativo
  const ops = R.filter(r => r.parte === slotAtivo);
  const outras = Object.entries(L).some(([k, v]) => v && k !== slotAtivo);
  const notaCom = r => outras ? lookScore({ ...L, [slotAtivo]: r }, true).score : null;
  const ord = ops.map(r => [r, notaCom(r)]).sort((a, b) => (b[1] ?? -1) - (a[1] ?? -1));
  html += `<h3 class="gh">Escolher: ${PARTE_NOME[slotAtivo]} <span>${ops.length}</span></h3>`;
  html += ops.length ? `<div class="picker">${(await Promise.all(ord.map(async ([r, sc]) => `<div class="pk ${lookMont[slotAtivo] === r.id ? 'on' : ''}" data-pk="${r.id}">${await fotoOuPh(r)}${sc != null ? `<span class="pk-sc" style="background:${corScore(sc)}">${sc}%</span>` : ''}<div class="nm">${esc(r.nome)}</div></div>`))).join('')}</div>` : `<div class="empty small">Nenhuma peça marcada como ${PARTE_NOME[slotAtivo].toLowerCase()}. <a href="#" id="addParte">Adicionar</a></div>`;
  if (D.closet.looks.length) {
    html += '<h3 class="gh">Looks salvos</h3>';
    for (const l of [...D.closet.looks].reverse()) {
      const ps = SLOTS.map(([k]) => l.slots?.[k] && pegar(l.slots[k])).filter(Boolean);
      const sc = l.slots ? lookScore(Object.fromEntries(SLOTS.map(([k]) => [k, l.slots[k] ? pegar(l.slots[k]) : null]))).score : null;
      html += `<div class="card"><div class="row between"><b>${esc(l.nome)} ${sc != null ? `<span class="chip" style="color:${corScore(sc)}">${sc}%</span>` : ''}</b><span class="row"><button class="btn-sm" data-ed="${l.id}">${ic('pencil')}</button><button class="btn-sm" data-ul="${l.id}">Usei hoje</button><button class="btn-sm btn-del" data-dl="${l.id}">${ic('x')}</button></span></div><div class="look">${(await Promise.all(ps.map(fotoOuPh))).join('')}</div></div>`;
    }
  }
  cv.innerHTML = html;
  cv.querySelectorAll('[data-slot]').forEach(el => el.onclick = () => { slotAtivo = el.dataset.slot; rCloset(); });
  cv.querySelectorAll('[data-pk]').forEach(el => el.onclick = () => {
    const id = el.dataset.pk; lookMont[slotAtivo] = lookMont[slotAtivo] === id ? null : id;
    if (lookMont[slotAtivo]) { const prox = ['superior', 'inferior', 'calcado'].find(k => !lookMont[k]); if (prox) slotAtivo = prox; }
    rCloset();
  });
  const on = (sel, fn) => { const b = cv.querySelector(sel); if (b) b.onclick = fn; };
  on('#addParte', e => { e.preventDefault(); editRoupa(null, slotAtivo); });
  on('#completar', () => { completarLook(); rCloset(); });
  on('#limpar', () => { lookMont = {}; slotAtivo = 'superior'; rCloset(); });
  on('#lookUsar', () => { lookMont = {}; ldd.forEach(r => lookMont[r.parte] = r.id); rCloset(); });
  on('#lookOutro', () => { D.closet.lookExtra = (D.closet.lookExtra || 0) + 1; save(); rCloset(); });
  on('#salvarLook', () => { const nome = prompt('Nome do look', 'Look ' + (D.closet.looks.length + 1)); if (nome !== null) { const sl = { ...lookMont }; D.closet.looks.push({ id: uid(), nome: nome || 'Look', slots: sl, roupas: Object.values(sl).filter(Boolean) }); lookMont = {}; slotAtivo = 'superior'; save(); rCloset(); } });
  on('#usarLook', () => { marcarUso(Object.values(lookMont).filter(Boolean)); alert('Marcado como usado hoje!'); });
  cv.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => { const l = D.closet.looks.find(x => x.id === b.dataset.ed); lookMont = { ...(l.slots || {}) }; window.scrollTo(0, 0); rCloset(); });
  cv.querySelectorAll('[data-ul]').forEach(b => b.onclick = () => { marcarUso(D.closet.looks.find(l => l.id === b.dataset.ul).roupas); alert('Marcado como usado hoje!'); });
  cv.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => { if (confirm('Apagar look?')) { D.closet.looks = D.closet.looks.filter(l => l.id !== b.dataset.dl); save(); rCloset(); } });
}
function marcarUso(ids) { ids.forEach(id => { const r = D.closet.roupas.find(x => x.id === id); if (r && !r.usos.includes(today())) r.usos.push(today()); }); save(); }
function editRoupa(r, parteInicial) {
  const novo = !r;
  r = r ? { ...r, usos: [...r.usos], estilos: [...(r.estilos || [])], motivos: [...(r.motivos || [])] }
    : { id: uid(), nome: '', parte: parteInicial || 'superior', categoria: '', cor: '', caimento: '', estilos: [], descricao: '', nota: 0, motivos: [], motivoOutro: '', naoCombina: false, fotoId: null, usos: [], criado: today() };
  let novaFoto = null;
  const tipos = p => { const l = PARTES.find(x => x[0] === p)[2]; return r.categoria && !l.includes(r.categoria) && r.parte === p ? [r.categoria, ...l] : l; };
  const opts = p => tipos(p).map(c => `<option ${r.categoria === c ? 'selected' : ''}>${c}</option>`).join('');
  const chips = (id, lista, sel) => `<div class="pick" id="${id}">${lista.map(([v, l]) => `<button type="button" data-v="${v}" class="${sel(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  openSheet(`<h2>${novo ? 'Nova peça' : esc(r.nome)}</h2>
  <div id="fp" style="margin-bottom:10px"></div>
  <label class="btn" style="display:block;text-align:center;margin-bottom:14px;color:var(--text);font-size:15px">${ic('camera')} ${r.fotoId ? 'Trocar foto' : 'Adicionar foto'}<input type="file" accept="image/*" id="ft" style="display:none"></label>
  <label>Nome</label><input id="n" value="${esc(r.nome)}" placeholder="Ex: Camiseta preta básica">
  <label>Parte do look</label>${chips('pt', PARTES.map(p => [p[0], p[1]]), v => r.parte === v)}
  <label>Tipo</label><select id="c">${opts(r.parte)}</select>
  <label>Descrição <span class="muted small">(ajuda o app a combinar)</span></label><textarea id="desc" rows="2" placeholder="Ex: camiseta preta lisa, justa, algodão, estilo casual">${esc(r.descricao || '')}</textarea>
  <div id="entendi" class="entendi"></div>
  <label>Cor principal</label><div class="cores" id="cor">${CORES.map(([k, nome, hex]) => `<button type="button" data-v="${k}" class="${r.cor === k ? 'on' : ''}" title="${nome}"><span style="background:${hex}"></span><small>${nome}</small></button>`).join('')}</div>
  <label>Caimento</label>${chips('cai', CAIMENTOS, v => r.caimento === v)}
  <label>Estilo <span class="muted small">(pode marcar mais de um)</span></label>${chips('est', ESTILOS, v => r.estilos.includes(v))}
  <label>Nota</label><div class="nota-row"><div class="star-pick" id="q">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}"></button>`).join('')}</div><b id="qv"></b></div>
  <div id="mot" class="${r.nota ? '' : 'hidden'}"><label>Por que essa nota?</label>${chips('mt', MOTIVOS.map(m => [m, m]), v => r.motivos.includes(v))}
  <input id="mo" class="${r.motivos.includes('Outros') ? '' : 'hidden'}" value="${esc(r.motivoOutro || '')}" placeholder="Qual outro motivo?"></div>
  <label class="row" style="margin:8px 0 14px"><input type="checkbox" id="nc" style="width:auto;margin:0" ${r.naoCombina ? 'checked' : ''}> Não combina mais com o resto / não faz mais sentido</label>
  ${novo ? '' : `<p class="muted small">Usada ${r.usos.length}x · ${usoInfo(r).ult ? 'último uso ' + fmtDate(usoInfo(r).ult) : 'nunca marcada'}</p><button id="usei" style="width:100%;margin-bottom:8px">${r.usos.includes(today()) ? ic('check') + ' Usada hoje (desmarcar)' : ic('shirt') + ' Usei hoje'}</button>`}
  <button class="btn-acc" id="ok" style="width:100%">Salvar</button>${novo ? '' : '<button class="btn-del" id="del" style="width:100%;margin-top:8px">Apagar / doei</button>'}`, async s => {
    const $s = q => s.querySelector(q);
    const showFoto = u => $s('#fp').innerHTML = u ? `<img src="${u}" style="width:100%;max-height:300px;object-fit:contain;border-radius:14px;background:var(--input)">` : '';
    showFoto(await fotoURL(r.fotoId));
    $s('#ft').onchange = async e => { const f = e.target.files[0]; if (f) { novaFoto = await resizeImage(f); showFoto(novaFoto); } };
    const marcar = (box, fn) => box.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { fn(b.dataset.v); });
    const refl = (box, on) => box.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', on(b.dataset.v)));
    marcar($s('#pt'), v => { r.parte = v; r.categoria = ''; refl($s('#pt'), x => x === r.parte); $s('#c').innerHTML = opts(v); });
    marcar($s('#cor'), v => { r.cor = r.cor === v ? '' : v; refl($s('#cor'), x => x === r.cor); entendi(); });
    marcar($s('#cai'), v => { r.caimento = r.caimento === v ? '' : v; refl($s('#cai'), x => x === r.caimento); entendi(); });
    marcar($s('#est'), v => { r.estilos = r.estilos.includes(v) ? r.estilos.filter(x => x !== v) : [...r.estilos, v]; refl($s('#est'), x => r.estilos.includes(x)); entendi(); });
    marcar($s('#mt'), v => { r.motivos = r.motivos.includes(v) ? r.motivos.filter(x => x !== v) : [...r.motivos, v]; refl($s('#mt'), x => r.motivos.includes(x)); $s('#mo').classList.toggle('hidden', !r.motivos.includes('Outros')); });
    // o que o app entendeu da descrição (preenche o que você não marcou)
    function entendi() {
      const d = lerDescricao($s('#desc').value + ' ' + $s('#n').value); const t = [];
      if (!r.cor && d.cor) t.push(corDot(d.cor) + COR[d.cor].nome);
      if (!r.caimento && d.caimento) t.push(CAIMENTOS.find(c => c[0] === d.caimento)[1]);
      if (!r.estilos.length) d.estilos.forEach(e => t.push(ESTILO_NOME[e]));
      $s('#entendi').innerHTML = t.length ? `${ic('sparkles')} O app entendeu: ${t.map(x => `<span class="chip">${x}</span>`).join(' ')}` : '';
    }
    $s('#desc').oninput = entendi; $s('#n').oninput = entendi; entendi();
    const pintar = () => { s.querySelectorAll('#q [data-n]').forEach(b => { const n = +b.dataset.n; b.innerHTML = `<span class="st">${ic('star')}<span class="st-fill" style="width:${r.nota >= n ? 100 : r.nota >= n - .5 ? 50 : 0}%">${ic('star')}</span></span>`; }); $s('#qv').textContent = r.nota ? fmtNota(r.nota) : ''; $s('#mot').classList.toggle('hidden', !r.nota); };
    s.querySelectorAll('#q [data-n]').forEach(b => b.onclick = e => { const rc = b.getBoundingClientRect(); const meia = e.clientX && e.clientX - rc.left < rc.width / 2; r.nota = +b.dataset.n - (meia ? .5 : 0); pintar(); });
    pintar();
    const grab = () => {
      r.categoria = $s('#c').value; r.nome = $s('#n').value.trim() || r.categoria; r.descricao = $s('#desc').value.trim(); r.motivoOutro = $s('#mo').value.trim(); r.naoCombina = $s('#nc').checked;
      const d = lerDescricao(r.descricao + ' ' + r.nome); if (!r.cor && d.cor) r.cor = d.cor; if (!r.caimento && d.caimento) r.caimento = d.caimento; if (!r.estilos.length) r.estilos = d.estilos;
    };
    const commit = async () => { grab(); if (novaFoto) { if (r.fotoId) await delFoto(r.fotoId); r.fotoId = uid(); await putFoto(r.fotoId, novaFoto); fotoCache[r.fotoId] = novaFoto; } const i = D.closet.roupas.findIndex(x => x.id === r.id); if (i >= 0) D.closet.roupas[i] = r; else D.closet.roupas.push(r); save(); closeSheet(); render(); };
    $s('#ok').onclick = commit;
    const u = $s('#usei'); if (u) u.onclick = () => { r.usos = r.usos.includes(today()) ? r.usos.filter(d => d !== today()) : [...r.usos, today()]; commit(); };
    const d = $s('#del'); if (d) d.onclick = async () => { if (confirm('Remover esta peça do closet?')) { if (r.fotoId) await delFoto(r.fotoId); D.closet.roupas = D.closet.roupas.filter(x => x.id !== r.id); D.closet.looks.forEach(l => { l.roupas = l.roupas.filter(id => id !== r.id); if (l.slots) Object.keys(l.slots).forEach(k => { if (l.slots[k] === r.id) l.slots[k] = null; }); }); save(); closeSheet(); render(); } };
  });
}

/* ===== Menu: backup ===== */
$('#menuBtn').onclick = () => openSheet(`<h2>Ajustes <span class="chip">versão 1.2</span></h2><label>Aparência</label><div class="theme-row"><button data-th="dark" class="${tema() === 'dark' ? 'on' : ''}">${ic('moon')} Escuro</button><button data-th="light" class="${tema() === 'light' ? 'on' : ''}">${ic('sun')} Claro</button></div><h2 style="font-size:17px">Backup</h2><p class="muted small">Seus dados ficam só neste celular. Faça um backup de vez em quando e guarde no Google Drive, por exemplo. Último backup: ${D.ultimoBackup ? fmtDate(D.ultimoBackup) + '/' + D.ultimoBackup.slice(0, 4) : 'nunca'}.</p>
<button class="btn-acc" id="exp" style="width:100%;margin-bottom:8px">${ic('download')} Exportar backup</button>
<label class="btn" style="display:block;text-align:center;color:var(--text);font-size:15px">${ic('upload')} Restaurar backup<input type="file" accept="application/json,.json" id="imp" style="display:none"></label>`, s => {
  s.querySelectorAll('[data-th]').forEach(b => b.onclick = () => { localStorage.setItem('zozo-tema', b.dataset.th); aplicarTema(); s.querySelectorAll('[data-th]').forEach(x => x.classList.toggle('on', x === b)); render(); });
  s.querySelector('#exp').onclick = async () => {
    D.ultimoBackup = today(); save();
    const blob = new Blob([JSON.stringify({ app: 'zozo', versao: 1, dados: D, fotos: await allFotos() })], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `zozo-backup-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  s.querySelector('#imp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (j.app !== 'zozo') throw 0; if (!confirm('Isso substitui todos os dados atuais. Continuar?')) return; D = j.dados; migrar(); for (const [k, v] of Object.entries(j.fotos || {})) await putFoto(k, v); closeSheet(); render(); alert('Backup restaurado!'); }
    catch { alert('Arquivo de backup inválido.'); }
  };
});

function tema() { return localStorage.getItem('zozo-tema') || 'dark'; }
function aplicarTema() { const t = tema(); document.documentElement.dataset.theme = t; document.querySelector('meta[name=theme-color]').content = t === 'light' ? '#f4f8f8' : '#12131a'; }
aplicarTema();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
if (navigator.storage?.persist) navigator.storage.persist();
migrar();
render();
