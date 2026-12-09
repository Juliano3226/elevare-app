/* =====================================================================
   ELEVARE — Relatório mensal em PDF
   - Qualquer cliente gera o PDF do mês (aba Empresa) e recebe o aviso no Início.
   - Clientes do plano Gestão recebem a análise escrita pela equipe.
   - O painel do time (gestao.js) usa window.elevareRelatorio para gerar e enviar.
   Os números vêm do banco (função relatorio_mensal), com as mesmas permissões.
   ===================================================================== */
(function () {
  'use strict';

  const JSPDF_URL = 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js';
  const LOGO_URL = '/icon-192.png';
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const MESES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  // ---------- Utilidades ----------
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const num = (v) => { const n = Number(v); return isFinite(n) ? n : 0; };
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  function brl(v) {
    const n = num(v);
    return (n < 0 ? '-' : '') + 'R$\u00a0' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function compacto(v) {
    const n = num(v);
    if (n >= 1e6) return 'R$\u00a0' + (n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
    if (n >= 1e3) return 'R$\u00a0' + (n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
    return 'R$\u00a0' + n.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  }
  function pctFmt(p, sinal, casas) {
    const c = casas == null ? 1 : casas;
    return (sinal && p > 0 ? '+' : '') + num(p).toLocaleString('pt-BR', { maximumFractionDigits: c, minimumFractionDigits: 0 }) + '%';
  }
  function variacao(atual, anterior) {
    const a = num(atual), b = num(anterior);
    if (!b) return null;
    return ((a - b) / Math.abs(b)) * 100;
  }

  function mesISO(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`; }
  function mesAtualISO() { return mesISO(new Date()); }
  function somaMeses(iso, n) {
    const [y, m] = iso.split('-').map(Number);
    return mesISO(new Date(y, m - 1 + n, 1));
  }
  function mesAnteriorISO() { return somaMeses(mesAtualISO(), -1); }
  function partes(iso) { const [y, m] = String(iso).slice(0, 10).split('-').map(Number); return { y, m }; }
  function nomeMes(iso) { const { y, m } = partes(iso); return `${MESES[m - 1]} de ${y}`; }
  function mesCurto(iso) { const { y, m } = partes(iso); return `${MESES_CURTO[m - 1]}/${String(y).slice(2)}`; }
  function dataBR(v) {
    if (!v) return '';
    const s = String(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; }
    return new Date(s).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function mesDeData(ts) {
    try { return new Date(ts).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7) + '-01'; } catch (e) { return ''; }
  }
  function userId() { return (typeof currentUser !== 'undefined' && currentUser) ? currentUser.id : null; }
  function slug(s) {
    return String(s || 'empresa').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'empresa';
  }
  function msgErro(e) {
    const m = (e && (e.message || e.error_description)) || String(e);
    if (/does not exist|schema cache|Could not find/i.test(m)) return 'O relatório ainda não foi configurado no banco de dados.';
    return m;
  }

  // Texto seguro para o PDF (fontes padrão aceitam só caracteres latinos)
  function limpar(s) {
    return String(s == null ? '' : s).normalize('NFC')
      .replace(/[‘’‚′´]/g, "'")
      .replace(/[“”„″]/g, '"')
      .replace(/[–—−]/g, '-')
      .replace(/…/g, '...')
      .replace(/[•●▪‣]/g, '-')
      .replace(/\t/g, ' ')
      .replace(/\r/g, '')
      .replace(/[^\n\x20-\x7E\u00A0-\u00FF]/g, '');
  }

  // ---------- Interface: toast, carregando, janela ----------
  const CSS = `
  .rl-toast{position:fixed;left:16px;right:16px;bottom:96px;z-index:860;background:#16202f;color:#fff;border-radius:14px;padding:14px 16px;font-size:14px;font-family:'Inter','DM Sans',sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35);opacity:0;transform:translateY(10px);transition:all .25s;}
  .rl-toast.show{opacity:1;transform:translateY(0);} .rl-toast.erro{background:#c62828;}
  #rlCarregando{position:fixed;inset:0;z-index:850;background:rgba(242,244,248,.75);display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;font-family:'Inter','DM Sans',sans-serif;color:#0f2747;font-weight:700;font-size:14px;}
  #rlCarregando .rl-spin{width:42px;height:42px;border:4px solid rgba(15,39,71,.15);border-top-color:#0f2747;border-radius:50%;animation:rlgira .8s linear infinite;}
  @keyframes rlgira{to{transform:rotate(360deg)}}
  .rl-modal{position:fixed;inset:0;z-index:840;background:rgba(15,25,40,.55);display:flex;align-items:flex-end;justify-content:center;opacity:0;transition:opacity .2s;font-family:'Inter','DM Sans',system-ui,sans-serif;}
  .rl-modal.show{opacity:1;}
  .rl-caixa{background:#fff;color:#16202f;width:100%;max-width:520px;border-radius:24px 24px 0 0;padding:24px 20px calc(22px + env(safe-area-inset-bottom));text-align:center;}
  .rl-caixa .ic{font-size:40px;line-height:1;margin-bottom:8px;}
  .rl-caixa h3{margin:0 0 4px;font-size:20px;font-weight:800;color:#0f2747;}
  .rl-caixa .sub{font-size:13px;color:#5a6476;margin-bottom:18px;}
  .rl-b{display:block;width:100%;border:none;border-radius:12px;padding:14px;margin-top:10px;font-family:inherit;font-size:15px;font-weight:700;cursor:pointer;}
  .rl-b.prim{background:#0f2747;color:#fff;} .rl-b.ouro{background:linear-gradient(135deg,#c9a043,#e3bd62);color:#0f2747;}
  .rl-b.sec{background:#fff;border:1px solid #cfd6e1;color:#0f2747;} .rl-b.link{background:none;color:#5a6476;font-weight:600;}
  .rl-dica{font-size:12px;color:#5a6476;margin:12px 0 0;line-height:1.5;}
  .rl-card{background:#fff;border:1px solid #e2e6ee;border-left:4px solid #c9a043;border-radius:18px;padding:16px;margin:0 0 16px;box-shadow:0 1px 2px rgba(16,32,56,.06),0 4px 14px rgba(16,32,56,.06);font-family:'Inter','DM Sans',system-ui,sans-serif;color:#16202f;}
  .rl-card h3{margin:0 0 6px;font-size:16px;font-weight:800;color:#0f2747;}
  .rl-card p{margin:0 0 12px;font-size:14px;color:#3d4757;line-height:1.5;}
  .rl-card .rl-acoes{display:flex;gap:8px;}
  .rl-card .rl-acoes .rl-b{margin-top:0;}
  .rl-secao{background:#fff;border:1px solid #e2e6ee;border-left:4px solid #1d4a80;border-radius:18px;padding:16px;margin:0 0 16px;box-shadow:0 1px 2px rgba(16,32,56,.06),0 4px 14px rgba(16,32,56,.06);font-family:'Inter','DM Sans',system-ui,sans-serif;color:#16202f;}
  .rl-secao h3{margin:0 0 4px;font-size:16px;font-weight:800;color:#0f2747;}
  .rl-secao .sub{font-size:13px;color:#5a6476;margin:0 0 8px;line-height:1.5;}
  .rl-mes{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid #eef1f5;cursor:pointer;}
  .rl-mes:last-child{border-bottom:none;}
  .rl-mes b{display:block;font-size:14px;color:#16202f;}
  .rl-mes small{display:block;font-size:12px;color:#5a6476;margin-top:2px;}
  .rl-mes .ver{font-size:13px;font-weight:700;color:#1d4a80;white-space:nowrap;}
  .rl-tag{display:inline-block;font-size:11px;font-weight:800;border-radius:20px;padding:2px 8px;margin-left:6px;vertical-align:middle;}
  .rl-tag.verde{background:#e8f6ee;color:#15803d;} .rl-tag.ouro{background:#fff4dc;color:#a5740f;}
  `;
  function instalarCSS() {
    if ($('rlCss')) return;
    const st = document.createElement('style');
    st.id = 'rlCss';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function toast(msg, erro) {
    instalarCSS();
    const t = document.createElement('div');
    t.className = 'rl-toast' + (erro ? ' erro' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, erro ? 5500 : 3200);
  }

  function carregando(on, texto) {
    instalarCSS();
    let el = $('rlCarregando');
    if (on) {
      if (!el) {
        el = document.createElement('div');
        el.id = 'rlCarregando';
        document.body.appendChild(el);
      }
      el.innerHTML = `<div class="rl-spin"></div><div>${esc(texto || 'Gerando relatório...')}</div>`;
    } else if (el) {
      el.remove();
    }
  }

  function janela(html) {
    instalarCSS();
    const ov = document.createElement('div');
    ov.className = 'rl-modal';
    ov.innerHTML = `<div class="rl-caixa">${html}</div>`;
    ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
    document.body.appendChild(ov);
    requestAnimationFrame(() => ov.classList.add('show'));
    return ov;
  }

  // ---------- Recursos: jsPDF e logo ----------
  let jsPDFPromessa = null;
  function carregarJsPDF() {
    if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
    if (!jsPDFPromessa) {
      jsPDFPromessa = new Promise((ok, falha) => {
        const s = document.createElement('script');
        s.src = JSPDF_URL;
        s.async = true;
        s.onload = () => (window.jspdf && window.jspdf.jsPDF ? ok(window.jspdf.jsPDF) : falha(new Error('Gerador de PDF indisponível.')));
        s.onerror = () => { jsPDFPromessa = null; falha(new Error('Não foi possível carregar o gerador de PDF. Verifique a internet.')); };
        document.head.appendChild(s);
      });
    }
    return jsPDFPromessa;
  }

  let logoPromessa = null;
  function carregarLogo() {
    if (!logoPromessa) {
      logoPromessa = (async () => {
        try {
          const r = await fetch(LOGO_URL);
          if (!r.ok || typeof r.blob !== 'function') return null;
          const b = await r.blob();
          return await new Promise((ok) => {
            const fr = new FileReader();
            fr.onload = () => ok(typeof fr.result === 'string' && fr.result.indexOf('data:image/png') === 0 ? fr.result : null);
            fr.onerror = () => ok(null);
            fr.readAsDataURL(b);
          });
        } catch (e) { return null; }
      })();
    }
    return logoPromessa;
  }

  async function buscarDados(empresaId, mes) {
    const { data, error } = await supa.rpc('relatorio_mensal', { p_empresa: empresaId, p_mes: mes });
    if (error) throw error;
    if (!data) throw new Error('Sem dados para o relatório.');
    return data;
  }

  // ---------- Resumo automático ----------
  function resumoAutomatico(d, parcial) {
    const t = d.totais || {};
    const e = num(t.entradas), s = num(t.saidas), r = e - s;
    const nm = nomeMes(d.mes);
    const frases = [];
    if (!e && !s) {
      frases.push(parcial ? `Até ${dataBR(d.hoje)}, ainda não há lançamentos neste mês.` : `Não houve lançamentos em ${nm}.`);
    } else {
      const abertura = parcial ? `Até ${dataBR(d.hoje)}, a empresa` : `Em ${nm}, a empresa`;
      if (r > 0) frases.push(`${abertura} teve lucro de ${brl(r)}${e > 0 ? ` (margem de ${pctFmt((r / e) * 100)})` : ''}.`);
      else if (r < 0) frases.push(`${abertura} teve prejuízo de ${brl(-r)}: as saídas foram maiores que as entradas.`);
      else frases.push(`${abertura} fechou no zero a zero: entradas iguais às saídas.`);
      if (!parcial) {
        const v = variacao(e, t.ant_entradas);
        const { m } = partes(somaMeses(String(d.mes).slice(0, 10), -1));
        if (v !== null && Math.abs(v) >= 1) frases.push(`As entradas ${v > 0 ? 'subiram' : 'caíram'} ${pctFmt(Math.abs(v))} em relação a ${MESES[m - 1]}.`);
      }
      const top = (d.cat_saidas || [])[0];
      if (top && s > 0) frases.push(`O maior gasto foi com ${top.cat} (${brl(top.valor)}, ${pctFmt((num(top.valor) / s) * 100, false, 0)} das saídas).`);
    }
    const c = d.contas || {};
    if (num(c.atrasadas_pagar) > 0) frases.push(`Há ${brl(c.atrasadas_pagar)} em contas a pagar atrasadas.`);
    if (num(c.atrasadas_receber) > 0) frases.push(`Há ${brl(c.atrasadas_receber)} a receber em atraso.`);
    return frases.join(' ');
  }

  function agrupar(lista, max) {
    const l = (lista || []).map((x) => ({ cat: x.cat, valor: num(x.valor) })).filter((x) => x.valor > 0);
    if (l.length <= max) return l;
    const topo = l.slice(0, max - 1);
    const resto = l.slice(max - 1).reduce((a, x) => a + x.valor, 0);
    topo.push({ cat: 'Outros', valor: resto });
    return topo;
  }

  function passoBonito(bruto) {
    if (!(bruto > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(bruto)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= bruto) return m * p;
    return 10 * p;
  }

  // ---------- Montagem do PDF ----------
  function construirPDF(JsPDF, d, logo, opc) {
    opc = opc || {};
    const doc = new JsPDF({ unit: 'mm', format: 'a4', compress: true });
    const W = 210, H = 297, M = 14, CW = W - 2 * M, LIMITE = H - 18;
    const C = {
      navy: [15, 39, 71], navy2: [29, 74, 128], ouro: [201, 160, 67], ouroClaro: [227, 189, 98], ouroEsc: [165, 116, 15],
      verde: [21, 128, 61], vermelho: [198, 40, 40], texto: [22, 32, 47], cinza: [90, 100, 118], claro: [245, 248, 252],
      borda: [226, 230, 238], grade: [232, 236, 242], trilho: [228, 233, 240], branco: [255, 255, 255], azulClaro: [190, 203, 222]
    };
    const fill = (c) => doc.setFillColor(c[0], c[1], c[2]);
    const draw = (c) => doc.setDrawColor(c[0], c[1], c[2]);
    const ink = (c) => doc.setTextColor(c[0], c[1], c[2]);
    const fonte = (estilo, tam) => { doc.setFont('helvetica', estilo); doc.setFontSize(tam); };
    const cortar = (s, max) => {
      let t = limpar(s);
      if (doc.getTextWidth(t) <= max) return t;
      while (t.length > 1 && doc.getTextWidth(t + '...') > max) t = t.slice(0, -1);
      return t.trim() + '...';
    };

    const mes = String(d.mes).slice(0, 10);
    const parcial = mes === mesAtualISO();
    const titulo = cap(nomeMes(mes));
    const empresa = limpar(d.empresa || 'Empresa');
    const t = d.totais || {};
    const entradas = num(t.entradas), saidas = num(t.saidas), resultado = entradas - saidas;
    const rel = d.relatorio || null;
    const comentario = opc.comentario !== undefined ? opc.comentario : (rel && rel.comentario) || '';
    let y = 0;

    function miniCabecalho() {
      fill(C.navy); doc.rect(0, 0, W, 12, 'F');
      fonte('bold', 8.5); ink(C.branco); doc.text('ELEVARE', M, 7.8);
      fonte('normal', 8); ink(C.ouroClaro);
      doc.text(cortar(empresa + ' · ' + titulo, 120), W - M, 7.8, { align: 'right' });
    }
    function novaPagina() { doc.addPage(); miniCabecalho(); y = 22; }
    function garantir(h) { if (y + h > LIMITE) novaPagina(); }
    function tituloSecao(txt, h) {
      garantir(10 + (h || 0));
      fonte('bold', 11.5); ink(C.navy); doc.text(txt, M, y);
      fill(C.ouro); doc.rect(M, y + 1.8, 12, 0.8, 'F');
      y += 7.5;
    }

    // Cabeçalho
    fill(C.navy); doc.rect(0, 0, W, 40, 'F');
    fill(C.ouro); doc.rect(0, 40, W, 1.1, 'F');
    let xT = M;
    if (logo) {
      try { doc.addImage(logo, 'PNG', M, 9, 22, 22); xT = M + 27; } catch (e) { xT = M; }
    }
    fonte('bold', 20); ink(C.branco); doc.text('ELEVARE', xT, 19.5);
    fonte('normal', 7.5); ink(C.ouroClaro);
    doc.text(d.gestao ? 'GESTÃO FINANCEIRA' : 'CONSULTORIA', xT, 25.5, { charSpace: 1.1 });
    fonte('normal', 7.5); ink(C.azulClaro); doc.text('RELATÓRIO FINANCEIRO MENSAL', W - M, 13, { align: 'right' });
    fonte('bold', 16); ink(C.branco); doc.text(titulo, W - M, 21.5, { align: 'right' });
    fonte('normal', 9.5); ink(C.ouroClaro); doc.text(cortar(empresa, 95), W - M, 28.5, { align: 'right' });
    fonte('normal', 7.5); ink(C.azulClaro);
    if (parcial) doc.text('Parcial, até ' + dataBR(d.hoje), W - M, 34, { align: 'right' });
    else if (d.gestao && d.responsavel) doc.text(cortar('Responsável: ' + d.responsavel, 95), W - M, 34, { align: 'right' });
    y = 52;

    // Indicadores
    const kw = (CW - 8) / 3, kh = 27;
    const antMes = somaMeses(mes, -1);
    const kpis = [
      { r: 'ENTRADAS', v: entradas, c: C.verde, comp: variacao(entradas, t.ant_entradas), bom: (p) => p >= 0 },
      { r: 'SAÍDAS', v: saidas, c: C.vermelho, comp: variacao(saidas, t.ant_saidas), bom: (p) => p <= 0 },
      { r: 'RESULTADO', v: resultado, c: resultado >= 0 ? C.navy : C.vermelho, margem: true }
    ];
    kpis.forEach((k, i) => {
      const x = M + i * (kw + 4);
      fill(C.claro); draw(C.borda); doc.setLineWidth(0.3); doc.roundedRect(x, y, kw, kh, 2.5, 2.5, 'FD');
      fill(k.c); doc.rect(x, y + 3.5, 1.4, kh - 7, 'F');
      fonte('bold', 7.5); ink(C.cinza); doc.text(k.r, x + 5, y + 7.5);
      fonte('bold', 14); ink(k.c); doc.text(cortar(brl(k.v), kw - 8), x + 5, y + 16);
      fonte('normal', 7.5);
      if (k.margem) {
        ink(C.cinza);
        doc.text(entradas > 0 ? 'Margem: ' + pctFmt((resultado / entradas) * 100) : 'Sem entradas no mês', x + 5, y + 22.5);
      } else if (parcial) {
        ink(C.cinza); doc.text('Mês em andamento', x + 5, y + 22.5);
      } else if (k.comp === null) {
        ink(C.cinza); doc.text('Sem base em ' + mesCurto(antMes), x + 5, y + 22.5);
      } else {
        ink(k.bom(k.comp) ? C.verde : C.vermelho);
        doc.text(pctFmt(k.comp, true) + ' vs. ' + mesCurto(antMes), x + 5, y + 22.5);
      }
    });
    y += kh + 6;

    // Resumo automático
    const resumo = limpar(resumoAutomatico(d, parcial));
    if (resumo) {
      fonte('normal', 9);
      doc.setLineHeightFactor(1.45);
      const linhas = doc.splitTextToSize(resumo, CW - 12);
      const lh = 9 * 0.352778 * 1.45;
      const h = linhas.length * lh + 6.5;
      fill([234, 241, 250]); doc.roundedRect(M, y, CW, h, 2.5, 2.5, 'F');
      fill(C.navy2); doc.rect(M, y + 2.5, 1.4, h - 5, 'F');
      ink(C.texto); doc.text(linhas, M + 6, y + 5.6);
      y += h + 9;
    }

    // Últimos 6 meses
    const serie = d.serie || [];
    const ch = 54;
    tituloSecao('Entradas e saídas nos últimos 6 meses', ch);
    fill(C.branco); draw(C.borda); doc.setLineWidth(0.3); doc.roundedRect(M, y, CW, ch, 2.5, 2.5, 'FD');
    const maxV = Math.max(1, ...serie.map((s) => Math.max(num(s.entradas), num(s.saidas))));
    const passo = passoBonito(maxV / 4), topo = passo * 4;
    const px = M + 24, pw = CW - 30, py = y + 10, ph = ch - 20;
    fonte('normal', 6.5);
    for (let i = 0; i <= 4; i++) {
      const yy = py + ph - (ph * i) / 4;
      draw(C.grade); doc.setLineWidth(0.2); doc.line(px, yy, px + pw, yy);
      ink(C.cinza); doc.text(compacto(passo * i), px - 2.5, yy + 1, { align: 'right' });
    }
    const gw = pw / Math.max(1, serie.length);
    serie.forEach((s, i) => {
      const e = num(s.entradas), sa = num(s.saidas);
      const bw = Math.min(7, gw * 0.3);
      const cx = px + gw * i + gw / 2;
      const he = (ph * e) / topo, hs = (ph * sa) / topo;
      fill(C.verde); if (he > 0.05) doc.rect(cx - bw - 0.5, py + ph - he, bw, he, 'F');
      fill(C.vermelho); if (hs > 0.05) doc.rect(cx + 0.5, py + ph - hs, bw, hs, 'F');
      const atual = String(s.mes).slice(0, 10) === mes;
      fonte(atual ? 'bold' : 'normal', 7); ink(atual ? C.navy : C.cinza);
      doc.text(mesCurto(s.mes), cx, py + ph + 5, { align: 'center' });
    });
    fonte('normal', 7);
    fill(C.verde); doc.rect(M + CW - 44, y + 3.6, 2.6, 2.6, 'F'); ink(C.texto); doc.text('Entradas', M + CW - 40.5, y + 5.7);
    fill(C.vermelho); doc.rect(M + CW - 23, y + 3.6, 2.6, 2.6, 'F'); doc.text('Saídas', M + CW - 19.5, y + 5.7);
    y += ch + 10;

    // Categorias
    const colW = (CW - 6) / 2;
    const listaS = agrupar(d.cat_saidas, 6), listaE = agrupar(d.cat_entradas, 6);
    const nLin = Math.max(listaS.length, listaE.length, 1);
    const bh = 13 + nLin * 7;
    tituloSecao('Para onde foi e de onde veio o dinheiro', bh);
    function coluna(x, tituloCol, lista, total, cor) {
      fill(C.claro); draw(C.borda); doc.setLineWidth(0.3); doc.roundedRect(x, y, colW, bh, 2.5, 2.5, 'FD');
      fonte('bold', 8.5); ink(C.navy); doc.text(tituloCol, x + 4, y + 6.5);
      if (!lista.length) { fonte('normal', 8); ink(C.cinza); doc.text('Nenhum lançamento no mês.', x + 4, y + 14); return; }
      lista.forEach((it, i) => {
        const yy = y + 14 + i * 7;
        const p = total > 0 ? it.valor / total : 0;
        fonte('normal', 8); ink(C.texto); doc.text(cortar(it.cat, 27), x + 4, yy);
        const bx = x + 33, bwid = 18;
        fill(C.trilho); doc.roundedRect(bx, yy - 2.5, bwid, 2.8, 1, 1, 'F');
        if (p > 0) { fill(cor); doc.roundedRect(bx, yy - 2.5, Math.max(1.5, bwid * Math.min(1, p)), 2.8, 1, 1, 'F'); }
        fonte('bold', 7.5); ink(C.cinza); doc.text(Math.round(p * 100) + '%', bx + bwid + 2, yy);
        fonte('bold', 8); ink(C.texto); doc.text(brl(it.valor), x + colW - 4, yy, { align: 'right' });
      });
    }
    coluna(M, 'Saídas por categoria', listaS, saidas, C.vermelho);
    coluna(M + colW + 6, 'Entradas por categoria', listaE, entradas, C.verde);
    y += bh + 10;

    // Contas
    const cs = d.contas || {};
    const mw = (CW - 9) / 4, mh = 20;
    tituloSecao('Contas a pagar e a receber', mh);
    const qtd = (n, um, varios) => `${num(n)} ${num(n) === 1 ? um : varios}`;
    [
      ['Pagas no mês', qtd(cs.pagas_qtd, 'conta', 'contas'), brl(cs.pagas_valor), C.navy, false],
      ['Recebidas no mês', qtd(cs.recebidas_qtd, 'conta', 'contas'), brl(cs.recebidas_valor), C.verde, false],
      ['Atrasadas em ' + dataBR(d.hoje).slice(0, 5), 'A pagar ' + brl(cs.atrasadas_pagar), 'A receber ' + brl(cs.atrasadas_receber), C.vermelho, true],
      ['Próximos 30 dias', 'A pagar ' + brl(cs.proximas_pagar), 'A receber ' + brl(cs.proximas_receber), C.ouroEsc, true]
    ].forEach((b, i) => {
      const x = M + i * (mw + 3);
      fill(C.claro); draw(C.borda); doc.setLineWidth(0.3); doc.roundedRect(x, y, mw, mh, 2.5, 2.5, 'FD');
      fill(b[3]); doc.rect(x, y + 3, 1.2, mh - 6, 'F');
      fonte('bold', 7); ink(C.cinza); doc.text(cortar(b[0], mw - 7), x + 4, y + 6);
      if (b[4]) {
        fonte('bold', 7.5); ink(C.texto);
        doc.text(cortar(b[1], mw - 7), x + 4, y + 11.5);
        doc.text(cortar(b[2], mw - 7), x + 4, y + 16.5);
      } else {
        fonte('bold', 10.5); ink(b[3]); doc.text(cortar(b[2], mw - 7), x + 4, y + 12.5);
        fonte('normal', 7.5); ink(C.cinza); doc.text(b[1], x + 4, y + 17);
      }
    });
    y += mh + 8;

    function tabela(tituloTab, linhas, atrasada) {
      if (!linhas || !linhas.length) return;
      garantir(22);
      fonte('bold', 8.5); ink(C.navy); doc.text(tituloTab, M, y); y += 2.5;
      const cabecalhoTab = () => {
        fill(C.navy); doc.rect(M, y, CW, 6.5, 'F');
        fonte('bold', 7.5); ink(C.branco);
        doc.text('Vencimento', M + 3, y + 4.4);
        doc.text('Descrição', M + 27, y + 4.4);
        doc.text('Tipo', M + 128, y + 4.4);
        doc.text('Valor', M + CW - 3, y + 4.4, { align: 'right' });
        y += 6.5;
      };
      cabecalhoTab();
      linhas.forEach((c, i) => {
        if (y + 6.2 > LIMITE) { novaPagina(); cabecalhoTab(); }
        if (i % 2 === 0) { fill(C.claro); doc.rect(M, y, CW, 6.2, 'F'); }
        fonte('normal', 8); ink(atrasada ? C.vermelho : C.texto); doc.text(dataBR(c.vencimento), M + 3, y + 4.2);
        ink(C.texto); doc.text(cortar(c.descricao + (c.contato ? ' · ' + c.contato : ''), 97), M + 27, y + 4.2);
        ink(c.tipo === 'pagar' ? C.vermelho : C.verde); doc.text(c.tipo === 'pagar' ? 'A pagar' : 'A receber', M + 128, y + 4.2);
        fonte('bold', 8); ink(C.texto); doc.text(brl(c.valor), M + CW - 3, y + 4.2, { align: 'right' });
        y += 6.2;
      });
      y += 7;
    }
    tabela('Contas atrasadas em ' + dataBR(d.hoje), d.atrasadas, true);
    tabela('Próximos vencimentos (30 dias)', d.proximas, false);
    if (!(d.atrasadas || []).length && !(d.proximas || []).length) {
      garantir(8); fonte('normal', 8.5); ink(C.cinza);
      doc.text('Nenhuma conta atrasada ou vencendo nos próximos 30 dias.', M, y); y += 9;
    }

    // Análise da equipe
    const textoAnalise = limpar(comentario).trim();
    if (textoAnalise) {
      tituloSecao(d.gestao ? 'Análise da equipe Elevare' : 'Observações', 20);
      fonte('normal', 9.5);
      doc.setLineHeightFactor(1.45);
      const lh = 9.5 * 0.352778 * 1.45;
      const linhas = doc.splitTextToSize(textoAnalise, CW - 13);
      let i = 0;
      while (i < linhas.length) {
        const cabe = Math.max(1, Math.floor((LIMITE - y - 8) / lh));
        const parte = linhas.slice(i, i + cabe);
        const h = parte.length * lh + 8;
        fill([255, 249, 235]); draw([240, 222, 176]); doc.setLineWidth(0.3); doc.roundedRect(M, y, CW, h, 2.5, 2.5, 'FD');
        fill(C.ouro); doc.rect(M, y + 2.5, 1.4, h - 5, 'F');
        fonte('normal', 9.5); ink(C.texto); doc.text(parte, M + 7, y + 6.3);
        y += h + 5;
        i += parte.length;
        if (i < linhas.length) novaPagina();
      }
      const autor = rel && rel.autor ? rel.autor : null;
      if (autor && opc.comentario === undefined) {
        garantir(6);
        fonte('italic', 8); ink(C.cinza);
        doc.text(limpar('Por ' + autor + (rel.publicado_em ? ', em ' + dataBR(rel.publicado_em) : '')), M, y);
        y += 6;
      }
    }

    // Rodapé
    const geradoEm = new Date();
    const rodape = limpar(`Elevare${d.gestao ? ' Gestão' : ''} · gerado em ${geradoEm.toLocaleDateString('pt-BR')} às ${pad(geradoEm.getHours())}:${pad(geradoEm.getMinutes())}`);
    const total = doc.getNumberOfPages();
    for (let p = 1; p <= total; p++) {
      doc.setPage(p);
      draw(C.borda); doc.setLineWidth(0.3); doc.line(M, H - 12, W - M, H - 12);
      fonte('normal', 7); ink(C.cinza);
      doc.text(rodape, M, H - 7.5);
      doc.text(`Página ${p} de ${total}`, W - M, H - 7.5, { align: 'right' });
    }

    return doc.output('blob');
  }

  function nomeArquivo(d) {
    return `Relatorio-${slug(d.empresa)}-${String(d.mes).slice(0, 7)}.pdf`;
  }

  // Gera o PDF (sem tela). opcoes.comentario: texto da análise para usar no lugar do salvo.
  async function gerar(empresaId, mes, opcoes) {
    const [JsPDF, dados, logo] = await Promise.all([carregarJsPDF(), buscarDados(empresaId, mes), carregarLogo()]);
    const blob = construirPDF(JsPDF, dados, logo, opcoes || {});
    return { blob, dados, nome: nomeArquivo(dados) };
  }

  function mostrarPronto(r) {
    const { blob, dados, nome } = r;
    const tituloEnvio = limpar(`Relatório financeiro de ${nomeMes(dados.mes)} - ${dados.empresa}`);
    let arquivo = null;
    try { arquivo = new File([blob], nome, { type: 'application/pdf' }); } catch (e) { arquivo = null; }
    let podeCompartilhar = false;
    try { podeCompartilhar = !!(arquivo && navigator.canShare && navigator.canShare({ files: [arquivo] })); } catch (e) { podeCompartilhar = false; }
    let url = null;
    const pegarUrl = () => { if (!url && URL.createObjectURL) url = URL.createObjectURL(blob); return url; };
    const baixar = () => {
      const u = pegarUrl();
      if (!u) return;
      const a = document.createElement('a');
      a.href = u; a.download = nome; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
    };

    const ov = janela(`
      <div class="ic">📄</div>
      <h3>Relatório pronto</h3>
      <div class="sub">${esc(dados.empresa)} · ${esc(cap(nomeMes(dados.mes)))}</div>
      ${podeCompartilhar ? '<button class="rl-b prim" data-r="compartilhar">Enviar pelo WhatsApp ou outro app</button>' : ''}
      <button class="rl-b ${podeCompartilhar ? 'sec' : 'prim'}" data-r="baixar">Baixar PDF</button>
      <button class="rl-b sec" data-r="abrir">Abrir PDF</button>
      ${podeCompartilhar ? '' : '<p class="rl-dica">Para enviar pelo WhatsApp Web, baixe o PDF e anexe na conversa.</p>'}
      <button class="rl-b link" data-r="fechar">Fechar</button>
    `);
    ov.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      const acao = b.dataset.r;
      if (acao === 'fechar') { ov.remove(); }
      else if (acao === 'compartilhar') {
        try { await navigator.share({ files: [arquivo], title: tituloEnvio, text: tituloEnvio }); }
        catch (err) { if (!err || err.name !== 'AbortError') toast('Não foi possível compartilhar. Use "Baixar PDF".', true); }
      } else if (acao === 'baixar') {
        baixar();
      } else if (acao === 'abrir') {
        const u = pegarUrl();
        let aberto = null;
        try { aberto = u ? window.open(u, '_blank') : null; } catch (err) { aberto = null; }
        if (!aberto) baixar();
      }
    });
    setTimeout(() => { if (url && !document.body.contains(ov)) URL.revokeObjectURL(url); }, 10 * 60 * 1000);
    return ov;
  }

  // Gera e mostra as opções de envio. Retorna os dados do relatório.
  async function abrir(empresaId, mes, opcoes) {
    if (!empresaId || !mes) return null;
    carregando(true, 'Gerando relatório...');
    try {
      const r = await gerar(empresaId, mes, opcoes);
      carregando(false);
      mostrarPronto(r);
      return r.dados;
    } catch (e) {
      carregando(false);
      toast('Não foi possível gerar o relatório: ' + msgErro(e), true);
      return null;
    }
  }

  // ===================================================================
  //  CLIENTE: aba Empresa e aviso no Início
  // ===================================================================
  let publicados = [];

  async function carregarPublicados() {
    try {
      const { data, error } = await supa.from('relatorios').select('id,mes,status,publicado_em,visto_em')
        .eq('empresa_id', userId()).eq('status', 'publicado').order('mes', { ascending: false }).limit(12);
      publicados = error ? [] : (data || []);
    } catch (e) { publicados = []; }
    return publicados;
  }

  function statusAtual() {
    try { return window.elevareAssinatura && window.elevareAssinatura.status ? window.elevareAssinatura.status() : null; } catch (e) { return null; }
  }

  async function verMeu(mes, relId) {
    const dados = await abrir(userId(), mes);
    if (!dados) return;
    try { localStorage.setItem(`elvRel:${userId()}:${mes}`, '1'); } catch (e) { /* sem armazenamento */ }
    const pub = publicados.find((p) => p.id === relId) || publicados.find((p) => String(p.mes).slice(0, 10) === mes);
    if (pub && !pub.visto_em) {
      pub.visto_em = new Date().toISOString();
      try { await supa.rpc('marcar_relatorio_visto', { p_id: pub.id }); } catch (e) { /* ok */ }
    }
    const card = $('rlAvisoInicio');
    if (card && card.dataset.mes === mes) card.remove();
    montarSecao();
  }

  function montarSecao() {
    const pagina = $('page-empresa');
    if (!pagina || !userId()) return;
    let sec = $('rlSecao');
    if (!sec) {
      sec = document.createElement('div');
      sec.id = 'rlSecao';
      sec.className = 'rl-secao';
      const ref = pagina.querySelector('.btn-add-empresa');
      const card = pagina.querySelector('.empresa-card');
      if (ref) ref.insertAdjacentElement('beforebegin', sec);
      else if (card) card.insertAdjacentElement('afterend', sec);
      else pagina.appendChild(sec);
      sec.addEventListener('click', (e) => {
        const l = e.target.closest('[data-mes]');
        if (l) verMeu(l.dataset.mes, l.dataset.rel || null);
      });
    }
    const atual = mesAtualISO();
    const meses = [0, -1, -2, -3, -4, -5].map((n) => somaMeses(atual, n));
    const porMes = {};
    publicados.forEach((p) => { porMes[String(p.mes).slice(0, 10)] = p; });
    sec.innerHTML = `<h3>📊 Relatórios mensais</h3>
      <p class="sub">Resumo de cada mês em PDF, para guardar ou enviar ao contador.</p>
      ${meses.map((m) => {
        const p = porMes[m];
        const tags = (p ? '<span class="rl-tag verde">Com análise da equipe</span>' : '') + (p && !p.visto_em ? '<span class="rl-tag ouro">Novo</span>' : '');
        return `<div class="rl-mes" data-mes="${m}" ${p ? `data-rel="${p.id}"` : ''}>
          <div><b>${esc(cap(nomeMes(m)))}${tags}</b><small>${m === atual ? 'Mês em andamento, até hoje' : 'Mês fechado'}</small></div>
          <span class="ver">Ver PDF ›</span></div>`;
      }).join('')}`;
  }

  function avisoInicio() {
    const home = $('page-home');
    if (!home || !userId() || $('rlAvisoInicio')) return;
    const st = statusAtual();
    const mesAnt = mesAnteriorISO();
    let mes = null, relId = null, texto = '';
    const naoVisto = publicados.find((p) => !p.visto_em);
    if (naoVisto) {
      mes = String(naoVisto.mes).slice(0, 10);
      relId = naoVisto.id;
      texto = 'A equipe Elevare revisou seus números e escreveu a análise do mês.';
    } else if (!(st && st.gestao)) {
      if (new Date().getDate() > 10) return;
      try { if (localStorage.getItem(`elvRel:${userId()}:${mesAnt}`)) return; } catch (e) { /* segue */ }
      const lista = (typeof transactions !== 'undefined' && Array.isArray(transactions)) ? transactions : [];
      if (!lista.some((tx) => mesDeData(tx.date) === mesAnt)) return;
      mes = mesAnt;
      texto = 'Resumo do mês em PDF: entradas, saídas, categorias e contas. Pronto para guardar ou enviar ao contador.';
    }
    if (!mes) return;
    const card = document.createElement('div');
    card.id = 'rlAvisoInicio';
    card.className = 'rl-card';
    card.dataset.mes = mes;
    card.innerHTML = `<h3>📊 Relatório de ${esc(nomeMes(mes))} pronto</h3><p>${esc(texto)}</p>
      <div class="rl-acoes"><button class="rl-b prim" data-a="ver">Ver relatório</button>${relId ? '' : '<button class="rl-b sec" data-a="depois">Agora não</button>'}</div>`;
    card.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      if (b.dataset.a === 'ver') verMeu(mes, relId);
      else {
        try { localStorage.setItem(`elvRel:${userId()}:${mes}`, '1'); } catch (err) { /* ok */ }
        card.remove();
      }
    });
    const ref = home.querySelector('.welcome-banner');
    if (ref) ref.insertAdjacentElement('afterend', card); else home.insertBefore(card, home.firstChild);
  }

  let iniciado = false;
  async function iniciar() {
    if (iniciado || !userId()) return;
    if (!($('app') && $('app').classList.contains('show'))) return;
    iniciado = true;
    instalarCSS();
    await carregarPublicados();
    montarSecao();
    avisoInicio();
  }

  if (typeof window.startApp === 'function') {
    const anterior = window.startApp;
    window.startApp = function () {
      const r = anterior.apply(this, arguments);
      Promise.resolve(r).then(() => setTimeout(iniciar, 200));
      return r;
    };
  }

  window.elevareRelatorio = {
    abrir, gerar, mostrarPronto,
    mesAtual: mesAtualISO, mesAnterior: mesAnteriorISO, somaMeses, nomeMes,
    _resumo: resumoAutomatico
  };
})();
