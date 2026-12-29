/* Ponto — leitura da foto do comprovante (no próprio celular, sem internet).
   1. ajusta a foto (cinza, contraste, tamanho)   2. lê o papel todo e acha as linhas
   3. lê a linha da data/hora e a do NSR várias vezes e decide por votação   4. recorta o papel para guardar */
(function () {
  "use strict";
  const C = window.PontoCalc;
  let worker = null, pronto = null;

  function iniciar(prog) {
    if (pronto) return pronto;
    pronto = (async () => {
      worker = await Tesseract.createWorker("por", 1, {
        workerPath: "lib/worker.min.js", corePath: "lib/core", langPath: "lib/lang", gzip: true,
        logger: (m) => prog && m.status && prog(m.status, m.progress || 0),
      });
      return worker;
    })().catch((e) => { pronto = null; throw e; });
    return pronto;
  }

  const tela = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

  /** foto → tons de cinza com contraste esticado (1% mais escuro vira preto, 1% mais claro vira branco) */
  function cinza(img, w, h) {
    const c = tela(w, h), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h), p = d.data, g = new Uint8ClampedArray(w * h), hist = new Uint32Array(256);
    for (let i = 0, j = 0; i < p.length; i += 4, j++) { const v = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000 | 0; g[j] = v; hist[v]++; }
    let lo = 0, hi = 255, acc = 0; const corte = w * h * 0.01;
    for (; lo < 255 && (acc += hist[lo]) < corte; lo++);
    acc = 0; for (; hi > 0 && (acc += hist[hi]) < corte; hi--);
    const k = 255 / Math.max(1, hi - lo);
    for (let j = 0; j < g.length; j++) g[j] = (g[j] - lo) * k;
    return { g, w, h };
  }
  /** limiar de Otsu (o ponto que melhor separa tinta e papel) */
  function otsu(g) {
    const hist = new Float64Array(256); for (const v of g) hist[v]++;
    let soma = 0; for (let i = 0; i < 256; i++) soma += i * hist[i];
    let sB = 0, wB = 0, max = 0, lim = 128;
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = g.length - wB; if (!wF) break; sB += t * hist[t];
      const mB = sB / wB, mF = (soma - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > max) { max = v; lim = t; } }
    return lim;
  }
  /** binarização adaptativa (Bradley): aguenta sombra e luz desigual da foto do celular */
  function adaptativa({ g, w, h }) {
    const int = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; int[(y + 1) * (w + 1) + x + 1] = int[y * (w + 1) + x + 1] + s; } }
    const r = Math.max(8, Math.round(w / 32)), out = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x1 = Math.max(0, x - r), x2 = Math.min(w - 1, x + r), y1 = Math.max(0, y - r), y2 = Math.min(h - 1, y + r);
      const n = (x2 - x1 + 1) * (y2 - y1 + 1), s = int[(y2 + 1) * (w + 1) + x2 + 1] - int[y1 * (w + 1) + x2 + 1] - int[(y2 + 1) * (w + 1) + x1] + int[y1 * (w + 1) + x1];
      out[y * w + x] = g[y * w + x] * n < s * 0.85 ? 0 : 255;
    }
    return { g: out, w, h };
  }
  function paraTela({ g, w, h }, borda = 0) {
    const c = tela(w + borda * 2, h + borda * 2), x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    const d = x.createImageData(w, h); for (let i = 0, j = 0; j < g.length; i += 4, j++) { d.data[i] = d.data[i + 1] = d.data[i + 2] = g[j]; d.data[i + 3] = 255; }
    x.putImageData(d, borda, borda); return c;
  }
  /** recorte de uma linha, ampliado (suavização do navegador) e, se pedir, com limiar fixo; lim=null = deixa em cinza */
  function variante(base, b, escala, lim) {
    const pad = 6, x0 = Math.max(0, b.x0 - pad), y0 = Math.max(0, b.y0 - pad), x1 = Math.min(base.w, b.x1 + pad), y1 = Math.min(base.h, b.y1 + pad);
    const w = x1 - x0, h = y1 - y0, fonte = tela(w, h), fx = fonte.getContext("2d"), d = fx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = base.g[(y + y0) * base.w + x + x0], i = (y * w + x) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    fx.putImageData(d, 0, 0);
    const W = Math.round(w * escala), H = Math.round(h * escala), c = tela(W + 48, H + 48), x = c.getContext("2d", { willReadFrequently: true });
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    x.drawImage(fonte, 24, 24, W, H);
    if (lim != null) { const im = x.getImageData(0, 0, c.width, c.height), q = im.data; for (let i = 0; i < q.length; i += 4) { const v = q[i] > lim ? 255 : 0; q[i] = q[i + 1] = q[i + 2] = v; } x.putImageData(im, 0, 0); }
    return c;
  }
  function linhasDe(res) {
    const r = []; for (const b of res.data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) r.push({ t: (l.text || "").trim(), b: l.bbox, conf: l.confidence });
    return r;
  }
  async function lerVariantes(wk, base, linha, lista, whitelist) {
    await wk.setParameters({ tessedit_char_whitelist: whitelist, tessedit_pageseg_mode: "7" });
    const sub = []; for (let y = linha.b.y0; y < linha.b.y1; y++) for (let x = linha.b.x0; x < linha.b.x1; x += 2) sub.push(base.g[y * base.w + x]);
    const t0 = otsu(sub), textos = [];
    for (const [esc, dl] of lista) { const r = await wk.recognize(variante(base, linha.b, esc, dl == null ? null : Math.max(40, Math.min(220, t0 + dl)))); textos.push(r.data.text.trim()); }
    await wk.setParameters({ tessedit_char_whitelist: "", tessedit_pageseg_mode: "3" });
    return textos;
  }

  /**
   * arquivo (foto) → { ts, valido, votos, leituras, nsr, nome, foto (Blob JPEG recortado), texto }
   * prog(texto, 0..1) mostra o andamento na tela.
   */
  async function ler(arquivo, prog = () => {}) {
    prog("Preparando a foto…", 0.05);
    const img = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
    const longo = Math.max(img.width, img.height);
    const k = longo > 1700 ? 1700 / longo : longo < 1100 ? Math.min(2, 1400 / longo) : 1;
    const W = Math.round(img.width * k), H = Math.round(img.height * k);
    const base = cinza(img, W, H);
    const wk = await iniciar((s, p) => prog(s.includes("load") ? "Carregando o leitor (só na primeira vez)…" : "Lendo…", 0.05 + p * 0.25));
    prog("Lendo o comprovante…", 0.35);
    const pag = await wk.recognize(paraTela(adaptativa(base)), {}, { blocks: true, text: true });
    const linhas = linhasDe(pag).filter((l) => l.t.length >= 3);
    const texto = pag.data.text || "";

    // a linha da data/hora (no comprovante: "PIS: ... 29/12/2026 12:33")
    let ld = linhas.find((l) => C.lerDataHora(l.t)) || linhas.find((l) => /P\s*I\s*S/i.test(l.t))
      || linhas.slice().sort((a, b) => (b.t.match(/\d/g) || []).length - (a.t.match(/\d/g) || []).length)[0];
    let dh = null;
    if (ld) {
      prog("Conferindo data e hora…", 0.55);
      const textos = await lerVariantes(wk, base, ld, [[2, null], [3, null], [4, null], [2, 0], [3, 0], [3, -20], [3, 20], [4, 10]], "0123456789/: PIS");
      textos.push(ld.t);
      dh = C.votarDataHora(textos, new Date(arquivo.lastModified || Date.now()));
    }
    // NSR (número sequencial do relógio): evita registrar a mesma marcação duas vezes
    let nsr = "";
    const ln = linhas.find((l) => /N\s*S\s*R|C\s*N\s*P\s*J/i.test(l.t));
    if (ln) {
      prog("Conferindo o NSR…", 0.8);
      const textos = await lerVariantes(wk, base, ln, [[2, null], [3, null], [3, 0], [3, -20], [3, 20]], "0123456789:/ NSRCJP");
      textos.push(ln.t); nsr = C.votarNSR(textos);
    }
    // nome do trabalhador: a linha de letras logo acima da linha da data
    let nome = "";
    if (ld) { const i = linhas.indexOf(ld); const acima = linhas.slice(Math.max(0, i - 2), i).reverse().find((l) => /^[A-ZÀ-Ú .]{6,}$/i.test(l.t.replace(/[|—_\-]/g, "").trim()));
      if (acima) nome = acima.t.replace(/[|—_\-]/g, "").trim(); }

    // recorte: a área de todas as linhas lidas, com margem, na foto original
    prog("Recortando a foto…", 0.92);
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (const l of linhas) { x0 = Math.min(x0, l.b.x0); y0 = Math.min(y0, l.b.y0); x1 = Math.max(x1, l.b.x1); y1 = Math.max(y1, l.b.y1); }
    if (x1 <= x0) { x0 = 0; y0 = 0; x1 = W; y1 = H; }
    const mx = (x1 - x0) * 0.08 + 10, my = (y1 - y0) * 0.06 + 10;
    x0 = Math.max(0, x0 - mx); y0 = Math.max(0, y0 - my); x1 = Math.min(W, x1 + mx); y1 = Math.min(H, y1 + my);
    const s = 1 / k, cw = (x1 - x0) * s, ch = (y1 - y0) * s, red = Math.min(1, 1400 / Math.max(cw, ch));
    const c = tela(Math.round(cw * red), Math.round(ch * red));
    c.getContext("2d").drawImage(img, x0 * s, y0 * s, cw, ch, 0, 0, c.width, c.height);
    const foto = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    prog("Pronto", 1);
    return { ...(dh || { ts: "", valido: false, votos: 0, leituras: 0 }), nsr, nome, foto, texto };
  }

  window.PontoLeitor = { ler, iniciar };
})();
