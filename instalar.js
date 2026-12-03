/* =====================================================================
   ELEVARE — Botão "Baixar o app"
   - Android / Chrome / Edge: abre a instalação oficial do navegador.
   - iPhone / iPad: mostra o passo a passo (Compartilhar → Adicionar à Tela de Início).
   - Se o app já está instalado e aberto como app, os botões somem.
   ===================================================================== */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const ua = navigator.userAgent || '';
  const IOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const ANDROID = /Android/i.test(ua);
  const SAFARI_IOS = IOS && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  let promptInstalacao = null;

  function jaInstalado() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ok */ } }

  // ---------- Service worker (necessário para instalar) ----------
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('[instalar] sw', e));
    });
  }

  // ---------- Captura o convite de instalação do navegador ----------
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    promptInstalacao = e;
    atualizarBotoes();
  });

  window.addEventListener('appinstalled', () => {
    promptInstalacao = null;
    lsSet('elevare_instalado', '1');
    esconderTudo();
    toast('✅ Elevare instalado! Procure o ícone na sua tela inicial.');
  });

  // ---------- CSS ----------
  const CSS = `
  .in-btn-welcome{width:100%;margin-top:12px;background:transparent;border:1px solid rgba(227,189,98,.55);border-radius:14px;padding:14px;color:#e3bd62;font-family:'Inter','DM Sans',sans-serif;font-size:15px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;}
  .in-card{display:flex;align-items:center;gap:12px;background:linear-gradient(135deg,#0f2747,#1d4a80);border-radius:16px;padding:14px;margin-bottom:16px;color:#fff;box-shadow:0 4px 14px rgba(15,39,71,.25);font-family:'Inter','DM Sans',sans-serif;}
  .in-card img{width:46px;height:46px;border-radius:12px;flex-shrink:0;}
  .in-card .tx{flex:1;font-size:13px;line-height:1.35;color:#d5deea;}
  .in-card .tx b{display:block;font-size:15px;color:#fff;margin-bottom:2px;}
  .in-card .bt{border:none;border-radius:10px;background:linear-gradient(135deg,#c9a043,#e3bd62);color:#0f2747;font-family:inherit;font-weight:800;font-size:13px;padding:10px 12px;cursor:pointer;white-space:nowrap;}
  .in-card .x{background:none;border:none;color:#9fb0c8;font-size:18px;cursor:pointer;padding:2px 4px;align-self:flex-start;}
  .in-btn-emp{width:100%;margin:12px 0 4px;background:linear-gradient(135deg,#0f2747,#1d4a80);border:none;border-radius:14px;padding:15px;color:#fff;font-family:'Inter','DM Sans',sans-serif;font-size:15px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 4px 14px rgba(15,39,71,.25);}
  #inModal{position:fixed;inset:0;z-index:600;background:rgba(15,25,40,.6);display:none;align-items:flex-end;justify-content:center;font-family:'Inter','DM Sans',sans-serif;}
  #inModal.show{display:flex;}
  #inModal .cx{background:#fff;color:#16202f;width:100%;max-width:480px;border-radius:24px 24px 0 0;padding:24px 20px calc(24px + env(safe-area-inset-bottom));max-height:90vh;overflow-y:auto;}
  #inModal .topo{display:flex;align-items:center;gap:12px;margin-bottom:16px;}
  #inModal .topo img{width:52px;height:52px;border-radius:12px;}
  #inModal h3{margin:0;font-size:19px;font-weight:800;color:#0f2747;}
  #inModal .topo small{display:block;font-size:13px;color:#5a6476;font-weight:500;margin-top:2px;}
  #inModal ol{padding:0;margin:0 0 18px;list-style:none;counter-reset:p;}
  #inModal li{counter-increment:p;display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-bottom:1px solid #eef1f5;font-size:15px;line-height:1.45;}
  #inModal li:last-child{border-bottom:none;}
  #inModal li::before{content:counter(p);flex-shrink:0;width:28px;height:28px;border-radius:50%;background:#0f2747;color:#e3bd62;font-weight:800;font-size:14px;display:flex;align-items:center;justify-content:center;}
  #inModal .ic{display:inline-flex;align-items:center;justify-content:center;background:#eef3fa;border:1px solid #c8d6ea;border-radius:8px;padding:1px 7px;font-weight:700;color:#0f2747;white-space:nowrap;}
  #inModal .aviso{background:#fff8e8;border:1px solid #f0dfb5;border-radius:12px;padding:10px 12px;font-size:13px;color:#7a5a12;margin-bottom:14px;line-height:1.45;}
  #inModal button{width:100%;border:none;border-radius:14px;padding:15px;font-family:inherit;font-size:15px;font-weight:700;cursor:pointer;background:#0f2747;color:#fff;}
  .in-toast{position:fixed;left:16px;right:16px;bottom:96px;z-index:700;background:#16202f;color:#fff;border-radius:14px;padding:14px 16px;font-size:14px;font-family:'Inter','DM Sans',sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35);}
  `;

  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'in-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4000);
  }

  // ---------- Instruções quando o navegador não abre a instalação sozinho ----------
  function passos() {
    if (IOS && !SAFARI_IOS) {
      return {
        aviso: 'No iPhone, a instalação funciona melhor pelo <b>Safari</b>. Se não aparecer a opção abaixo, abra <b>elevare-app-beta.vercel.app</b> no Safari.',
        lista: [
          'Toque no botão <span class="ic">Compartilhar ⬆️</span> (no topo ou embaixo da tela).',
          'Role e toque em <span class="ic">Adicionar à Tela de Início ➕</span>.',
          'Toque em <span class="ic">Adicionar</span>. Pronto: o ícone do Elevare aparece na sua tela.'
        ]
      };
    }
    if (IOS) {
      return {
        lista: [
          'Toque no botão <span class="ic">Compartilhar ⬆️</span> na barra do Safari (embaixo no iPhone, em cima no iPad).',
          'Role a lista e toque em <span class="ic">Adicionar à Tela de Início ➕</span>.',
          'Toque em <span class="ic">Adicionar</span>, no canto de cima. O ícone do Elevare aparece na sua tela.'
        ]
      };
    }
    if (ANDROID) {
      return {
        lista: [
          'Toque no menu <span class="ic">⋮</span> no canto de cima do navegador.',
          'Toque em <span class="ic">Instalar app</span> ou <span class="ic">Adicionar à tela inicial</span>.',
          'Confirme em <span class="ic">Instalar</span>. O ícone do Elevare aparece na sua tela.'
        ]
      };
    }
    return {
      lista: [
        'No Chrome ou Edge, clique no ícone <span class="ic">⊕ Instalar</span> no lado direito da barra de endereço.',
        'Se não aparecer, abra o menu <span class="ic">⋮</span> ou <span class="ic">…</span> e procure <span class="ic">Instalar Elevare</span> (no Edge: Aplicativos → Instalar este site como aplicativo).',
        'Clique em <span class="ic">Instalar</span>. O Elevare abre em janela própria e ganha atalho no computador.'
      ]
    };
  }

  function mostrarPassos() {
    let m = $('inModal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'inModal';
      m.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('show'); });
      document.body.appendChild(m);
    }
    const p = passos();
    m.innerHTML = `<div class="cx">
      <div class="topo"><img src="/icon-192.png" alt=""><div><h3>Baixar o app Elevare</h3><small>Grátis · Não ocupa espaço · Abre direto da tela inicial</small></div></div>
      ${p.aviso ? `<div class="aviso">${p.aviso}</div>` : ''}
      <ol>${p.lista.map((t) => `<li><div>${t}</div></li>`).join('')}</ol>
      <button onclick="document.getElementById('inModal').classList.remove('show')">Entendi</button>
    </div>`;
    m.classList.add('show');
  }

  async function instalar() {
    const p = promptInstalacao || (typeof deferredPrompt !== 'undefined' ? deferredPrompt : null);
    if (p && typeof p.prompt === 'function') {
      try {
        p.prompt();
        const escolha = await p.userChoice;
        promptInstalacao = null;
        try { deferredPrompt = null; } catch (e) { /* ok */ }
        if (escolha && escolha.outcome === 'accepted') return;
      } catch (e) { /* cai nas instruções */ }
    }
    mostrarPassos();
  }

  // ---------- Botões ----------
  function botaoBoasVindas() {
    if ($('inBtnWelcome')) return;
    const ref = document.querySelector('#ob-welcome button[onclick^="showLogin"]') || document.querySelector('#ob-welcome .btn-primary');
    if (!ref) return;
    const b = document.createElement('button');
    b.id = 'inBtnWelcome';
    b.className = 'in-btn-welcome';
    b.innerHTML = '📲 Baixar o app';
    b.onclick = instalar;
    ref.insertAdjacentElement('afterend', b);
  }

  function cartaoInicio() {
    const home = $('page-home');
    if (!home || $('inCard') || lsGet('elevare_card_instalar_fechado')) return;
    const c = document.createElement('div');
    c.id = 'inCard';
    c.className = 'in-card';
    c.innerHTML = `<img src="/icon-192.png" alt=""><div class="tx"><b>Baixe o app Elevare</b>Acesse direto da tela do celular, como um aplicativo.</div><button class="bt">Baixar</button><button class="x" title="Fechar">✕</button>`;
    c.querySelector('.bt').onclick = instalar;
    c.querySelector('.x').onclick = () => { lsSet('elevare_card_instalar_fechado', '1'); c.remove(); };
    const banner = $('asBanner');
    if (banner) banner.insertAdjacentElement('afterend', c);
    else home.insertBefore(c, home.firstChild);
  }

  function botaoEmpresa() {
    if ($('inBtnEmp')) return;
    const ref = document.querySelector('#page-empresa .empresa-card');
    if (!ref) return;
    const b = document.createElement('button');
    b.id = 'inBtnEmp';
    b.className = 'in-btn-emp';
    b.innerHTML = '📲 Baixar o app no celular ou computador';
    b.onclick = instalar;
    ref.insertAdjacentElement('afterend', b);
  }

  function esconderTudo() {
    ['inBtnWelcome', 'inCard', 'inBtnEmp'].forEach((id) => { const el = $(id); if (el) el.remove(); });
  }

  function atualizarBotoes() {
    if (jaInstalado()) { esconderTudo(); return; }
    botaoBoasVindas();
    cartaoInicio();
    botaoEmpresa();
  }

  // ---------- Início ----------
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);

  atualizarBotoes();
  // O app monta as telas depois do login: confere de novo
  if (typeof window.startApp === 'function') {
    const anterior = window.startApp;
    window.startApp = function () {
      const r = anterior.apply(this, arguments);
      Promise.resolve(r).then(() => setTimeout(atualizarBotoes, 300));
      return r;
    };
  }

  window.elevareInstalar = { instalar, mostrarPassos };
})();
