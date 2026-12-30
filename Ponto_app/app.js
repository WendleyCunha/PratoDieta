/* Ponto — telas, banco de dados no celular (IndexedDB) e fechamento. */
(function () {
  "use strict";
  const C = window.PontoCalc, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const VERSAO = document.querySelector('meta[name="versao"]').content;
  const ICO = {
    ok: '<svg class="i" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    falta: '<svg class="i" viewBox="0 0 24 24"><path d="M12 8v5M12 16.5h.01"/><circle cx="12" cy="12" r="9"/></svg>',
    and: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    abono: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
    livre: '<svg class="i" viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
    alarme: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M5 3 2 6M19 3l3 3"/></svg>',
    zip: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
    lixo: '<svg class="i" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
    mais: '<svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    camera: '<svg class="i" viewBox="0 0 24 24"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1.3-2h6l1.3 2h1.2A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.6"/></svg>',
    compartilhar: '<svg class="i" viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
  };
  const TIPOS = [["normal", "Dia normal"], ["feriado", "Feriado"], ["folga", "Folga"], ["ferias", "Férias"], ["atestado", "Atestado"]];

  /* ══════ BANCO NO CELULAR (IndexedDB) ══════
     marcas {id, ts "AAAA-MM-DDTHH:MM", nsr, nome, foto (Blob), origem, votos}
     dias {iso, tipo}  ·  periodos {id, inicio, fim, zipEm, apagadoEm, saldo, trab, previsto}  ·  cfg {id:"cfg", ...} */
  let db;
  function abrir() {
    return new Promise((ok, erro) => {
      const r = indexedDB.open("ponto", 1);
      r.onupgradeneeded = () => { const d = r.result;
        const m = d.createObjectStore("marcas", { keyPath: "id" }); m.createIndex("ts", "ts");
        d.createObjectStore("dias", { keyPath: "iso" }); d.createObjectStore("periodos", { keyPath: "id" }); d.createObjectStore("cfg", { keyPath: "id" }); };
      r.onsuccess = () => { db = r.result; ok(); }; r.onerror = () => erro(r.error);
    });
  }
  const tx = (loja, modo, fn) => new Promise((ok, erro) => { const t = db.transaction(loja, modo), s = t.objectStore(loja); const r = fn(s); t.oncomplete = () => ok(r && r.result); t.onerror = () => erro(t.error); });
  const todos = (loja) => tx(loja, "readonly", (s) => s.getAll());
  const um = (loja, k) => tx(loja, "readonly", (s) => s.get(k));
  const por = (loja, v) => { _vivos = null; return tx(loja, "readwrite", (s) => s.put(v)); };
  const tira = (loja, k) => { _vivos = null; return tx(loja, "readwrite", (s) => s.delete(k)); };

  let CFG = { ...C.CONFIG_PADRAO }, MARCAS = [], TIPOS_DIA = {}, PERIODOS = {};
  async function carregar() {
    const c = await um("cfg", "cfg"); CFG = { ...C.CONFIG_PADRAO, ...(c || {}) };
    MARCAS = await todos("marcas");
    TIPOS_DIA = Object.fromEntries((await todos("dias")).map((d) => [d.iso, d.tipo]));
    PERIODOS = Object.fromEntries((await todos("periodos")).map((p) => [p.id, p]));
  }
  const salvarCfg = () => por("cfg", { id: "cfg", ...CFG });
  const hojeISO = () => C.dataISO(new Date());

  /* ══════ CÁLCULO ══════ */
  function periodo(id) {
    const fim = `${id}-${String(CFG.fechamentoDia).padStart(2, "0")}`, per = C.periodoDe(fim, CFG.fechamentoDia);
    const ms = MARCAS.filter((m) => m.ts.slice(0, 10) >= per.inicio && m.ts.slice(0, 10) <= per.fim);
    return C.calcularPeriodo(per, ms, TIPOS_DIA, CFG, hojeISO());
  }
  /** períodos com dados no celular (+ o atual), do mais novo ao mais velho */
  let _vivos = null;
  function periodosVivos() {
    if (_vivos) return _vivos;
    const ids = new Set(MARCAS.map((m) => C.periodoDe(m.ts.slice(0, 10), CFG.fechamentoDia).id));
    ids.add(C.periodoDe(hojeISO(), CFG.fechamentoDia).id);
    return (_vivos = [...ids].filter((id) => !(PERIODOS[id] && PERIODOS[id].apagadoEm)).sort().reverse().map(periodo));
  }
  function bancoTotal() {
    const apagados = Object.values(PERIODOS).filter((p) => p.apagadoEm).reduce((s, p) => s + (p.saldo || 0), 0);
    return apagados + periodosVivos().reduce((s, p) => s + p.saldo, 0);
  }
  const cls = (n) => (n > 0 ? "pos" : n < 0 ? "neg" : "");

  /* ══════ TELAS ══════ */
  function render() {
    _vivos = null;
    const banco = bancoTotal();
    $("#bancoTopo").textContent = C.fmtSaldo(banco); $("#bancoTopo").className = cls(banco);
    $("#nomeTopo").textContent = CFG.nome ? CFG.nome.split(" ")[0] : "Meu registro";
    renderHoje(); renderMes(); renderFech(); renderAjustes(); renderConta();
  }

  function renderHoje() {
    const hoje = hojeISO(), per = periodo(C.periodoDe(hoje, CFG.fechamentoDia).id), d = per.dias.find((x) => x.iso === hoje);
    const dt = new Date();
    $("#hojeTit").textContent = dt.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
    $("#hojeSub").textContent = d.tipo !== "normal" ? TIPOS.find((t) => t[0] === d.tipo)[1] : d.util ? "dia útil" : "fim de semana";
    const n = d.marcas.length;
    $("#hojeMarcas").innerHTML = C.ROTULOS.map((r, i) => { const m = d.marcas[i];
      return `<div class="marca ${m ? "feita" : i === n ? "proxima" : ""}"><small>${r}</small><b>${m ? m.ts.slice(11, 16) : "--:--"}</b></div>`; }).join("");
    $("#hojeExtras").textContent = n > 4 ? "Extras: " + d.marcas.slice(4).map((m) => m.ts.slice(11, 16)).join(" · ") : "";
    // horas de hoje (contando até agora se estiver trabalhando)
    let trab = d.trab;
    if (n % 2 === 1) trab += Math.max(0, C.hm(C.fmtHM(dt.getHours() * 60 + dt.getMinutes())) - C.hm(d.marcas[n - 1].ts.slice(11, 16)));
    const prev = d.util && !["feriado", "folga", "ferias", "atestado"].includes(d.tipo) ? C.jornadaMin(CFG) : 0;
    $("#hojeBarra").style.width = prev ? Math.min(100, (trab / prev) * 100) + "%" : (trab ? "100%" : "0");
    $("#hojeTrab").textContent = `${C.fmtDur(trab)} trabalhadas`;
    $("#hojePrev").textContent = prev ? `de ${C.fmtDur(prev)}` + (n >= 4 ? ` · saldo ${C.fmtSaldo(d.saldo)}` : "") : "sem jornada hoje";
    // aviso: volta do almoço / saída prevista
    const px = C.proxima(d, CFG); let av = "";
    if (n === 2 && px.volta) av = `<div class="aviso ouro">${ICO.alarme}<p><b>Volta do almoço às ${px.volta}</b><br>Lembrete 5 minutos antes, às ${px.lembrete}.</p><button class="btn p" id="btAlarme">Criar alarme</button></div>`;
    else if (n === 3 && px.saidaPrevista) av = `<div class="aviso">${ICO.and}<p><b>Saída prevista às ${px.saidaPrevista}</b><br>Para fechar as ${C.fmtDur(C.jornadaMin(CFG))} de hoje.</p></div>`;
    else if (per.pendencias) av = `<div class="aviso rosa">${ICO.falta}<p><b>${per.pendencias} dia(s) com marcação faltando</b><br>Confira na aba Mês.</p><button class="btn" data-ir="mes">Ver</button></div>`;
    $("#hojeAviso").innerHTML = av;
    const ba = $("#btAlarme"); if (ba) ba.onclick = () => criarAlarme(px.lembrete, "Voltar do almoço — bater o ponto às " + px.volta);
    $$("[data-ir]", $("#hojeAviso")).forEach((b) => (b.onclick = () => ir(b.dataset.ir)));
  }

  function linhaDia(d) {
    const f = d.situacao === "futuro", fds = !d.util && d.situacao === "livre";
    const ic = { ok: ["ok", ICO.ok], faltando: ["falta", ICO.falta], "sem-marcacao": ["falta", ICO.falta], andamento: ["and", ICO.and], livre: ["", ICO.livre], futuro: ["", ICO.livre] }[d.situacao] || ["abono", ICO.abono];
    let hs = d.marcas.length ? d.marcas.map((m) => m.ts.slice(11, 16)).join(" · ") : `<em>${{ "sem-marcacao": "sem marcação", andamento: "hoje", futuro: "", livre: d.util ? "—" : "fim de semana" }[d.situacao] ?? TIPOS.find((t) => t[0] === d.tipo)?.[1] ?? ""}</em>`;
    const tit = { ok: "Dia completo", faltando: "Marcação faltando", "sem-marcacao": "Sem marcação", andamento: "Em andamento" }[d.situacao] || TIPOS.find((t) => t[0] === d.tipo)?.[1] || "";
    const sd = f || d.situacao === "andamento" || (!d.previsto && !d.trab) ? "" : `<span class="${cls(d.saldo)}">${C.fmtSaldo(d.saldo)}</span><small>${C.fmtDur(d.trab)}</small>`;
    const fer = d.tipo === "feriado" && C.feriado(d.iso); if (fer && !d.marcas.length) hs = `<em>${esc(fer)}</em>`;
    return `<button class="dia vidro ${f ? "futuro" : ""} ${fds ? "fds" : ""}" data-dia="${d.iso}">
      <div class="dt"><b>${d.iso.slice(8)}</b><small>${C.SEMANA[d.dow]}</small></div>
      <span class="ic ${ic[0]}" title="${esc(tit)}">${ic[1]}</span>
      <div class="hs">${hs}</div><div class="sd">${sd}</div></button>`;
  }

  function renderMes() {
    const per = periodo(C.periodoDe(hojeISO(), CFG.fechamentoDia).id);
    $("#mesRot").textContent = `Período ${C.dataBR(per.inicio)} → ${C.dataBR(per.fim)}`;
    $("#mTrab").textContent = C.fmtDur(per.trab);
    $("#mDias").textContent = `${per.dias.filter((d) => d.situacao === "ok").length} dias completos`;
    $("#mPrev").textContent = C.fmtDur(per.previsto);
    $("#mSaldo").textContent = C.fmtSaldo(per.saldo); $("#mSaldo").className = cls(per.saldo);
    $("#mPend").textContent = per.pendencias ? `${per.pendencias} pendência(s)` : "tudo certo";
    const b = bancoTotal(); $("#mBanco").textContent = C.fmtSaldo(b); $("#mBanco").className = cls(b);
    const hoje = hojeISO();
    $("#listaDias").innerHTML = per.dias.filter((d) => d.iso <= hoje).reverse().map(linhaDia).join("") || `<div class="vazio">Nenhum dia ainda.</div>`;
    $$("[data-dia]", $("#listaDias")).forEach((el) => (el.onclick = () => abrirDia(el.dataset.dia)));
  }

  function renderFech() {
    const hoje = hojeISO();
    $("#listaPer").innerHTML = periodosVivos().map((p) => {
      const reg = PERIODOS[p.id] || {}, acabou = hoje >= p.fim, fotos = MARCAS.filter((m) => m.ts.slice(0, 10) >= p.inicio && m.ts.slice(0, 10) <= p.fim).length;
      const et = reg.zipEm ? `<span class="etiqueta verde">ZIP gerado</span>` : acabou ? `<span class="etiqueta ouro">Pronto para fechar</span>` : `<span class="etiqueta">Em aberto</span>`;
      return `<div class="vidro per"><div class="linha" style="margin:0"><h3>Fecha em ${C.dataBR(p.fim)}/${p.fim.slice(0, 4)}</h3>${et}</div>
        <p>${C.dataBR(p.inicio)} → ${C.dataBR(p.fim)} · ${fotos} marcação(ões)${p.pendencias ? ` · <span class="neg">${p.pendencias} pendência(s)</span>` : ""}</p>
        <div class="linha"><span>Trabalhado <b>${C.fmtDur(p.trab)}</b> de ${C.fmtDur(p.previsto)}</span><b class="${cls(p.saldo)}" style="font:700 20px var(--titulo)">${C.fmtSaldo(p.saldo)}</b></div>
        <div class="acoes"><button class="btn p" data-zip="${p.id}">${ICO.zip} Gerar ZIP</button>
        ${reg.zipEm ? `<button class="btn rosa" data-apagar="${p.id}">${ICO.lixo} Apagar período</button>` : ""}</div>
        ${reg.zipEm ? `<p style="margin-top:8px">ZIP gerado em ${new Date(reg.zipEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}. Guardou no PC? Então pode apagar e liberar espaço — o saldo continua no banco de horas.</p>` : ""}</div>`;
    }).join("");
    const hist = Object.values(PERIODOS).filter((p) => p.apagadoEm).sort((a, b) => b.id.localeCompare(a.id));
    $("#listaHist").innerHTML = hist.length ? hist.map((p) => `<div class="vidro per"><div class="linha" style="margin:0"><h3>${C.dataBR(p.inicio)} → ${C.dataBR(p.fim)}/${p.fim.slice(0, 4)}</h3><b class="${cls(p.saldo)}">${C.fmtSaldo(p.saldo)}</b></div>
      <p>Trabalhado ${C.fmtDur(p.trab)} de ${C.fmtDur(p.previsto)} · fotos apagadas em ${new Date(p.apagadoEm).toLocaleDateString("pt-BR")}</p></div>`).join("")
      : `<div class="vazio">Quando você apagar um período, o resumo dele fica aqui (o saldo continua contando).</div>`;
    $$("[data-zip]").forEach((b) => (b.onclick = () => gerarZip(b.dataset.zip)));
    $$("[data-apagar]").forEach((b) => (b.onclick = () => confirmarApagar(b.dataset.apagar)));
  }

  function renderAjustes() {
    $("#cNome").value = CFG.nome || ""; $("#cEnt").value = CFG.entrada; $("#cSai").value = CFG.saida; $("#cAlm").value = CFG.almocoMin;
    $("#cFech").value = CFG.fechamentoDia; $("#cIni").value = CFG.inicio || "";
    $("#cTol").classList.toggle("on", !!CFG.tolerancia); $("#cSab").classList.toggle("on", !!CFG.sabado);
    $("#versao").textContent = "Versão " + VERSAO;
  }
  function ligarAjustes() {
    const grava = async (k, v) => { CFG[k] = v; await salvarCfg(); render(); };
    $("#cNome").onchange = (e) => grava("nome", e.target.value.trim());
    $("#cEnt").onchange = (e) => e.target.value && grava("entrada", e.target.value);
    $("#cSai").onchange = (e) => e.target.value && grava("saida", e.target.value);
    $("#cAlm").onchange = (e) => grava("almocoMin", Math.max(0, Math.min(240, +e.target.value || 60)));
    $("#cFech").onchange = (e) => grava("fechamentoDia", Math.max(1, Math.min(28, +e.target.value || 25)));
    $("#cIni").onchange = (e) => grava("inicio", e.target.value);
    $("#cTol").onclick = () => grava("tolerancia", !CFG.tolerancia);
    $("#cSab").onclick = () => grava("sabado", !CFG.sabado);
    $("#btPersist").onclick = async () => { const ok = navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; espaco(); toast(ok ? "Dados protegidos ✓" : "O Chrome não liberou agora — instale o app na tela inicial e tente de novo"); };
  }
  async function espaco() {
    try { const e = await navigator.storage.estimate(); $("#espaco").textContent = `${(e.usage / 1048576).toFixed(1)} MB usados · ${MARCAS.length} foto(s)`;
      const p = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      $("#persist").textContent = p ? "Protegidos ✓ — o Chrome não apaga sozinho" : "Pede ao Chrome para não apagar sozinho"; $("#btPersist").hidden = p; } catch (_) {}
  }

  /* ══════ NAVEGAÇÃO, JANELAS, AVISOS ══════ */
  function ir(s) { $$("nav button").forEach((b) => b.classList.toggle("ativa", b.dataset.s === s)); $$(".secao").forEach((x) => x.classList.toggle("ativa", x.id === "s-" + s)); scrollTo(0, 0); if (s === "aj") espaco(); if (s === "fer") renderFerias(); }
  function abrirFolha(html, aoAbrir) { $("#folha").innerHTML = html; $("#veu").classList.add("aberto"); aoAbrir && aoAbrir($("#folha")); }
  function fecharFolha() { $("#veu").classList.remove("aberto"); }
  $("#veu").addEventListener("click", (e) => { if (e.target.id === "veu" && !$("#folha").dataset.preso) fecharFolha(); });
  let tT; function toast(txt, acao) {
    const t = $("#toast"); t.innerHTML = `<span>${esc(txt)}</span>` + (acao ? `<button>${esc(acao.rotulo)}</button>` : "");
    if (acao) $("button", t).onclick = () => { t.classList.remove("ver"); acao.fn(); };
    t.classList.add("ver"); clearTimeout(tT); tT = setTimeout(() => t.classList.remove("ver"), acao ? 5000 : 3200);
  }
  const urls = new Map();
  const urlFoto = (m) => { if (!m.foto) return ""; if (!urls.has(m.id)) urls.set(m.id, URL.createObjectURL(m.foto)); return urls.get(m.id); };
  function verFoto(src) { const v = $("#verFoto"); $("img", v).src = src; v.classList.add("aberto"); v.onclick = () => v.classList.remove("aberto"); }

  /** alarme no relógio do Android (app Relógio do Google): o celular toca mesmo com o Ponto fechado */
  function criarAlarme(hhmm, msg) {
    const [h, m] = hhmm.split(":").map(Number);
    if (/Android/i.test(navigator.userAgent)) {
      location.href = `intent:#Intent;action=android.intent.action.SET_ALARM;i.android.intent.extra.alarm.HOUR=${h};i.android.intent.extra.alarm.MINUTES=${m};S.android.intent.extra.alarm.MESSAGE=${encodeURIComponent(msg)};B.android.intent.extra.alarm.SKIP_UI=true;end`;
      toast(`Alarme das ${hhmm} enviado ao Relógio ⏰`);
    } else toast(`Crie um alarme para ${hhmm} (o atalho do alarme funciona no Android)`);
  }

  /* ══════ REGISTRAR (foto → leitura → marcação) ══════ */
  const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  async function registrarArquivos(arquivos) {
    for (const f of arquivos) await registrar(f, arquivos.length > 1);
  }
  async function registrar(arquivo, lote) {
    $("#folha").dataset.preso = "1";
    let desistiu = null;
    const parar = new Promise((ok) => (desistiu = ok));
    abrirFolha(`<div class="lendo"><div class="anel" id="anel"></div><b id="lendoTxt">Lendo o comprovante…</b><small>Tudo aqui no celular, sem internet</small>
      <button class="btn" id="lendoCanc" hidden>Cancelar e conferir à mão</button></div>`, (f) => { $("#lendoCanc", f).onclick = () => desistiu("cancelou"); });
    const tCanc = setTimeout(() => { const b = $("#lendoCanc"); if (b) b.hidden = false; }, 8000);
    const tLim = setTimeout(() => desistiu("demorou"), 120000);
    let r;
    try {
      r = await Promise.race([PontoLeitor.ler(arquivo, (txt, p) => { const a = $("#anel"); if (a) a.style.background = `conic-gradient(var(--ouro) ${Math.round(p * 100)}%,rgba(255,255,255,.08) 0)`; const t = $("#lendoTxt"); if (t) t.textContent = txt; }), parar]);
      if (typeof r === "string") r = { ts: "", valido: false, votos: 0, nsr: "", nome: "", foto: arquivo, cancelado: r };   // sem leitura: confere à mão, com a foto inteira
    }
    catch (e) { r = { ts: "", valido: false, votos: 0, nsr: "", nome: "", foto: arquivo, erro: String(e && e.message || e) }; }
    finally { clearTimeout(tCanc); clearTimeout(tLim); }
    delete $("#folha").dataset.preso;
    window.__ultimaLeitura = { ...r, foto: r.foto && r.foto.size };   // para conferência (testes)
    const fotoEm = new Date(arquivo.lastModified || Date.now());
    const certo = r.ts && r.valido && r.votos >= 3 && C.plausivel(r.ts, fotoEm);
    const dup = MARCAS.find((m) => m.ts === r.ts || (r.nsr && m.nsr === r.nsr));
    if (certo && !dup) { await salvarMarca(r.ts, r, "leitura"); return; }
    confirmar(r, fotoEm, dup, lote);
  }
  async function salvarMarca(ts, r, origem, extra) {
    const m = { id: novoId(), ts, nsr: r.nsr || "", nome: r.nome || "", foto: r.foto || null, origem, votos: r.votos || 0, criado: new Date().toISOString(), ...(extra || {}) };
    await por("marcas", m); MARCAS.push(m);
    if (!CFG.inicio || ts.slice(0, 10) < CFG.inicio) { CFG.inicio = ts.slice(0, 10); await salvarCfg(); }   // cobra a partir do 1º dia com marcação
    if (!CFG.nome && r.nome) { CFG.nome = r.nome.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\B\w/g, (c) => c.toLowerCase()); await salvarCfg(); }
    fecharFolha(); render();
    const dia = C.calcularDia(ts.slice(0, 10), MARCAS.filter((x) => x.ts.slice(0, 10) === ts.slice(0, 10)), TIPOS_DIA[ts.slice(0, 10)], CFG, hojeISO());
    const rot = dia.marcas.find((x) => x.id === m.id)?.rotulo || "Marcação";
    if (origem === "digital") toast(`✓ ${rot} ${ts.slice(11, 16)} · registrada no PQI (NSR ${m.nsr})`);   // batida no PQI não se desfaz
    else { toast(`✓ ${rot} ${ts.slice(11, 16)} · ${C.dataBR(ts)}`, { rotulo: "Desfazer", fn: () => apagarMarca(m.id) }); if (CONTA) enviarDepois(); }
    if (rot === "Saída almoço" && ts.slice(0, 10) === hojeISO()) {   // saiu para o almoço: oferece o alarme da volta
      const px = C.proxima(dia, CFG);
      setTimeout(() => abrirFolha(`<h3>Bom almoço! 🍽️</h3><p class="sub">Saída às ${ts.slice(11, 16)}. A volta é às <b>${px.volta}</b>.</p>
        <div class="aviso ouro">${ICO.alarme}<p>Quer que o celular toque às <b>${px.lembrete}</b> (5 minutos antes)?</p></div>
        <div class="acoes"><button class="btn" id="fN">Agora não</button><button class="btn p" id="fS">${ICO.alarme} Criar alarme</button></div>`,
        (f) => { $("#fN", f).onclick = fecharFolha; $("#fS", f).onclick = () => { fecharFolha(); criarAlarme(px.lembrete, "Voltar do almoço — bater o ponto às " + px.volta); }; }), 600);
    }
  }
  async function apagarMarca(id) {
    const m = MARCAS.find((x) => x.id === id);
    const corpo = m && (m.pqi ? { ajuste: m.pqi } : m.origem === "digital" && m.nsr ? { nsr: +m.nsr, data: m.ts.slice(0, 10) } : null);
    if (corpo && CONTA) {   // [v5] já está no PQI: apaga lá também (sem internet, fica na fila)
      try { await Q.api("/excluir", corpo); }
      catch (e) { if (!e.rede && e.status !== 401) return toast(e.message);
        const f = (await um("cfg", "pqi_excluir")) || { id: "pqi_excluir", lista: [] }; f.lista.push(corpo); await por("cfg", f); }
    }
    await tira("marcas", id); MARCAS = MARCAS.filter((x) => x.id !== id); render(); toast(corpo && CONTA ? "Marcação removida daqui e do PQI" : "Marcação removida");
  }
  async function enviarExclusoes() {
    const f = await um("cfg", "pqi_excluir"); if (!f || !f.lista.length) return;
    const resto = [];
    for (const c of f.lista) { try { await Q.api("/excluir", c); } catch (e) { if (e.rede || e.status >= 500 || e.status === 401) resto.push(c); } }
    if (resto.length) await por("cfg", { id: "pqi_excluir", lista: resto }); else await tira("cfg", "pqi_excluir");
  }

  /** quando a leitura não tem certeza (ou parece repetida): mostra a foto e a data/hora para conferir com um toque */
  function confirmar(r, fotoEm, dup, lote) {
    const ts = r.ts && r.valido ? r.ts : C.dataISO(fotoEm) + "T" + C.fmtHM(fotoEm.getHours() * 60 + fotoEm.getMinutes());
    const motivo = dup ? `Essa marcação parece já estar registrada (${C.dataBR(dup.ts)} às ${dup.ts.slice(11, 16)}${dup.nsr && dup.nsr === r.nsr ? ", mesmo NSR" : ""}).`
      : r.cancelado || r.erro ? "A leitura automática não terminou. Confira a data e a hora da foto e salve." : !r.ts ? "Não consegui ler a data e a hora. Confira e ajuste se precisar." : "Li com pouca certeza — confira antes de salvar.";
    abrirFolha(`<h3>Confira a marcação</h3><p class="sub">${esc(motivo)}</p>
      ${r.foto ? `<img class="foto-rec" id="cfFoto" src="${URL.createObjectURL(r.foto)}" alt="Comprovante">` : ""}
      <div class="grade2" style="margin-top:14px"><label class="campo"><span>Data</span><input type="date" id="cfD" value="${ts.slice(0, 10)}"></label>
      <label class="campo"><span>Hora</span><input type="time" id="cfH" value="${ts.slice(11, 16)}"></label></div>
      <div class="acoes"><button class="btn" id="cfN">${dup ? "Não salvar" : "Cancelar"}</button><button class="btn p" id="cfS">${ICO.ok} ${dup ? "Salvar mesmo assim" : "Confirmar"}</button></div>`,
      (f) => { $("#cfN", f).onclick = fecharFolha; const im = $("#cfFoto", f); if (im) im.onclick = () => verFoto(im.src);
        $("#cfS", f).onclick = () => { const d = $("#cfD", f).value, h = $("#cfH", f).value; if (!d || !h) return toast("Preencha data e hora"); salvarMarca(`${d}T${h}`, r, r.ts && `${d}T${h}` === r.ts ? "leitura" : "conferida"); }; });
  }

  /* ══════ UM DIA: marcações, fotos, tipo do dia ══════ */
  function abrirDia(iso) {
    const per = periodo(C.periodoDe(iso, CFG.fechamentoDia).id), d = per.dias.find((x) => x.iso === iso);
    const dt = C.deISO(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
    abrirFolha(`<h3 class="cap">${dt}</h3>
      <p class="sub">${d.marcas.length ? `Trabalhado ${C.fmtDur(d.trab)} · previsto ${C.fmtDur(d.previsto)} · saldo <b class="${cls(d.saldo)}">${C.fmtSaldo(d.saldo)}</b>${d.almoco != null ? ` · almoço ${C.fmtDur(d.almoco)}` : ""}` : "Nenhuma marcação neste dia."}</p>
      <div class="marca-lista">${d.marcas.map((m) => `<div class="ml">${m.foto ? `<img src="${urlFoto(m)}" data-ver="${m.id}" alt="">` : `<span class="sem">sem foto</span>`}
        <div><b>${m.ts.slice(11, 16)}</b><small>${m.rotulo}${m.nsr ? " · NSR " + m.nsr : ""}${m.origem === "manual" ? " · digitada" : m.origem === "conferida" ? " · conferida" : m.origem === "digital" ? " · digital" : ""}${m.enviado ? " · no PQI ✓" : ""}</small></div>
        <button class="ic" data-tira="${m.id}" aria-label="Remover">${ICO.lixo}</button></div>`).join("")}</div>
      <p class="sub" style="margin:14px 0 8px">Tipo do dia${C.feriado(iso) ? ` · feriado: ${esc(C.feriado(iso))}` : ""}</p>
      <div class="tipos">${TIPOS.map(([k, n]) => `<button data-tipo="${k}" class="${d.tipo === k ? "on" : ""}">${n}</button>`).join("")}</div>
      <div class="acoes"><button class="btn" id="dMan">${ICO.mais} Sem foto</button><button class="btn p" id="dFoto">${ICO.camera} Foto deste dia</button></div>`,
      (f) => {
        $$("[data-ver]", f).forEach((im) => (im.onclick = () => verFoto(im.src)));
        $$("[data-tira]", f).forEach((b) => (b.onclick = async () => { const mm = MARCAS.find((x) => x.id === b.dataset.tira);
          if (!confirm(mm && mm.enviado ? "Remover esta marcação? Ela sai deste celular e também do PQI." : "Remover esta marcação?")) return; await apagarMarca(b.dataset.tira); abrirDia(iso); }));
        $$("[data-tipo]", f).forEach((b) => (b.onclick = async () => { const t = b.dataset.tipo; if (t === "normal" && !C.feriado(iso)) { await tira("dias", iso); delete TIPOS_DIA[iso]; } else { await por("dias", { iso, tipo: t }); TIPOS_DIA[iso] = t; } render(); abrirDia(iso); }));
        $("#dFoto", f).onclick = () => { fecharFolha(); $("#inGaleria").click(); };
        $("#dMan", f).onclick = () => abrirFolha(`<h3>Marcação sem foto</h3><p class="sub">Use só se perdeu o comprovante. Fica marcada como "digitada".</p>
          <label class="campo"><span>Hora</span><input type="time" id="mH"></label>
          <div class="acoes"><button class="btn" id="mN">Cancelar</button><button class="btn p" id="mS">Salvar</button></div>`,
          (g) => { $("#mN", g).onclick = () => abrirDia(iso); $("#mS", g).onclick = async () => { const h = $("#mH", g).value; if (!h) return; await salvarMarca(`${iso}T${h}`, {}, "manual"); abrirDia(iso); }; });
      });
  }

  /* ══════ FECHAMENTO: ZIP com planilha + fotos ══════ */
  const nomeFoto = (m) => `fotos/${m.ts.slice(0, 10)}_${m.ts.slice(11, 13)}-${m.ts.slice(14, 16)}_${m.chave}.jpg`;
  async function gerarZip(id) {
    const p = periodo(id), S = C.fmtSaldo, D = C.fmtDur;
    const sal = (n) => ({ v: S(n), s: n > 0 ? 2 : n < 0 ? 3 : 0 });
    const SIT = { ok: "", faltando: "Marcação faltando", "sem-marcacao": "Sem marcação", andamento: "Em andamento", livre: "", futuro: "" };
    const linhas = [["Data", "Dia", "Tipo", "Entrada", "Saída almoço", "Volta almoço", "Saída", "Extras", "Almoço", "Trabalhado", "Previsto", "Saldo", "Saldo (min)", "Observação"].map((v) => ({ v, s: 1 }))];
    let acum = 0;
    for (const d of p.dias) {
      if (d.situacao === "futuro") continue;
      acum += d.saldo;
      const t = d.marcas.map((m) => m.ts.slice(11, 16)), tipo = TIPOS.find((x) => x[0] === d.tipo)?.[1] || "Dia normal";
      linhas.push([`${C.dataBR(d.iso)}/${d.iso.slice(0, 4)}`, C.SEMANA[d.dow], d.util || d.tipo !== "normal" ? tipo : { v: "Fim de semana", s: 4 }, t[0] || "", t[1] || "", t[2] || "", t[3] || "", t.slice(4).join(" "),
        d.almoco != null ? D(d.almoco) : "", d.trab ? D(d.trab) : "", d.previsto ? D(d.previsto) : "", d.previsto || d.trab ? sal(d.saldo) : "", d.previsto || d.trab ? d.saldo : "",
        [SIT[d.situacao] || "", ...d.marcas.filter((m) => m.origem === "manual").map((m) => `${m.ts.slice(11, 16)} digitada`)].filter(Boolean).join(" · ")]);
    }
    linhas.push([], [{ v: "Total do período", s: 6 }, "", "", "", "", "", "", "", "", { v: D(p.trab), s: 6 }, { v: D(p.previsto), s: 6 }, { v: S(p.saldo), s: p.saldo >= 0 ? 2 : 3 }, p.saldo]);
    const anterior = Object.values(PERIODOS).filter((x) => x.apagadoEm && x.id < id).reduce((s, x) => s + (x.saldo || 0), 0)
      + periodosVivos().filter((x) => x.id < id).reduce((s, x) => s + x.saldo, 0);
    const resumo = [[{ v: "Fechamento do ponto", s: 5 }], [],
      ["Nome", CFG.nome || ""], ["Período", `${C.dataBR(p.inicio)}/${p.inicio.slice(0, 4)} a ${C.dataBR(p.fim)}/${p.fim.slice(0, 4)}`],
      ["Jornada", `${CFG.entrada} às ${CFG.saida} · almoço ${CFG.almocoMin} min · ${D(C.jornadaMin(CFG))} por dia útil`], [],
      ["Dias completos", p.dias.filter((d) => d.situacao === "ok").length], ["Pendências", p.pendencias],
      ["Trabalhado", D(p.trab)], ["Previsto", D(p.previsto)],
      [{ v: "Saldo do período", s: 6 }, { v: S(p.saldo) + (p.saldo >= 0 ? "  (banco de horas)" : "  (devendo)"), s: p.saldo >= 0 ? 2 : 3 }],
      ["Saldo dos períodos anteriores", S(anterior)], [{ v: "Banco acumulado", s: 6 }, { v: S(anterior + p.saldo), s: anterior + p.saldo >= 0 ? 2 : 3 }], [],
      [{ v: "Gerado pelo app Ponto em " + new Date().toLocaleString("pt-BR"), s: 4 }]];
    const xlsx = await PontoZip.xlsx([{ nome: "Marcações", linhas, larguras: [12, 6, 14, 9, 13, 13, 9, 12, 9, 12, 10, 10, 11, 30] }, { nome: "Resumo", linhas: resumo, larguras: [30, 60] }]);
    const arquivos = [{ nome: `Ponto_${id}.xlsx`, dados: xlsx }];
    for (const d of p.dias) for (const m of d.marcas) if (m.foto) arquivos.push({ nome: nomeFoto(m), dados: new Uint8Array(await m.foto.arrayBuffer()) });
    const csv = "data;hora;marcacao;nsr;origem\n" + p.dias.flatMap((d) => d.marcas.map((m) => [d.iso, m.ts.slice(11, 16), m.rotulo, m.nsr || "", m.origem].join(";"))).join("\n");
    arquivos.push({ nome: "marcacoes.csv", dados: "\ufeff" + csv });
    const nome = `Ponto_${p.inicio.slice(8)}-${p.inicio.slice(5, 7)}_a_${p.fim.slice(8)}-${p.fim.slice(5, 7)}-${p.fim.slice(0, 4)}.zip`;
    const blob = PontoZip.zip(arquivos), arq = new File([blob], nome, { type: "application/zip" });
    await por("periodos", { ...(PERIODOS[id] || {}), id, inicio: p.inicio, fim: p.fim, zipEm: new Date().toISOString(), saldo: p.saldo, trab: p.trab, previsto: p.previsto });
    PERIODOS[id] = await um("periodos", id);
    render();
    abrirFolha(`<h3>ZIP pronto 📦</h3><p class="sub">${esc(nome)} · ${(blob.size / 1048576).toFixed(1)} MB · planilha + ${arquivos.length - 2} foto(s)</p>
      <div class="aviso ouro">${ICO.zip}<p>Saldo do período: <b class="${cls(p.saldo)}">${S(p.saldo)}</b> ${p.saldo >= 0 ? "no banco de horas" : "devendo"}.</p></div>
      <div class="acoes"><button class="btn" id="zB">${ICO.zip} Baixar</button>${navigator.canShare && navigator.canShare({ files: [arq] }) ? `<button class="btn p" id="zC">${ICO.compartilhar} Enviar (Drive, e-mail…)</button>` : ""}</div>
      <p class="sub" style="margin-top:14px">Depois de guardar no PC, volte em Fechamento e toque em <b>Apagar período</b> para liberar espaço.</p>`,
      (f) => { $("#zB", f).onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove(); };
        const c = $("#zC", f); if (c) c.onclick = () => navigator.share({ files: [arq], title: nome }).catch(() => {}); });
  }

  function confirmarApagar(id) {
    const p = periodo(id), n = MARCAS.filter((m) => m.ts.slice(0, 10) >= p.inicio && m.ts.slice(0, 10) <= p.fim).length;
    abrirFolha(`<h3>Apagar o período?</h3><p class="sub">${C.dataBR(p.inicio)} → ${C.dataBR(p.fim)}/${p.fim.slice(0, 4)}: ${n} marcação(ões) e as fotos saem do celular. Não dá para desfazer.</p>
      <div class="aviso">${ICO.ok}<p>Fica guardado só o resumo: trabalhado, previsto e o saldo de <b class="${cls(p.saldo)}">${C.fmtSaldo(p.saldo)}</b>, que continua no banco de horas.</p></div>
      <label class="campo" style="margin-top:14px"><span>Para confirmar, digite APAGAR</span><input id="apC" autocomplete="off"></label>
      <div class="acoes"><button class="btn" id="apN">Cancelar</button><button class="btn rosa" id="apS" disabled>${ICO.lixo} Apagar</button></div>`,
      (f) => { const i = $("#apC", f), b = $("#apS", f); i.oninput = () => (b.disabled = i.value.trim().toUpperCase() !== "APAGAR");
        $("#apN", f).onclick = fecharFolha;
        b.onclick = async () => {
          const ids = MARCAS.filter((m) => m.ts.slice(0, 10) >= p.inicio && m.ts.slice(0, 10) <= p.fim).map((m) => m.id);
          await tx("marcas", "readwrite", (s) => { ids.forEach((k) => s.delete(k)); });
          const diasP = Object.keys(TIPOS_DIA).filter((d) => d >= p.inicio && d <= p.fim);
          await tx("dias", "readwrite", (s) => { diasP.forEach((k) => s.delete(k)); });
          await por("periodos", { ...(PERIODOS[id] || {}), id, inicio: p.inicio, fim: p.fim, saldo: p.saldo, trab: p.trab, previsto: p.previsto, apagadoEm: new Date().toISOString() });
          await carregar(); urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear(); fecharFolha(); render(); toast("Período apagado — o saldo continua no banco ✓");
        }; });
  }

  /* ══════ PQI: conta (login uma vez), digital com GPS e envio das fotos ══════ */
  const Q = window.PontoPQI, FOTOS = ["leitura", "conferida", "manual"];
  let CONTA = null, EU = null, soLocal = false;
  const pendentes = () => (CONTA && !(EU && EU.foto === false) ? MARCAS.filter((m) => FOTOS.includes(m.origem) && !m.enviado && !m.recusada && m.ts.slice(0, 10) >= (CONTA.desde || "")) : []);
  async function salvarConta(c) { CONTA = c; if (c) await por("cfg", { id: "pqi", ...c }); else await tira("cfg", "pqi"); }
  async function perdeuConta(msg) { await salvarConta(null); EU = null; Q.usarToken(""); aplicarEu(); telaEntrar(msg || "Entre de novo com o seu login do PQI."); }
  async function atualizarEu() {
    if (!CONTA) return;
    try { EU = await Q.api("/eu"); CONTA.nome = EU.nome; if (!CFG.nome && EU.nome) { CFG.nome = EU.nome; await salvarCfg(); render(); } }
    catch (e) { if (e.status === 403) EU = { liberado: false, foto: true, locais: [], aviso: e.message }; }
    aplicarEu(); sincronizar();
  }
  function aplicarEu() {
    $("#navFer").hidden = !(CONTA && EU && EU.liberado);   // férias: só para quem está liberado no PQI
    const dig = !!(CONTA && EU && EU.liberado && Q.temDigital());
    $("#cxDigital").hidden = !dig;
    $("#cxFoto").hidden = dig && EU.foto === false;   // foto desligada no PQI: fica só a digital
    $("#botoes").classList.toggle("dois", !$("#cxDigital").hidden && !$("#cxFoto").hidden);
    renderConta();
  }
  function renderConta() {
    const cx = $("#cxConta");
    if (!CONTA) { cx.innerHTML = `<p style="color:var(--txt3);font-size:13px">Não conectado: as marcações ficam só neste celular.</p><button class="btn p cheio" id="ctEntrar" style="margin-top:12px">Entrar com o login do PQI</button>`; $("#ctEntrar").onclick = () => telaEntrar(); return; }
    const n = pendentes().length, rec = MARCAS.filter((m) => m.recusada).length;
    const sit = !EU ? "Sem resposta do PQI agora (sem internet?). Nada se perde: fica guardado aqui." : !EU.liberado ? (EU.aviso || "O app ainda não foi liberado para você no PQI.")
      : `Digital ${EU.digital ? "cadastrada neste celular ✓" : "ainda não cadastrada (é pedida na 1ª batida)"} · foto ${EU.foto ? "liberada" : "desligada pelo RH"}`;
    cx.innerHTML = `<div class="chave" style="border:0;padding-top:0"><p>${esc((EU && EU.nome) || CONTA.nome || CONTA.email)}<small>${esc(CONTA.email)}</small></p></div>
      <div class="chave"><p>Situação<small>${esc(sit)}</small></p></div>
      ${EU && EU.liberado ? `<div class="chave"><p>Onde a digital vale<small>${EU.locais.length ? EU.locais.map((l) => `${esc(l.nome)} (até ${l.raio} m)`).join(" · ") : "Nenhum local com GPS cadastrado no PQI ainda."}</small></p></div>` : ""}
      <div class="chave"><p>Envio das fotos ao PQI<small>${n ? `${n} marcação(ões) esperando envio` : "tudo enviado ✓"}${rec ? ` · ${rec} recusada(s) pelo PQI` : ""}</small></p>${n ? '<button class="btn" id="ctEnviar">Enviar agora</button>' : ""}</div>
      <div class="chave"><p>Sair desta conta<small>As marcações deste celular continuam aqui.</small></p><button class="btn rosa" id="ctSair">Sair</button></div>`;
    const b = $("#ctEnviar"); if (b) b.onclick = () => sincronizar(true);
    $("#ctSair").onclick = async () => { if (!confirm("Sair da conta do PQI neste celular? Para bater pela digital, vai precisar entrar de novo.")) return;
      try { await Q.api("/sair", {}); } catch (_) {} await salvarConta(null); EU = null; Q.usarToken(""); aplicarEu(); telaEntrar(); };
  }

  /* tela de entrada (login do PQI) e "Esqueci minha senha" (vai para Pedidos de acesso no PQI) */
  let tEsp = null;
  function erroEntrar(t) { const e = $("#enErro"); if (e) { e.textContent = t || ""; e.hidden = !t; } }
  async function telaEntrar(msg, email) {
    clearTimeout(tEsp);
    const el = $("#entrar"), cx = $("#entrarCx"); el.classList.add("aberto");
    const ped = await um("cfg", "pqi_pedido");
    if (ped && !email) return esperarLiberacao(ped);
    cx.innerHTML = `<h3>Entrar no Ponto</h3><p class="sub">Use o mesmo e-mail e senha do PQI. É só desta vez: depois este celular fica conectado e você bate o ponto com a digital.</p>
      ${msg ? `<div class="erro">${esc(msg)}</div>` : ""}<div class="erro" id="enErro" hidden></div>
      <form id="enForm"><label class="campo"><span>E-mail</span><input id="enEmail" type="email" autocomplete="username" inputmode="email" required value="${esc(email || "")}"></label>
      <label class="campo"><span>Senha</span><input id="enSenha" type="password" autocomplete="current-password" required></label>
      <button class="btn p cheio" id="enOk">Entrar</button></form>
      <button class="link" id="enEsq">Esqueci minha senha</button>
      ${MARCAS.length ? '<button class="link" id="enLocal" style="color:var(--txt3);font-weight:500">Agora não — ver as marcações guardadas neste celular</button>' : ""}`;
    $("#enEsq", cx).onclick = () => esqueci($("#enEmail", cx).value.trim());
    const lc = $("#enLocal", cx); if (lc) lc.onclick = () => { soLocal = true; el.classList.remove("aberto"); renderConta(); };
    $("#enForm", cx).onsubmit = async (ev) => {
      ev.preventDefault(); const b = $("#enOk", cx); b.disabled = true; b.textContent = "Entrando…"; erroEntrar("");
      try { await entrar($("#enEmail", cx).value.trim(), $("#enSenha", cx).value, () => (b.textContent = "Acordando o PQI… (pode levar 1 min)")); }
      catch (e) { erroEntrar(e.message); b.disabled = false; b.textContent = "Entrar"; }
    };
  }
  async function entrar(email, senha, aoDemorar) {
    const r = await Q.api("/login", { email, senha, aparelho: navigator.userAgent.slice(0, 160) }, null, aoDemorar);
    await salvarConta({ token: r.token, email: r.eu.email, nome: r.eu.nome, desde: C.periodoDe(hojeISO(), CFG.fechamentoDia).inicio });   // envia as fotos a partir do período atual
    Q.usarToken(r.token, perdeuConta); EU = r.eu; soLocal = false;
    if (!CFG.nome && EU.nome) { CFG.nome = EU.nome; await salvarCfg(); }
    $("#entrar").classList.remove("aberto"); render(); aplicarEu(); toast(`Conectado ao PQI ✓ ${EU.nome ? "— olá, " + EU.nome.split(" ")[0] : ""}`); sincronizar();
  }
  function esqueci(email) {
    const cx = $("#entrarCx");
    cx.innerHTML = `<h3>Esqueci minha senha</h3><p class="sub">O pedido vai para o administrador do PQI (Pedidos de acesso). Quando ele liberar, você cria a senha nova aqui mesmo.</p>
      <div class="erro" id="enErro" hidden></div>
      <form id="esForm"><label class="campo"><span>E-mail</span><input id="esEmail" type="email" inputmode="email" required value="${esc(email || "")}"></label>
      <button class="btn p cheio" id="esOk">Pedir senha nova</button></form><button class="link" id="esVolta">Voltar</button>`;
    $("#esVolta", cx).onclick = () => telaEntrar(null, $("#esEmail", cx).value.trim() || " ");
    $("#esForm", cx).onsubmit = async (ev) => {
      ev.preventDefault(); const em = $("#esEmail", cx).value.trim(), b = $("#esOk", cx); b.disabled = true; erroEntrar("");
      try { const r = await Q.api("/esqueci", { email: em }); const ped = { id: "pqi_pedido", codigo: r.codigo, email: em, em: new Date().toISOString() };
        await por("cfg", ped); esperarLiberacao(ped); }
      catch (e) { erroEntrar(e.message); b.disabled = false; }
    };
  }
  async function esperarLiberacao(ped) {
    const cx = $("#entrarCx"); $("#entrar").classList.add("aberto");
    const cancelar = async (msg) => { clearTimeout(tEsp); await tira("cfg", "pqi_pedido"); telaEntrar(msg, ped.email); };
    cx.innerHTML = `<h3>Pedido enviado</h3><p class="sub">Pedido de senha nova para <b>${esc(ped.email)}</b>. Avise o administrador: ele libera em PQI › Pedidos de acesso. Pode fechar o app — quando voltar, continua daqui.</p>
      <div class="lendo" style="padding:14px 0"><div class="anel" style="background:conic-gradient(var(--ouro) 30%,rgba(255,255,255,.08) 0)"></div><b id="esSit">Esperando a liberação…</b></div>
      <button class="link" id="esCanc">Cancelar o pedido</button>`;
    $("#esCanc", cx).onclick = () => cancelar();
    const olhar = async () => {
      let r; try { r = await Q.api("/esqueci/" + encodeURIComponent(ped.codigo)); } catch (_) { tEsp = setTimeout(olhar, 15000); return; }
      if (r.status === "pendente") { tEsp = setTimeout(olhar, 6000); return; }
      if (r.status === "recusado") return cancelar("O administrador recusou o pedido" + (r.motivo ? ": " + r.motivo : "."));
      if (r.status !== "liberado") return cancelar("O pedido venceu. Peça de novo.");
      cx.innerHTML = `<h3>Crie a senha nova</h3><p class="sub">Liberado${r.liberado_por ? " por " + esc(r.liberado_por) : ""}. A senha nova vale também para o PQI.</p><div class="erro" id="enErro" hidden></div>
        <form id="nsForm"><label class="campo"><span>Senha nova</span><input id="ns1" type="password" autocomplete="new-password" required minlength="8"></label>
        <label class="campo"><span>Repita a senha</span><input id="ns2" type="password" autocomplete="new-password" required></label>
        <button class="btn p cheio" id="nsOk">Salvar e entrar</button></form>`;
      $("#nsForm", cx).onsubmit = async (ev) => {
        ev.preventDefault(); const s1 = $("#ns1", cx).value, b = $("#nsOk", cx); erroEntrar("");
        if (s1 !== $("#ns2", cx).value) return erroEntrar("As duas senhas não são iguais.");
        b.disabled = true;
        try { await Q.api(`/esqueci/${encodeURIComponent(ped.codigo)}/senha`, { senha: s1 }); await tira("cfg", "pqi_pedido"); await entrar(ped.email, s1); }
        catch (e) { erroEntrar(e.message); b.disabled = false; }
      };
    };
    olhar();
  }

  /* bater com a digital: GPS → leitor do celular → PQI grava a batida (hora do servidor) → guarda aqui também */
  let batendo = false;
  const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(1).replace(".", ",") + " km" : m + " m");
  async function baterComDigital() {
    if (batendo) return; batendo = true;
    const passo = (t, p) => { $("#folha").dataset.preso = "1"; abrirFolha(`<div class="lendo"><div class="anel" style="background:conic-gradient(var(--ciano) ${p}%,rgba(255,255,255,.08) 0)"></div><b>${esc(t)}</b><small>Não feche o app</small></div>`); };
    try {
      passo("Pegando a localização…", 20);
      const pos = await Q.gps();
      const locais = (EU && EU.locais) || [];
      if (!locais.length) throw new Error("Nenhum local com GPS foi cadastrado no PQI ainda. Fale com o RH.");
      const perto = locais.map((l) => ({ ...l, d: Q.distancia(pos, l) })).sort((a, b) => a.d - b.d)[0];
      if (perto.d > perto.raio) throw new Error(`Você está a ${fmtDist(perto.d)} de ${perto.nome}. A digital só vale até ${perto.raio} m do local.` + (pos.precisao > 60 ? ` (O GPS está impreciso agora: ±${Math.round(pos.precisao)} m. Tente perto de uma janela.)` : ""));
      if (!EU.digital) { passo("Primeira vez: cadastre a digital deste celular", 45); await Q.cadastrarDigital(); EU.digital = true; }
      passo("Encoste o dedo no leitor…", 70);
      const r = await Q.baterDigital(pos);
      delete $("#folha").dataset.preso;
      await salvarMarca(`${r.data}T${r.hora}`, { nsr: String(r.nsr), nome: r.nome }, "digital", { enviado: true, local: r.local, distancia: r.distancia, selo: r.hash });
      renderConta();
    } catch (e) {
      delete $("#folha").dataset.preso;
      const msg = e.name === "NotAllowedError" ? "A digital não foi confirmada (cancelada ou demorou). Tente de novo."
        : e.name === "InvalidStateError" ? "Este celular já tem uma digital cadastrada para o Ponto. Peça ao RH para liberar o celular de novo." : e.message || String(e);
      abrirFolha(`<h3>O ponto não foi registrado</h3><div class="aviso rosa">${ICO.falta}<p>${esc(msg)}</p></div><div class="acoes"><button class="btn p" id="dgOk">Entendi</button></div>`, (f) => ($("#dgOk", f).onclick = fecharFolha));
    } finally { batendo = false; }
  }

  /* envio das marcações por foto (ou digitadas) ao PQI — entram no espelho como inclusão, com a foto */
  let enviando = false, tEnvio = null;
  const enviarDepois = () => { clearTimeout(tEnvio); tEnvio = setTimeout(sincronizar, 8000); };   // dá tempo do "Desfazer"
  async function sincronizar(manual) {
    if (!CONTA || enviando || !(EU && EU.liberado)) { if (manual) toast(EU && !EU.liberado ? "O app ainda não foi liberado para você no PQI" : "Sem conexão com o PQI agora"); return; }
    await enviarExclusoes().catch(() => {});
    const lista = pendentes().sort((a, b) => a.ts.localeCompare(b.ts));
    if (!lista.length) { if (manual) toast("Nada para enviar ✓"); return; }
    enviando = true; let ok = 0, erro = "";
    try {
      for (const m of lista) {
        try {
          const r = await Q.api("/foto", { ts: m.ts, origem: m.origem, nsr: m.nsr || "", foto: await Q.fotoReduzida(m.foto), local_id: m.id });
          m.enviado = true; m.pqi = r.ajuste; await por("marcas", m); ok++;
        } catch (e) {
          if (e.rede || !e.status || e.status === 401 || e.status === 403 || e.status === 429 || e.status >= 500) { erro = e.message; break; }
          m.recusada = e.message; await por("marcas", m); erro = `Marcação de ${C.dataBR(m.ts)} ${m.ts.slice(11, 16)} recusada: ${e.message}`;
        }
      }
    } finally { enviando = false; }
    renderConta();
    if (manual || (erro && ok)) toast(erro ? (ok ? `${ok} enviada(s). ` : "") + erro : `${ok} marcação(ões) enviada(s) ao PQI ✓`);
  }

  /* ══════ INSTALAR O APP (botão na tela Hoje) ══════
     Chrome/Edge no Android e no PC: abre a janela oficial de instalação. iPhone, WhatsApp ou navegador sem
     suporte: mostra o passo a passo. Some sozinho quando o app já está instalado. */
  let pedidoInstalar = null;
  const instalado = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  function mostrarInstalar() { $("#cxInstalar").hidden = instalado(); }
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); pedidoInstalar = e; mostrarInstalar(); });
  addEventListener("appinstalled", () => { pedidoInstalar = null; $("#cxInstalar").hidden = true; toast("Ponto instalado ✓ — procure o ícone na tela inicial"); });
  $("#btInstalar").onclick = async () => {
    if (pedidoInstalar) { pedidoInstalar.prompt(); const r = await pedidoInstalar.userChoice.catch(() => ({})); if (r.outcome === "accepted") $("#cxInstalar").hidden = true; pedidoInstalar = null; return; }
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/i.test(ua), dentro = /FBAN|FBAV|Instagram|WhatsApp|; wv\)/i.test(ua);
    const passos = ios
      ? ["No Safari, toque no botão <b>Compartilhar</b> (quadrado com a seta para cima).", "Role e toque em <b>Adicionar à Tela de Início</b>.", "Toque em <b>Adicionar</b>. O ícone do Ponto aparece na tela."]
      : dentro
        ? ["Este link abriu dentro de outro app (ex.: WhatsApp), que não instala.", "Toque nos <b>⋮</b> e escolha <b>Abrir no Chrome</b>.", "No Chrome, toque em <b>Instalar app</b> aqui mesmo."]
        : ["Toque nos <b>⋮</b> no canto de cima do Chrome.", "Toque em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).", "Confirme em <b>Instalar</b>. O ícone do Ponto aparece na tela."];
    abrirFolha(`<h3>Instalar o Ponto</h3><p class="sub">Leva 10 segundos.</p><div class="passos">${passos.map((t, i) => `<div><b class="n">${i + 1}</b><span>${t}</span></div>`).join("")}</div>
      <div class="acoes"><button class="btn p" id="iOk">Entendi</button></div>`, (f) => ($("#iOk", f).onclick = fecharFolha));
  };
  mostrarInstalar();


  /* ══════ FÉRIAS (v7): saldo, pedido com as regras da CLT, acompanhamento ══════ */
  const isoBR = (d) => (d ? d.split("-").reverse().join("/") : "");
  const maisDias = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const SIT_FER = { pedido: "Aguardando o gestor", gestor_ok: "Aguardando o RH", aprovado: "Aprovada", recusado: "Recusada", cancelado: "Cancelada" };
  let FER = null;
  async function renderFerias() {
    const cx = $("#ferCorpo");
    if (!CONTA || !EU || !EU.liberado) { cx.innerHTML = `<div class="vidro cx" style="color:var(--txt3)">Entre com o seu login do PQI para pedir férias.</div>`; return; }
    try { FER = await Q.api("/ferias"); } catch (e) { cx.innerHTML = `<div class="vidro cx"><div class="aviso rosa">${ICO.falta}<p>${esc(e.message)}</p></div></div>`; return; }
    const h = FER.hoje, livres = FER.periodos.filter((x) => x.libera_em <= h && x.saldo > 0), prox = FER.periodos.find((x) => x.libera_em > h);
    const saldo = livres.reduce((s, x) => s + x.saldo, 0);
    const ped = FER.pedidos;
    cx.innerHTML = !FER.admissao ? `<div class="vidro cx"><div class="aviso">${ICO.falta}<p>Sua <b>data de contratação</b> ainda não está no cadastro. Peça ao RH para incluir — sem ela o app não calcula as férias.</p></div></div>` : `
      <div class="vidro cx"><div class="fer-saldo"><span class="big">${saldo}</span><div><b>dia(s) de férias para tirar</b>
        <div class="fer-per">Contratação: ${isoBR(FER.admissao)}${livres.map((x) => `<br>Período ${isoBR(x.de)}–${isoBR(x.ate)}: <b>${x.saldo} dias</b> · ${x.vencido ? `<b style="color:var(--rosa)">⚠ venceu em ${isoBR(x.limite)} — fale com o RH</b>` : "tirar até " + isoBR(x.limite)}`).join("")}${prox ? `<br>Próximo período libera em <b>${isoBR(prox.libera_em)}</b>` : ""}</div></div></div>
        <button class="btn p cheio" id="ferPedir" style="margin-top:14px"${saldo ? "" : " disabled"}>🌴 Pedir férias</button></div>
      <div class="rotulo">Meus pedidos</div>
      ${ped.length ? ped.map((f) => `<div class="vidro fer-ped"><span class="ic">${f.status === "aprovado" ? "🌴" : f.status === "recusado" ? "✋" : f.status === "cancelado" ? "—" : "⏳"}</span>
        <div><b>${f.inicio ? `${isoBR(f.inicio)} a ${isoBR(f.fim)}` : "Férias de antes do app"}</b><small>${f.dias} dias${f.abono ? ` + ${f.abono} vendidos` : ""}${f.adiantar_13 ? " · 13º adiantado" : ""}${f.fim ? ` · volta em ${isoBR(maisDias(f.fim, 1))}` : ""}${f.motivo && f.status === "recusado" ? ` · motivo: ${esc(f.motivo)}` : ""}</small>
        ${["pedido", "gestor_ok"].includes(f.status) ? `<button class="btn" data-fcan="${f.id}" style="margin-top:8px;padding:6px 12px;font-size:12.5px">Cancelar pedido</button>` : ""}</div>
        <span class="fer-st ${f.status}">${SIT_FER[f.status] || f.status}</span></div>`).join("") : `<div class="vidro cx" style="color:var(--txt3)">Nenhum pedido ainda.</div>`}
      <p class="rodape" style="margin-top:8px">Regras (CLT): 30 dias por período, em até 3 partes — uma com 14 dias ou mais, as outras com 5 ou mais. Não pode começar nos 2 dias antes de folga ou feriado. O pedido vai para o seu gestor e depois para o RH.</p>`;
    const b = $("#ferPedir"); if (b) b.onclick = () => pedirFerias(livres[0]);
    $$("[data-fcan]", cx).forEach((x) => (x.onclick = async () => { if (!confirm("Cancelar este pedido de férias?")) return;
      try { FER = await Q.api(`/ferias/${x.dataset.fcan}/cancelar`, {}); toast("Pedido cancelado"); renderFerias(); } catch (e) { toast(e.message); } }));
  }
  function pedirFerias(per) {
    const saldo = per.saldo, amanha = maisDias(FER.hoje, 1);
    const opcoes = [...new Set([saldo, 30, 20, 15, 14, 10, 5].filter((n) => n <= saldo && n >= 5))].sort((a, b) => b - a);
    abrirFolha(`<h3>🌴 Pedir férias</h3><p style="color:var(--txt3);font-size:14px;margin:-4px 0 12px">Saldo do período: <b>${saldo} dias</b> · tirar até ${isoBR(per.limite)}</p>
      <label class="campo"><span>Primeiro dia de férias</span><input type="date" id="fIni" min="${amanha}"></label>
      <div class="campo"><span>Quantos dias</span><div class="fer-dias" id="fDias">${opcoes.map((n, i) => `<button type="button" data-n="${n}" class="${i === 0 ? "on" : ""}">${n}</button>`).join("")}<input type="number" id="fOutro" min="5" max="${saldo}" placeholder="outro" style="width:86px;padding:8px 10px"></div></div>
      <div class="campo"><span>Vender dias (abono — até 1/3)</span><div class="fer-dias" id="fVenda"><button type="button" data-v="0" class="on">Não</button>${[5, 10].map((n) => `<button type="button" data-v="${n}">${n} dias</button>`).join("")}</div></div>
      <label class="tog-l" style="display:flex;align-items:center;gap:12px;margin:4px 0 12px;font-size:14px"><input type="checkbox" id="f13" style="width:20px;height:20px;accent-color:var(--ouro)">
        <span>Adiantar a 1ª parcela do 13º<small style="display:block;color:var(--txt3);font-size:12px">${new Date().getMonth() === 0 ? "Pedido em janeiro: é seu direito." : "Fora de janeiro: a empresa decide."}</small></span></label>
      <label class="campo"><span>Recado para o gestor (opcional)</span><input id="fObs" maxlength="200" placeholder="Ex.: viagem com a família"></label>
      <div class="fer-prev" id="fPrev">Escolha o primeiro dia.</div>
      <div class="acoes"><button class="btn" id="fC">Cancelar</button><button class="btn p" id="fOk" disabled>Enviar pedido</button></div>`, (f) => {
      let dias = opcoes[0], venda = 0;
      const prev = () => {
        const ini = $("#fIni", f).value, el = $("#fPrev", f), ok = $("#fOk", f);
        if (!ini) { el.className = "fer-prev"; el.textContent = "Escolha o primeiro dia."; ok.disabled = true; return; }
        const avisos = [], resto = saldo - dias - venda;
        for (const k of [1, 2]) { const d = maisDias(ini, k), wd = (new Date(d + "T12:00:00").getDay() + 6) % 7;
          if (FER.feriados.includes(d) || !FER.jornada_dias.includes(wd)) { avisos.push(`Não pode começar nos 2 dias antes de ${FER.feriados.includes(d) ? "feriado" : "folga"} (${isoBR(d).slice(0, 5)}). Escolha outro dia.`); break; } }
        if (ini <= FER.hoje) avisos.push("Precisa começar a partir de amanhã.");
        if (dias < 5 || dias + venda > saldo) avisos.push(venda ? `Descanso + venda passam do saldo (${saldo} dias).` : `De 5 a ${saldo} dias.`);
        if (resto > 0 && resto < 5) avisos.push(`Sobrariam ${resto} dia(s) — cada parte precisa ter pelo menos 5.`);
        el.className = "fer-prev" + (avisos.length ? " erro" : "");
        el.innerHTML = avisos.length ? avisos.map(esc).join("<br>") : `De <b>${isoBR(ini)}</b> a <b>${isoBR(maisDias(ini, dias - 1))}</b> · ${dias} dias<br>Volta ao trabalho em <b>${isoBR(maisDias(ini, dias))}</b>${venda ? `<br>Vende <b>${venda} dias</b> (recebe em dinheiro)` : ""}${$("#f13", f).checked ? "<br>Adianta a 1ª parcela do 13º" : ""}${resto ? ` · ficam ${resto} dias para depois` : ""}`;
        ok.disabled = !!avisos.length;
      };
      $$("#fDias button", f).forEach((b) => (b.onclick = () => { $$("#fDias button", f).forEach((x) => x.classList.remove("on")); b.classList.add("on"); dias = +b.dataset.n; $("#fOutro", f).value = ""; prev(); }));
      $("#fOutro", f).oninput = (e) => { $$("#fDias button", f).forEach((x) => x.classList.remove("on")); dias = +e.target.value || 0; prev(); };
      $("#fIni", f).onchange = prev;
      $$("#fVenda button", f).forEach((b) => (b.onclick = () => { $$("#fVenda button", f).forEach((x) => x.classList.remove("on")); b.classList.add("on"); venda = +b.dataset.v; prev(); }));
      $("#f13", f).onchange = prev;
      $("#fC", f).onclick = fecharFolha;
      $("#fOk", f).onclick = async () => { const ok = $("#fOk", f); ok.disabled = true; ok.textContent = "Enviando…";
        try { FER = await Q.api("/ferias", { inicio: $("#fIni", f).value, dias, abono: venda, adiantar_13: $("#f13", f).checked, obs: $("#fObs", f).value }); fecharFolha(); toast("Pedido enviado para o seu gestor 🌴"); renderFerias(); }
        catch (e) { const el = $("#fPrev", f); el.className = "fer-prev erro"; el.textContent = e.message; ok.disabled = false; ok.textContent = "Enviar pedido"; } };
    });
  }

  /* ══════ TEMA CLARO / ESCURO (toque no relógio do topo) ══════ */
  function aplicarTema(claro) {
    document.documentElement.classList.toggle("claro", claro);
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = claro ? "#F5F3EE" : "#07080c";
    try { localStorage.setItem("ponto_tema", claro ? "claro" : "escuro"); } catch (_) {}
  }
  aplicarTema(document.documentElement.classList.contains("claro"));
  $("#btTema").addEventListener("click", () => { const c = !document.documentElement.classList.contains("claro"); aplicarTema(c); toast(c ? "Tema claro ☀️" : "Tema escuro 🌙"); });

  /* ══════ INÍCIO ══════ */
  $$("nav button").forEach((b) => (b.onclick = () => ir(b.dataset.s)));
  const aquecer = () => PontoLeitor.iniciar().catch(() => {});   // carrega o leitor enquanto a pessoa tira a foto
  $("#btCamera").onclick = () => { aquecer(); $("#inCamera").click(); };
  $("#btGaleria").onclick = () => { aquecer(); $("#inGaleria").click(); };
  $("#btDigital").onclick = baterComDigital;
  addEventListener("online", () => sincronizar());
  let ultEu = Date.now();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && CONTA && Date.now() - ultEu > 120000) { ultEu = Date.now(); atualizarEu(); } });
  $("#inCamera").onchange = (e) => { const f = [...e.target.files]; e.target.value = ""; if (f.length) registrarArquivos(f); };
  $("#inGaleria").onchange = (e) => { const f = [...e.target.files].sort((a, b) => a.lastModified - b.lastModified); e.target.value = ""; if (f.length) registrarArquivos(f); };
  ligarAjustes();
  abrir().then(carregar).then(async () => {
    if (!CFG.inicio) { CFG.inicio = hojeISO(); await salvarCfg(); }   // primeiro uso: não cobra os dias antes de instalar
    render();
    setInterval(renderHoje, 60000);
    CONTA = (await um("cfg", "pqi")) || null; if (CONTA) delete CONTA.id;
    if (CONTA) { Q.usarToken(CONTA.token, perdeuConta); aplicarEu(); atualizarEu(); } else { aplicarEu(); telaEntrar(); }
    if (new Date().getDate() >= CFG.fechamentoDia) { const p = periodo(C.periodoDe(hojeISO(), CFG.fechamentoDia).id); if (hojeISO() >= p.fim && !(PERIODOS[p.id] || {}).zipEm) toast("Hoje fecha o ponto — gere o ZIP em Fechamento"); }

  }).catch((e) => { document.body.insertAdjacentHTML("beforeend", `<div class="vazio">Erro ao abrir os dados: ${esc(e.message)}</div>`); });
  /* ATUALIZAÇÃO SOZINHA: ao abrir, o Chrome confere se há versão nova no link; se houver, baixa em segundo plano
     e o app recarrega já atualizado (os dados do celular continuam). */
  if ("serviceWorker" in navigator) {
    const jaTinha = !!navigator.serviceWorker.controller;
    let recarregou = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!jaTinha || recarregou) return; recarregou = true;
      try { sessionStorage.setItem("ponto.atualizado", "1"); } catch (_) {}
      location.reload();
    });
    navigator.serviceWorker.register("sw.js").then((r) => { r.update().catch(() => {}); setInterval(() => r.update().catch(() => {}), 6 * 3600 * 1000); }).catch(() => {});
    try { if (sessionStorage.getItem("ponto.atualizado")) { sessionStorage.removeItem("ponto.atualizado"); setTimeout(() => toast("Ponto atualizado para a versão " + VERSAO + " ✓"), 800); } } catch (_) {}
  }
  window.__ponto = { periodo, render, carregar, sincronizar, get MARCAS() { return MARCAS; }, get CONTA() { return CONTA; }, get EU() { return EU; } };   // para os testes
})();
