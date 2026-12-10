/* =====================================================================
   ELEVARE — Teste grátis de 7 dias + assinatura R$ 99/mês
   - Cadastro sem pagamento: a pessoa cria a conta e testa 7 dias.
   - Depois disso, só entra com assinatura confirmada pela Stripe.
   - A liberação é decidida no servidor (Supabase + webhook da Stripe);
     esta tela só mostra o resultado.
   ===================================================================== */
(function () {
  'use strict';

  const PRECO_TXT = 'R$ 99';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const params = new URLSearchParams(location.search);
  const voltouDoPagamento = params.get('assinatura');
  const voltouDoGestao = params.get('gestao'); // volta do pagamento do plano Elevare Gestão
  let ultimoStatus = null;

  // ---------- CSS ----------
  const CSS = `
  #assinaturaTela{position:fixed;inset:0;z-index:500;background:linear-gradient(160deg,#0f2747,#1d4a80);display:none;overflow-y:auto;font-family:'Inter','DM Sans',system-ui,sans-serif;color:#16202f;}
  #assinaturaTela.show{display:block;}
  .as-wrap{max-width:440px;margin:0 auto;padding:36px 20px calc(36px + env(safe-area-inset-bottom));}
  .as-logo{text-align:center;color:#fff;margin-bottom:22px;}
  .as-logo .t{font-size:22px;font-weight:800;letter-spacing:3px;}
  .as-logo .s{font-size:11px;letter-spacing:3px;color:#e3bd62;text-transform:uppercase;margin-top:2px;}
  .as-card{background:#fff;border-radius:22px;padding:24px 22px;box-shadow:0 20px 50px rgba(0,0,0,.25);}
  .as-icone{font-size:40px;text-align:center;margin-bottom:6px;}
  .as-titulo{font-size:22px;font-weight:800;text-align:center;line-height:1.25;margin-bottom:8px;color:#0f2747;}
  .as-sub{font-size:14px;color:#5a6476;text-align:center;line-height:1.5;margin-bottom:18px;}
  .as-preco{display:flex;align-items:baseline;justify-content:center;gap:4px;margin:6px 0 4px;}
  .as-preco .v{font-size:44px;font-weight:800;color:#0f2747;letter-spacing:-1px;}
  .as-preco .p{font-size:15px;color:#5a6476;font-weight:600;}
  .as-preco-sub{text-align:center;font-size:12px;color:#5a6476;margin-bottom:18px;}
  .as-lista{list-style:none;padding:0;margin:0 0 20px;display:flex;flex-direction:column;gap:10px;}
  .as-lista li{display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:1.4;}
  .as-lista li span{flex-shrink:0;width:22px;height:22px;border-radius:50%;background:#e8f6ee;color:#15803d;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;}
  .as-btn{width:100%;border:none;border-radius:14px;padding:16px;font-family:inherit;font-size:16px;font-weight:800;cursor:pointer;background:#0f2747;color:#fff;box-shadow:0 6px 18px rgba(15,39,71,.3);}
  .as-btn:disabled{opacity:.6;cursor:wait;}
  .as-btn.sec{background:#fff;color:#3d4757;border:1px solid #cfd6e1;box-shadow:none;font-weight:600;font-size:14px;padding:13px;margin-top:10px;}
  .as-btn.ouro{background:linear-gradient(135deg,#c9a043,#e3bd62);color:#0f2747;}
  .as-seguro{text-align:center;font-size:12px;color:#5a6476;margin-top:12px;line-height:1.5;}
  .as-erro{background:#fdecec;border:1px solid #f5c6c6;color:#c62828;border-radius:12px;padding:10px 12px;font-size:13px;margin-bottom:12px;display:none;}
  .as-spinner{width:42px;height:42px;border:4px solid #e2e6ee;border-top-color:#0f2747;border-radius:50%;animation:asgira .8s linear infinite;margin:10px auto 16px;}
  @keyframes asgira{to{transform:rotate(360deg)}}
  .as-banner{display:flex;align-items:center;gap:12px;background:linear-gradient(135deg,#fff8e8,#fdf0cf);border:1px solid #f0dfb5;border-radius:16px;padding:12px 14px;margin-bottom:16px;box-shadow:0 1px 2px rgba(16,32,56,.06),0 4px 14px rgba(16,32,56,.06);}
  .as-banner .i{font-size:24px;}
  .as-banner .tx{flex:1;font-size:13px;color:#3d4757;line-height:1.35;}
  .as-banner .tx b{display:block;font-size:14px;color:#0f2747;}
  .as-banner button{border:none;border-radius:10px;background:#0f2747;color:#fff;font-family:inherit;font-weight:700;font-size:13px;padding:10px 12px;cursor:pointer;white-space:nowrap;}
  .as-gerenciar{width:100%;margin-top:12px;background:#fff;border:1px solid #c8d6ea;border-radius:14px;padding:14px;color:#0f2747;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer;}
  .as-pag{background:#fff;border:1px solid #e2e6ee;border-left:4px solid #c9a043;border-radius:18px;padding:18px 16px;margin:16px 0;box-shadow:0 1px 2px rgba(16,32,56,.06),0 4px 14px rgba(16,32,56,.06);font-family:'Inter','DM Sans',system-ui,sans-serif;color:#16202f;}
  .as-pag h3{font-size:17px;font-weight:800;color:#0f2747;margin:0 0 14px;display:flex;align-items:center;justify-content:space-between;gap:8px;}
  .as-destaque.ruim{background:linear-gradient(135deg,#8f1d1d,#c62828) !important;}
  .as-banner.ruim{background:linear-gradient(135deg,#8f1d1d,#c62828) !important;}
  .as-banner.ok{background:linear-gradient(135deg,#14532d,#15803d) !important;}
  .as-sel{font-size:11px;font-weight:700;padding:4px 10px;border-radius:20px;white-space:nowrap;}
  .as-sel.ok{background:#e8f6ee;color:#15803d;} .as-sel.aviso{background:#fff4dc;color:#a5740f;} .as-sel.ruim{background:#fdecec;color:#c62828;} .as-sel.neutro{background:#eef1f5;color:#3d4757;}
  .as-linha{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #eef1f5;font-size:14px;}
  .as-linha:last-child{border-bottom:none;}
  .as-linha .l{color:#5a6476;}
  .as-linha .v{font-weight:700;text-align:right;}
  .as-destaque{background:linear-gradient(135deg,#0f2747,#1d4a80);color:#fff;border-radius:14px;padding:14px;margin:4px 0 12px;}
  .as-destaque .l{font-size:12px;color:#c9d3e1;font-weight:600;letter-spacing:.3px;}
  .as-destaque .v{font-size:22px;font-weight:800;color:#f0c96a;margin-top:2px;}
  .as-destaque .s{font-size:13px;color:#e2e8f1;margin-top:2px;}
  .as-cartao{display:flex;align-items:center;gap:12px;background:#f5f8fc;border:1px solid #e2e6ee;border-radius:14px;padding:12px;margin:4px 0 10px;}
  .as-cartao .ic{width:44px;height:30px;border-radius:6px;background:linear-gradient(135deg,#1d4a80,#0f2747);color:#f0c96a;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;text-transform:uppercase;}
  .as-cartao .tx{flex:1;font-size:14px;font-weight:700;} .as-cartao .tx small{display:block;font-size:12px;color:#5a6476;font-weight:500;}
  .as-cartao button,.as-fat a{border:1px solid #c8d6ea;background:#fff;color:#0f2747;border-radius:10px;padding:8px 10px;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;text-decoration:none;white-space:nowrap;}
  .as-sub2{font-size:13px;font-weight:700;color:#3d4757;margin:14px 0 6px;letter-spacing:.3px;}
  .as-fat{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #eef1f5;}
  .as-fat:last-child{border-bottom:none;}
  .as-fat .d{flex:1;font-size:14px;} .as-fat .d small{display:block;font-size:12px;color:#5a6476;}
  .as-fat .val{font-size:14px;font-weight:800;}
  .as-fat a.pagar{background:#0f2747;color:#fff;border-color:#0f2747;}
  .as-vazio{font-size:13px;color:#5a6476;padding:6px 0;}
  .as-acoes{display:grid;gap:8px;margin-top:14px;}
  .as-acoes button{width:100%;border-radius:12px;padding:13px;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer;border:1px solid #cfd6e1;background:#fff;color:#0f2747;}
  .as-acoes button.prim{background:linear-gradient(135deg,#c9a043,#e3bd62);border:none;color:#0f2747;}
  .as-nota{font-size:12px;color:#5a6476;line-height:1.5;margin-top:10px;}
  `;

  function montar() {
    if ($('assinaturaTela')) return;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    const div = document.createElement('div');
    div.id = 'assinaturaTela';
    document.body.appendChild(div);
    ajustarCadastro();
  }

  // ---------- Cadastro: sem pagamento antes, só o teste grátis ----------
  function ajustarCadastro() {
    const basico = document.querySelector('#ob-plans .plan-basic');
    if (basico) basico.style.display = 'none';
    const titulo = document.querySelector('#ob-plans .ob-plans-title');
    if (titulo) titulo.textContent = 'Teste grátis por 7 dias';
    const sub = document.querySelector('#ob-plans .ob-plans-sub');
    if (sub) sub.textContent = `Sem cartão para começar · Depois ${PRECO_TXT}/mês`;
    const nomePlano = document.querySelector('#ob-plans .plan-pro .plan-name');
    if (nomePlano) nomePlano.textContent = 'Elevare Completo';
    const popular = document.querySelector('#ob-plans .plan-pro .plan-popular');
    if (popular) popular.textContent = '7 dias grátis';
    const btn = document.querySelector('#ob-plans .btn-plan-pro span');
    if (btn) btn.textContent = 'Começar teste grátis →';
    const rodape = document.querySelector('#ob-plans .ob-plans-body > div:last-child');
    if (rodape) rodape.innerHTML = '🔒 Você só paga depois dos 7 dias, se quiser continuar.<br>Pagamento seguro via Stripe · Cancele quando quiser';

    // Substitui a escolha de plano: não abre mais o pagamento antes do cadastro
    window.selectPlan = function () {
      window.selectedPlan = 'pro';
      try { selectedPlan = 'pro'; } catch (e) { /* ok */ }
      try { authMode = 'register'; } catch (e) { /* ok */ }
      $('selectedPlanBadge').textContent = `🎁 7 dias grátis · depois ${PRECO_TXT}/mês`;
      $('selectedPlanBadge').style.display = 'flex';
      $('registerFields').style.display = 'block';
      $('authBtn').textContent = 'Criar conta e começar o teste →';
      $('ob-plans').classList.remove('active');
      $('ob-auth').classList.add('active');
      $('ob-auth').scrollTop = 0;
      $('authBackBtn').onclick = window.backToPlans;
      $('authStepLabel').textContent = 'Criar conta';
      $('authTitle').textContent = 'Comece seu teste grátis';
      $('authSub').textContent = 'Crie sua conta e use tudo por 7 dias, sem cartão.';
    };
  }

  // ---------- Comunicação com o servidor ----------
  async function statusAcesso() {
    try {
      const { data, error } = await supa.rpc('status_acesso');
      if (error) throw error;
      ultimoStatus = data;
      return data;
    } catch (e) {
      console.warn('[assinatura] status indisponível', e);
      return null; // sem resposta: não bloqueia a tela (os dados já são protegidos no banco)
    }
  }

  async function token() {
    const { data } = await supa.auth.getSession();
    return data && data.session ? data.session.access_token : null;
  }

  async function chamarApi(rota, corpo) {
    const t = await token();
    if (!t) throw new Error('Faça login novamente.');
    const opcoes = { method: 'POST', headers: { Authorization: 'Bearer ' + t } };
    if (corpo) { opcoes.headers['Content-Type'] = 'application/json'; opcoes.body = JSON.stringify(corpo); }
    const r = await fetch(rota, opcoes);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Não foi possível continuar.');
    return data;
  }

  async function assinar(btn) {
    const erroEl = $('asErro');
    if (erroEl) erroEl.style.display = 'none';
    const textoOriginal = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Abrindo pagamento seguro...'; }
    try {
      const data = await chamarApi('/api/assinar');
      if (data.ja_assinante) { location.replace('/'); return; }
      if (data.url) { location.href = data.url; return; }
      throw new Error('Resposta inesperada do pagamento.');
    } catch (e) {
      if (erroEl) { erroEl.textContent = e.message; erroEl.style.display = 'block'; }
      else alert(e.message);
      if (btn) { btn.disabled = false; btn.textContent = textoOriginal; }
    }
  }

  async function gerenciar(btn) {
    const original = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Abrindo...'; }
    try {
      const data = await chamarApi('/api/portal');
      if (data.url) location.href = data.url;
    } catch (e) {
      alert(e.message);
      if (btn) { btn.disabled = false; btn.textContent = original; }
    }
  }

  // Plano Elevare Gestão: abre o pagamento (cartão ou Pix) ou, se já paga, o portal da Stripe
  async function pagarGestao(btn) {
    const original = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Abrindo pagamento seguro...'; }
    try {
      const data = await chamarApi('/api/gestao-cobranca', { acao: 'pagar' });
      if (data.url) { location.href = data.url; return; }
      await statusAcesso();
      carregarPagamentos();
    } catch (e) {
      alert(e.message);
    }
    if (btn) { btn.disabled = false; btn.textContent = original; }
  }

  async function sair() {
    try { await supa.auth.signOut(); } catch (e) { /* ok */ }
    location.replace('/');
  }

  // ---------- Telas ----------
  function tela(html) {
    montar();
    const el = $('assinaturaTela');
    el.innerHTML = `<div class="as-wrap"><div class="as-logo"><div class="t">ELEVARE</div><div class="s">Consultoria</div></div><div class="as-card">${html}</div></div>`;
    el.classList.add('show');
    document.body.style.overflow = 'hidden';
  }

  function mostrarBloqueio(st) {
    const status = st && st.status;
    let icone = '⏳', titulo = 'Seu teste grátis terminou', sub = 'Para continuar usando o Elevare, ative sua assinatura. Seus dados estão salvos e voltam assim que o pagamento for confirmado.';
    if (['past_due', 'unpaid'].includes(status)) {
      icone = '💳'; titulo = 'Pagamento não aprovado';
      sub = 'Não conseguimos cobrar sua assinatura. Atualize o cartão para voltar a usar. Seus dados estão salvos.';
    } else if (status === 'canceled') {
      icone = '👋'; titulo = 'Sua assinatura foi cancelada';
      sub = 'Assine de novo para voltar a usar. Seus dados continuam salvos.';
    } else if (status === 'incomplete' || status === 'incomplete_expired') {
      icone = '💳'; titulo = 'Pagamento não concluído';
      sub = 'O pagamento não foi finalizado. Tente novamente com seu cartão.';
    }
    const podeAtualizarCartao = ['past_due', 'unpaid'].includes(status) && st.tem_cliente_stripe;

    tela(`
      <div class="as-icone">${icone}</div>
      <div class="as-titulo">${titulo}</div>
      <div class="as-sub">${sub}</div>
      <div class="as-preco"><span class="v">${PRECO_TXT}</span><span class="p">/mês</span></div>
      <div class="as-preco-sub">Cobrança automática no cartão · Cancele quando quiser</div>
      <ul class="as-lista">
        <li><span>✓</span>Controle financeiro completo e relatórios</li>
        <li><span>✓</span>Caixa (PDV), produtos e estoque</li>
        <li><span>✓</span>Assistente de IA para seu negócio</li>
        <li><span>✓</span>Suporte pelo WhatsApp</li>
      </ul>
      <div class="as-erro" id="asErro"></div>
      ${podeAtualizarCartao
        ? `<button class="as-btn" onclick="elevareAssinatura.gerenciar(this)">Atualizar cartão</button>`
        : `<button class="as-btn ouro" onclick="elevareAssinatura.assinar(this)">Assinar com cartão</button>`}
      <button class="as-btn sec" onclick="elevareAssinatura.verificar(this)">Já paguei — verificar</button>
      <button class="as-btn sec" onclick="elevareAssinatura.sair()">Sair da conta</button>
      <div class="as-seguro">🔒 Pagamento processado pela Stripe. O Elevare não vê nem guarda os dados do seu cartão.</div>
    `);
  }

  function mostrarConfirmando() {
    tela(`
      <div class="as-spinner"></div>
      <div class="as-titulo">Confirmando seu pagamento...</div>
      <div class="as-sub">Isso costuma levar poucos segundos. Não feche esta tela.</div>
    `);
  }

  function esconderTela() {
    const el = $('assinaturaTela');
    if (el) el.classList.remove('show');
    document.body.style.overflow = '';
  }

  async function verificar(btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'Verificando...'; }
    const st = await statusAcesso();
    if (st && st.liberado) { location.replace('/'); return; }
    if (btn) { btn.disabled = false; btn.textContent = 'Ainda não confirmado — verificar de novo'; }
  }

  // Depois de pagar na Stripe: espera o webhook confirmar (até ~60s)
  async function aguardarConfirmacao() {
    mostrarConfirmando();
    for (let i = 0; i < 20; i++) {
      const st = await statusAcesso();
      if (st && st.liberado && st.assinante) {
        history.replaceState(null, '', '/');
        location.replace('/');
        return true;
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
    const st = await statusAcesso();
    if (st && st.liberado) { location.replace('/'); return true; }
    mostrarBloqueio(st || {});
    const erroEl = $('asErro');
    if (erroEl) {
      erroEl.textContent = 'Ainda não recebemos a confirmação da Stripe. Se o pagamento foi feito, toque em "Já paguei — verificar" em 1 minuto.';
      erroEl.style.display = 'block';
    }
    return false;
  }

  // ---------- Aviso de teste e gerenciamento dentro do app ----------
  function mostrarBannerTeste(st) {
    const home = $('page-home');
    if (!home || $('asBanner')) return;
    if (st.assinante || st.gestao || st.time) return;
    if (st.status !== 'teste' && !(st.dias_teste > 0)) return;
    const dias = st.dias_teste;
    const txtDias = dias <= 1 ? 'Último dia do teste grátis' : `${dias} dias de teste grátis`;
    const banner = document.createElement('div');
    banner.className = 'as-banner';
    banner.id = 'asBanner';
    banner.innerHTML = `<div class="i">🎁</div><div class="tx"><b>${esc(txtDias)}</b>Assine agora e a primeira cobrança só acontece no fim do teste.</div><button onclick="elevareAssinatura.assinar(this)">Assinar</button>`;
    home.insertBefore(banner, home.firstChild);
  }

  function mostrarAvisoGestao(st) {
    const home = $('page-home');
    if (!home || !st.gestao || $('asGestaoAviso')) return;
    const cob = st.gestao.cobranca || {};
    const atrasada = cob.status === 'atrasada';
    const falta = !cob.status || cob.status === 'cancelada';
    if (!atrasada && !falta) return;
    const banner = document.createElement('div');
    banner.className = 'as-banner' + (atrasada ? ' ruim' : '');
    banner.id = 'asGestaoAviso';
    banner.innerHTML = atrasada
      ? `<div class="i">⚠️</div><div class="tx"><b>Pagamento do Gestão atrasado</b>Regularize no cartão ou Pix para manter o atendimento em dia.</div><button onclick="elevareAssinatura.pagarGestao(this)">Pagar</button>`
      : `<div class="i">💳</div><div class="tx"><b>Ative o pagamento do Gestão</b>${st.gestao.valor != null ? brl(Math.round(Number(st.gestao.valor) * 100)) + '/mês' : 'Valor combinado'} no cartão ou no Pix Automático.</div><button onclick="elevareAssinatura.pagarGestao(this)">Ativar</button>`;
    home.insertBefore(banner, home.firstChild);
  }

  // Voltou da Stripe depois de pagar o Gestão: espera o webhook confirmar
  async function aguardarCobrancaGestao() {
    const home = $('page-home');
    const falta = $('asGestaoAviso');
    if (falta) falta.remove();
    let aviso = null;
    if (home) {
      aviso = document.createElement('div');
      aviso.className = 'as-banner ok';
      aviso.id = 'asGestaoRetorno';
      aviso.innerHTML = '<div class="i">⏳</div><div class="tx"><b>Recebemos seu pagamento</b>Estamos confirmando com a Stripe. Leva poucos segundos.</div>';
      home.insertBefore(aviso, home.firstChild);
    }
    let cob = null;
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, i ? 3000 : 1200));
      const st = await statusAcesso();
      cob = st && st.gestao && st.gestao.cobranca;
      if (cob && ['ativa', 'atrasada', 'pendente'].includes(cob.status)) break;
      cob = null;
    }
    carregarPagamentos();
    if (!aviso) return;
    aviso.innerHTML = cob && cob.status === 'ativa'
      ? `<div class="i">✅</div><div class="tx"><b>Pagamento do Gestão ativado</b>${cob.proxima ? 'Próxima cobrança em ' + dataBR(cob.proxima) + ', ' : ''}${cob.metodo === 'pix' ? 'no Pix Automático' : 'no cartão'}.</div>`
      : '<div class="i">⏳</div><div class="tx"><b>Ainda confirmando o pagamento</b>Confira em instantes na aba Empresa, em "Assinatura e pagamentos".</div>';
    setTimeout(() => { if (aviso) aviso.remove(); }, 9000);
  }

  // ---------- Seção "Assinatura e pagamentos" na aba Empresa ----------
  const brl = (centavos) => 'R$ ' + (Number(centavos || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dataBR = (iso) => iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
  const STATUS = {
    teste: ['Teste grátis', 'aviso'], trialing: ['Ativa · 1ª cobrança no fim do teste', 'ok'], active: ['Ativa', 'ok'],
    past_due: ['Pagamento pendente', 'ruim'], unpaid: ['Não paga', 'ruim'], canceled: ['Cancelada', 'neutro'],
    incomplete: ['Pagamento não concluído', 'ruim'], incomplete_expired: ['Expirada', 'neutro'], cortesia: ['Cortesia', 'ok'], paused: ['Pausada', 'neutro']
  };
  const PLANO_GESTAO = { gestao: 'Elevare Gestão', gestao_consultoria: 'Elevare Gestão + Consultoria' };
  const FAT = { paid: ['Paga', 'ok'], open: ['Em aberto', 'aviso'], void: ['Cancelada', 'neutro'], uncollectible: ['Não paga', 'ruim'] };
  const BANDEIRA = { visa: 'Visa', mastercard: 'Master', amex: 'Amex', elo: 'Elo', hipercard: 'Hiper', diners: 'Diners', discover: 'Discover', jcb: 'JCB' };

  function secaoPagamento() {
    let el = $('asPagamentos');
    if (!el) {
      const ref = document.querySelector('#page-empresa .empresa-card');
      if (!ref) return null;
      el = document.createElement('div');
      el.className = 'as-pag';
      el.id = 'asPagamentos';
      ref.insertAdjacentElement('afterend', el);
    }
    return el;
  }

  async function carregarPagamentos() {
    const el = secaoPagamento();
    if (!el) return;
    const st = ultimoStatus || {};
    if (!el.innerHTML) el.innerHTML = '<h3>💳 Assinatura e pagamentos</h3><div class="as-vazio">Carregando...</div>';
    let d = null, erro = null;
    const semStripe = st.status === 'cortesia' || ((st.gestao || st.time) && !st.tem_cliente_stripe);
    if (!semStripe) {
      try { d = await chamarApi('/api/faturas'); } catch (e) { erro = e.message; }
    }
    renderPagamentos(el, st, d, erro);
  }

  function htmlFaturas(faturas, erro) {
    let html = `<div class="as-sub2">FATURAS</div>`;
    if (!faturas.length) return html + `<div class="as-vazio">${erro ? esc(erro) : 'Nenhuma fatura ainda.'}</div>`;
    return html + faturas.map((f) => {
      const [r, c] = FAT[f.status] || [f.status, 'neutro'];
      const botao = f.status === 'open' && f.link
        ? `<a class="pagar" href="${esc(f.link)}" target="_blank" rel="noopener">Pagar</a>`
        : (f.link ? `<a href="${esc(f.link)}" target="_blank" rel="noopener">Ver</a>` : '');
      return `<div class="as-fat"><div class="d">${dataBR(f.data)}<small>${f.vencimento ? 'Vence ' + dataBR(f.vencimento) + ' · ' : ''}<span class="as-sel ${c}" style="padding:1px 7px">${esc(r)}</span></small></div><div class="val">${brl(f.valor)}</div>${botao}</div>`;
    }).join('');
  }

  const SELO_GESTAO = { ativa: ['Em dia', 'ok'], pendente: ['Confirmando', 'aviso'], atrasada: ['Pagamento atrasado', 'ruim'], cancelada: ['Pagamento a ativar', 'aviso'] };

  // Plano Elevare Gestão: cobrança automática no cartão ou no Pix
  function htmlGestao(st, d, erro, pagaApp, preco) {
    const g = st.gestao;
    const cob = g.cobranca || {};
    const [selo, cor] = cob.cancela_em ? ['Cobrança encerrando', 'neutro'] : (SELO_GESTAO[cob.status] || ['Pagamento a ativar', 'aviso']);
    const valorPlano = Math.round(Number(g.valor || 0) * 100);
    const valorCob = cob.valor != null ? Math.round(Number(cob.valor) * 100) : valorPlano;
    let html = `<h3>💳 Assinatura e pagamentos <span class="as-sel ${cor}">${esc(selo)}</span></h3>`;
    html += `<div class="as-linha"><span class="l">Plano</span><span class="v">${esc(PLANO_GESTAO[g.plano] || 'Elevare Gestão')}</span></div>`;
    if (g.valor != null) html += `<div class="as-linha"><span class="l">Valor</span><span class="v">${brl(valorPlano)}/mês</span></div>`;

    if (cob.cancela_em) {
      html += `<div class="as-destaque"><div class="l">COBRANÇA ENCERRADA</div><div class="v">Vale até ${dataBR(cob.cancela_em)}</div><div class="s">Não haverá novas cobranças.</div></div>`;
    } else if (cob.status === 'ativa') {
      html += `<div class="as-destaque"><div class="l">PRÓXIMA COBRANÇA</div><div class="v">${brl(valorCob)}</div><div class="s">${cob.proxima ? 'Em ' + dataBR(cob.proxima) + ' · ' : ''}${cob.metodo === 'pix' ? 'Pix Automático' : 'débito automático no cartão'}</div></div>`;
    } else if (cob.status === 'atrasada') {
      html += `<div class="as-destaque ruim"><div class="l">PAGAMENTO ATRASADO</div><div class="v">${brl(valorCob)}</div><div class="s">Regularize para manter o atendimento em dia.</div></div>`;
    } else if (cob.status === 'pendente') {
      html += `<div class="as-destaque"><div class="l">CONFIRMANDO O PAGAMENTO</div><div class="v">${brl(valorCob)}</div><div class="s">Assim que a Stripe confirmar, aparece aqui.</div></div>`;
    } else {
      html += `<div class="as-destaque"><div class="l">ATIVE O PAGAMENTO</div><div class="v">${brl(valorPlano)}/mês</div><div class="s">No cartão de crédito ou no Pix Automático. A cobrança se repete todo mês.</div></div>`;
    }

    html += `<div class="as-sub2">FORMA DE PAGAMENTO</div>`;
    if (cob.detalhe && cob.status !== 'cancelada') {
      html += `<div class="as-cartao"><div class="ic">${cob.metodo === 'pix' ? 'Pix' : 'Cartão'}</div><div class="tx">${esc(cob.detalhe)}<small>${cob.metodo === 'pix' ? 'Débito mensal autorizado no app do banco' : 'Cartão de crédito'}</small></div></div>`;
    } else {
      html += `<div class="as-vazio">Nenhuma forma de pagamento cadastrada.</div>`;
    }

    html += htmlFaturas((d && d.faturas) || [], erro);

    html += `<div class="as-acoes">`;
    if (!cob.status || cob.status === 'cancelada') {
      html += `<button class="prim" onclick="elevareAssinatura.pagarGestao(this)">Pagar no cartão ou Pix · ${brl(valorPlano)}/mês</button>`;
    } else if (cob.status === 'atrasada') {
      html += `<button class="prim" onclick="elevareAssinatura.pagarGestao(this)">Regularizar o pagamento</button>`;
    } else {
      html += `<button onclick="elevareAssinatura.pagarGestao(this)">Trocar forma de pagamento ou ver recibos</button>`;
    }
    html += `</div>`;
    if (pagaApp) {
      html += d && d.cancela_em
        ? `<div class="as-nota">A assinatura do app termina em ${dataBR(d.cancela_em)}: o Gestão já inclui o app.</div>`
        : `<div class="as-nota">Ao ativar o pagamento do Gestão, a assinatura do app (${brl(preco)}/mês) termina no fim do período já pago.</div>`;
    }
    html += `<div class="as-nota">🔒 Pagamentos processados pela Stripe.</div>`;
    return html;
  }

  function renderPagamentos(el, st, d, erro) {
    const status = (d && d.status) || st.status || 'teste';
    const [rotulo, cor] = STATUS[status] || [status, 'neutro'];
    const preco = (d && d.preco) || 9900;
    const pagaApp = ['active', 'trialing', 'past_due', 'unpaid'].includes(status);
    let html;

    if (st.gestao) {
      el.innerHTML = htmlGestao(st, d, erro, pagaApp, preco);
      return;
    } else if (st.time && status !== 'cortesia' && !pagaApp) {
      html = `<h3>💳 Assinatura e pagamentos <span class="as-sel ok">Equipe</span></h3>`;
      html += `<div class="as-linha"><span class="l">Acesso</span><span class="v">Equipe Elevare · sem cobrança</span></div>`;
      el.innerHTML = html;
      return;
    } else {
      html = `<h3>💳 Assinatura e pagamentos <span class="as-sel ${cor}">${esc(rotulo)}</span></h3>`;
      html += `<div class="as-linha"><span class="l">Plano</span><span class="v">Elevare Completo · ${brl(preco)}/mês</span></div>`;
    }

    if (status === 'cortesia') {
      html += `<div class="as-linha"><span class="l">Cobrança</span><span class="v">Sem cobrança (conta cortesia)</span></div>`;
      el.innerHTML = html;
      return;
    }

    // Próxima cobrança / vencimento
    if (d && d.proxima) {
      html += `<div class="as-destaque"><div class="l">PRÓXIMA COBRANÇA</div><div class="v">${brl(d.proxima.valor)}</div><div class="s">Vencimento em ${dataBR(d.proxima.data)} · débito automático no cartão</div></div>`;
    } else if (d && d.cancela_em) {
      html += `<div class="as-destaque"><div class="l">ASSINATURA CANCELADA</div><div class="v">Acesso até ${dataBR(d.cancela_em)}</div><div class="s">Não haverá novas cobranças.</div></div>`;
    } else if (status === 'teste') {
      const fim = (d && d.trial_fim) || st.trial_fim;
      html += `<div class="as-destaque"><div class="l">TESTE GRÁTIS</div><div class="v">Até ${dataBR(fim)}</div><div class="s">Depois, ${brl(preco)}/mês no cartão. Assinando agora, a 1ª cobrança só acontece no fim do teste.</div></div>`;
    }

    // Forma de pagamento
    html += `<div class="as-sub2">FORMA DE PAGAMENTO</div>`;
    if (d && d.cartao) {
      const b = BANDEIRA[d.cartao.bandeira] || d.cartao.bandeira || 'Cartão';
      html += `<div class="as-cartao"><div class="ic">${esc(b)}</div><div class="tx">•••• ${esc(d.cartao.final)}<small>Cartão de crédito · validade ${esc(d.cartao.validade)}</small></div><button onclick="elevareAssinatura.gerenciar(this)">Trocar</button></div>`;
    } else {
      html += `<div class="as-vazio">Nenhum cartão cadastrado. A assinatura mensal é cobrada automaticamente no cartão de crédito.</div>`;
    }

    // Faturas
    const faturas = (d && d.faturas) || [];
    html += htmlFaturas(faturas, erro);

    // Ações
    html += `<div class="as-acoes">`;
    if (!pagaApp && !st.gestao) html += `<button class="prim" onclick="elevareAssinatura.assinar(this)">Assinar · ${brl(preco)}/mês</button>`;
    if (d && (d.cartao || faturas.length)) html += `<button onclick="elevareAssinatura.gerenciar(this)">Trocar cartão, ver recibos ou cancelar</button>`;
    html += `</div>`;
    html += `<div class="as-nota">🔒 Pagamentos processados pela Stripe. Faturas em aberto podem ser pagas pelo botão "Pagar".</div>`;
    el.innerHTML = html;
  }

  function ajustarAbaEmpresa(st) {
    const plano = $('empPlanoDisplay');
    if (plano) {
      if (st.status === 'cortesia') plano.textContent = '⭐ Cortesia';
      else if (st.gestao) plano.textContent = '🤝 ' + (PLANO_GESTAO[st.gestao.plano] || 'Elevare Gestão');
      else if (st.assinante) plano.textContent = `⭐ Mensal ${PRECO_TXT}`;
      else if (st.time) plano.textContent = '👥 Equipe Elevare';
      else plano.textContent = `🎁 Teste grátis (${st.dias_teste} dia${st.dias_teste === 1 ? '' : 's'})`;
    }
    carregarPagamentos();
    // Atualiza ao abrir a aba Empresa
    const nav = [...document.querySelectorAll('.bottom-nav .nav-item')].find((n) => /goTo\('empresa'/.test(n.getAttribute('onclick') || ''));
    if (nav && !nav.dataset.asLigado) {
      nav.dataset.asLigado = '1';
      nav.addEventListener('click', () => carregarPagamentos());
    }
    // O "Adicionar outra empresa" e o texto "Disponível no Plano Pro" não se aplicam ao plano único
    const add = document.querySelector('#page-empresa .btn-add-empresa');
    if (add) {
      add.style.display = 'none';
      const aviso = add.nextElementSibling;
      if (aviso && /Plano Pro/i.test(aviso.textContent)) aviso.style.display = 'none';
    }
  }

  // ---------- Liga no início do app ----------
  montar();

  if (typeof window.startApp === 'function') {
    const startAnterior = window.startApp;
    window.startApp = async function () {
      const args = arguments;
      if (voltouDoPagamento === 'ok') {
        const st0 = await statusAcesso();
        if (!(st0 && st0.liberado && st0.assinante)) {
          await aguardarConfirmacao();
          return;
        }
        history.replaceState(null, '', '/');
      }
      const st = await statusAcesso();
      if (st && st.liberado === false) {
        mostrarBloqueio(st);
        if (voltouDoPagamento === 'cancelada') history.replaceState(null, '', '/');
        return;
      }
      esconderTela();
      const r = startAnterior.apply(this, args);
      if (st) {
        mostrarBannerTeste(st);
        if (voltouDoGestao !== 'ok') mostrarAvisoGestao(st);
        ajustarAbaEmpresa(st);
        if (voltouDoGestao === 'ok' && st.gestao) aguardarCobrancaGestao();
      }
      if (voltouDoPagamento || voltouDoGestao) history.replaceState(null, '', '/');
      return r;
    };
  }

  window.elevareAssinatura = { assinar, gerenciar, verificar, sair, pagarGestao, status: () => ultimoStatus };
})();
