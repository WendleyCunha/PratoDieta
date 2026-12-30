/* Ponto ↔ PQI (módulo Ponto · Registro por Digital).
   - Entra UMA VEZ com o login do PQI; depois o celular fica com uma chave própria (a senha nunca fica guardada).
   - Esqueci minha senha: o pedido vai para o administrador (PQI › Segurança › Liberações).
   - Digital: o leitor do próprio celular (passkey). Só vale com o GPS ligado, dentro do raio do local.
   - Foto: continua; cada marcação vai também para o PQI (com a foto reduzida). Sem internet, espera e envia depois. */
(function () {
  "use strict";
  const PQI = "https://pqi-c2tu.onrender.com";
  const b64e = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const b64d = (s) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); s += "=".repeat((4 - (s.length % 4)) % 4); return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };

  let TOKEN = "", aoSairDaConta = null;
  function usarToken(t, aoSair) { TOKEN = t || ""; if (aoSair) aoSairDaConta = aoSair; }

  /** chamada ao PQI. O Render grátis "dorme": a 1ª chamada do dia pode levar ~1 min (avisa quem estiver esperando). */
  async function api(caminho, corpo, metodo, aoDemorar) {
    const ctl = new AbortController(), lim = setTimeout(() => ctl.abort(), 90000);
    const dem = aoDemorar ? setTimeout(aoDemorar, 6000) : null;
    try {
      const r = await fetch(PQI + "/api/ponto-app" + caminho, {
        method: metodo || (corpo ? "POST" : "GET"), signal: ctl.signal, cache: "no-store",
        headers: { ...(corpo ? { "Content-Type": "application/json" } : {}), ...(TOKEN ? { Authorization: "Bearer " + TOKEN } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401 && TOKEN && aoSairDaConta && !/senha incorretos/.test(j.detail || "")) aoSairDaConta(j.detail);
      if (!r.ok) { const e = new Error(j.detail || "O PQI não respondeu (" + r.status + ")."); e.status = r.status; throw e; }
      return j;
    } catch (e) {
      if (e.name === "AbortError") { const x = new Error("O PQI demorou demais para responder. Tente de novo."); x.rede = true; throw x; }
      if (e instanceof TypeError) { const x = new Error("Sem internet (ou o PQI está fora do ar). Tente de novo."); x.rede = true; throw x; }
      throw e;
    } finally { clearTimeout(lim); clearTimeout(dem); }
  }

  /* ── GPS ── */
  function gps() {
    return new Promise((ok, erro) => {
      if (!navigator.geolocation) return erro(new Error("Este celular não tem GPS disponível."));
      navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy }),
        (e) => erro(new Error(e.code === 1 ? "Permita a localização para o Ponto (toque no cadeado ou em Configurações › Apps › Chrome › Localização) e ligue o GPS."
          : "Não consegui pegar a localização. Ligue o GPS e tente de novo, de preferência perto de uma janela.")),
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    });
  }
  function distancia(a, b) {
    const r = 6371000, rad = (x) => (x * Math.PI) / 180, f1 = rad(a.lat), f2 = rad(b.lat), df = rad(b.lat - a.lat), dl = rad(b.lng - a.lng);
    const h = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
    return Math.round(2 * r * Math.asin(Math.sqrt(h)));
  }

  /* ── digital do celular (WebAuthn) ── */
  const temDigital = () => !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
  async function cadastrarDigital() {
    const o = await api("/digital/opcoes", {});
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: b64d(o.challenge), rp: { name: "Ponto KingStar", id: location.hostname },
      user: { id: b64d(o.user_id), name: o.nome, displayName: o.exibir || o.nome },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
      attestation: "none", timeout: 60000 } });
    const r = cred.response;
    if (!r.getPublicKey || !r.getAuthenticatorData) throw new Error("Atualize o Chrome do celular para usar a digital.");
    await api("/digital/cadastrar", { id: cred.id, chave: b64e(r.getPublicKey()), alg: r.getPublicKeyAlgorithm(),
      client_data: b64e(r.clientDataJSON), auth_data: b64e(r.getAuthenticatorData()) });
  }
  async function baterDigital(pos) {
    const d = await api("/digital/desafio", {});
    const cred = await navigator.credentials.get({ publicKey: { challenge: b64d(d.challenge), rpId: location.hostname,
      allowCredentials: [{ type: "public-key", id: b64d(d.cred_id) }], userVerification: "required", timeout: 60000 } });
    const r = cred.response;
    return api("/marcar", { id: cred.id, client_data: b64e(r.clientDataJSON), auth_data: b64e(r.authenticatorData), assinatura: b64e(r.signature),
      lat: pos.lat, lng: pos.lng, precisao: pos.precisao, momento_aparelho: new Date().toISOString() });
  }

  /* ── foto reduzida para o PQI (o celular continua com a foto inteira) ── */
  async function fotoReduzida(blob) {
    if (!blob) return "";
    const img = await createImageBitmap(blob).catch(() => null);
    if (!img) return "";
    for (const [lado, q] of [[1100, 0.62], [900, 0.5], [700, 0.45]]) {
      const k = Math.min(1, lado / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const url = c.toDataURL("image/jpeg", q);
      if (url.length < 650000) return url;
    }
    return "";
  }

  window.PontoPQI = { PQI, api, usarToken, gps, distancia, temDigital, cadastrarDigital, baterDigital, fotoReduzida };
})();
