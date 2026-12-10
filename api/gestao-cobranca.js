// Cobrança automática do plano Elevare Gestão pela Stripe (cartão ou Pix Automático).
// Só funciona com usuário logado (token do Supabase). Ações (POST, JSON { acao, id }):
//   pagar        o dono da empresa abre o pagamento (ou o portal, se já paga)
//   cancelar     para a cobrança de um atendimento que já foi encerrado
//   preco        o administrador aplica na Stripe o valor salvo no plano
//   diagnostico  o administrador vê se cartão e Pix estão ativos na conta Stripe
//
// Variáveis na Vercel: STRIPE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY (as mesmas do plano do app)
// Opcional: APP_URL

const SUPA_URL = process.env.SUPABASE_URL || 'https://znkbnkxpgrlhpqduvxar.supabase.co';
const SUPA_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inpua2Jua3hwZ3JsaHBxZHV2eGFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk4MzAyNjIsImV4cCI6MjA5NTQwNjI2Mn0.8ROvXqNrwUnU8yqaHyBpPpy8s6EdIyeh4S0W2vPxZHk';
const APP_URL = (process.env.APP_URL || 'https://elevare-app-beta.vercel.app').replace(/\/$/, '');
// Versão da API da Stripe que aceita o Pix Automático (mandato) no checkout de assinatura
const STRIPE_VERSAO_PIX = '2026-04-22.dahlia';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COBRANCA_VIVA = ['ativa', 'pendente', 'atrasada'];

function achatar(obj, prefixo, saida) {
  saida = saida || [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const chave = prefixo ? `${prefixo}[${k}]` : k;
    if (typeof v === 'object') achatar(v, chave, saida);
    else saida.push([chave, String(v)]);
  }
  return saida;
}

async function stripe(caminho, params, metodo, versao) {
  const headers = { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` };
  if (params) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  if (versao) headers['Stripe-Version'] = versao;
  const r = await fetch('https://api.stripe.com/v1/' + caminho, {
    method: metodo || (params ? 'POST' : 'GET'),
    headers,
    body: params ? new URLSearchParams(achatar(params)).toString() : undefined
  });
  const data = await r.json();
  if (!r.ok) {
    const erro = new Error((data && data.error && data.error.message) || 'Erro na Stripe');
    erro.stripe = (data && data.error) || {};
    throw erro;
  }
  return data;
}

async function supaAdmin(caminho, opcoes) {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(`${SUPA_URL}/rest/v1/${caminho}`, Object.assign({}, opcoes, {
    headers: Object.assign({
      apikey: chave,
      Authorization: `Bearer ${chave}`,
      'Content-Type': 'application/json'
    }, (opcoes && opcoes.headers) || {})
  }));
  const texto = await r.text();
  if (!r.ok) throw new Error('Supabase: ' + texto);
  return texto ? JSON.parse(texto) : null;
}

async function usuarioDoToken(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const r = await fetch(`${SUPA_URL}/auth/v1/user`, {
    headers: { apikey: SUPA_ANON, Authorization: `Bearer ${token}` }
  });
  if (!r.ok) return null;
  return r.json();
}

async function papelNoTime(userId) {
  const linhas = await supaAdmin(`equipe?user_id=eq.${userId}&ativo=eq.true&select=papel`);
  return linhas && linhas[0] ? linhas[0].papel : null;
}

async function atualizarEmpresa(id, campos) {
  campos.cobranca_atualizada_em = new Date().toISOString();
  await supaAdmin(`gestao_clientes?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(campos) });
}

function nomeDoPlano(plano) {
  return plano === 'gestao_consultoria' ? 'Elevare Gestão + Consultoria' : 'Elevare Gestão';
}

function fimDoPeriodo(sub) {
  const item = sub && sub.items && sub.items.data && sub.items.data[0];
  return (sub && sub.current_period_end) || (item && item.current_period_end) || null;
}

// ---------------------------------------------------------------------
// O dono da empresa configura o pagamento do plano
// ---------------------------------------------------------------------
async function pagar(user) {
  const linhas = await supaAdmin(`gestao_clientes?cliente_id=eq.${user.id}&status=eq.ativo&select=*&order=autorizado_em.desc&limit=1`);
  const g = linhas && linhas[0];
  if (!g) return [400, { error: 'Você não tem o plano Gestão ativo.' }];
  const valor = Number(g.valor_mensal) || 0;
  if (!(valor > 0)) return [400, { error: 'O valor do plano ainda não foi definido. Fale com a equipe Elevare.' }];

  // Já paga: abre o portal da Stripe para trocar a forma de pagamento ou pagar uma fatura em aberto
  if (g.stripe_subscription_id && COBRANCA_VIVA.includes(g.cobranca_status)) {
    if (!g.stripe_customer_id) return [200, { ja_configurado: true }];
    const portal = await stripe('billing_portal/sessions', { customer: g.stripe_customer_id, return_url: APP_URL + '/', locale: 'pt-BR' });
    return [200, { url: portal.url, portal: true }];
  }

  // Cliente na Stripe: o mesmo do plano do app, se já existir
  const ass = (await supaAdmin(`assinaturas?user_id=eq.${user.id}&select=stripe_customer_id`)) || [];
  let customerId = g.stripe_customer_id || (ass[0] && ass[0].stripe_customer_id) || null;
  if (!customerId) {
    const cliente = await stripe('customers', {
      email: user.email,
      name: (user.user_metadata && user.user_metadata.nome) || undefined,
      metadata: { user_id: user.id }
    });
    customerId = cliente.id;
  }
  await atualizarEmpresa(g.id, { stripe_customer_id: customerId });
  // As faturas e o portal da aba Empresa leem o cliente da tabela de assinaturas
  if (!ass[0] || ass[0].stripe_customer_id !== customerId) {
    await supaAdmin('assinaturas?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: user.id, stripe_customer_id: customerId, atualizado_em: new Date().toISOString() })
    });
  }

  const nome = nomeDoPlano(g.plano);
  const centavos = Math.round(valor * 100);
  const meta = { tipo: 'gestao', gestao_id: g.id, user_id: user.id };
  const base = {
    mode: 'subscription',
    customer: customerId,
    client_reference_id: user.id,
    locale: 'pt-BR',
    line_items: {
      0: {
        quantity: 1,
        price_data: {
          currency: 'brl',
          unit_amount: centavos,
          recurring: { interval: 'month' },
          product_data: { name: nome }
        }
      }
    },
    subscription_data: { metadata: meta, description: nome },
    metadata: meta,
    success_url: `${APP_URL}/?gestao=ok`,
    cancel_url: `${APP_URL}/?gestao=cancelado`
  };

  // Cartão e Pix Automático. O cliente autoriza no app do banco um valor máximo por mês
  // (20% acima do plano, para caber reajustes pequenos sem pedir nova autorização).
  const comPix = Object.assign({}, base, {
    payment_method_types: { 0: 'card', 1: 'pix' },
    payment_method_options: {
      pix: {
        mandate_options: {
          amount: Math.ceil(centavos * 1.2),
          amount_type: 'maximum',
          payment_schedule: 'monthly',
          reference: nome
        }
      }
    }
  });

  let sessao;
  let pix = true;
  try {
    sessao = await stripe('checkout/sessions', comPix, 'POST', STRIPE_VERSAO_PIX);
  } catch (e) {
    // Pix ainda não ativado na conta Stripe: segue só com cartão
    console.warn('[gestao-cobranca] Pix indisponível, seguindo só com cartão:', e.message);
    pix = false;
    sessao = await stripe('checkout/sessions', Object.assign({}, base, { payment_method_types: { 0: 'card' } }), 'POST');
  }
  return [200, { url: sessao.url, pix }];
}

// ---------------------------------------------------------------------
// Atendimento encerrado (pelo time) ou acesso revogado (pelo dono): a cobrança para
// ---------------------------------------------------------------------
async function pararCobranca(g) {
  try {
    if (g.cobranca_status === 'ativa') {
      // Pagamento em dia: vale até o fim do mês já pago e não renova
      const sub = await stripe(`subscriptions/${g.stripe_subscription_id}`, { cancel_at_period_end: true });
      const fim = fimDoPeriodo(sub);
      await atualizarEmpresa(g.id, {
        cobranca_cancela_em: fim ? new Date(fim * 1000).toISOString() : new Date().toISOString(),
        proxima_cobranca: null
      });
      return 'para_no_fim_do_periodo';
    }
    // Pendente ou atrasada: cancela já, sem novas tentativas de cobrança
    await stripe(`subscriptions/${g.stripe_subscription_id}`, null, 'DELETE');
  } catch (e) {
    const jaCancelada = e.stripe && (e.stripe.code === 'resource_missing' || /cancel/i.test(e.message));
    if (!jaCancelada) throw e;
  }
  await atualizarEmpresa(g.id, { cobranca_status: 'cancelada', cobranca_cancela_em: new Date().toISOString(), proxima_cobranca: null });
  return 'cancelada';
}

async function cancelar(user, id) {
  if (id && !UUID.test(String(id))) return [400, { error: 'Atendimento inválido.' }];
  const linhas = id
    ? await supaAdmin(`gestao_clientes?id=eq.${id}&select=*`)
    : await supaAdmin(`gestao_clientes?cliente_id=eq.${user.id}&status=neq.ativo&stripe_subscription_id=not.is.null&select=*`);
  if (id && !(linhas && linhas.length)) return [404, { error: 'Atendimento não encontrado.' }];

  const papel = await papelNoTime(user.id);
  const resultado = [];
  for (const g of linhas || []) {
    if (g.cliente_id !== user.id && !papel) return [403, { error: 'Sem permissão.' }];
    if (g.status === 'ativo' || g.status === 'convidado') { resultado.push({ id: g.id, cobranca: 'mantida' }); continue; }
    if (!g.stripe_subscription_id || !COBRANCA_VIVA.includes(g.cobranca_status)) { resultado.push({ id: g.id, cobranca: 'sem_cobranca' }); continue; }
    resultado.push({ id: g.id, cobranca: await pararCobranca(g) });
  }
  return [200, { ok: true, resultado }];
}

// ---------------------------------------------------------------------
// O administrador mudou o valor do plano: a próxima cobrança já vem com o valor novo
// ---------------------------------------------------------------------
async function preco(user, id) {
  if ((await papelNoTime(user.id)) !== 'admin') return [403, { error: 'Só o administrador pode alterar o valor.' }];
  if (!UUID.test(String(id || ''))) return [400, { error: 'Empresa inválida.' }];
  const g = ((await supaAdmin(`gestao_clientes?id=eq.${id}&select=*`)) || [])[0];
  if (!g) return [404, { error: 'Empresa não encontrada.' }];
  if (!g.stripe_subscription_id || !COBRANCA_VIVA.includes(g.cobranca_status)) return [200, { ok: true, cobranca: 'sem_cobranca' }];

  const centavos = Math.round(Number(g.valor_mensal) * 100);
  if (!(centavos > 0)) return [400, { error: 'Valor inválido.' }];
  const sub = await stripe(`subscriptions/${g.stripe_subscription_id}`);
  const item = sub.items && sub.items.data && sub.items.data[0];
  if (!item || !item.price) throw new Error('Assinatura sem item na Stripe.');
  if (item.price.unit_amount === centavos) {
    await atualizarEmpresa(g.id, { cobranca_valor: centavos / 100 });
    return [200, { ok: true, cobranca: 'igual' }];
  }
  const produto = typeof item.price.product === 'string' ? item.price.product : item.price.product.id;
  await stripe(`subscriptions/${g.stripe_subscription_id}`, {
    items: { 0: { id: item.id, price_data: { currency: 'brl', unit_amount: centavos, recurring: { interval: 'month' }, product: produto } } },
    proration_behavior: 'none',
    description: nomeDoPlano(g.plano)
  });
  await atualizarEmpresa(g.id, { cobranca_valor: centavos / 100 });
  return [200, { ok: true, cobranca: 'atualizada', metodo: g.cobranca_metodo || null }];
}

// ---------------------------------------------------------------------
// O administrador confere se cartão e Pix estão ativos na conta Stripe
// ---------------------------------------------------------------------
async function diagnostico(user) {
  if ((await papelNoTime(user.id)) !== 'admin') return [403, { error: 'Só o administrador pode ver isso.' }];
  const conta = await stripe('account');
  const cap = conta.capabilities || {};
  return [200, { pais: conta.country || null, cartao: cap.card_payments || null, pix: cap.pix_payments || null }];
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });
  if (!process.env.STRIPE_SECRET_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(500).json({ error: 'Pagamento ainda não configurado. Fale com o suporte.' });
  }
  try {
    const user = await usuarioDoToken(req);
    if (!user || !user.id) return res.status(401).json({ error: 'Faça login novamente.' });
    let corpo = req.body || {};
    if (typeof corpo === 'string') { try { corpo = JSON.parse(corpo || '{}'); } catch (e) { corpo = {}; } }

    let r;
    if (corpo.acao === 'pagar') r = await pagar(user);
    else if (corpo.acao === 'cancelar') r = await cancelar(user, corpo.id);
    else if (corpo.acao === 'preco') r = await preco(user, corpo.id);
    else if (corpo.acao === 'diagnostico') r = await diagnostico(user);
    else r = [400, { error: 'Ação inválida.' }];
    return res.status(r[0]).json(r[1]);
  } catch (e) {
    console.error('[gestao-cobranca]', e);
    return res.status(500).json({ error: 'Não foi possível concluir: ' + e.message });
  }
}
