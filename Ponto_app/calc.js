/* Ponto — regras: período (26 → 25), ordem das marcações, horas trabalhadas, saldo e leitura do texto do comprovante.
   Funções puras (sem tela, sem banco): as mesmas no app e nos testes. */
(function (raiz) {
  "use strict";
  const p2 = (n) => String(n).padStart(2, "0");
  const ROTULOS = ["Entrada", "Saída almoço", "Volta almoço", "Saída"];
  const CHAVES = ["entrada", "saida-almoco", "volta-almoco", "saida"];
  const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const CONFIG_PADRAO = { entrada: "08:00", saida: "17:24", almocoMin: 60, fechamentoDia: 25, tolerancia: false, sabado: false, inicio: "" };

  const hm = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
  const fmtHM = (min) => `${p2(Math.floor(min / 60))}:${p2(min % 60)}`;
  /** saldo em minutos → "+1h05" / "−0h20" / "0h00" */
  const fmtSaldo = (min) => { const s = min > 0 ? "+" : min < 0 ? "−" : ""; const a = Math.abs(Math.round(min)); return `${s}${Math.floor(a / 60)}h${p2(a % 60)}`; };
  const fmtDur = (min) => { const a = Math.max(0, Math.round(min)); return `${Math.floor(a / 60)}h${p2(a % 60)}`; };
  const dataISO = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const deISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const dataBR = (s) => s.slice(8, 10) + "/" + s.slice(5, 7);
  /** jornada prevista do dia útil, em minutos (08:00 → 17:24 com 1h de almoço = 8h24) */
  const jornadaMin = (cfg) => hm(cfg.saida) - hm(cfg.entrada) - cfg.almocoMin;

  /** o período que contém a data: do dia (fechamento+1) do mês anterior até o dia de fechamento. id = "AAAA-MM" do fechamento */
  function periodoDe(iso, dia = 25) {
    const d = deISO(iso);
    let y = d.getFullYear(), m = d.getMonth();
    if (d.getDate() > dia) { m += 1; if (m > 11) { m = 0; y += 1; } }
    const fim = new Date(y, m, dia), ini = new Date(y, m - 1, dia + 1);
    return { id: `${y}-${p2(m + 1)}`, inicio: dataISO(ini), fim: dataISO(fim) };
  }
  function diasEntre(ini, fim) { const r = []; for (let d = deISO(ini); dataISO(d) <= fim; d.setDate(d.getDate() + 1)) r.push(dataISO(d)); return r; }

  /** marcações de um dia (ordenadas) → rótulos pela ordem: entrada, saída almoço, volta, saída, extras */
  function rotular(marcas) {
    return marcas.slice().sort((a, b) => a.ts.localeCompare(b.ts)).map((m, i) => ({ ...m, ordem: i,
      rotulo: i < 4 ? ROTULOS[i] : (i % 2 === 0 ? "Entrada extra" : "Saída extra"), chave: i < 4 ? CHAVES[i] : (i % 2 === 0 ? "entrada-extra" : "saida-extra") }));
  }

  /** feriados que não se trabalha: nacionais + São Paulo (cidade 25/01, estado 09/07). Carnaval e Corpus Christi são
      ponto facultativo (a empresa decide) — se a empresa folgar, marque o dia como Feriado com um toque. */
  function pascoa(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mes - 1, dia); }
  const FIXOS = { "01-01": "Confraternização Universal", "01-25": "Aniversário de São Paulo", "04-21": "Tiradentes", "05-01": "Dia do Trabalho", "07-09": "Revolução Constitucionalista",
    "09-07": "Independência", "10-12": "Nossa Senhora Aparecida", "11-02": "Finados", "11-15": "Proclamação da República", "11-20": "Consciência Negra", "12-25": "Natal" };
  function feriado(iso) {
    if (FIXOS[iso.slice(5)]) return FIXOS[iso.slice(5)];
    const p = pascoa(+iso.slice(0, 4)); p.setDate(p.getDate() - 2);
    return dataISO(p) === iso ? "Sexta-feira Santa" : "";
  }

  /** um dia: trabalhado (pares fechados), previsto, saldo e situação */
  function calcularDia(iso, marcas, tipo, cfg, hojeISO) {
    const rot = rotular(marcas), min = rot.map((m) => hm(m.ts.slice(11, 16)));
    let trab = 0; for (let i = 0; i + 1 < min.length; i += 2) trab += Math.max(0, min[i + 1] - min[i]);
    const dow = deISO(iso).getDay(), util = dow >= 1 && dow <= 5 || (dow === 6 && cfg.sabado);
    if (!tipo && feriado(iso)) tipo = "feriado";   // feriado do calendário (o tipo "normal" gravado no dia desfaz)
    const abonado = ["feriado", "folga", "ferias", "atestado"].includes(tipo);
    const antesDoInicio = cfg.inicio && iso < cfg.inicio;
    let previsto = util && !abonado && !antesDoInicio ? jornadaMin(cfg) : 0;
    const futuro = iso > hojeISO, hoje = iso === hojeISO;
    let situacao = "ok";
    if (futuro) { situacao = "futuro"; previsto = 0; }
    else if (hoje && previsto && rot.length < 4) situacao = "andamento";
    else if (rot.length % 2 === 1) situacao = hoje ? "andamento" : "faltando";
    else if (!rot.length && previsto) situacao = hoje ? "andamento" : "sem-marcacao";
    else if (!rot.length) situacao = abonado ? tipo : "livre";
    let saldo = situacao === "andamento" ? 0 : trab - previsto;
    if (cfg.tolerancia && Math.abs(saldo) <= 10 && rot.length) saldo = 0;   // CLT art. 58 §1º: até 10 min/dia não contam
    const almoco = min.length >= 3 ? min[2] - min[1] : null;
    return { iso, marcas: rot, trab, previsto, saldo, situacao, tipo: tipo || "normal", util, almoco, dow };
  }

  /** o período inteiro: dias + totais */
  function calcularPeriodo(per, marcas, tipos, cfg, hojeISO) {
    const porDia = {}; for (const m of marcas) (porDia[m.ts.slice(0, 10)] ||= []).push(m);
    const dias = diasEntre(per.inicio, per.fim).map((iso) => calcularDia(iso, porDia[iso] || [], tipos[iso], cfg, hojeISO));
    const fechados = dias.filter((d) => d.situacao !== "andamento");   // hoje ainda correndo não entra no total
    const t = fechados.reduce((a, d) => ({ trab: a.trab + d.trab, previsto: a.previsto + d.previsto, saldo: a.saldo + d.saldo }), { trab: 0, previsto: 0, saldo: 0 });
    return { ...per, dias, ...t, pendencias: dias.filter((d) => d.situacao === "faltando" || d.situacao === "sem-marcacao").length };
  }

  /** a próxima marcação esperada hoje e, se saiu para o almoço, a hora de voltar e do lembrete (5 min antes) */
  function proxima(diaHoje, cfg) {
    const n = diaHoje.marcas.length;
    const r = { rotulo: n < 4 ? ROTULOS[n] : (n % 2 === 0 ? "Entrada extra" : "Saída extra") };
    if (n === 2) { const s = hm(diaHoje.marcas[1].ts.slice(11, 16)); r.volta = fmtHM(s + cfg.almocoMin); r.lembrete = fmtHM(s + cfg.almocoMin - 5); }
    if (n === 3) { const e = hm(diaHoje.marcas[0].ts.slice(11, 16)), s = hm(diaHoje.marcas[1].ts.slice(11, 16)), v = hm(diaHoje.marcas[2].ts.slice(11, 16));
      r.saidaPrevista = fmtHM(v + (jornadaMin(cfg) - (s - e))); }
    return r;
  }

  /* ══════ LEITURA DO TEXTO DO COMPROVANTE ══════
     Cada linha é lida várias vezes (tamanhos e contrastes diferentes) e cada campo é decidido por votação. */
  const LIMPA_DIG = (s) => String(s || "").replace(/[Oo]/g, "0").replace(/[Il|]/g, "1").replace(/[Ss]/g, "5").replace(/[B]/g, "8").replace(/[Z]/g, "2");
  /** "PIS: 012984417773 29/12/2026 12:33" → {d, m, y, hh, mm} (ou null) */
  function lerDataHora(txt) {
    const t = String(txt || "");
    const r = t.match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4})\D{0,4}(\d{1,2})\s*[:;.]\s*(\d{2})/);
    if (!r) return null;
    return { d: +r[1], m: +r[2], y: +r[3], hh: +r[4], mm: +r[5] };
  }
  const moda = (arr) => { const c = new Map(); let best = null, n = 0; for (const v of arr) { const k = c.get(v) + 1 || 1; c.set(v, k); if (k > n) { n = k; best = v; } } return { v: best, n }; };
  /** votação: várias leituras da linha da data → data/hora mais provável + quantas leituras concordam na hora.
      referencia = quando a foto foi tirada: se uma das leituras traz o dia da foto e a hora bate (até 12 h antes),
      vale o dia da foto (o "29" que às vezes sai "23" ou "25"). */
  function votarDataHora(textos, referencia) {
    const lidas = textos.map(lerDataHora).filter(Boolean).filter((x) => x.hh <= 23 && x.mm <= 59);
    if (!lidas.length) return null;
    const f = {}; for (const k of ["d", "m", "y", "hh", "mm"]) f[k] = moda(lidas.map((x) => x[k]));
    const ref = referencia || new Date(), anoRef = ref.getFullYear();
    const dRef = ref.getDate(), mRef = ref.getMonth() + 1, minRef = ref.getHours() * 60 + ref.getMinutes();
    const temDiaDaFoto = lidas.some((x) => x.d === dRef && x.m === mRef);
    // foto de hoje: a marcação não pode ser depois da foto ("18:33" lido no lugar de "12:33" sai da votação)
    let mins = lidas.map((x) => x.hh * 60 + x.mm);
    if (temDiaDaFoto && mins.some((v) => v <= minRef + 10)) mins = mins.filter((v) => v <= minRef + 10);
    const hora = moda(mins), hh = Math.floor(hora.v / 60), mm = hora.v % 60;
    let d = f.d.v, m = f.m.v, y = f.y.v;
    if (y < anoRef - 1 || y > anoRef + 1) y = (m === 12 && ref.getMonth() === 0) ? anoRef - 1 : anoRef;   // "2086" é o "2026" mal lido
    if (temDiaDaFoto && hora.v <= minRef + 10 && hora.v >= minRef - 12 * 60) { d = dRef; m = mRef; y = anoRef; }
    const valido = d >= 1 && d <= 31 && m >= 1 && m <= 12;
    return { ts: `${y}-${p2(m)}-${p2(d)}T${p2(hh)}:${p2(mm)}`, valido, votos: hora.n, leituras: lidas.length };
  }
  /** NSR (número sequencial do relógio): votação dígito a dígito entre as leituras de 9 dígitos */
  function votarNSR(textos) {
    const c = textos.map((t) => { const r = LIMPA_DIG(t).match(/N\s*S?\s*R\D{0,3}(\d{6,10})/i) || LIMPA_DIG(t).match(/(\d{9})\s*$/); return r ? r[1].replace(/\D/g, "") : null; })
      .filter((s) => s && s.length === 9);
    if (!c.length) return "";
    let r = ""; for (let i = 0; i < 9; i++) r += moda(c.map((s) => s[i])).v; return r;
  }
  /** conferência: a hora lida bate com a hora em que a foto foi tirada? (só quando a foto é de agora) */
  function plausivel(ts, fotoEm) {
    if (!fotoEm) return true;
    const t = new Date(ts.slice(0, 10) + "T" + ts.slice(11) + ":00"), dif = (fotoEm - t) / 60000;
    return dif > -10 && dif < 60 * 24 * 40;   // a foto é depois da marcação (até 40 dias depois, para fotos antigas da galeria)
  }

  raiz.PontoCalc = { ROTULOS, CHAVES, SEMANA, CONFIG_PADRAO, hm, fmtHM, fmtSaldo, fmtDur, dataISO, deISO, dataBR, jornadaMin,
    periodoDe, diasEntre, rotular, feriado, calcularDia, calcularPeriodo, proxima, lerDataHora, votarDataHora, votarNSR, plausivel };
})(typeof window !== "undefined" ? window : globalThis);
