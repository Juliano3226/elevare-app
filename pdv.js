/* =====================================================================
   ELEVARE — Módulo de Caixa (PDV) e Produtos
   Arquivo independente: adiciona as abas "Caixa" e "Produtos" ao app.
   Depende do index.html já ter carregado: supa, currentUser, transactions,
   updateKPIs, renderTransactions, renderChart, showLoading, hideLoading.
   ===================================================================== */
(function () {
  'use strict';

  // ---------- Estado ----------
  const S = {
    produtos: [],
    sessao: null,
    vendas: [],
    movimentos: [],
    carrinho: [],
    forma: 'dinheiro',
    busca: '',
    buscaProd: '',
    editId: null,
    estoqueId: null,
    movTipo: 'sangria',
    iniciado: false
  };

  const FORMAS = {
    dinheiro: '💵 Dinheiro',
    pix: '⚡ Pix',
    credito: '💳 Crédito',
    debito: '💳 Débito'
  };

  // ---------- Utilidades ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const brl = (v) => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const qtdFmt = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

  // Aceita "12,50", "1.234,56", "12.5" e números
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    let s = String(v == null ? '' : v).trim().replace(/[R$\s]/g, '');
    if (!s) return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    const n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  function loading(on, txt) {
    if (on && typeof showLoading === 'function') showLoading(txt || 'Aguarde...');
    if (!on && typeof hideLoading === 'function') hideLoading();
  }

  function toast(msg, tipo) {
    const t = document.createElement('div');
    t.className = 'pdv-toast ' + (tipo || 'ok');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3200);
  }

  function erro(e, prefixo) {
    const msg = (e && (e.message || e.error_description)) || String(e);
    toast((prefixo ? prefixo + ': ' : '') + msg, 'erro');
    console.error('[PDV]', e);
  }

  function userId() {
    return (typeof currentUser !== 'undefined' && currentUser) ? currentUser.id : null;
  }

  function atualizarFinancas(tx) {
    try {
      if (tx && typeof transactions !== 'undefined') transactions.unshift(tx);
      if (typeof updateKPIs === 'function') updateKPIs();
      if (typeof renderTransactions === 'function') renderTransactions();
      if (typeof renderChart === 'function') renderChart();
    } catch (e) { console.error('[PDV] atualizar finanças', e); }
  }

  // ---------- CSS ----------
  const CSS = `
  .bottom-nav .nav-item{padding:4px 4px;flex:1;min-width:0;}
  .bottom-nav .nav-label{font-size:8px;letter-spacing:.5px;white-space:nowrap;}
  .bottom-nav .nav-icon{font-size:20px;}
  .pdv-card{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:16px;margin-bottom:14px;}
  .pdv-row{display:flex;align-items:center;justify-content:space-between;gap:10px;}
  .pdv-muted{font-size:12px;color:var(--gray);}
  .pdv-status{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--gray);margin-bottom:14px;}
  .pdv-dot{width:8px;height:8px;border-radius:50%;background:var(--success);box-shadow:0 0 8px var(--success);}
  .pdv-search{position:relative;margin-bottom:12px;}
  .pdv-search .form-input{padding-left:40px;}
  .pdv-search span{position:absolute;left:14px;top:50%;transform:translateY(-50%);font-size:15px;opacity:.7;}
  .pdv-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:16px;}
  .pdv-prod-btn{background:rgba(255,255,255,.04);border:1px solid var(--border);border-radius:12px;padding:10px;text-align:left;color:var(--white);font-family:'DM Sans',sans-serif;cursor:pointer;min-height:64px;}
  .pdv-prod-btn:active{background:rgba(201,168,76,.12);}
  .pdv-prod-btn .n{font-size:12px;font-weight:600;line-height:1.3;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;}
  .pdv-prod-btn .p{font-size:13px;color:var(--gold);margin-top:4px;font-weight:600;}
  .pdv-prod-btn .e{font-size:10px;color:var(--gray);}
  .pdv-prod-btn .e.baixo{color:var(--danger);}
  .pdv-cart-item{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.06);}
  .pdv-cart-item:last-child{border-bottom:none;}
  .pdv-cart-info{flex:1;min-width:0;}
  .pdv-cart-name{font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .pdv-cart-sub{font-size:11px;color:var(--gray);}
  .pdv-qty{display:flex;align-items:center;gap:6px;}
  .pdv-qty button{width:28px;height:28px;border-radius:8px;border:1px solid var(--border);background:rgba(255,255,255,.05);color:var(--gold);font-size:16px;cursor:pointer;line-height:1;}
  .pdv-qty .v{min-width:30px;text-align:center;font-size:13px;font-weight:600;cursor:pointer;text-decoration:underline dotted rgba(201,168,76,.5);}
  .pdv-cart-total{font-size:13px;font-weight:600;min-width:72px;text-align:right;}
  .pdv-rm{background:none;border:none;color:var(--danger);font-size:16px;cursor:pointer;padding:4px;}
  .pdv-totals{display:flex;flex-direction:column;gap:8px;margin-top:6px;}
  .pdv-totals .pdv-row{font-size:13px;}
  .pdv-total-big{font-family:'Cormorant Garamond',serif;font-size:34px;font-weight:600;color:var(--gold);}
  .pdv-inline-input{width:110px;background:rgba(255,255,255,.05);border:1px solid var(--border);border-radius:10px;padding:8px 10px;color:var(--white);font-family:'DM Sans',sans-serif;font-size:13px;text-align:right;outline:none;}
  .pdv-inline-input:focus{border-color:var(--gold);}
  .pdv-formas{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin:12px 0;}
  .pdv-forma{background:rgba(255,255,255,.04);border:1px solid var(--border);border-radius:12px;padding:12px;color:var(--white);font-family:'DM Sans',sans-serif;font-size:13px;cursor:pointer;}
  .pdv-forma.sel{background:rgba(201,168,76,.18);border-color:var(--gold);color:var(--gold);font-weight:600;}
  .pdv-actions{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:16px;}
  .pdv-act{background:rgba(255,255,255,.04);border:1px solid var(--border);border-radius:12px;padding:12px 6px;color:var(--white);font-family:'DM Sans',sans-serif;font-size:12px;cursor:pointer;}
  .pdv-act.danger{color:var(--danger);border-color:rgba(231,76,60,.3);}
  .pdv-empty{text-align:center;padding:24px 10px;color:var(--gray);font-size:13px;}
  .pdv-empty .i{font-size:34px;margin-bottom:8px;}
  .pdv-list-item{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:12px 14px;margin-bottom:10px;}
  .pdv-list-item .t{font-size:14px;font-weight:600;}
  .pdv-badge{display:inline-block;font-size:10px;padding:2px 8px;border-radius:10px;background:rgba(201,168,76,.12);color:var(--gold);margin-left:6px;vertical-align:middle;}
  .pdv-badge.red{background:rgba(231,76,60,.15);color:var(--danger);}
  .pdv-badge.green{background:rgba(46,204,113,.15);color:var(--success);}
  .pdv-mini-btns{display:flex;gap:8px;margin-top:10px;}
  .pdv-mini-btns button{flex:1;background:rgba(201,168,76,.08);border:1px solid var(--border);border-radius:10px;padding:8px;color:var(--gold);font-family:'DM Sans',sans-serif;font-size:12px;cursor:pointer;}
  .pdv-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;}
  .pdv-stat{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:10px;}
  .pdv-stat .l{font-size:9px;letter-spacing:1px;color:var(--gray);text-transform:uppercase;}
  .pdv-stat .v{font-size:14px;font-weight:600;margin-top:4px;}
  .pdv-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;}
  .pdv-head .section-title{margin-bottom:0;}
  .pdv-btn-sm{background:linear-gradient(135deg,var(--gold),var(--gold2));border:none;border-radius:10px;padding:8px 14px;color:var(--navy);font-family:'DM Sans',sans-serif;font-size:12px;font-weight:700;cursor:pointer;}
  .pdv-modal{max-height:92vh;overflow-y:auto;}
  .pdv-modal::-webkit-scrollbar{display:none;}
  .pdv-two{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
  .pdv-hint{font-size:11px;color:var(--gray);margin-top:6px;}
  .pdv-resumo-row{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.05);font-size:13px;}
  .pdv-resumo-row.total{font-weight:700;color:var(--gold);border-bottom:none;}
  .pdv-check{display:flex;align-items:center;gap:10px;font-size:13px;margin:6px 0 14px;}
  .pdv-check input{width:18px;height:18px;accent-color:var(--gold);}
  .pdv-toast{position:fixed;left:16px;right:16px;bottom:96px;z-index:400;background:var(--navy3);border:1px solid var(--gold);color:var(--white);border-radius:14px;padding:14px 16px;font-size:13px;box-shadow:0 8px 30px rgba(0,0,0,.4);opacity:0;transform:translateY(10px);transition:all .25s;}
  .pdv-toast.show{opacity:1;transform:translateY(0);}
  .pdv-toast.erro{border-color:var(--danger);}
  .pdv-troco{font-size:13px;color:var(--success);font-weight:600;}
  .pdv-troco.falta{color:var(--danger);}
  `;

  // ---------- HTML das páginas ----------
  const HTML_CAIXA = `
  <div class="page" id="page-caixa">
    <div id="pdvFechado" style="display:none">
      <div class="section-title">Caixa</div>
      <div class="pdv-card" style="text-align:center;padding:26px 18px;">
        <div style="font-size:40px;margin-bottom:8px;">🧾</div>
        <div style="font-family:'Cormorant Garamond',serif;font-size:22px;font-weight:600;margin-bottom:6px;">Caixa fechado</div>
        <div class="pdv-muted" style="margin-bottom:18px;">Informe quanto dinheiro tem na gaveta para começar a vender.</div>
        <div class="form-group" style="text-align:left;">
          <label class="form-label">Valor inicial em dinheiro (R$)</label>
          <input type="text" inputmode="decimal" class="form-input" id="pdvValorAbertura" placeholder="0,00">
        </div>
        <button class="btn-primary" onclick="pdv.abrirCaixa()">Abrir caixa</button>
      </div>
      <div id="pdvSemProdutos" class="pdv-card" style="display:none;">
        <div class="pdv-muted">Você ainda não tem produtos cadastrados. Cadastre na aba <strong style="color:var(--gold)">Produtos</strong> antes de vender.</div>
      </div>
    </div>

    <div id="pdvAberto" style="display:none">
      <div class="pdv-status"><div class="pdv-dot"></div><span id="pdvStatusTxt">Caixa aberto</span></div>

      <div class="pdv-search">
        <span>🔍</span>
        <input type="text" class="form-input" id="pdvBusca" placeholder="Buscar nome, SKU ou código de barras" autocomplete="off"
          oninput="pdv.onBusca(this.value)" onkeydown="pdv.onBuscaKey(event)">
      </div>
      <div class="pdv-grid" id="pdvResultados"></div>

      <div class="section-title">Venda atual</div>
      <div class="pdv-card">
        <div id="pdvCarrinho"></div>
        <div class="pdv-totals" id="pdvTotais" style="display:none">
          <div class="pdv-row"><span class="pdv-muted">Subtotal</span><span id="pdvSubtotal">R$ 0,00</span></div>
          <div class="pdv-row"><span class="pdv-muted">Desconto (R$)</span>
            <input type="text" inputmode="decimal" class="pdv-inline-input" id="pdvDesconto" placeholder="0,00" oninput="pdv.renderTotais()"></div>
          <div class="pdv-row" style="margin-top:4px;"><span style="font-size:12px;letter-spacing:2px;color:var(--gray);text-transform:uppercase;">Total</span>
            <span class="pdv-total-big" id="pdvTotal">R$ 0,00</span></div>

          <div class="pdv-formas" id="pdvFormas"></div>

          <div id="pdvDinheiroBox">
            <div class="pdv-row"><span class="pdv-muted">Valor recebido (R$)</span>
              <input type="text" inputmode="decimal" class="pdv-inline-input" id="pdvRecebido" placeholder="0,00" oninput="pdv.renderTotais()"></div>
            <div class="pdv-row" style="margin-top:8px;"><span class="pdv-muted">Troco</span><span class="pdv-troco" id="pdvTroco">—</span></div>
          </div>

          <button class="btn-primary" id="pdvBtnFinalizar" onclick="pdv.finalizarVenda()" style="margin-top:14px;">Finalizar venda</button>
          <button class="btn-cancel" onclick="pdv.limparCarrinho()">Cancelar venda</button>
        </div>
      </div>

      <div class="pdv-actions">
        <button class="pdv-act" onclick="pdv.abrirMov('sangria')">➖ Sangria</button>
        <button class="pdv-act" onclick="pdv.abrirMov('suprimento')">➕ Suprimento</button>
        <button class="pdv-act danger" onclick="pdv.abrirFechamento()">🔒 Fechar caixa</button>
      </div>

      <div class="section-title">Vendas deste caixa</div>
      <div id="pdvVendas"></div>
    </div>
  </div>`;

  const HTML_PRODUTOS = `
  <div class="page" id="page-produtos">
    <div class="pdv-head">
      <div class="section-title">Produtos</div>
      <button class="pdv-btn-sm" onclick="pdv.abrirProduto()">+ Novo produto</button>
    </div>
    <div class="pdv-stats">
      <div class="pdv-stat"><div class="l">Produtos</div><div class="v" id="prodStatQtd">0</div></div>
      <div class="pdv-stat"><div class="l">Estoque baixo</div><div class="v" id="prodStatBaixo" style="color:var(--danger)">0</div></div>
      <div class="pdv-stat"><div class="l">Valor (custo)</div><div class="v" id="prodStatValor" style="font-size:12px">R$ 0</div></div>
    </div>
    <div class="pdv-search">
      <span>🔍</span>
      <input type="text" class="form-input" id="prodBusca" placeholder="Buscar produto ou SKU" autocomplete="off" oninput="pdv.onBuscaProd(this.value)">
    </div>
    <div id="prodLista"></div>
  </div>`;

  const HTML_MODAIS = `
  <!-- MODAL PRODUTO -->
  <div class="modal-overlay" id="pdvModalProduto">
    <div class="modal pdv-modal">
      <div class="modal-title" id="pdvProdTitulo">Novo produto</div>
      <div class="form-group">
        <label class="form-label">Nome do produto *</label>
        <input type="text" class="form-input" id="pfNome" placeholder="Ex: Refrigerante lata 350ml">
      </div>
      <div class="pdv-two">
        <div class="form-group">
          <label class="form-label">SKU</label>
          <input type="text" class="form-input" id="pfSku" placeholder="Automático">
        </div>
        <div class="form-group">
          <label class="form-label">Unidade</label>
          <select class="form-input form-select" id="pfUnidade">
            <option value="un">Unidade</option><option value="kg">Quilo (kg)</option>
            <option value="l">Litro (l)</option><option value="m">Metro (m)</option>
            <option value="cx">Caixa</option><option value="pct">Pacote</option>
          </select>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Código de barras</label>
        <input type="text" class="form-input" id="pfBarras" placeholder="Opcional" inputmode="numeric">
      </div>
      <div class="form-group">
        <label class="form-label">Categoria</label>
        <input type="text" class="form-input" id="pfCategoria" placeholder="Ex: Bebidas" list="pdvCategorias">
        <datalist id="pdvCategorias"></datalist>
      </div>
      <div class="pdv-two">
        <div class="form-group">
          <label class="form-label">Preço de custo</label>
          <input type="text" inputmode="decimal" class="form-input" id="pfCusto" placeholder="0,00" oninput="pdv.renderMargem()">
        </div>
        <div class="form-group">
          <label class="form-label">Preço de venda *</label>
          <input type="text" inputmode="decimal" class="form-input" id="pfVenda" placeholder="0,00" oninput="pdv.renderMargem()">
        </div>
      </div>
      <div class="pdv-hint" id="pfMargem" style="margin:-6px 0 14px;"></div>
      <div class="pdv-two">
        <div class="form-group">
          <label class="form-label">Estoque atual</label>
          <input type="text" inputmode="decimal" class="form-input" id="pfEstoque" placeholder="0">
        </div>
        <div class="form-group">
          <label class="form-label">Estoque mínimo</label>
          <input type="text" inputmode="decimal" class="form-input" id="pfMinimo" placeholder="0">
        </div>
      </div>
      <button class="btn-primary" onclick="pdv.salvarProduto()">Salvar produto</button>
      <button class="btn-cancel" id="pfBtnExcluir" style="color:var(--danger);border-color:rgba(231,76,60,.3);display:none" onclick="pdv.excluirProduto()">Excluir produto</button>
      <button class="btn-cancel" onclick="pdv.fechar('pdvModalProduto')">Cancelar</button>
    </div>
  </div>

  <!-- MODAL ESTOQUE -->
  <div class="modal-overlay" id="pdvModalEstoque">
    <div class="modal pdv-modal">
      <div class="modal-title">Movimentar estoque</div>
      <div class="pdv-muted" id="peNome" style="text-align:center;margin:-10px 0 16px;"></div>
      <div class="form-group">
        <label class="form-label">Tipo</label>
        <select class="form-input form-select" id="peTipo" onchange="pdv.renderEstoqueModal()">
          <option value="entrada">Entrada (compra / reposição)</option>
          <option value="saida">Saída (perda / uso interno)</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Quantidade</label>
        <input type="text" inputmode="decimal" class="form-input" id="peQtd" placeholder="0" oninput="pdv.renderEstoqueModal()">
      </div>
      <div id="peCompraBox">
        <label class="pdv-check"><input type="checkbox" id="peLancar" onchange="pdv.renderEstoqueModal()"> Lançar a compra como saída em Finanças</label>
        <div class="form-group" id="peValorBox" style="display:none">
          <label class="form-label">Valor pago (R$)</label>
          <input type="text" inputmode="decimal" class="form-input" id="peValor" placeholder="0,00">
        </div>
      </div>
      <button class="btn-primary" onclick="pdv.salvarEstoque()">Confirmar</button>
      <button class="btn-cancel" onclick="pdv.fechar('pdvModalEstoque')">Cancelar</button>
    </div>
  </div>

  <!-- MODAL SANGRIA / SUPRIMENTO -->
  <div class="modal-overlay" id="pdvModalMov">
    <div class="modal pdv-modal">
      <div class="modal-title" id="pmTitulo">Sangria</div>
      <div class="pdv-muted" id="pmDesc" style="text-align:center;margin:-10px 0 16px;"></div>
      <div class="form-group">
        <label class="form-label">Valor (R$)</label>
        <input type="text" inputmode="decimal" class="form-input" id="pmValor" placeholder="0,00">
      </div>
      <div class="form-group">
        <label class="form-label">Motivo</label>
        <input type="text" class="form-input" id="pmMotivo" placeholder="Opcional">
      </div>
      <button class="btn-primary" onclick="pdv.salvarMov()">Confirmar</button>
      <button class="btn-cancel" onclick="pdv.fechar('pdvModalMov')">Cancelar</button>
    </div>
  </div>

  <!-- MODAL FECHAR CAIXA -->
  <div class="modal-overlay" id="pdvModalFechar">
    <div class="modal pdv-modal">
      <div class="modal-title">Fechar caixa</div>
      <div id="pfcResumo"></div>
      <div class="form-group" style="margin-top:16px;">
        <label class="form-label">Dinheiro contado na gaveta (R$)</label>
        <input type="text" inputmode="decimal" class="form-input" id="pfcContado" placeholder="0,00" oninput="pdv.renderDiferenca()">
      </div>
      <div class="pdv-resumo-row total" id="pfcDiferenca" style="display:none"></div>
      <button class="btn-primary" onclick="pdv.fecharCaixa()">Confirmar fechamento</button>
      <button class="btn-cancel" onclick="pdv.fechar('pdvModalFechar')">Voltar</button>
    </div>
  </div>`;

  // ---------- Montagem na tela ----------
  function montar() {
    if ($('page-caixa')) return;

    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    const content = document.querySelector('#app .content');
    if (content) content.insertAdjacentHTML('beforeend', HTML_CAIXA + HTML_PRODUTOS);

    document.body.insertAdjacentHTML('beforeend', HTML_MODAIS);

    // Abas novas: Início | Caixa | Produtos | Finanças | Assistente | Empresa
    const nav = document.querySelector('.bottom-nav');
    if (nav) {
      const items = nav.querySelectorAll('.nav-item');
      const ref = items[1] || null; // antes de "Finanças"
      const mk = (page, icon, label) => {
        const d = document.createElement('div');
        d.className = 'nav-item';
        d.setAttribute('onclick', `goTo('${page}',this);pdv.aoAbrir('${page}')`);
        d.innerHTML = `<div class="nav-icon">${icon}</div><div class="nav-label">${label}</div>`;
        return d;
      };
      nav.insertBefore(mk('caixa', '🧾', 'Caixa'), ref);
      nav.insertBefore(mk('produtos', '📦', 'Produtos'), ref);
    }

    // Fecha modal ao tocar fora
    ['pdvModalProduto', 'pdvModalEstoque', 'pdvModalMov', 'pdvModalFechar'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('click', (e) => { if (e.target === el) el.classList.remove('show'); });
    });

    renderFormas();
  }

  // ---------- Carregamento de dados ----------
  async function carregarProdutos() {
    const uid = userId();
    if (!uid) return;
    const { data, error } = await supa.from('products').select('*')
      .eq('user_id', uid).eq('ativo', true).order('nome', { ascending: true });
    if (error) throw error;
    S.produtos = data || [];
  }

  async function carregarSessao() {
    const uid = userId();
    if (!uid) return;
    const { data, error } = await supa.from('cash_sessions').select('*')
      .eq('user_id', uid).eq('status', 'aberto')
      .order('aberto_em', { ascending: false }).limit(1);
    if (error) throw error;
    S.sessao = (data && data[0]) || null;
    S.vendas = [];
    S.movimentos = [];
    if (S.sessao) {
      const [v, m] = await Promise.all([
        supa.from('sales').select('*').eq('session_id', S.sessao.id).eq('status', 'concluida').order('created_at', { ascending: false }),
        supa.from('cash_movements').select('*').eq('session_id', S.sessao.id).order('created_at', { ascending: false })
      ]);
      if (v.error) throw v.error;
      if (m.error) throw m.error;
      S.vendas = v.data || [];
      S.movimentos = m.data || [];
    }
  }

  async function init() {
    montar();
    if (!userId()) return;
    try {
      await Promise.all([carregarProdutos(), carregarSessao()]);
      S.iniciado = true;
    } catch (e) {
      if (e && /relation|does not exist|schema cache/i.test(e.message || '')) {
        toast('Módulo de caixa ainda não configurado no banco. Rode o SQL no Supabase.', 'erro');
      } else {
        erro(e, 'Erro ao carregar caixa');
      }
    }
    renderTudo();
  }

  function renderTudo() {
    renderCaixa();
    renderProdutos();
  }

  // ===================================================================
  //  CAIXA
  // ===================================================================
  function renderCaixa() {
    const aberto = !!S.sessao;
    $('pdvFechado').style.display = aberto ? 'none' : 'block';
    $('pdvAberto').style.display = aberto ? 'block' : 'none';
    $('pdvSemProdutos').style.display = (!aberto && S.produtos.length === 0) ? 'block' : 'none';
    if (!aberto) return;

    const hora = new Date(S.sessao.aberto_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const totalVendas = S.vendas.reduce((s, v) => s + Number(v.total), 0);
    $('pdvStatusTxt').textContent = `Caixa aberto às ${hora} · ${S.vendas.length} venda(s) · ${brl(totalVendas)}`;

    renderResultados();
    renderCarrinho();
    renderVendas();
  }

  function buscarProdutos(termo) {
    const t = String(termo || '').trim().toLowerCase();
    if (!t) return S.produtos.slice(0, 8);
    return S.produtos.filter((p) =>
      (p.nome || '').toLowerCase().includes(t) ||
      (p.sku || '').toLowerCase().includes(t) ||
      (p.codigo_barras || '').toLowerCase() === t ||
      (p.categoria || '').toLowerCase().includes(t)
    ).slice(0, 12);
  }

  function renderResultados() {
    const box = $('pdvResultados');
    if (!S.produtos.length) {
      box.innerHTML = `<div class="pdv-empty" style="grid-column:span 2"><div class="i">📦</div>Nenhum produto cadastrado.<br>Cadastre na aba Produtos.</div>`;
      return;
    }
    const lista = buscarProdutos(S.busca);
    if (!lista.length) {
      box.innerHTML = `<div class="pdv-empty" style="grid-column:span 2">Nenhum produto encontrado.</div>`;
      return;
    }
    box.innerHTML = lista.map((p) => {
      const baixo = Number(p.estoque) <= Number(p.estoque_minimo);
      return `<button class="pdv-prod-btn" onclick="pdv.addCarrinho('${p.id}')">
        <div class="n">${esc(p.nome)}</div>
        <div class="p">${brl(p.preco_venda)}</div>
        <div class="e ${baixo ? 'baixo' : ''}">Estoque: ${qtdFmt(p.estoque)} ${esc(p.unidade)}</div>
      </button>`;
    }).join('');
  }

  function onBusca(v) { S.busca = v; renderResultados(); }

  function onBuscaKey(e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const t = String(S.busca || '').trim().toLowerCase();
    if (!t) return;
    // Leitor de código de barras: código exato ou SKU exato
    let p = S.produtos.find((x) => (x.codigo_barras || '').toLowerCase() === t || (x.sku || '').toLowerCase() === t);
    if (!p) {
      const lista = buscarProdutos(t);
      if (lista.length === 1) p = lista[0];
    }
    if (p) {
      addCarrinho(p.id);
      S.busca = '';
      $('pdvBusca').value = '';
      renderResultados();
    } else {
      toast('Produto não encontrado.', 'erro');
    }
  }

  function addCarrinho(id) {
    const p = S.produtos.find((x) => x.id === id);
    if (!p) return;
    const item = S.carrinho.find((i) => i.id === id);
    if (item) item.qtd = round2(item.qtd + 1);
    else S.carrinho.push({ id: p.id, nome: p.nome, preco: Number(p.preco_venda), unidade: p.unidade, qtd: 1 });
    const noCarrinho = (item ? item.qtd : 1);
    if (noCarrinho > Number(p.estoque)) toast(`Atenção: estoque de "${p.nome}" é ${qtdFmt(p.estoque)}.`, 'erro');
    renderCarrinho();
  }

  function alterarQtd(id, delta) {
    const item = S.carrinho.find((i) => i.id === id);
    if (!item) return;
    item.qtd = round2(item.qtd + delta);
    if (item.qtd <= 0) S.carrinho = S.carrinho.filter((i) => i.id !== id);
    renderCarrinho();
  }

  function editarQtd(id) {
    const item = S.carrinho.find((i) => i.id === id);
    if (!item) return;
    const v = prompt(`Quantidade de "${item.nome}" (${item.unidade}):`, String(item.qtd).replace('.', ','));
    if (v === null) return;
    const q = round2(num(v));
    if (q <= 0) S.carrinho = S.carrinho.filter((i) => i.id !== id);
    else item.qtd = q;
    renderCarrinho();
  }

  function removerItem(id) {
    S.carrinho = S.carrinho.filter((i) => i.id !== id);
    renderCarrinho();
  }

  function limparCarrinho() {
    if (S.carrinho.length && !confirm('Cancelar esta venda e limpar os itens?')) return;
    resetVenda();
  }

  function resetVenda() {
    S.carrinho = [];
    S.forma = 'dinheiro';
    if ($('pdvDesconto')) $('pdvDesconto').value = '';
    if ($('pdvRecebido')) $('pdvRecebido').value = '';
    renderFormas();
    renderCarrinho();
  }

  function subtotalCarrinho() {
    return round2(S.carrinho.reduce((s, i) => s + round2(i.qtd * i.preco), 0));
  }

  function renderCarrinho() {
    const box = $('pdvCarrinho');
    if (!box) return;
    if (!S.carrinho.length) {
      box.innerHTML = `<div class="pdv-empty"><div class="i">🛒</div>Toque em um produto acima<br>ou passe o código de barras.</div>`;
      $('pdvTotais').style.display = 'none';
      return;
    }
    box.innerHTML = S.carrinho.map((i) => `
      <div class="pdv-cart-item">
        <div class="pdv-cart-info">
          <div class="pdv-cart-name">${esc(i.nome)}</div>
          <div class="pdv-cart-sub">${brl(i.preco)} / ${esc(i.unidade)}</div>
        </div>
        <div class="pdv-qty">
          <button onclick="pdv.alterarQtd('${i.id}',-1)">−</button>
          <span class="v" onclick="pdv.editarQtd('${i.id}')">${qtdFmt(i.qtd)}</span>
          <button onclick="pdv.alterarQtd('${i.id}',1)">+</button>
        </div>
        <div class="pdv-cart-total">${brl(i.qtd * i.preco)}</div>
        <button class="pdv-rm" onclick="pdv.removerItem('${i.id}')" title="Remover">✕</button>
      </div>`).join('');
    $('pdvTotais').style.display = 'flex';
    renderTotais();
  }

  function calcTotais() {
    const sub = subtotalCarrinho();
    const desc = Math.min(Math.max(round2(num($('pdvDesconto').value)), 0), sub);
    const total = round2(sub - desc);
    const recebido = round2(num($('pdvRecebido').value));
    return { sub, desc, total, recebido };
  }

  function renderTotais() {
    const { sub, total, recebido } = calcTotais();
    $('pdvSubtotal').textContent = brl(sub);
    $('pdvTotal').textContent = brl(total);
    $('pdvDinheiroBox').style.display = S.forma === 'dinheiro' ? 'block' : 'none';
    const troco = $('pdvTroco');
    if (S.forma === 'dinheiro' && recebido > 0) {
      const dif = round2(recebido - total);
      troco.textContent = dif >= 0 ? brl(dif) : 'Faltam ' + brl(-dif);
      troco.className = 'pdv-troco' + (dif < 0 ? ' falta' : '');
    } else {
      troco.textContent = '—';
      troco.className = 'pdv-troco';
    }
  }

  function renderFormas() {
    const box = $('pdvFormas');
    if (!box) return;
    box.innerHTML = Object.keys(FORMAS).map((f) =>
      `<button class="pdv-forma ${S.forma === f ? 'sel' : ''}" onclick="pdv.setForma('${f}')">${FORMAS[f]}</button>`
    ).join('');
  }

  function setForma(f) {
    S.forma = f;
    renderFormas();
    renderTotais();
  }

  let finalizando = false;
  async function finalizarVenda() {
    if (finalizando) return;
    if (!S.sessao) { toast('Abra o caixa primeiro.', 'erro'); return; }
    if (!S.carrinho.length) { toast('Adicione produtos à venda.', 'erro'); return; }

    const { desc, total, recebido } = calcTotais();
    if (S.forma === 'dinheiro' && recebido > 0 && recebido < total) {
      toast('Valor recebido menor que o total.', 'erro');
      return;
    }

    finalizando = true;
    $('pdvBtnFinalizar').disabled = true;
    loading(true, 'Registrando venda...');
    try {
      const { data, error } = await supa.rpc('finalizar_venda', {
        p_session_id: S.sessao.id,
        p_itens: S.carrinho.map((i) => ({ product_id: i.id, quantidade: i.qtd })),
        p_desconto: desc,
        p_forma: S.forma,
        p_valor_recebido: S.forma === 'dinheiro' && recebido > 0 ? recebido : null
      });
      if (error) throw error;

      // Atualiza estoque local
      S.carrinho.forEach((i) => {
        const p = S.produtos.find((x) => x.id === i.id);
        if (p) p.estoque = round2(Number(p.estoque) - i.qtd);
      });

      S.vendas.unshift({
        id: data.sale_id,
        total: data.total,
        desconto: data.desconto,
        forma_pagamento: S.forma,
        valor_recebido: S.forma === 'dinheiro' && recebido > 0 ? recebido : null,
        created_at: new Date().toISOString(),
        _itens: S.carrinho.reduce((s, i) => s + i.qtd, 0)
      });

      atualizarFinancas(data.transaction);

      const troco = (S.forma === 'dinheiro' && recebido > 0) ? round2(recebido - Number(data.total)) : 0;
      toast('✅ Venda de ' + brl(data.total) + ' registrada' + (troco > 0 ? ' · Troco ' + brl(troco) : ''));
      resetVenda();
      renderCaixa();
      renderProdutos();
    } catch (e) {
      erro(e, 'Não foi possível finalizar');
    } finally {
      loading(false);
      finalizando = false;
      if ($('pdvBtnFinalizar')) $('pdvBtnFinalizar').disabled = false;
    }
  }

  function renderVendas() {
    const box = $('pdvVendas');
    if (!S.vendas.length) {
      box.innerHTML = `<div class="pdv-empty">Nenhuma venda neste caixa ainda.</div>`;
      return;
    }
    box.innerHTML = S.vendas.slice(0, 20).map((v) => {
      const h = new Date(v.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      return `<div class="pdv-list-item pdv-row">
        <div><div class="t">${brl(v.total)}</div>
          <div class="pdv-muted">${h} · ${FORMAS[v.forma_pagamento] || esc(v.forma_pagamento)}${Number(v.desconto) > 0 ? ' · desc. ' + brl(v.desconto) : ''}</div></div>
      </div>`;
    }).join('');
  }

  async function abrirCaixa() {
    const uid = userId();
    if (!uid) return;
    const valor = round2(num($('pdvValorAbertura').value));
    if (valor < 0) { toast('Valor inválido.', 'erro'); return; }
    loading(true, 'Abrindo caixa...');
    try {
      const { data, error } = await supa.from('cash_sessions')
        .insert({ user_id: uid, valor_abertura: valor, status: 'aberto' })
        .select().single();
      if (error) throw error;
      S.sessao = data;
      S.vendas = [];
      S.movimentos = [];
      $('pdvValorAbertura').value = '';
      toast('Caixa aberto com ' + brl(valor));
      renderCaixa();
    } catch (e) {
      erro(e, 'Erro ao abrir caixa');
    } finally {
      loading(false);
    }
  }

  // ---------- Sangria / Suprimento ----------
  function abrirMov(tipo) {
    S.movTipo = tipo;
    $('pmTitulo').textContent = tipo === 'sangria' ? '➖ Sangria' : '➕ Suprimento';
    $('pmDesc').textContent = tipo === 'sangria'
      ? 'Retirada de dinheiro da gaveta (ex.: levar ao cofre ou banco).'
      : 'Colocar dinheiro na gaveta (ex.: reforço de troco).';
    $('pmValor').value = '';
    $('pmMotivo').value = '';
    $('pdvModalMov').classList.add('show');
  }

  async function salvarMov() {
    const valor = round2(num($('pmValor').value));
    if (valor <= 0) { toast('Informe um valor maior que zero.', 'erro'); return; }
    loading(true, 'Salvando...');
    try {
      const { data, error } = await supa.from('cash_movements').insert({
        user_id: userId(),
        session_id: S.sessao.id,
        tipo: S.movTipo,
        valor,
        motivo: $('pmMotivo').value.trim() || null
      }).select().single();
      if (error) throw error;
      S.movimentos.unshift(data);
      fechar('pdvModalMov');
      toast((S.movTipo === 'sangria' ? 'Sangria' : 'Suprimento') + ' de ' + brl(valor) + ' registrado.');
    } catch (e) {
      erro(e, 'Erro ao salvar');
    } finally {
      loading(false);
    }
  }

  // ---------- Fechamento ----------
  function resumoSessao() {
    const porForma = { dinheiro: 0, pix: 0, credito: 0, debito: 0 };
    S.vendas.forEach((v) => { porForma[v.forma_pagamento] = round2((porForma[v.forma_pagamento] || 0) + Number(v.total)); });
    const sangrias = round2(S.movimentos.filter((m) => m.tipo === 'sangria').reduce((s, m) => s + Number(m.valor), 0));
    const suprimentos = round2(S.movimentos.filter((m) => m.tipo === 'suprimento').reduce((s, m) => s + Number(m.valor), 0));
    const abertura = Number(S.sessao.valor_abertura || 0);
    const esperado = round2(abertura + porForma.dinheiro + suprimentos - sangrias);
    const totalVendas = round2(Object.values(porForma).reduce((s, v) => s + v, 0));
    return { porForma, sangrias, suprimentos, abertura, esperado, totalVendas };
  }

  function abrirFechamento() {
    if (S.carrinho.length) { toast('Finalize ou cancele a venda atual antes de fechar.', 'erro'); return; }
    const r = resumoSessao();
    const row = (l, v, cls) => `<div class="pdv-resumo-row ${cls || ''}"><span>${l}</span><span>${v}</span></div>`;
    $('pfcResumo').innerHTML =
      `<div class="form-label" style="margin-bottom:4px;">Vendas (${S.vendas.length})</div>` +
      row('💵 Dinheiro', brl(r.porForma.dinheiro)) +
      row('⚡ Pix', brl(r.porForma.pix)) +
      row('💳 Crédito', brl(r.porForma.credito)) +
      row('💳 Débito', brl(r.porForma.debito)) +
      row('Total vendido', brl(r.totalVendas), 'total') +
      `<div class="form-label" style="margin:14px 0 4px;">Dinheiro na gaveta</div>` +
      row('Valor inicial', brl(r.abertura)) +
      row('+ Vendas em dinheiro', brl(r.porForma.dinheiro)) +
      row('+ Suprimentos', brl(r.suprimentos)) +
      row('− Sangrias', brl(r.sangrias)) +
      row('Esperado na gaveta', brl(r.esperado), 'total');
    $('pfcContado').value = '';
    $('pfcDiferenca').style.display = 'none';
    $('pdvModalFechar').classList.add('show');
  }

  function renderDiferenca() {
    const r = resumoSessao();
    const raw = $('pfcContado').value.trim();
    const el = $('pfcDiferenca');
    if (!raw) { el.style.display = 'none'; return; }
    const dif = round2(num(raw) - r.esperado);
    el.style.display = 'flex';
    el.innerHTML = `<span>${dif === 0 ? 'Caixa confere ✅' : dif > 0 ? 'Sobra' : 'Falta'}</span><span>${dif === 0 ? '' : brl(Math.abs(dif))}</span>`;
    el.style.color = dif === 0 ? 'var(--success)' : dif > 0 ? 'var(--gold)' : 'var(--danger)';
  }

  async function fecharCaixa() {
    const raw = $('pfcContado').value.trim();
    if (!raw) { toast('Conte o dinheiro da gaveta e informe o valor.', 'erro'); return; }
    const r = resumoSessao();
    const informado = round2(num(raw));
    const dif = round2(informado - r.esperado);
    loading(true, 'Fechando caixa...');
    try {
      const { error } = await supa.from('cash_sessions').update({
        status: 'fechado',
        fechado_em: new Date().toISOString(),
        valor_esperado: r.esperado,
        valor_informado: informado,
        diferenca: dif
      }).eq('id', S.sessao.id);
      if (error) throw error;
      fechar('pdvModalFechar');
      toast('Caixa fechado · Vendido ' + brl(r.totalVendas) + (dif !== 0 ? ' · ' + (dif > 0 ? 'Sobra ' : 'Falta ') + brl(Math.abs(dif)) : ''));
      S.sessao = null;
      S.vendas = [];
      S.movimentos = [];
      renderCaixa();
    } catch (e) {
      erro(e, 'Erro ao fechar caixa');
    } finally {
      loading(false);
    }
  }

  // ===================================================================
  //  PRODUTOS
  // ===================================================================
  function renderProdutos() {
    const lista = $('prodLista');
    if (!lista) return;
    const baixo = S.produtos.filter((p) => Number(p.estoque) <= Number(p.estoque_minimo));
    const valor = S.produtos.reduce((s, p) => s + Math.max(Number(p.estoque), 0) * Number(p.preco_custo), 0);
    $('prodStatQtd').textContent = S.produtos.length;
    $('prodStatBaixo').textContent = baixo.length;
    $('prodStatValor').textContent = brl(valor);

    const cats = [...new Set(S.produtos.map((p) => p.categoria).filter(Boolean))].sort();
    $('pdvCategorias').innerHTML = cats.map((c) => `<option value="${esc(c)}">`).join('');

    if (!S.produtos.length) {
      lista.innerHTML = `<div class="pdv-empty"><div class="i">📦</div>Nenhum produto ainda.<br>Toque em <strong style="color:var(--gold)">+ Novo produto</strong> para começar.</div>`;
      return;
    }
    const t = S.buscaProd.trim().toLowerCase();
    const filtrados = !t ? S.produtos : S.produtos.filter((p) =>
      (p.nome || '').toLowerCase().includes(t) || (p.sku || '').toLowerCase().includes(t) ||
      (p.categoria || '').toLowerCase().includes(t) || (p.codigo_barras || '').includes(t));
    if (!filtrados.length) { lista.innerHTML = `<div class="pdv-empty">Nenhum produto encontrado.</div>`; return; }

    lista.innerHTML = filtrados.map((p) => {
      const est = Number(p.estoque);
      const ehBaixo = est <= Number(p.estoque_minimo);
      const venda = Number(p.preco_venda), custo = Number(p.preco_custo);
      const margem = venda > 0 && custo > 0 ? Math.round(((venda - custo) / venda) * 100) : null;
      return `<div class="pdv-list-item">
        <div class="pdv-row" style="align-items:flex-start;">
          <div style="min-width:0;">
            <div class="t">${esc(p.nome)}</div>
            <div class="pdv-muted">${p.sku ? 'SKU ' + esc(p.sku) : 'Sem SKU'}${p.categoria ? ' · ' + esc(p.categoria) : ''}</div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <div style="color:var(--gold);font-weight:600;">${brl(venda)}</div>
            ${margem !== null ? `<div class="pdv-muted">Margem ${margem}%</div>` : ''}
          </div>
        </div>
        <div style="margin-top:8px;font-size:12px;">
          Estoque: <strong>${qtdFmt(est)} ${esc(p.unidade)}</strong>
          ${ehBaixo ? '<span class="pdv-badge red">Estoque baixo</span>' : ''}
        </div>
        <div class="pdv-mini-btns">
          <button onclick="pdv.abrirProduto('${p.id}')">✏️ Editar</button>
          <button onclick="pdv.abrirEstoque('${p.id}')">📥 Estoque</button>
        </div>
      </div>`;
    }).join('');
  }

  function onBuscaProd(v) { S.buscaProd = v; renderProdutos(); }

  function proximoSku() {
    let maior = 0;
    S.produtos.forEach((p) => {
      const m = /^P(\d+)$/i.exec(p.sku || '');
      if (m) maior = Math.max(maior, parseInt(m[1], 10));
    });
    return 'P' + String(maior + 1).padStart(4, '0');
  }

  const decStr = (v) => (v === null || v === undefined || v === '') ? '' : String(Number(v)).replace('.', ',');

  function abrirProduto(id) {
    const p = id ? S.produtos.find((x) => x.id === id) : null;
    S.editId = p ? p.id : null;
    $('pdvProdTitulo').textContent = p ? 'Editar produto' : 'Novo produto';
    $('pfNome').value = p ? p.nome : '';
    $('pfSku').value = p ? (p.sku || '') : '';
    $('pfSku').placeholder = p ? '' : 'Automático (' + proximoSku() + ')';
    $('pfUnidade').value = p ? (p.unidade || 'un') : 'un';
    $('pfBarras').value = p ? (p.codigo_barras || '') : '';
    $('pfCategoria').value = p ? (p.categoria || '') : '';
    $('pfCusto').value = p ? decStr(p.preco_custo) : '';
    $('pfVenda').value = p ? decStr(p.preco_venda) : '';
    $('pfEstoque').value = p ? decStr(p.estoque) : '';
    $('pfMinimo').value = p ? decStr(p.estoque_minimo) : '';
    $('pfBtnExcluir').style.display = p ? 'block' : 'none';
    renderMargem();
    $('pdvModalProduto').classList.add('show');
    setTimeout(() => $('pfNome').focus(), 300);
  }

  function renderMargem() {
    const c = num($('pfCusto').value), v = num($('pfVenda').value);
    const el = $('pfMargem');
    if (v > 0 && c > 0) {
      const lucro = round2(v - c);
      const m = Math.round((lucro / v) * 100);
      el.innerHTML = `Lucro por unidade: <strong style="color:${lucro >= 0 ? 'var(--success)' : 'var(--danger)'}">${brl(lucro)}</strong> · Margem ${m}%`;
    } else {
      el.textContent = 'Informe custo e venda para ver a margem.';
    }
  }

  async function salvarProduto() {
    const nome = $('pfNome').value.trim();
    const venda = round2(num($('pfVenda').value));
    if (!nome) { toast('Informe o nome do produto.', 'erro'); return; }
    if (venda <= 0) { toast('Informe o preço de venda.', 'erro'); return; }

    let sku = $('pfSku').value.trim().toUpperCase();
    if (!sku && !S.editId) sku = proximoSku();
    if (sku && S.produtos.some((p) => (p.sku || '').toUpperCase() === sku && p.id !== S.editId)) {
      toast('Já existe um produto com o SKU ' + sku + '.', 'erro');
      return;
    }
    const barras = $('pfBarras').value.trim();
    if (barras && S.produtos.some((p) => p.codigo_barras === barras && p.id !== S.editId)) {
      toast('Já existe um produto com esse código de barras.', 'erro');
      return;
    }

    const dados = {
      nome,
      sku: sku || null,
      unidade: $('pfUnidade').value,
      codigo_barras: barras || null,
      categoria: $('pfCategoria').value.trim() || null,
      preco_custo: round2(num($('pfCusto').value)),
      preco_venda: venda,
      estoque: num($('pfEstoque').value),
      estoque_minimo: num($('pfMinimo').value)
    };

    loading(true, 'Salvando produto...');
    try {
      let res;
      if (S.editId) {
        res = await supa.from('products').update(dados).eq('id', S.editId).select().single();
      } else {
        res = await supa.from('products').insert(Object.assign({ user_id: userId() }, dados)).select().single();
      }
      if (res.error) throw res.error;
      if (S.editId) {
        S.produtos = S.produtos.map((p) => (p.id === S.editId ? res.data : p));
        S.carrinho.forEach((i) => { if (i.id === S.editId) { i.preco = Number(res.data.preco_venda); i.nome = res.data.nome; } });
      } else {
        S.produtos.push(res.data);
      }
      S.produtos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      fechar('pdvModalProduto');
      toast('Produto salvo.');
      renderTudo();
    } catch (e) {
      erro(e, 'Erro ao salvar produto');
    } finally {
      loading(false);
    }
  }

  async function excluirProduto() {
    const p = S.produtos.find((x) => x.id === S.editId);
    if (!p) return;
    if (!confirm(`Excluir "${p.nome}"? Ele some da lista e do caixa, mas as vendas antigas continuam registradas.`)) return;
    loading(true, 'Excluindo...');
    try {
      const { error } = await supa.from('products').update({ ativo: false }).eq('id', p.id);
      if (error) throw error;
      S.produtos = S.produtos.filter((x) => x.id !== p.id);
      S.carrinho = S.carrinho.filter((i) => i.id !== p.id);
      fechar('pdvModalProduto');
      toast('Produto excluído.');
      renderTudo();
    } catch (e) {
      erro(e, 'Erro ao excluir');
    } finally {
      loading(false);
    }
  }

  // ---------- Movimentar estoque ----------
  function abrirEstoque(id) {
    const p = S.produtos.find((x) => x.id === id);
    if (!p) return;
    S.estoqueId = id;
    $('peNome').textContent = `${p.nome} · atual: ${qtdFmt(p.estoque)} ${p.unidade}`;
    $('peTipo').value = 'entrada';
    $('peQtd').value = '';
    $('peLancar').checked = false;
    $('peValor').value = '';
    renderEstoqueModal();
    $('pdvModalEstoque').classList.add('show');
  }

  function renderEstoqueModal() {
    const entrada = $('peTipo').value === 'entrada';
    $('peCompraBox').style.display = entrada ? 'block' : 'none';
    const lancar = entrada && $('peLancar').checked;
    $('peValorBox').style.display = lancar ? 'block' : 'none';
    if (lancar) {
      const p = S.produtos.find((x) => x.id === S.estoqueId);
      const sugestao = p ? round2(num($('peQtd').value) * Number(p.preco_custo)) : 0;
      $('peValor').placeholder = sugestao > 0 ? decStr(sugestao) : '0,00';
    }
  }

  async function salvarEstoque() {
    const p = S.produtos.find((x) => x.id === S.estoqueId);
    if (!p) return;
    const qtd = num($('peQtd').value);
    if (qtd <= 0) { toast('Informe a quantidade.', 'erro'); return; }
    const entrada = $('peTipo').value === 'entrada';
    const novo = round2(Number(p.estoque) + (entrada ? qtd : -qtd));
    const lancar = entrada && $('peLancar').checked;
    let valor = 0;
    if (lancar) {
      valor = round2(num($('peValor').value) || num($('peValor').placeholder));
      if (valor <= 0) { toast('Informe o valor pago.', 'erro'); return; }
    }

    loading(true, 'Atualizando estoque...');
    try {
      const { data, error } = await supa.from('products').update({ estoque: novo }).eq('id', p.id).select().single();
      if (error) throw error;
      Object.assign(p, data);

      if (lancar) {
        const tx = await supa.from('transactions').insert({
          user_id: userId(),
          type: 'expense',
          descricao: `Compra de estoque · ${p.nome} (${qtdFmt(qtd)} ${p.unidade})`,
          value: valor,
          cat: 'Fornecedores',
          date: new Date().toISOString()
        }).select().single();
        if (tx.error) {
          erro(tx.error, 'Estoque atualizado, mas a saída não foi lançada');
        } else {
          atualizarFinancas(tx.data);
        }
      }

      fechar('pdvModalEstoque');
      toast(`Estoque de "${p.nome}": ${qtdFmt(novo)} ${p.unidade}`);
      renderTudo();
    } catch (e) {
      erro(e, 'Erro ao atualizar estoque');
    } finally {
      loading(false);
    }
  }

  // ---------- Geral ----------
  function fechar(id) { const el = $(id); if (el) el.classList.remove('show'); }

  function aoAbrir(page) {
    if (!S.iniciado && userId()) { init(); return; }
    if (page === 'caixa') {
      renderCaixa();
      setTimeout(() => { const b = $('pdvBusca'); if (b && S.sessao && window.innerWidth > 700) b.focus(); }, 200);
    }
    if (page === 'produtos') renderProdutos();
  }

  // ---------- API pública (usada nos onclick) ----------
  window.pdv = {
    init, aoAbrir, fechar,
    abrirCaixa, onBusca, onBuscaKey, addCarrinho, alterarQtd, editarQtd, removerItem,
    limparCarrinho, renderTotais, setForma, finalizarVenda,
    abrirMov, salvarMov, abrirFechamento, renderDiferenca, fecharCaixa,
    onBuscaProd, abrirProduto, renderMargem, salvarProduto, excluirProduto,
    abrirEstoque, renderEstoqueModal, salvarEstoque,
    _estado: S
  };

  // ---------- Liga no app existente ----------
  montar();
  if (typeof window.startApp === 'function') {
    const startOriginal = window.startApp;
    window.startApp = function () {
      const r = startOriginal.apply(this, arguments);
      init();
      return r;
    };
  }
  // Caso o app já tenha iniciado antes deste arquivo carregar
  if (userId() && $('app') && $('app').classList.contains('show')) init();
})();
