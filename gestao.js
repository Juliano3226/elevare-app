/* =====================================================================
   ELEVARE GESTÃO
   1. Contas a pagar e a receber (aba Finanças), com aviso na tela Início.
   2. Autorização do dono para o time Elevare cuidar da empresa.
   3. Painel do time: todas as empresas atendidas, vencimentos e atrasos.
   As permissões são decididas no banco (Supabase); esta tela só mostra.
   ===================================================================== */
(function () {
  'use strict';

  // ---------- Utilidades ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const brl = (v) => 'R$\u00a0' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pad = (n) => String(n).padStart(2, '0');
  const PLANOS = { gestao: 'Gestão', gestao_consultoria: 'Gestão + Consultoria' };
  const PADRAO_PLANO = { gestao: { valor: 790, limite: 50 }, gestao_consultoria: { valor: 1490, limite: 150 } };
  const CATEGORIAS = ['Aluguel', 'Fornecedores', 'Salários', 'Impostos', 'Energia', 'Água', 'Internet e telefone',
    'Cartão', 'Empréstimo', 'Marketing', 'Manutenção', 'Vendas', 'Serviços', 'Outros'];

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    let s = String(v == null ? '' : v).trim().replace(/[R$\s]/g, '');
    if (!s) return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    const n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  function hojeISO() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function parseISO(s) {
    const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function addDias(iso, n) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function addMeses(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const alvo = new Date(y, m - 1 + n, 1);
    const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
    return `${alvo.getFullYear()}-${pad(alvo.getMonth() + 1)}-${pad(Math.min(d, ultimo))}`;
  }
  function diasAte(iso) {
    return Math.round((parseISO(iso) - parseISO(hojeISO())) / 86400000);
  }
  function dataBR(iso) {
    if (!iso) return '—';
    return parseISO(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function dataCurta(iso) {
    return parseISO(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  }
  function rotuloVenc(iso) {
    const d = diasAte(iso);
    if (d < 0) return { txt: `Atrasada há ${-d} dia${d === -1 ? '' : 's'}`, cls: 'atras' };
    if (d === 0) return { txt: 'Vence hoje', cls: 'hoje' };
    if (d === 1) return { txt: 'Vence amanhã', cls: 'breve' };
    if (d <= 7) return { txt: `Vence ${dataCurta(iso)}`, cls: 'breve' };
    return { txt: `Vence ${dataCurta(iso)}`, cls: '' };
  }
  function meioDiaBR(iso) {
    return new Date(iso + 'T12:00:00-03:00').toISOString();
  }
  function mesesRecentes(n) {
    const d = new Date();
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = new Date(d.getFullYear(), d.getMonth() - i, 1);
      out.push(`${a.getFullYear()}-${pad(a.getMonth() + 1)}-01`);
    }
    return out;
  }
  function mesAnteriorISO() { return mesesRecentes(2)[1]; }
  function nomeMesISO(iso) {
    const [y, m] = iso.split('-').map(Number);
    return `${new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' })} de ${y}`;
  }
  function diaMes(ts) {
    return ts ? new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';
  }
  // "R$ 790/mês, até 50 lançamentos por mês"
  function detalhePlano(valor, limite) {
    const partes = [];
    if (valor != null && valor !== '') partes.push(brl(valor) + '/mês');
    if (limite) partes.push('até ' + limite + ' lançamentos por mês');
    return partes.join(', ');
  }
  function valorParaCampo(v) {
    return String(Math.round(Number(v || 0) * 100) / 100).replace('.', ',');
  }
  // Cobrança automática do plano (Stripe)
  const COBRANCA_VIVA = ['ativa', 'pendente', 'atrasada'];
  async function apiCobranca(corpo) {
    const { data } = await supa.auth.getSession();
    const t = data && data.session && data.session.access_token;
    if (!t) throw new Error('Faça login novamente.');
    const r = await fetch('/api/gestao-cobranca', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Não foi possível concluir.');
    return j;
  }
  function cobrancaDe(c) { return (c && c.cobranca) || {}; }
  function diaMesBR(iso) { return iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : ''; }
  // "Em dia · Visa final 4242 · próxima em 10/01"
  function textoCobranca(cob) {
    if (cob.cancela_em) return { txt: 'Cobrança termina em ' + diaMesBR(cob.cancela_em), alerta: false };
    if (cob.status === 'ativa') return { txt: ['Pagamento em dia', cob.detalhe, cob.proxima ? 'próxima em ' + diaMesBR(cob.proxima) : ''].filter(Boolean).join(' · '), alerta: false };
    if (cob.status === 'atrasada') return { txt: 'Pagamento atrasado' + (cob.detalhe ? ' · ' + cob.detalhe : ''), alerta: true };
    if (cob.status === 'pendente') return { txt: 'Pagamento em confirmação', alerta: false };
    return { txt: 'Pagamento do plano não ativado', alerta: true };
  }
  function whatsappGestao() {
    const numero = (typeof WPP_NUMBER !== 'undefined' && WPP_NUMBER) ? WPP_NUMBER : '';
    if (!numero) return null;
    return `https://wa.me/${numero}?text=${encodeURIComponent('Olá! Uso o app Elevare e quero conhecer o plano Elevare Gestão.')}`;
  }
  function userId() {
    return (typeof currentUser !== 'undefined' && currentUser) ? currentUser.id : null;
  }
  function msgErro(e) {
    const m = (e && (e.message || e.error_description)) || String(e);
    if (/does not exist|schema cache|Could not find/i.test(m)) return 'Esta função ainda não foi configurada no banco de dados.';
    return m;
  }

  function toast(msg, erro) {
    const t = document.createElement('div');
    t.className = 'gt-toast' + (erro ? ' erro' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, erro ? 5000 : 3200);
  }

  function carregando(on) {
    let el = $('gtCarregando');
    if (on) {
      if (!el) {
        el = document.createElement('div');
        el.id = 'gtCarregando';
        el.innerHTML = '<div class="gt-spin"></div>';
        document.body.appendChild(el);
      }
    } else if (el) {
      el.remove();
    }
  }

  // Mantém a tela Finanças do dono em dia quando uma conta dele é baixada ou reaberta
  function atualizarFinancas(novo, removerId) {
    try {
      if (typeof transactions === 'undefined') return;
      if (novo) transactions.unshift(novo);
      if (removerId != null) transactions = transactions.filter((t) => String(t.id) !== String(removerId));
      if (typeof updateKPIs === 'function') updateKPIs();
      if (typeof renderTransactions === 'function') renderTransactions();
      if (typeof renderChart === 'function') renderChart();
    } catch (e) { console.error('[gestao] finanças', e); }
  }

  // ---------- CSS ----------
  const CSS = `
  .gt-contas{background:#fff;border:1px solid #e2e6ee;border-left:4px solid #1d4a80;border-radius:18px;padding:16px;margin:4px 0 18px;box-shadow:0 1px 2px rgba(16,32,56,.06),0 4px 14px rgba(16,32,56,.06);font-family:'Inter','DM Sans',system-ui,sans-serif;color:#16202f;}
  .gt-cab{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;}
  .gt-tit{font-size:17px;font-weight:800;color:#0f2747;}
  .gt-btn-mini{border:none;border-radius:10px;background:#0f2747;color:#fff;font-family:inherit;font-weight:700;font-size:13px;padding:9px 12px;cursor:pointer;white-space:nowrap;}
  .gt-abas{display:grid;grid-template-columns:1fr 1fr;gap:6px;background:#eef1f5;border-radius:12px;padding:4px;margin-bottom:12px;}
  .gt-abas button{border:none;background:transparent;border-radius:9px;padding:9px;font-family:inherit;font-size:14px;font-weight:700;color:#5a6476;cursor:pointer;}
  .gt-abas button.sel{background:#fff;color:#0f2747;box-shadow:0 1px 4px rgba(16,32,56,.12);}
  .gt-abas button span{display:inline-block;min-width:20px;padding:0 6px;margin-left:4px;border-radius:10px;background:#dfe6f0;font-size:12px;}
  .gt-resumo{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;}
  .gt-resumo div{flex:1 1 92px;background:#f5f8fc;border:1px solid #e2e6ee;border-radius:12px;padding:9px 10px;}
  .gt-resumo small{display:block;font-size:11px;color:#5a6476;font-weight:600;}
  .gt-resumo b{display:block;font-size:14px;font-weight:800;margin-top:2px;white-space:nowrap;}
  .gt-resumo .vermelho{color:#c62828;} .gt-resumo .ouro{color:#a5740f;}
  .gt-conta{display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid #eef1f5;}
  .gt-conta:last-child{border-bottom:none;}
  .gt-conta-info{flex:1;min-width:0;}
  .gt-conta-info .d{font-size:14px;font-weight:700;line-height:1.3;}
  .gt-conta-info .s{font-size:12px;color:#5a6476;margin-top:2px;}
  .gt-conta-info .emp{font-size:11px;font-weight:800;color:#1d4a80;text-transform:uppercase;letter-spacing:.4px;margin-bottom:2px;}
  .gt-venc{font-weight:700;} .gt-venc.atras{color:#c62828;} .gt-venc.hoje{color:#a5740f;} .gt-venc.breve{color:#1d4a80;}
  .gt-conta-dir{text-align:right;flex-shrink:0;}
  .gt-conta-dir .v{font-size:15px;font-weight:800;}
  .gt-conta-dir .v.receber{color:#15803d;}
  .gt-acoes{display:flex;gap:6px;justify-content:flex-end;margin-top:6px;}
  .gt-acoes button{border:1px solid #cfd6e1;background:#fff;border-radius:9px;padding:6px 9px;font-family:inherit;font-size:12px;font-weight:700;color:#0f2747;cursor:pointer;}
  .gt-acoes button.ok{background:#e8f6ee;border-color:#bfe5cd;color:#15803d;}
  .gt-vazio{text-align:center;color:#5a6476;font-size:13px;padding:16px 6px;line-height:1.5;}
  .gt-link{background:none;border:none;color:#1d4a80;font-family:inherit;font-size:13px;font-weight:700;padding:10px 0 0;cursor:pointer;}
  .gt-paga{opacity:.75;} .gt-paga .d{text-decoration:line-through;}
  .gt-card{background:#fff;border:1px solid #e2e6ee;border-radius:18px;padding:16px;margin:0 0 16px;box-shadow:0 1px 2px rgba(16,32,56,.06),0 4px 14px rgba(16,32,56,.06);font-family:'Inter','DM Sans',system-ui,sans-serif;color:#16202f;}
  .gt-card.convite{border-left:4px solid #c9a043;background:linear-gradient(135deg,#fff8e8,#fff);}
  .gt-card.alerta{border-left:4px solid #c62828;cursor:pointer;}
  .gt-card.ok{border-left:4px solid #15803d;}
  .gt-card h3{margin:0 0 6px;font-size:16px;font-weight:800;color:#0f2747;}
  .gt-card p{margin:0 0 10px;font-size:14px;color:#3d4757;line-height:1.5;}
  .gt-botoes{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
  .gt-b{border:none;border-radius:12px;padding:13px;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer;}
  .gt-b.prim{background:#0f2747;color:#fff;} .gt-b.ouro{background:linear-gradient(135deg,#c9a043,#e3bd62);color:#0f2747;}
  .gt-b.sec{background:#fff;border:1px solid #cfd6e1;color:#3d4757;} .gt-b.perigo{background:#fff;border:1px solid #f5c6c6;color:#c62828;}
  .gt-b.full{width:100%;margin-top:10px;}
  .gt-modal{position:fixed;inset:0;z-index:650;background:rgba(15,25,40,.55);display:flex;align-items:flex-end;justify-content:center;opacity:0;transition:opacity .2s;font-family:'Inter','DM Sans',system-ui,sans-serif;}
  .gt-modal.show{opacity:1;}
  .gt-caixa{background:#fff;color:#16202f;width:100%;max-width:520px;border-radius:24px 24px 0 0;padding:22px 20px calc(22px + env(safe-area-inset-bottom));max-height:92vh;overflow-y:auto;}
  .gt-caixa h3{margin:0 0 4px;font-size:20px;font-weight:800;color:#0f2747;text-align:center;}
  .gt-caixa .sub{text-align:center;font-size:13px;color:#5a6476;margin-bottom:16px;}
  .gt-campo{margin-bottom:12px;}
  .gt-campo label{display:block;font-size:12px;font-weight:700;color:#3d4757;margin-bottom:5px;letter-spacing:.3px;}
  .gt-campo input,.gt-campo select,.gt-campo textarea{width:100%;box-sizing:border-box;background:#fff;border:1px solid #cfd6e1;border-radius:12px;padding:12px;font-family:inherit;font-size:15px;color:#16202f;outline:none;}
  .gt-campo input:focus,.gt-campo select:focus,.gt-campo textarea:focus{border-color:#0f2747;box-shadow:0 0 0 3px rgba(15,39,71,.12);}
  .gt-dois{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
  .gt-seg{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:14px;}
  .gt-seg button{border:1px solid #cfd6e1;background:#fff;border-radius:12px;padding:11px;font-family:inherit;font-size:14px;font-weight:700;color:#3d4757;cursor:pointer;}
  .gt-seg button.sel.pagar{background:#fdecec;border-color:#f5c6c6;color:#c62828;}
  .gt-seg button.sel.receber{background:#e8f6ee;border-color:#bfe5cd;color:#15803d;}
  .gt-toast{position:fixed;left:16px;right:16px;bottom:96px;z-index:700;background:#16202f;color:#fff;border-radius:14px;padding:14px 16px;font-size:14px;font-family:'Inter','DM Sans',sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35);opacity:0;transform:translateY(10px);transition:all .25s;}
  .gt-toast.show{opacity:1;transform:translateY(0);} .gt-toast.erro{background:#c62828;}
  #gtCarregando{position:fixed;inset:0;z-index:800;background:rgba(242,244,248,.6);display:flex;align-items:center;justify-content:center;}
  .gt-spin{width:40px;height:40px;border:4px solid rgba(15,39,71,.15);border-top-color:#0f2747;border-radius:50%;animation:gtgira .8s linear infinite;}
  @keyframes gtgira{to{transform:rotate(360deg)}}
  #gtBtnTime{margin-left:auto;margin-right:10px;border:1px solid rgba(240,201,106,.6);background:rgba(240,201,106,.12);color:#f0c96a;border-radius:20px;padding:7px 12px;font-family:'Inter','DM Sans',sans-serif;font-size:13px;font-weight:800;cursor:pointer;white-space:nowrap;}
  #gtPainel{position:fixed;inset:0;z-index:450;background:#dfe6f0;overflow-y:auto;display:none;font-family:'Inter','DM Sans',system-ui,sans-serif;color:#16202f;}
  #gtPainel.show{display:block;}
  .gt-topo{position:sticky;top:0;z-index:2;background:linear-gradient(135deg,#0f2747,#183a66);color:#fff;padding:14px 16px;display:flex;align-items:center;gap:12px;box-shadow:0 2px 10px rgba(15,39,71,.25);}
  .gt-topo button{border:none;background:rgba(255,255,255,.12);color:#fff;border-radius:10px;padding:8px 11px;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer;}
  .gt-topo .t{flex:1;min-width:0;}
  .gt-topo .t b{display:block;font-size:17px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .gt-topo .t small{font-size:12px;color:#e3bd62;}
  .gt-corpo{max-width:760px;margin:0 auto;padding:16px 16px 60px;}
  .gt-kpis{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:16px;}
  @media(min-width:640px){.gt-kpis{grid-template-columns:repeat(4,1fr);}}
  .gt-kpi{background:#fff;border:1px solid #e2e6ee;border-radius:16px;padding:13px;box-shadow:0 1px 2px rgba(16,32,56,.06);}
  .gt-kpi small{display:block;font-size:12px;font-weight:700;color:#5a6476;}
  .gt-kpi b{display:block;font-size:22px;font-weight:800;margin-top:4px;color:#0f2747;}
  .gt-kpi span{display:block;font-size:12px;color:#5a6476;margin-top:2px;}
  .gt-kpi.vermelho b{color:#c62828;} .gt-kpi.ouro b{color:#a5740f;}
  .gt-sec{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:6px 0 10px;}
  .gt-sec h4{margin:0;font-size:16px;font-weight:800;color:#0f2747;}
  .gt-emp{background:#fff;border:1px solid #e2e6ee;border-radius:16px;padding:14px;margin-bottom:10px;cursor:pointer;box-shadow:0 1px 2px rgba(16,32,56,.06);}
  .gt-emp:active{background:#f5f8fc;}
  .gt-emp-top{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;}
  .gt-emp .n{font-size:15px;font-weight:800;color:#0f2747;}
  .gt-emp .s{font-size:12px;color:#5a6476;margin-top:2px;line-height:1.4;}
  .gt-emp-saldo{text-align:right;flex-shrink:0;}
  .gt-emp-saldo small{display:block;font-size:11px;color:#5a6476;}
  .gt-emp-saldo b{font-size:14px;}
  .gt-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;}
  .gt-chip{font-size:12px;font-weight:700;border-radius:20px;padding:4px 9px;background:#eef1f5;color:#3d4757;}
  .gt-chip.vermelho{background:#fdecec;color:#c62828;} .gt-chip.ouro{background:#fff4dc;color:#a5740f;}
  .gt-chip.verde{background:#e8f6ee;color:#15803d;} .gt-chip.azul{background:#e7f1fb;color:#1d4a80;}
  .gt-lista-box{background:#fff;border:1px solid #e2e6ee;border-radius:16px;padding:6px 14px;margin-bottom:18px;}
  .gt-tabs-mini{display:flex;gap:6px;}
  .gt-tabs-mini button{border:1px solid #cfd6e1;background:#fff;border-radius:20px;padding:6px 11px;font-family:inherit;font-size:12px;font-weight:700;color:#3d4757;cursor:pointer;}
  .gt-tabs-mini button.sel{background:#0f2747;border-color:#0f2747;color:#fff;}
  .gt-info{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;}
  .gt-info div{background:#fff;border:1px solid #e2e6ee;border-radius:12px;padding:10px 12px;}
  .gt-info small{display:block;font-size:11px;color:#5a6476;font-weight:600;}
  .gt-info b{display:block;font-size:14px;margin-top:2px;word-break:break-word;}
  .gt-tx{display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid #eef1f5;font-size:14px;}
  .gt-tx:last-child{border-bottom:none;}
  .gt-tx small{display:block;font-size:12px;color:#5a6476;}
  .gt-tx .mais{color:#15803d;font-weight:800;white-space:nowrap;} .gt-tx .menos{color:#c62828;font-weight:800;white-space:nowrap;}
  .gt-membro{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid #eef1f5;font-size:14px;}
  .gt-membro:last-child{border-bottom:none;}
  .gt-membro small{display:block;font-size:12px;color:#5a6476;}
  .gt-prog-txt{font-size:13px;font-weight:700;color:#5a6476;white-space:nowrap;}
  .gt-barra{height:6px;background:#eef1f5;border-radius:6px;overflow:hidden;margin:10px 0 4px;}
  .gt-barra div{height:100%;background:linear-gradient(90deg,#15803d,#4ade80);border-radius:6px;}
  .gt-fech{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 0;border-bottom:1px solid #eef1f5;cursor:pointer;}
  .gt-fech:last-child{border-bottom:none;}
  .gt-fech b{display:block;font-size:14px;color:#0f2747;}
  .gt-fech small{display:block;font-size:12px;color:#5a6476;margin-top:2px;}
  .gt-sit{font-size:13px;font-weight:700;color:#5a6476;padding:12px 0;line-height:1.4;}
  .gt-sit.ok{color:#15803d;} .gt-sit.rasc{color:#a5740f;} .gt-sit.erro{color:#c62828;}
  .gt-card .gt-nota{font-size:12px;color:#5a6476;margin:10px 0 0;line-height:1.5;}
  a.gt-b{display:block;text-align:center;text-decoration:none;box-sizing:border-box;}
  .gt-dica{font-size:12px;color:#5a6476;margin:-4px 0 12px;line-height:1.4;}
  .gt-info .gt-info-sub{display:block;font-size:12px;color:#5a6476;margin-top:3px;font-weight:600;}
  .gt-info .gt-info-sub.alerta{color:#c62828;}
  .gt-info .gt-link{padding:6px 0 0;}
  .gt-card.oferta{border-left:4px solid #c9a043;background:linear-gradient(135deg,#fffaf0,#fff);}
  .gt-lista-check{list-style:none;margin:0 0 12px;padding:0;}
  .gt-lista-check li{font-size:14px;color:#3d4757;padding:3px 0 3px 22px;position:relative;}
  .gt-lista-check li::before{content:'✓';position:absolute;left:0;color:#15803d;font-weight:800;}
  .gt-preco{font-size:14px;color:#3d4757;margin:0 0 4px;}
  .gt-preco b{font-size:18px;color:#0f2747;}
  .gt-oferta-bloqueio{margin:16px 0 4px;padding:12px 14px;border-radius:12px;background:#fff8e8;border:1px solid #f0dcaa;font-size:13px;line-height:1.5;color:#3d4757;text-align:left;font-family:'Inter','DM Sans',system-ui,sans-serif;}
  .gt-oferta-bloqueio a{color:#1d4a80;font-weight:800;}
  .gt-membro button{border:1px solid #f5c6c6;background:#fff;color:#c62828;border-radius:9px;padding:6px 9px;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;}
  `;

  function instalarCSS() {
    if ($('gtCss')) return;
    const st = document.createElement('style');
    st.id = 'gtCss';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  // ---------- Janela (modal) ----------
  function abrirModal(html) {
    const ov = document.createElement('div');
    ov.className = 'gt-modal';
    ov.innerHTML = `<div class="gt-caixa">${html}</div>`;
    ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
    document.body.appendChild(ov);
    requestAnimationFrame(() => ov.classList.add('show'));
    return ov;
  }

  // ===================================================================
  //  CONTAS A PAGAR E A RECEBER (componente usado pelo dono e pelo time)
  // ===================================================================
  function confirmarBaixa(conta, aoConcluir) {
    const pagar = conta.tipo === 'pagar';
    const ov = abrirModal(`
      <h3>${pagar ? 'Confirmar pagamento' : 'Confirmar recebimento'}</h3>
      <div class="sub">${esc(conta.descricao)}${conta.contato ? ' · ' + esc(conta.contato) : ''} · <b>${brl(conta.valor)}</b></div>
      <div class="gt-campo"><label>Data em que foi ${pagar ? 'paga' : 'recebida'}</label><input type="date" id="gtDataBaixa" value="${hojeISO()}"></div>
      <button class="gt-b prim full" id="gtBtnBaixa">✓ Confirmar</button>
      <button class="gt-b sec full" id="gtBtnVoltar">Voltar</button>
    `);
    ov.querySelector('#gtBtnVoltar').onclick = () => ov.remove();
    ov.querySelector('#gtBtnBaixa').onclick = async () => {
      const data = ov.querySelector('#gtDataBaixa').value || hojeISO();
      carregando(true);
      try {
        const { data: r, error } = await supa.rpc('baixar_conta', { p_id: conta.id, p_data: data });
        if (error) throw error;
        ov.remove();
        if (conta.user_id === userId()) atualizarFinancas(r && r.transaction);
        toast(pagar ? '✅ Conta marcada como paga e lançada em Finanças.' : '✅ Recebimento registrado e lançado em Finanças.');
        if (aoConcluir) aoConcluir();
      } catch (e) {
        toast('Não foi possível dar baixa: ' + msgErro(e), true);
      } finally {
        carregando(false);
      }
    };
  }

  function formularioConta(empresaId, conta, aoConcluir) {
    const editando = !!conta;
    let tipo = conta ? conta.tipo : 'pagar';
    const ov = abrirModal(`
      <h3>${editando ? 'Editar conta' : 'Nova conta'}</h3>
      <div class="sub">${editando ? 'Altere os dados e salve.' : 'Cadastre uma conta para não esquecer o vencimento.'}</div>
      <div class="gt-seg">
        <button type="button" data-t="pagar" class="pagar">➖ A pagar</button>
        <button type="button" data-t="receber" class="receber">➕ A receber</button>
      </div>
      <div class="gt-campo"><label>Descrição *</label><input id="gfDesc" maxlength="120" placeholder="Ex.: Aluguel da loja" value="${esc(conta ? conta.descricao : '')}"></div>
      <div class="gt-dois">
        <div class="gt-campo"><label>Valor (R$) *</label><input id="gfValor" inputmode="decimal" placeholder="0,00" value="${conta ? String(Number(conta.valor)).replace('.', ',') : ''}"></div>
        <div class="gt-campo"><label>Vencimento *</label><input id="gfVenc" type="date" value="${conta ? conta.vencimento : hojeISO()}"></div>
      </div>
      <div class="gt-campo"><label id="gfContatoLbl">Fornecedor</label><input id="gfContato" maxlength="80" placeholder="Opcional" value="${esc(conta ? conta.contato || '' : '')}"></div>
      <div class="gt-dois">
        <div class="gt-campo"><label>Categoria</label><input id="gfCat" list="gfCats" maxlength="40" placeholder="Opcional" value="${esc(conta ? conta.categoria || '' : '')}"><datalist id="gfCats">${CATEGORIAS.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
        ${editando ? '' : `<div class="gt-campo"><label>Repetir</label><select id="gfRep">
          <option value="1">Não repete</option><option value="2">2 meses</option><option value="3">3 meses</option>
          <option value="6">6 meses</option><option value="12">12 meses</option></select></div>`}
      </div>
      <div class="gt-campo"><label>Observação</label><textarea id="gfObs" rows="2" maxlength="300" placeholder="Opcional (ex.: chave Pix, código de barras)">${esc(conta ? conta.observacao || '' : '')}</textarea></div>
      <button class="gt-b prim full" id="gfSalvar">${editando ? 'Salvar alterações' : 'Salvar conta'}</button>
      ${editando ? '<button class="gt-b perigo full" id="gfCancelarConta">Cancelar esta conta</button>' : ''}
      <button class="gt-b sec full" id="gfVoltar">Voltar</button>
    `);

    function marcarTipo() {
      ov.querySelectorAll('.gt-seg button').forEach((b) => b.classList.toggle('sel', b.dataset.t === tipo));
      ov.querySelector('#gfContatoLbl').textContent = tipo === 'pagar' ? 'Fornecedor (para quem paga)' : 'Cliente (quem vai pagar)';
    }
    ov.querySelectorAll('.gt-seg button').forEach((b) => { b.onclick = () => { tipo = b.dataset.t; marcarTipo(); }; });
    marcarTipo();
    ov.querySelector('#gfVoltar').onclick = () => ov.remove();

    if (editando) {
      ov.querySelector('#gfCancelarConta').onclick = async () => {
        if (!confirm(`Cancelar a conta "${conta.descricao}"? Ela sai da lista de pendentes.`)) return;
        carregando(true);
        try {
          const { error } = await supa.from('contas').update({ status: 'cancelado' }).eq('id', conta.id);
          if (error) throw error;
          ov.remove();
          toast('Conta cancelada.');
          if (aoConcluir) aoConcluir();
        } catch (e) { toast('Erro ao cancelar: ' + msgErro(e), true); } finally { carregando(false); }
      };
    }

    ov.querySelector('#gfSalvar').onclick = async () => {
      const descricao = ov.querySelector('#gfDesc').value.trim();
      const valor = Math.round(num(ov.querySelector('#gfValor').value) * 100) / 100;
      const venc = ov.querySelector('#gfVenc').value;
      if (!descricao) { toast('Informe a descrição.', true); return; }
      if (valor <= 0) { toast('Informe o valor.', true); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(venc)) { toast('Informe a data de vencimento.', true); return; }
      const base = {
        tipo,
        descricao,
        valor,
        contato: ov.querySelector('#gfContato').value.trim() || null,
        categoria: ov.querySelector('#gfCat').value.trim() || null,
        observacao: ov.querySelector('#gfObs').value.trim() || null
      };
      carregando(true);
      try {
        if (editando) {
          const { error } = await supa.from('contas').update(Object.assign({ vencimento: venc }, base)).eq('id', conta.id);
          if (error) throw error;
          toast('Conta atualizada.');
        } else {
          const rep = parseInt(ov.querySelector('#gfRep').value, 10) || 1;
          const linhas = [];
          for (let i = 0; i < rep; i++) {
            linhas.push(Object.assign({}, base, {
              user_id: empresaId,
              descricao: rep > 1 ? `${descricao} (${i + 1}/${rep})` : descricao,
              vencimento: addMeses(venc, i)
            }));
          }
          const { error } = await supa.from('contas').insert(linhas);
          if (error) throw error;
          toast(rep > 1 ? `${rep} contas criadas, uma por mês.` : 'Conta salva.');
        }
        ov.remove();
        if (aoConcluir) aoConcluir();
      } catch (e) {
        toast('Erro ao salvar: ' + msgErro(e), true);
      } finally {
        carregando(false);
      }
    };
    setTimeout(() => { const d = ov.querySelector('#gfDesc'); if (d && !editando) d.focus(); }, 250);
  }

  function ContasView(el, empresaId, opcoes) {
    opcoes = opcoes || {};
    const st = { aba: 'pagar', pendentes: [], pagas: [], verPagas: false, erro: null, pronto: false };

    async function carregar() {
      try {
        const [p, g] = await Promise.all([
          supa.from('contas').select('*').eq('user_id', empresaId).eq('status', 'pendente').order('vencimento', { ascending: true }).limit(300),
          supa.from('contas').select('*').eq('user_id', empresaId).eq('status', 'pago').order('pago_em', { ascending: false }).limit(15)
        ]);
        if (p.error) throw p.error;
        if (g.error) throw g.error;
        st.pendentes = p.data || [];
        st.pagas = g.data || [];
        st.erro = null;
      } catch (e) {
        st.erro = msgErro(e);
      }
      st.pronto = true;
      render();
      if (opcoes.aoMudar) opcoes.aoMudar(st.pendentes);
    }

    function somar(lista) { return lista.reduce((s, c) => s + Number(c.valor), 0); }

    function render() {
      if (!st.pronto) { el.innerHTML = '<div class="gt-contas"><div class="gt-vazio">Carregando contas...</div></div>'; return; }
      if (st.erro) {
        el.innerHTML = `<div class="gt-contas"><div class="gt-tit">Contas a pagar e receber</div><div class="gt-vazio">${esc(st.erro)}</div></div>`;
        return;
      }
      const hoje = hojeISO();
      const daAba = st.pendentes.filter((c) => c.tipo === st.aba);
      const nPagar = st.pendentes.filter((c) => c.tipo === 'pagar').length;
      const nReceber = st.pendentes.length - nPagar;
      const atras = daAba.filter((c) => c.vencimento < hoje);
      const deHoje = daAba.filter((c) => c.vencimento === hoje);
      const prox = daAba.filter((c) => c.vencimento > hoje && c.vencimento <= addDias(hoje, 7));
      const pagasAba = st.pagas.filter((c) => c.tipo === st.aba);
      const verboPago = st.aba === 'pagar' ? 'Paga' : 'Recebida';

      el.innerHTML = `<div class="gt-contas">
        <div class="gt-cab"><div class="gt-tit">${esc(opcoes.titulo || 'Contas a pagar e receber')}</div><button class="gt-btn-mini" data-acao="nova">+ Nova conta</button></div>
        <div class="gt-abas">
          <button data-acao="aba" data-v="pagar" class="${st.aba === 'pagar' ? 'sel' : ''}">A pagar <span>${nPagar}</span></button>
          <button data-acao="aba" data-v="receber" class="${st.aba === 'receber' ? 'sel' : ''}">A receber <span>${nReceber}</span></button>
        </div>
        <div class="gt-resumo">
          <div><small>Atrasadas</small><b class="vermelho">${brl(somar(atras))}</b></div>
          <div><small>Hoje</small><b class="ouro">${brl(somar(deHoje))}</b></div>
          <div><small>Próx. 7 dias</small><b>${brl(somar(prox))}</b></div>
        </div>
        <div>${daAba.length ? daAba.slice(0, 40).map((c) => {
          const r = rotuloVenc(c.vencimento);
          return `<div class="gt-conta">
            <div class="gt-conta-info"><div class="d">${esc(c.descricao)}</div>
              <div class="s">${c.contato ? esc(c.contato) + ' · ' : ''}<span class="gt-venc ${r.cls}">${r.txt}</span></div></div>
            <div class="gt-conta-dir"><div class="v ${c.tipo}">${brl(c.valor)}</div>
              <div class="gt-acoes"><button class="ok" data-acao="baixar" data-id="${c.id}">✓ ${verboPago}</button><button data-acao="editar" data-id="${c.id}" title="Editar">✎</button></div></div>
          </div>`;
        }).join('') : `<div class="gt-vazio">${st.aba === 'pagar' ? 'Nenhuma conta a pagar pendente. 🎉' : 'Ninguém está devendo para a empresa.'}<br>Toque em <b>+ Nova conta</b> para cadastrar.</div>`}
        ${daAba.length > 40 ? `<div class="gt-vazio">Mostrando as 40 primeiras de ${daAba.length}.</div>` : ''}</div>
        ${pagasAba.length ? `<button class="gt-link" data-acao="ver-pagas">${st.verPagas ? 'Esconder' : 'Ver'} ${st.aba === 'pagar' ? 'pagas' : 'recebidas'} recentemente (${pagasAba.length})</button>` : ''}
        ${st.verPagas ? pagasAba.map((c) => `<div class="gt-conta gt-paga">
            <div class="gt-conta-info"><div class="d">${esc(c.descricao)}</div><div class="s">${verboPago} em ${dataBR(c.pago_em)}</div></div>
            <div class="gt-conta-dir"><div class="v">${brl(c.valor)}</div><div class="gt-acoes"><button data-acao="desfazer" data-id="${c.id}">Desfazer</button></div></div>
          </div>`).join('') : ''}
      </div>`;
    }

    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-acao]');
      if (!b || !el.contains(b)) return;
      const acao = b.dataset.acao;
      const conta = st.pendentes.concat(st.pagas).find((c) => c.id === b.dataset.id);
      if (acao === 'aba') { st.aba = b.dataset.v; render(); }
      else if (acao === 'nova') formularioConta(empresaId, null, carregar);
      else if (acao === 'editar' && conta) formularioConta(empresaId, conta, carregar);
      else if (acao === 'baixar' && conta) confirmarBaixa(conta, () => { carregar(); if (opcoes.aoBaixar) opcoes.aoBaixar(); });
      else if (acao === 'ver-pagas') { st.verPagas = !st.verPagas; render(); }
      else if (acao === 'desfazer' && conta) {
        if (!confirm(`Desfazer a baixa de "${conta.descricao}"? O lançamento criado em Finanças também será apagado.`)) return;
        carregando(true);
        try {
          const { data, error } = await supa.rpc('reabrir_conta', { p_id: conta.id });
          if (error) throw error;
          if (conta.user_id === userId()) atualizarFinancas(null, data && data.transacao_removida);
          toast('Baixa desfeita. A conta voltou para pendentes.');
          carregar();
          if (opcoes.aoBaixar) opcoes.aoBaixar();
        } catch (err) { toast('Erro: ' + msgErro(err), true); } finally { carregando(false); }
      }
    });

    render();
    carregar();
    return { carregar };
  }

  // ===================================================================
  //  DONO DA EMPRESA: contas na aba Finanças + aviso na tela Início
  // ===================================================================
  let contasDono = null;

  function montarContasDono() {
    const fin = $('page-financeiro');
    if (!fin || $('gtContasDono')) return;
    const box = document.createElement('div');
    box.id = 'gtContasDono';
    const extrato = fin.querySelector('.section-title');
    if (extrato) fin.insertBefore(box, extrato); else fin.appendChild(box);
    contasDono = ContasView(box, userId(), { aoMudar: avisoInicio });
  }

  function irParaContas() {
    const nav = [...document.querySelectorAll('.bottom-nav .nav-item')].find((n) => (n.getAttribute('onclick') || '').indexOf("goTo('financeiro'") >= 0);
    if (nav && typeof goTo === 'function') goTo('financeiro', nav);
    setTimeout(() => { const el = $('gtContasDono'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120);
  }

  function avisoInicio(pendentes) {
    const home = $('page-home');
    if (!home) return;
    let card = $('gtAvisoContas');
    const hoje = hojeISO();
    const pagarHoje = pendentes.filter((c) => c.tipo === 'pagar' && c.vencimento === hoje);
    const pagarAtras = pendentes.filter((c) => c.tipo === 'pagar' && c.vencimento < hoje);
    const receberHoje = pendentes.filter((c) => c.tipo === 'receber' && c.vencimento === hoje);
    const receberAtras = pendentes.filter((c) => c.tipo === 'receber' && c.vencimento < hoje);
    if (!pagarHoje.length && !pagarAtras.length && !receberHoje.length && !receberAtras.length) { if (card) card.remove(); return; }
    if (!card) {
      card = document.createElement('div');
      card.id = 'gtAvisoContas';
      card.className = 'gt-card alerta';
      card.onclick = irParaContas;
      const ref = home.querySelector('.welcome-banner');
      if (ref) ref.insertAdjacentElement('afterend', card); else home.insertBefore(card, home.firstChild);
    }
    const soma = (l) => brl(l.reduce((s, c) => s + Number(c.valor), 0));
    const partes = [];
    const s = (l) => (l.length > 1 ? 's' : '');
    if (pagarAtras.length) partes.push(`<span class="gt-chip vermelho">${pagarAtras.length} a pagar atrasada${s(pagarAtras)} · ${soma(pagarAtras)}</span>`);
    if (pagarHoje.length) partes.push(`<span class="gt-chip ouro">${pagarHoje.length} a pagar hoje · ${soma(pagarHoje)}</span>`);
    if (receberAtras.length) partes.push(`<span class="gt-chip vermelho">${receberAtras.length} a receber atrasada${s(receberAtras)} · ${soma(receberAtras)}</span>`);
    if (receberHoje.length) partes.push(`<span class="gt-chip verde">${receberHoje.length} a receber hoje · ${soma(receberHoje)}</span>`);
    card.innerHTML = `<h3>📅 Contas que pedem atenção</h3><div class="gt-chips" style="margin-top:4px">${partes.join('')}</div><p style="margin:10px 0 0;font-size:13px;color:#1d4a80;font-weight:700">Ver contas →</p>`;
  }

  // ===================================================================
  //  AUTORIZAÇÃO DO TIME (dono da empresa)
  // ===================================================================
  let vinculo = null;

  async function carregarVinculo() {
    try {
      const { data, error } = await supa.rpc('meu_vinculo_gestao');
      if (error) throw error;
      vinculo = data || null;
    } catch (e) {
      vinculo = null;
    }
    return vinculo;
  }

  function textoConvite(v) {
    return `<h3>🤝 Convite da equipe Elevare</h3>
      <p><b>${esc(v.responsavel)}</b> quer cuidar da gestão financeira da sua empresa no plano <b>${esc(PLANOS[v.plano] || v.plano)}</b>${detalhePlano(v.valor, v.limite) ? ` (${esc(detalhePlano(v.valor, v.limite))})` : ''}.</p>
      <p style="font-size:13px">Se você autorizar, a equipe poderá <b>ver e lançar</b> suas contas, entradas e saídas para manter tudo em dia. Você pode cancelar esse acesso quando quiser, na aba Empresa.</p>
      <div class="gt-botoes"><button class="gt-b sec" data-r="nao">Recusar</button><button class="gt-b prim" data-r="sim">Autorizar</button></div>`;
  }

  async function responderConvite(aceitar) {
    if (!vinculo) return;
    if (!aceitar && !confirm('Recusar o convite da equipe Elevare?')) return;
    carregando(true);
    try {
      const { error } = await supa.rpc('responder_convite', { p_id: vinculo.id, p_aceitar: aceitar });
      if (error) throw error;
      if (aceitar) {
        const valor = vinculo.valor != null ? `<b>${brl(vinculo.valor)}/mês</b>` : 'o valor combinado';
        const ov = abrirModal(`
          <h3>✅ Autorizado! Falta só ativar o pagamento</h3>
          <div class="sub">O plano ${esc(PLANOS[vinculo.plano] || 'Gestão')} custa ${valor}. Pague no cartão de crédito ou no Pix Automático: a cobrança se repete todo mês e para quando você cancelar o acesso da equipe.</div>
          <button class="gt-b ouro full" id="gpgPagar">Pagar no cartão ou Pix</button>
          <button class="gt-b sec full" id="gpgDepois">Agora não</button>`);
        ov.querySelector('#gpgDepois').onclick = () => location.replace('/');
        ov.querySelector('#gpgPagar').onclick = (ev) => {
          if (window.elevareAssinatura && window.elevareAssinatura.pagarGestao) window.elevareAssinatura.pagarGestao(ev.currentTarget);
          else location.replace('/');
        };
      } else {
        toast('Convite recusado.');
        const c = $('gtConvite'); if (c) c.remove();
        const banner = $('asBanner'); if (banner) banner.style.display = '';
      }
    } catch (e) {
      toast('Erro: ' + msgErro(e), true);
    } finally {
      carregando(false);
    }
  }

  function ligarBotoesConvite(card) {
    card.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => responderConvite(b.dataset.r === 'sim'); });
  }

  function mostrarConviteNoInicio() {
    const home = $('page-home');
    if (!home || !vinculo || vinculo.status !== 'convidado' || $('gtConvite')) return;
    const card = document.createElement('div');
    card.id = 'gtConvite';
    card.className = 'gt-card convite';
    card.innerHTML = textoConvite(vinculo);
    home.insertBefore(card, home.firstChild);
    ligarBotoesConvite(card);
    const banner = $('asBanner');
    if (banner) banner.style.display = 'none';
  }

  // Se o teste acabou e a pessoa foi convidada, o convite aparece na própria tela de assinatura
  function mostrarConviteNoBloqueio() {
    const tela = $('assinaturaTela');
    const caixa = tela && tela.classList.contains('show') ? tela.querySelector('.as-card') : null;
    if (!caixa || !vinculo || vinculo.status !== 'convidado' || $('gtConviteBloqueio')) return;
    const card = document.createElement('div');
    card.id = 'gtConviteBloqueio';
    card.className = 'gt-card convite';
    card.style.margin = '0 0 18px';
    card.innerHTML = textoConvite(vinculo);
    caixa.insertBefore(card, caixa.firstChild);
    ligarBotoesConvite(card);
  }

  function secaoGestaoNaEmpresa() {
    const ref = document.querySelector('#page-empresa .empresa-card');
    if (!ref || !vinculo || vinculo.status !== 'ativo') return;
    let card = $('gtVinculo');
    if (!card) {
      card = document.createElement('div');
      card.id = 'gtVinculo';
      card.className = 'gt-card ok';
      ref.insertAdjacentElement('afterend', card);
    }
    card.innerHTML = `<h3>🤝 Gestão Elevare</h3>
      <p>Sua empresa é acompanhada por <b>${esc(vinculo.responsavel)}</b> no plano <b>${esc(PLANOS[vinculo.plano] || vinculo.plano)}</b>${detalhePlano(vinculo.valor, vinculo.limite) ? ` (${esc(detalhePlano(vinculo.valor, vinculo.limite))})` : ''}, desde ${vinculo.autorizado_em ? dataBR(String(vinculo.autorizado_em).slice(0, 10)) : '—'}.</p>
      <p style="font-size:13px">A equipe pode ver e lançar suas contas, entradas e saídas.</p>
      <button class="gt-b perigo full" id="gtRevogar">Cancelar o acesso da equipe</button>`;
    card.querySelector('#gtRevogar').onclick = async () => {
      const temCobranca = COBRANCA_VIVA.includes(cobrancaDe(vinculo).status);
      if (!confirm('Cancelar o acesso da equipe Elevare? Eles deixam de ver e lançar os dados da sua empresa na hora.'
        + (temCobranca ? ' A cobrança do plano para no fim do mês já pago.' : ''))) return;
      carregando(true);
      try {
        const { error } = await supa.rpc('revogar_gestao');
        if (error) throw error;
        let msg = 'Acesso da equipe cancelado.';
        if (temCobranca) {
          try {
            const r = await apiCobranca({ acao: 'cancelar' });
            const res = (r.resultado || [])[0];
            if (res && res.cobranca === 'para_no_fim_do_periodo') msg += ' A cobrança para no fim do mês já pago.';
            else if (res && res.cobranca === 'cancelada') msg += ' A cobrança foi cancelada.';
          } catch (e2) { msg += ' Não consegui parar a cobrança agora: avise a equipe Elevare.'; }
        }
        toast(msg);
        setTimeout(() => location.replace('/'), 2200);
      } catch (e) { toast('Erro: ' + msgErro(e), true); } finally { carregando(false); }
    };
  }

  function ofertaGestao() {
    const pagina = $('page-empresa');
    if (!pagina || vinculo || $('gtOferta')) return;
    const link = whatsappGestao();
    const card = document.createElement('div');
    card.id = 'gtOferta';
    card.className = 'gt-card oferta';
    card.innerHTML = `<h3>🤝 Elevare Gestão</h3>
      <p>Uma equipe cuidando do financeiro da sua empresa, para você focar em vender.</p>
      <ul class="gt-lista-check"><li>Contas a pagar e a receber em dia</li><li>Lançamentos feitos pela equipe</li><li>Relatório do mês com a nossa análise</li></ul>
      <div class="gt-preco">A partir de <b>${brl(PADRAO_PLANO.gestao.valor)}/mês</b></div>
      ${link ? `<a class="gt-b ouro full" href="${link}" target="_blank" rel="noopener">Quero conhecer o Gestão</a>` : ''}`;
    const ref = pagina.querySelector('.btn-add-empresa');
    if (ref) ref.insertAdjacentElement('beforebegin', card); else pagina.appendChild(card);
  }

  function ofertaNoBloqueio() {
    const tela = $('assinaturaTela');
    const caixa = tela && tela.classList.contains('show') ? tela.querySelector('.as-card') : null;
    const link = whatsappGestao();
    if (!caixa || !caixa.querySelector('.as-lista') || !link || vinculo || $('gtOfertaBloqueio')) return;
    const div = document.createElement('div');
    div.id = 'gtOfertaBloqueio';
    div.className = 'gt-oferta-bloqueio';
    div.innerHTML = `<b>Prefere que uma equipe cuide de tudo?</b> Conheça o Elevare Gestão, a partir de ${brl(PADRAO_PLANO.gestao.valor)}/mês. <a href="${link}" target="_blank" rel="noopener">Falar com a equipe</a>`;
    caixa.appendChild(div);
  }

  // ===================================================================
  //  PAINEL DO TIME
  // ===================================================================
  const P = { dados: null, agenda: [], abaAgenda: 'hoje', clienteSel: null, aberto: false, fechamento: {} };

  function botaoTime() {
    const header = document.querySelector('#app .header');
    if (!header || $('gtBtnTime')) return;
    const b = document.createElement('button');
    b.id = 'gtBtnTime';
    b.innerHTML = '👥 Time';
    b.onclick = abrirPainel;
    const avatar = header.querySelector('.header-user');
    header.insertBefore(b, avatar || null);
  }

  function painelEl() {
    let el = $('gtPainel');
    if (!el) {
      el = document.createElement('div');
      el.id = 'gtPainel';
      document.body.appendChild(el);
      el.addEventListener('click', cliquePainel);
    }
    return el;
  }

  async function abrirPainel() {
    P.aberto = true;
    P.clienteSel = null;
    const el = painelEl();
    el.classList.add('show');
    document.body.style.overflow = 'hidden';
    el.innerHTML = topo('Painel do time', 'Carregando...', false) + '<div class="gt-corpo"><div class="gt-vazio">Carregando empresas...</div></div>';
    await carregarPainel();
  }

  function fecharPainel() {
    P.aberto = false;
    const el = $('gtPainel');
    if (el) el.classList.remove('show');
    document.body.style.overflow = '';
  }

  function topo(titulo, sub, voltar) {
    return `<div class="gt-topo">
      <button data-acao="${voltar ? 'voltar-lista' : 'fechar'}">${voltar ? '← Empresas' : '✕'}</button>
      <div class="t"><b>${esc(titulo)}</b><small>${esc(sub || '')}</small></div>
      ${voltar ? '' : '<button data-acao="atualizar" title="Atualizar">↻</button>'}
    </div>`;
  }

  async function carregarPainel() {
    try {
      const { data, error } = await supa.rpc('painel_time');
      if (error) throw error;
      P.dados = data;
      const ativos = (data.clientes || []).filter((c) => c.status === 'ativo' && c.cliente_id).map((c) => c.cliente_id);
      P.agenda = [];
      if (ativos.length) {
        const r = await supa.from('contas').select('*').in('user_id', ativos).eq('status', 'pendente')
          .lte('vencimento', addDias(hojeISO(), 7)).order('vencimento', { ascending: true }).limit(500);
        if (r.error) throw r.error;
        P.agenda = r.data || [];
      }
      P.fechamento = {};
      if (ativos.length) {
        try {
          const rr = await supa.from('relatorios').select('empresa_id,status,publicado_em,visto_em')
            .eq('mes', mesAnteriorISO()).in('empresa_id', ativos);
          if (!rr.error) (rr.data || []).forEach((x) => { P.fechamento[x.empresa_id] = x; });
        } catch (e) { /* relatório ainda não configurado */ }
      }
      if (P.clienteSel) {
        const atual = (data.clientes || []).find((c) => c.id === P.clienteSel.id);
        if (atual) { P.clienteSel = atual; return; }
      }
      renderLista();
    } catch (e) {
      painelEl().innerHTML = topo('Painel do time', '', false) + `<div class="gt-corpo"><div class="gt-card"><p>Não foi possível carregar o painel: ${esc(msgErro(e))}</p></div></div>`;
    }
  }

  function nomeEmpresa(clienteId) {
    const c = ((P.dados && P.dados.clientes) || []).find((x) => x.cliente_id === clienteId);
    return c ? c.empresa : '';
  }

  function prioridade(c) {
    if (c.status !== 'ativo') return -1;
    return c.pagar_atrasadas_qtd * 4 + c.receber_atrasadas_qtd * 2 + c.pagar_hoje_qtd * 3 + c.receber_hoje_qtd
      + (c.dias_sem_lancamento == null || c.dias_sem_lancamento >= 7 ? 1 : 0);
  }

  function itemAgenda(c) {
    const r = rotuloVenc(c.vencimento);
    return `<div class="gt-conta">
      <div class="gt-conta-info"><div class="emp">${esc(nomeEmpresa(c.user_id))}</div><div class="d">${esc(c.descricao)}</div>
        <div class="s">${c.tipo === 'pagar' ? 'A pagar' : 'A receber'}${c.contato ? ' · ' + esc(c.contato) : ''} · <span class="gt-venc ${r.cls}">${r.txt}</span></div></div>
      <div class="gt-conta-dir"><div class="v ${c.tipo}">${brl(c.valor)}</div>
        <div class="gt-acoes"><button class="ok" data-acao="baixar-agenda" data-id="${c.id}">✓ ${c.tipo === 'pagar' ? 'Paga' : 'Recebida'}</button></div></div>
    </div>`;
  }

  function blocoFechamento(ativos) {
    if (!ativos.length) return '';
    const lista = ativos.slice().sort((a, b) => String(a.empresa).localeCompare(String(b.empresa), 'pt-BR'));
    const pub = lista.filter((c) => (P.fechamento[c.cliente_id] || {}).status === 'publicado').length;
    const pct = Math.round((pub / lista.length) * 100);
    return `<div class="gt-sec"><h4>Fechamento de ${esc(nomeMesISO(mesAnteriorISO()))}</h4><span class="gt-prog-txt">${pub} de ${lista.length} publicado${lista.length > 1 ? 's' : ''}</span></div>
      <div class="gt-lista-box">
        <div class="gt-barra"><div style="width:${pct}%"></div></div>
        ${lista.map((c) => {
          const r = P.fechamento[c.cliente_id];
          let chip = '<span class="gt-chip">Pendente</span>';
          if (r && r.status === 'publicado') chip = `<span class="gt-chip verde">✓ Publicado ${diaMes(r.publicado_em)}${r.visto_em ? ' · visto' : ''}</span>`;
          else if (r) chip = '<span class="gt-chip ouro">Rascunho</span>';
          return `<div class="gt-fech" data-acao="abrir-relatorio" data-id="${c.id}"><div><b>${esc(c.empresa)}</b><small>Resp.: ${esc(c.responsavel || '—')}</small></div>${chip}</div>`;
        }).join('')}
      </div>`;
  }

  function renderLista() {
    const d = P.dados || { clientes: [], equipe: [] };
    const hoje = hojeISO();
    const clientes = (d.clientes || []).slice();
    const ativos = clientes.filter((c) => c.status === 'ativo');
    const convites = clientes.filter((c) => c.status === 'convidado');
    const pagarHoje = P.agenda.filter((c) => c.tipo === 'pagar' && c.vencimento === hoje);
    const atrasadas = P.agenda.filter((c) => c.vencimento < hoje);
    const semMov = ativos.filter((c) => c.dias_sem_lancamento == null || c.dias_sem_lancamento >= 7);
    const soma = (l) => l.reduce((s, c) => s + Number(c.valor), 0);
    const listaAgenda = P.abaAgenda === 'hoje' ? P.agenda.filter((c) => c.vencimento <= hoje) : P.agenda.filter((c) => c.vencimento > hoje);
    const dataHoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

    clientes.sort((a, b) => prioridade(b) - prioridade(a) || String(a.empresa).localeCompare(String(b.empresa), 'pt-BR'));

    const cards = clientes.map((c) => {
      if (c.status === 'convidado') {
        return `<div class="gt-emp" style="cursor:default">
          <div class="gt-emp-top"><div><div class="n">${esc(c.empresa)}</div><div class="s">${esc(c.email)} · ${esc(PLANOS[c.plano] || c.plano)}${c.valor_mensal != null ? ' · ' + brl(c.valor_mensal) + '/mês' : ''} · Resp.: ${esc(c.responsavel || '—')}</div></div></div>
          <div class="gt-chips"><span class="gt-chip ouro">⏳ ${c.tem_conta ? 'Aguardando o cliente autorizar no app' : 'Aguardando o cliente criar a conta com este e-mail'}</span></div>
          <div class="gt-acoes" style="justify-content:flex-start;margin-top:10px"><button data-acao="cancelar-convite" data-id="${c.id}">Cancelar convite</button></div>
        </div>`;
      }
      const chips = [];
      if (c.pagar_atrasadas_qtd) chips.push(`<span class="gt-chip vermelho">${c.pagar_atrasadas_qtd} a pagar atrasada${c.pagar_atrasadas_qtd > 1 ? 's' : ''} · ${brl(c.pagar_atrasadas_valor)}</span>`);
      if (c.pagar_hoje_qtd) chips.push(`<span class="gt-chip ouro">${c.pagar_hoje_qtd} a pagar hoje · ${brl(c.pagar_hoje_valor)}</span>`);
      if (c.receber_atrasadas_qtd) chips.push(`<span class="gt-chip vermelho">${brl(c.receber_atrasadas_valor)} a receber atrasado</span>`);
      if (c.receber_hoje_qtd) chips.push(`<span class="gt-chip verde">${c.receber_hoje_qtd} a receber hoje</span>`);
      if (c.proximos7_qtd) chips.push(`<span class="gt-chip azul">${c.proximos7_qtd} nos próximos 7 dias</span>`);
      if (c.dias_sem_lancamento == null) chips.push('<span class="gt-chip">Nenhum lançamento ainda</span>');
      else if (c.dias_sem_lancamento >= 7) chips.push(`<span class="gt-chip">Sem lançamentos há ${c.dias_sem_lancamento} dias</span>`);
      const lim = Number(c.limite_lancamentos) || 0, lanc = Number(c.lancamentos_mes) || 0;
      if (lim && lanc > lim) chips.unshift(`<span class="gt-chip vermelho">⚠ ${lanc} de ${lim} lançamentos: acima do plano</span>`);
      else if (lim && lanc >= lim * 0.8) chips.push(`<span class="gt-chip ouro">${lanc} de ${lim} lançamentos no mês</span>`);
      const cob = cobrancaDe(c);
      if (cob.status === 'atrasada') chips.unshift('<span class="gt-chip vermelho">⚠ Pagamento do plano atrasado</span>');
      else if (cob.cancela_em) chips.push(`<span class="gt-chip ouro">Cobrança do plano termina em ${diaMesBR(cob.cancela_em)}</span>`);
      else if (cob.status === 'pendente') chips.push('<span class="gt-chip ouro">Pagamento do plano em confirmação</span>');
      else if (!COBRANCA_VIVA.includes(cob.status)) chips.push('<span class="gt-chip ouro">Pagamento do plano não ativado</span>');
      if (!chips.length) chips.push('<span class="gt-chip verde">✓ Tudo em dia</span>');
      const saldo = Number(c.entradas_mes) - Number(c.saidas_mes);
      return `<div class="gt-emp" data-acao="abrir" data-id="${c.id}">
        <div class="gt-emp-top"><div><div class="n">${esc(c.empresa)}</div><div class="s">${c.dono ? esc(c.dono) + ' · ' : ''}${esc(PLANOS[c.plano] || c.plano)}${c.valor_mensal != null ? ' · ' + brl(c.valor_mensal) + '/mês' : ''} · Resp.: ${esc(c.responsavel || '—')}</div></div>
          <div class="gt-emp-saldo"><small>Saldo do mês</small><b style="color:${saldo >= 0 ? '#15803d' : '#c62828'}">${brl(saldo)}</b></div></div>
        <div class="gt-chips">${chips.join('')}</div>
      </div>`;
    }).join('');

    const equipe = (d.equipe || []).map((m) => `<div class="gt-membro">
        <div><b>${esc(m.nome || m.email)}</b><small>${esc(m.email || '')} · ${m.papel === 'admin' ? 'Administrador' : 'Analista'}</small></div>
        ${d.admin && m.user_id !== d.eu ? `<button data-acao="remover-membro" data-id="${m.user_id}">Remover</button>` : ''}
      </div>`).join('');

    painelEl().innerHTML = topo('Painel do time', dataHoje.charAt(0).toUpperCase() + dataHoje.slice(1), false) + `<div class="gt-corpo">
      <div class="gt-kpis">
        <div class="gt-kpi"><small>Empresas atendidas</small><b>${ativos.length}</b><span>${[
          d.admin && Number(d.receita_mensal) > 0 ? brl(d.receita_mensal) + '/mês em contratos' : '',
          convites.length ? convites.length + ' aguardando autorização' : ''
        ].filter(Boolean).join('<br>') || '&nbsp;'}</span></div>
        <div class="gt-kpi ouro"><small>A pagar hoje</small><b>${pagarHoje.length}</b><span>${brl(soma(pagarHoje))}</span></div>
        <div class="gt-kpi vermelho"><small>Atrasadas</small><b>${atrasadas.length}</b><span>${atrasadas.length ? [
          ['pagar', 'a pagar'], ['receber', 'a receber']
        ].filter(([t]) => atrasadas.some((c) => c.tipo === t)).map(([t, r]) => brl(soma(atrasadas.filter((c) => c.tipo === t))) + ' ' + r).join('<br>') : brl(0)}</span></div>
        <div class="gt-kpi"><small>Sem lançamentos 7+ dias</small><b>${semMov.length}</b><span>${semMov.length === 1 ? 'empresa' : 'empresas'} para cobrar documentos</span></div>
      </div>

      ${blocoFechamento(ativos)}

      <div class="gt-sec"><h4>Agenda de vencimentos</h4>
        <div class="gt-tabs-mini"><button data-acao="aba-agenda" data-v="hoje" class="${P.abaAgenda === 'hoje' ? 'sel' : ''}">Hoje e atrasadas</button><button data-acao="aba-agenda" data-v="prox" class="${P.abaAgenda === 'prox' ? 'sel' : ''}">Próximos 7 dias</button></div>
      </div>
      <div class="gt-lista-box" id="gtAgenda">${listaAgenda.length ? listaAgenda.slice(0, 60).map(itemAgenda).join('') : `<div class="gt-vazio">${P.abaAgenda === 'hoje' ? 'Nada vencendo hoje nem atrasado. 🎉' : 'Nenhuma conta nos próximos 7 dias.'}</div>`}</div>

      <div class="gt-sec"><h4>Empresas (${clientes.length})</h4><button class="gt-btn-mini" data-acao="convidar">+ Adicionar empresa</button></div>
      ${cards || '<div class="gt-card"><p>Nenhuma empresa ainda. Toque em <b>+ Adicionar empresa</b> e informe o e-mail do dono. Ele recebe o convite no app e autoriza o acesso.</p></div>'}

      ${d.admin ? `<div class="gt-sec" style="margin-top:18px"><h4>Equipe</h4><button class="gt-btn-mini" data-acao="add-membro">+ Adicionar pessoa</button></div>
      <div class="gt-lista-box">${equipe}</div>
      <div class="gt-dica" id="gtStripeInfo" style="margin-top:10px">${textoStripe()}</div>` : ''}
    </div>`;
    if (d.admin && !P.stripeInfo) carregarStripeInfo();
  }

  // Cartão e Pix ativos na conta Stripe? (só para o administrador)
  function textoStripe() {
    const i = P.stripeInfo;
    if (!i || i.erro || i.carregando) return '';
    const nome = (v) => (v === 'active' ? 'ativo' : v === 'pending' ? 'em análise' : 'desativado');
    const pais = i.pais === 'US' ? ' (conta dos EUA)' : i.pais === 'BR' ? ' (conta do Brasil)' : (i.pais ? ` (conta ${i.pais})` : '');
    let t = `Cobrança do plano pela Stripe${pais}: cartão ${nome(i.cartao)} · Pix ${nome(i.pix)}.`;
    if (i.pix !== 'active') t += ' Para aceitar Pix, ative em Stripe → Configurações → Formas de pagamento.';
    return t;
  }
  async function carregarStripeInfo() {
    P.stripeInfo = { carregando: true };
    try { P.stripeInfo = await apiCobranca({ acao: 'diagnostico' }); } catch (e) { P.stripeInfo = { erro: e.message }; }
    const el = $('gtStripeInfo');
    if (el) el.textContent = textoStripe();
  }

  async function renderCliente(c) {
    P.clienteSel = c;
    const d = P.dados || {};
    const saldo = Number(c.entradas_mes) - Number(c.saidas_mes);
    const podeEditar = d.admin || c.responsavel_id === d.eu;
    const opcoesResp = (d.equipe || []).map((m) => `<option value="${m.user_id}" ${m.user_id === c.responsavel_id ? 'selected' : ''}>${esc(m.nome || m.email)}</option>`).join('');

    painelEl().innerHTML = topo(c.empresa, `${PLANOS[c.plano] || c.plano} · ${c.email}`, true) + `<div class="gt-corpo">
      <div class="gt-info">
        <div><small>Dono</small><b>${esc(c.dono || '—')}</b></div>
        <div><small>Cliente desde</small><b>${c.autorizado_em ? dataBR(String(c.autorizado_em).slice(0, 10)) : '—'}</b></div>
        <div style="grid-column:span 2"><small>Plano</small><b>${esc(PLANOS[c.plano] || c.plano)}${c.valor_mensal != null ? ' · ' + brl(c.valor_mensal) + '/mês' : ''}</b>
          ${Number(c.limite_lancamentos) ? `<span class="gt-info-sub ${Number(c.lancamentos_mes) > Number(c.limite_lancamentos) ? 'alerta' : ''}">${Number(c.lancamentos_mes) || 0} de ${Number(c.limite_lancamentos)} lançamentos neste mês</span>` : ''}
          ${(() => { const cob = cobrancaDe(c), t = textoCobranca(cob); return `<span class="gt-info-sub ${t.alerta ? 'alerta' : ''}" id="gtCobrancaInfo">${esc(t.txt)}</span>`; })()}
          ${(() => {
            const cob = cobrancaDe(c);
            const difere = COBRANCA_VIVA.includes(cob.status) && cob.valor != null && c.valor_mensal != null && Number(cob.valor) !== Number(c.valor_mensal);
            return difere ? `<span class="gt-info-sub alerta">Na Stripe a cobrança está em ${brl(cob.valor)}/mês</span>${d.admin ? '<button class="gt-link" data-acao="aplicar-preco">Aplicar o valor do plano na cobrança</button><br>' : ''}` : '';
          })()}
          ${d.admin ? '<button class="gt-link" data-acao="alterar-plano">Alterar plano ou valor</button>' : ''}</div>
        <div><small>Entradas do mês</small><b style="color:#15803d">${brl(c.entradas_mes)}</b></div>
        <div><small>Saídas do mês</small><b style="color:#c62828">${brl(c.saidas_mes)}</b></div>
        <div style="grid-column:span 2"><small>Saldo do mês</small><b style="font-size:20px;color:${saldo >= 0 ? '#15803d' : '#c62828'}">${brl(saldo)}</b></div>
      </div>
      ${d.admin && (d.equipe || []).length > 1 ? `<div class="gt-campo"><label>Responsável</label><select data-acao-change="responsavel">${opcoesResp}</select></div>` : ''}
      <div id="gtContasCliente"></div>
      <div class="gt-sec" id="gtRelatorioTitulo"><h4>📊 Relatório mensal</h4></div>
      <div class="gt-card" id="gtRelatorio">
        <div class="gt-campo" style="margin-bottom:4px"><label>Mês do relatório</label><select id="grMes">${mesesRecentes(6).map((m, i) => { const n = nomeMesISO(m); return `<option value="${m}" ${m === mesAnteriorISO() ? 'selected' : ''}>${esc(n.charAt(0).toUpperCase() + n.slice(1))}${i === 0 ? ' (parcial)' : ''}</option>`; }).join('')}</select></div>
        <div class="gt-sit" id="grSit">Carregando...</div>
        <div class="gt-campo"><label>Análise da equipe (vai no PDF do cliente)</label><textarea id="grTexto" rows="5" maxlength="5000" placeholder="Ex.: O mês fechou com lucro e boa margem. As compras de mercadoria subiram: vale negociar prazo com o fornecedor. Atenção à conta de energia atrasada."></textarea></div>
        <div class="gt-botoes"><button class="gt-b sec" data-acao="ver-pdf">Ver PDF</button>${podeEditar ? '<button class="gt-b sec" data-acao="salvar-relatorio">Salvar rascunho</button>' : ''}</div>
        ${podeEditar ? '<button class="gt-b ouro full" data-acao="publicar-relatorio">Publicar para o cliente</button>' : ''}
        <p class="gt-nota">Ao publicar, o cliente recebe um aviso no app e pode baixar o PDF. Depois você também pode enviar o arquivo pelo WhatsApp.</p>
      </div>
      <div class="gt-sec"><h4>Últimos lançamentos</h4>
        <div class="gt-tabs-mini"><button data-acao="lancar" data-v="income">+ Entrada</button><button data-acao="lancar" data-v="expense">+ Saída</button></div></div>
      <div class="gt-lista-box" id="gtTxCliente"><div class="gt-vazio">Carregando...</div></div>
      <div class="gt-sec"><h4>Anotações do time</h4></div>
      <div class="gt-card">
        <div class="gt-campo" style="margin:0"><textarea id="gtObs" rows="4" maxlength="5000" placeholder="Ex.: aluguel vence dia 10, pagar por Pix na chave...; contador: Fulano (47) 9...">${esc(c.observacoes || '')}</textarea></div>
        ${podeEditar ? '<button class="gt-b prim full" data-acao="salvar-obs">Salvar anotações</button>' : ''}
      </div>
      ${podeEditar ? '<button class="gt-b perigo full" data-acao="encerrar">Encerrar atendimento desta empresa</button>' : ''}
    </div>`;

    const sel = painelEl().querySelector('[data-acao-change="responsavel"]');
    if (sel) {
      sel.onchange = async () => {
        carregando(true);
        try {
          const { error } = await supa.rpc('trocar_responsavel', { p_id: c.id, p_responsavel: sel.value });
          if (error) throw error;
          toast('Responsável atualizado.');
          await carregarPainel();
        } catch (e) { toast('Erro: ' + msgErro(e), true); } finally { carregando(false); }
      };
    }

    ContasView($('gtContasCliente'), c.cliente_id, { titulo: 'Contas da empresa', aoBaixar: carregarTxCliente });
    carregarTxCliente();
    const selMes = $('grMes');
    if (selMes) selMes.onchange = carregarRelatorioMes;
    carregarRelatorioMes();
  }

  async function carregarRelatorioMes() {
    const c = P.clienteSel, sel = $('grMes'), sit = $('grSit'), txt = $('grTexto');
    if (!c || !sel || !sit || !txt) return;
    const mes = sel.value;
    sit.textContent = 'Carregando...';
    sit.className = 'gt-sit';
    try {
      const { data, error } = await supa.from('relatorios').select('*').eq('empresa_id', c.cliente_id).eq('mes', mes).limit(1);
      if (error) throw error;
      if (sel.value !== mes) return;
      const r = (data || [])[0] || null;
      txt.value = r && r.comentario ? r.comentario : '';
      if (!r) {
        sit.textContent = 'Pendente: ainda não publicado';
      } else if (r.status === 'publicado') {
        sit.textContent = `Publicado em ${diaMes(r.publicado_em)}${r.visto_em ? ' · o cliente já viu' : ' · o cliente ainda não abriu'}`;
        sit.className = 'gt-sit ok';
      } else {
        sit.textContent = `Rascunho salvo em ${diaMes(r.atualizado_em)}`;
        sit.className = 'gt-sit rasc';
      }
    } catch (e) {
      sit.textContent = msgErro(e);
      sit.className = 'gt-sit erro';
    }
  }

  function verPdfCliente() {
    const c = P.clienteSel;
    if (!c || !$('grMes')) return;
    if (!window.elevareRelatorio) { toast('O gerador de relatório não carregou. Atualize a página.', true); return; }
    window.elevareRelatorio.abrir(c.cliente_id, $('grMes').value, { comentario: $('grTexto').value });
  }

  async function salvarRelatorio(publicar) {
    const c = P.clienteSel;
    if (!c || !$('grMes')) return;
    const mes = $('grMes').value;
    const texto = $('grTexto').value;
    if (publicar) {
      const pergunta = texto.trim()
        ? `Publicar o relatório de ${nomeMesISO(mes)} para ${c.empresa}? O cliente recebe o aviso no app.`
        : `Publicar sem análise escrita? O cliente vai receber só os números de ${nomeMesISO(mes)}.`;
      if (!confirm(pergunta)) return;
    }
    carregando(true);
    try {
      const { data, error } = await supa.rpc('salvar_relatorio', { p_empresa: c.cliente_id, p_mes: mes, p_comentario: texto, p_publicar: !!publicar });
      if (error) throw error;
      if (mes === mesAnteriorISO() && data) P.fechamento[c.cliente_id] = data;
      toast(publicar ? '✅ Relatório publicado. O cliente já vê o aviso no app.' : 'Rascunho salvo.');
      await carregarRelatorioMes();
    } catch (e) {
      toast('Erro: ' + msgErro(e), true);
      return;
    } finally {
      carregando(false);
    }
    if (publicar && window.elevareRelatorio) window.elevareRelatorio.abrir(c.cliente_id, mes);
  }

  async function carregarTxCliente() {
    const c = P.clienteSel;
    const box = $('gtTxCliente');
    if (!c || !box) return;
    try {
      const { data, error } = await supa.from('transactions').select('*').eq('user_id', c.cliente_id)
        .order('date', { ascending: false }).limit(20);
      if (error) throw error;
      box.innerHTML = (data || []).length ? data.map((t) => {
        const entrada = t.type === 'income';
        const dt = new Date(t.date).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
        return `<div class="gt-tx"><div><b>${esc(t.descricao)}</b><small>${dt} · ${esc(t.cat || '—')}</small></div>
          <div class="${entrada ? 'mais' : 'menos'}">${entrada ? '+' : '−'} ${brl(t.value)}</div></div>`;
      }).join('') : '<div class="gt-vazio">Nenhum lançamento ainda.</div>';
    } catch (e) {
      box.innerHTML = `<div class="gt-vazio">${esc(msgErro(e))}</div>`;
    }
  }

  function formularioLancamento(tipo) {
    const c = P.clienteSel;
    if (!c) return;
    const entrada = tipo === 'income';
    const ov = abrirModal(`
      <h3>${entrada ? '+ Nova entrada' : '− Nova saída'}</h3>
      <div class="sub">${esc(c.empresa)}</div>
      <div class="gt-campo"><label>Descrição *</label><input id="glDesc" maxlength="120" placeholder="${entrada ? 'Ex.: Vendas do dia' : 'Ex.: Compra de mercadoria'}"></div>
      <div class="gt-dois">
        <div class="gt-campo"><label>Valor (R$) *</label><input id="glValor" inputmode="decimal" placeholder="0,00"></div>
        <div class="gt-campo"><label>Data *</label><input id="glData" type="date" value="${hojeISO()}"></div>
      </div>
      <div class="gt-campo"><label>Categoria</label><input id="glCat" list="glCats" maxlength="40" placeholder="${entrada ? 'Vendas' : 'Fornecedores'}"><datalist id="glCats">${CATEGORIAS.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
      <button class="gt-b prim full" id="glSalvar">Salvar lançamento</button>
      <button class="gt-b sec full" id="glVoltar">Voltar</button>
    `);
    ov.querySelector('#glVoltar').onclick = () => ov.remove();
    ov.querySelector('#glSalvar').onclick = async () => {
      const descricao = ov.querySelector('#glDesc').value.trim();
      const valor = Math.round(num(ov.querySelector('#glValor').value) * 100) / 100;
      const data = ov.querySelector('#glData').value;
      if (!descricao || valor <= 0 || !data) { toast('Preencha descrição, valor e data.', true); return; }
      carregando(true);
      try {
        const { error } = await supa.from('transactions').insert({
          user_id: c.cliente_id,
          type: tipo,
          descricao,
          value: valor,
          cat: ov.querySelector('#glCat').value.trim() || (entrada ? 'Vendas' : 'Outros'),
          date: meioDiaBR(data)
        });
        if (error) throw error;
        ov.remove();
        toast('Lançamento salvo.');
        carregarTxCliente();
      } catch (e) { toast('Erro ao salvar: ' + msgErro(e), true); } finally { carregando(false); }
    };
  }

  // Campos de plano, valor e limite (usados no convite e na alteração)
  function camposPlano(prefixo, plano, valor, limite, editavel) {
    return `<div class="gt-campo"><label>Plano</label><select id="${prefixo}Plano">
        <option value="gestao" ${plano === 'gestao' ? 'selected' : ''}>Gestão (R$ 790/mês, até 50 lançamentos)</option>
        <option value="gestao_consultoria" ${plano === 'gestao_consultoria' ? 'selected' : ''}>Gestão + Consultoria (R$ 1.490/mês, até 150 lançamentos)</option>
      </select></div>
      <div class="gt-dois">
        <div class="gt-campo"><label>Valor (R$/mês)</label><input id="${prefixo}Valor" inputmode="decimal" value="${valorParaCampo(valor)}" ${editavel ? '' : 'readonly'}></div>
        <div class="gt-campo"><label>Lançamentos por mês</label><input id="${prefixo}Limite" inputmode="numeric" value="${Number(limite) || ''}" ${editavel ? '' : 'readonly'}></div>
      </div>`;
  }
  function ligarCamposPlano(ov, prefixo) {
    const sel = ov.querySelector('#' + prefixo + 'Plano');
    sel.onchange = () => {
      const p = PADRAO_PLANO[sel.value] || PADRAO_PLANO.gestao;
      ov.querySelector('#' + prefixo + 'Valor').value = valorParaCampo(p.valor);
      ov.querySelector('#' + prefixo + 'Limite').value = p.limite;
    };
  }
  function lerCamposPlano(ov, prefixo) {
    const valorTxt = ov.querySelector('#' + prefixo + 'Valor').value.trim();
    const limite = parseInt(ov.querySelector('#' + prefixo + 'Limite').value, 10);
    const valor = Math.round(num(valorTxt) * 100) / 100;
    if (!valorTxt || valor < 0) throw new Error('Informe o valor mensal.');
    if (!(limite >= 1)) throw new Error('Informe o limite de lançamentos por mês.');
    return { plano: ov.querySelector('#' + prefixo + 'Plano').value, valor, limite };
  }

  function formularioConvite() {
    const d = P.dados || {};
    const opcoesResp = (d.equipe || []).map((m) => `<option value="${m.user_id}" ${m.user_id === d.eu ? 'selected' : ''}>${esc(m.nome || m.email)}</option>`).join('');
    const ov = abrirModal(`
      <h3>Adicionar empresa</h3>
      <div class="sub">O dono recebe o convite dentro do app e precisa autorizar antes de o time ver qualquer dado.</div>
      <div class="gt-campo"><label>E-mail do dono da empresa *</label><input id="gcEmail" type="email" placeholder="dono@empresa.com" autocomplete="off"></div>
      ${camposPlano('gc', 'gestao', PADRAO_PLANO.gestao.valor, PADRAO_PLANO.gestao.limite, d.admin)}
      ${d.admin ? '<div class="gt-dica">Para um cliente piloto, por exemplo, troque o valor para R$ 490. O cliente vê o valor no convite.</div>' : ''}
      ${d.admin && (d.equipe || []).length > 1 ? `<div class="gt-campo"><label>Responsável</label><select id="gcResp">${opcoesResp}</select></div>` : ''}
      <button class="gt-b prim full" id="gcEnviar">Criar convite</button>
      <button class="gt-b sec full" id="gcVoltar">Voltar</button>
    `);
    ligarCamposPlano(ov, 'gc');
    ov.querySelector('#gcVoltar').onclick = () => ov.remove();
    ov.querySelector('#gcEnviar').onclick = async () => {
      const email = ov.querySelector('#gcEmail').value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Informe um e-mail válido.', true); return; }
      let plano;
      try { plano = lerCamposPlano(ov, 'gc'); } catch (e) { toast(e.message, true); return; }
      const resp = ov.querySelector('#gcResp');
      carregando(true);
      try {
        const { data, error } = await supa.rpc('convidar_cliente', {
          p_email: email,
          p_plano: plano.plano,
          p_responsavel: resp ? resp.value : null,
          p_valor: d.admin ? plano.valor : null,
          p_limite: d.admin ? plano.limite : null
        });
        if (error) throw error;
        ov.remove();
        toast(data && data.tem_conta
          ? '✅ Convite criado. Peça para o cliente abrir o app e tocar em "Autorizar".'
          : '✅ Convite criado. Quando o cliente criar a conta com esse e-mail, o convite aparece para ele autorizar.');
        await carregarPainel();
      } catch (e) { toast('Erro: ' + msgErro(e), true); } finally { carregando(false); }
    };
    setTimeout(() => ov.querySelector('#gcEmail').focus(), 250);
  }

  function formularioPlano(c) {
    const ov = abrirModal(`
      <h3>Plano de ${esc(c.empresa)}</h3>
      <div class="sub">O cliente vê o plano e o valor na aba Empresa.</div>
      ${camposPlano('gp', c.plano, c.valor_mensal, c.limite_lancamentos, true)}
      <button class="gt-b prim full" id="gpSalvar">Salvar</button>
      <button class="gt-b sec full" id="gpVoltar">Voltar</button>
    `);
    ligarCamposPlano(ov, 'gp');
    ov.querySelector('#gpVoltar').onclick = () => ov.remove();
    ov.querySelector('#gpSalvar').onclick = async () => {
      let plano;
      try { plano = lerCamposPlano(ov, 'gp'); } catch (e) { toast(e.message, true); return; }
      carregando(true);
      try {
        const { error } = await supa.rpc('atualizar_plano_cliente', { p_id: c.id, p_plano: plano.plano, p_valor: plano.valor, p_limite: plano.limite });
        if (error) throw error;
        ov.remove();
        const cob = cobrancaDe(c);
        if (COBRANCA_VIVA.includes(cob.status) && Number(plano.valor) !== Number(cob.valor)) {
          toast(await aplicarPrecoNaCobranca(c.id, cob, plano.valor), false);
        } else {
          toast('Plano atualizado.');
        }
        await carregarPainel();
        if (P.clienteSel) renderCliente(P.clienteSel);
      } catch (e) { toast('Erro: ' + msgErro(e), true); } finally { carregando(false); }
    };
  }

  async function aplicarPrecoNaCobranca(id, cob, valorNovo) {
    try {
      const r = await apiCobranca({ acao: 'preco', id });
      if (r.cobranca === 'sem_cobranca') return 'Plano atualizado.';
      let msg = 'Plano atualizado. A próxima cobrança já vem com o novo valor.';
      if (r.metodo === 'pix' && cob.valor != null && Number(valorNovo) > Number(cob.valor) * 1.2) {
        msg += ' No Pix, o cliente pode precisar autorizar o valor novo no app do banco.';
      }
      return msg;
    } catch (e) {
      return 'Plano salvo, mas a cobrança na Stripe não mudou: ' + e.message + ' Use "Aplicar o valor do plano na cobrança".';
    }
  }

  function formularioMembro() {
    const ov = abrirModal(`
      <h3>Adicionar pessoa ao time</h3>
      <div class="sub">A pessoa precisa ter uma conta no Elevare com esse e-mail.</div>
      <div class="gt-campo"><label>E-mail *</label><input id="gmEmail" type="email" placeholder="analista@elevare.com" autocomplete="off"></div>
      <div class="gt-campo"><label>Nome</label><input id="gmNome" maxlength="60" placeholder="Opcional"></div>
      <div class="gt-campo"><label>Papel</label><select id="gmPapel"><option value="analista">Analista (vê só as empresas em que é responsável)</option><option value="admin">Administrador (vê tudo e gerencia o time)</option></select></div>
      <button class="gt-b prim full" id="gmSalvar">Adicionar</button>
      <button class="gt-b sec full" id="gmVoltar">Voltar</button>
    `);
    ov.querySelector('#gmVoltar').onclick = () => ov.remove();
    ov.querySelector('#gmSalvar').onclick = async () => {
      const email = ov.querySelector('#gmEmail').value.trim();
      if (!email) { toast('Informe o e-mail.', true); return; }
      carregando(true);
      try {
        const { error } = await supa.rpc('adicionar_membro', {
          p_email: email, p_papel: ov.querySelector('#gmPapel').value, p_nome: ov.querySelector('#gmNome').value.trim() || null
        });
        if (error) throw error;
        ov.remove();
        toast('Pessoa adicionada ao time.');
        await carregarPainel();
      } catch (e) { toast('Erro: ' + msgErro(e), true); } finally { carregando(false); }
    };
  }

  async function cliquePainel(e) {
    const b = e.target.closest('[data-acao]');
    if (!b) return;
    const acao = b.dataset.acao;
    const d = P.dados || { clientes: [] };
    if (acao === 'fechar') fecharPainel();
    else if (acao === 'atualizar') { carregando(true); await carregarPainel(); carregando(false); }
    else if (acao === 'voltar-lista') { P.clienteSel = null; carregando(true); await carregarPainel(); carregando(false); }
    else if (acao === 'aba-agenda') { P.abaAgenda = b.dataset.v; renderLista(); }
    else if (acao === 'abrir') {
      const c = (d.clientes || []).find((x) => x.id === b.dataset.id);
      if (c) { renderCliente(c); painelEl().scrollTop = 0; }
    }
    else if (acao === 'abrir-relatorio') {
      const c = (d.clientes || []).find((x) => x.id === b.dataset.id);
      if (c) {
        await renderCliente(c);
        const alvo = $('gtRelatorioTitulo');
        if (alvo && alvo.scrollIntoView) alvo.scrollIntoView({ block: 'start' });
      }
    }
    else if (acao === 'ver-pdf') verPdfCliente();
    else if (acao === 'alterar-plano') { if (P.clienteSel) formularioPlano(P.clienteSel); }
    else if (acao === 'aplicar-preco') {
      const c = P.clienteSel;
      if (!c) return;
      carregando(true);
      try {
        toast(await aplicarPrecoNaCobranca(c.id, cobrancaDe(c), c.valor_mensal));
        await carregarPainel();
        if (P.clienteSel) renderCliente(P.clienteSel);
      } finally { carregando(false); }
    }
    else if (acao === 'salvar-relatorio') salvarRelatorio(false);
    else if (acao === 'publicar-relatorio') salvarRelatorio(true);
    else if (acao === 'baixar-agenda') {
      const conta = P.agenda.find((x) => x.id === b.dataset.id);
      if (conta) confirmarBaixa(conta, carregarPainel);
    }
    else if (acao === 'convidar') formularioConvite();
    else if (acao === 'add-membro') formularioMembro();
    else if (acao === 'lancar') formularioLancamento(b.dataset.v);
    else if (acao === 'cancelar-convite' || acao === 'encerrar') {
      const id = acao === 'encerrar' ? (P.clienteSel && P.clienteSel.id) : b.dataset.id;
      const temCobranca = acao === 'encerrar' && COBRANCA_VIVA.includes(cobrancaDe(P.clienteSel).status);
      const pergunta = acao === 'encerrar'
        ? 'Encerrar o atendimento desta empresa? O time perde o acesso aos dados dela na hora.' + (temCobranca ? ' A cobrança do plano para no fim do mês já pago.' : '')
        : 'Cancelar este convite?';
      if (!id || !confirm(pergunta)) return;
      carregando(true);
      try {
        const { error } = await supa.rpc('encerrar_atendimento', { p_id: id });
        if (error) throw error;
        let msg = acao === 'encerrar' ? 'Atendimento encerrado.' : 'Convite cancelado.';
        if (temCobranca) {
          try {
            const r = await apiCobranca({ acao: 'cancelar', id });
            const res = (r.resultado || [])[0];
            if (res && res.cobranca === 'para_no_fim_do_periodo') msg += ' A cobrança para no fim do mês já pago.';
            else if (res && res.cobranca === 'cancelada') msg += ' A cobrança foi cancelada.';
          } catch (e2) { msg += ' A cobrança na Stripe não foi cancelada: ' + e2.message; }
        }
        toast(msg);
        P.clienteSel = null;
        await carregarPainel();
      } catch (err) { toast('Erro: ' + msgErro(err), true); } finally { carregando(false); }
    }
    else if (acao === 'salvar-obs') {
      const c = P.clienteSel;
      if (!c) return;
      carregando(true);
      try {
        const texto = $('gtObs').value;
        const { error } = await supa.rpc('salvar_observacoes', { p_id: c.id, p_texto: texto });
        if (error) throw error;
        c.observacoes = texto;
        toast('Anotações salvas.');
      } catch (err) { toast('Erro: ' + msgErro(err), true); } finally { carregando(false); }
    }
    else if (acao === 'remover-membro') {
      const m = ((d.equipe) || []).find((x) => x.user_id === b.dataset.id);
      if (!m || !confirm(`Remover ${m.nome || m.email} do time? A pessoa perde o acesso às empresas na hora.`)) return;
      carregando(true);
      try {
        const { error } = await supa.rpc('remover_membro', { p_user: m.user_id });
        if (error) throw error;
        toast('Pessoa removida do time.');
        await carregarPainel();
      } catch (err) { toast('Erro: ' + msgErro(err), true); } finally { carregando(false); }
    }
  }

  // ===================================================================
  //  INÍCIO
  // ===================================================================
  let iniciado = false;

  async function iniciar() {
    if (!userId()) return;
    instalarCSS();
    await carregarVinculo();

    const appVisivel = $('app') && $('app').classList.contains('show');
    if (!appVisivel) {
      // Tela de assinatura aberta: mostra o convite ali ou a opção do plano Gestão
      if (vinculo && vinculo.status === 'convidado') mostrarConviteNoBloqueio();
      else ofertaNoBloqueio();
      return;
    }
    if (iniciado) return;
    iniciado = true;

    montarContasDono();
    mostrarConviteNoInicio();
    secaoGestaoNaEmpresa();

    let doTime = false;
    try {
      const { data, error } = await supa.rpc('sou_do_time');
      doTime = !error && data === true;
    } catch (e) { /* sem painel */ }
    if (doTime) botaoTime();
    else ofertaGestao();
  }

  if (typeof window.startApp === 'function') {
    const anterior = window.startApp;
    window.startApp = function () {
      const r = anterior.apply(this, arguments);
      Promise.resolve(r).then(() => setTimeout(iniciar, 150));
      return r;
    };
  }

  window.elevareGestao = { abrirPainel, irParaContas, recarregarContas: () => contasDono && contasDono.carregar() };
})();
