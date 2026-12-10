// Webhook da Stripe: é aqui que o acesso é liberado ou bloqueado.
// A Stripe avisa quando o pagamento é confirmado, renovado, falha ou é cancelado,
// e este arquivo atualiza a tabela "assinaturas" no Supabase.
// As assinaturas do plano Elevare Gestão (metadata tipo=gestao) vão para "gestao_clientes".
//
// Variáveis na Vercel: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY

import crypto from 'node:crypto';

const SUPA_URL = process.env.SUPABASE_URL || 'https://znkbnkxpgrlhpqduvxar.supabase.co';

function json(corpo, status) {
  return new Response(JSON.stringify(corpo), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
}

// Confere se o aviso veio mesmo da Stripe (assinatura HMAC)
function assinaturaValida(corpo, cabecalho, segredo) {
  if (!cabecalho || !segredo) return false;
  const partes = cabecalho.split(',').map((p) => p.split('='));
  const t = (partes.find(([k]) => k === 't') || [])[1];
  const v1s = partes.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !v1s.length) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - parseInt(t, 10)) > 300) return false;
  const esperado = crypto.createHmac('sha256', segredo).update(`${t}.${corpo}`, 'utf8').digest('hex');
  const bufE = Buffer.from(esperado, 'hex');
  return v1s.some((v) => {
    const bufV = Buffer.from(v, 'hex');
    return bufV.length === bufE.length && crypto.timingSafeEqual(bufV, bufE);
  });
}

async function stripeGet(caminho) {
  const r = await fetch('https://api.stripe.com/v1/' + caminho, {
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` }
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data?.error?.message || 'Erro na Stripe');
  return data;
}

async function stripePost(caminho, params) {
  const r = await fetch('https://api.stripe.com/v1/' + caminho, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams(params).toString()
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data?.error?.message || 'Erro na Stripe');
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

async function userPorCliente(customerId) {
  if (!customerId) return null;
  const linhas = await supaAdmin(`assinaturas?stripe_customer_id=eq.${encodeURIComponent(customerId)}&select=user_id`);
  return linhas && linhas[0] ? linhas[0].user_id : null;
}

// ---------- Plano Elevare Gestão ----------
const STATUS_GESTAO = {
  active: 'ativa', trialing: 'ativa', incomplete: 'pendente',
  past_due: 'atrasada', unpaid: 'atrasada', paused: 'atrasada',
  canceled: 'cancelada', incomplete_expired: 'cancelada'
};
const BANDEIRAS = { visa: 'Visa', mastercard: 'Mastercard', amex: 'Amex', elo: 'Elo', hipercard: 'Hipercard', diners: 'Diners', discover: 'Discover', jcb: 'JCB' };
const quando = (seg) => (seg ? new Date(seg * 1000).toISOString() : null);

async function sincronizarGestao(sub) {
  const meta = sub.metadata || {};
  let linhas = meta.gestao_id && /^[0-9a-f-]{36}$/i.test(meta.gestao_id)
    ? await supaAdmin(`gestao_clientes?id=eq.${meta.gestao_id}&select=*`)
    : null;
  if (!linhas || !linhas.length) {
    linhas = await supaAdmin(`gestao_clientes?stripe_subscription_id=eq.${encodeURIComponent(sub.id)}&select=*`);
  }
  const g = linhas && linhas[0];
  if (!g) {
    console.warn('[webhook] gestão sem cadastro', sub.id);
    return;
  }
  const status = STATUS_GESTAO[sub.status] || 'pendente';

  // Aviso atrasado de uma assinatura antiga não apaga a cobrança atual
  if (g.stripe_subscription_id && g.stripe_subscription_id !== sub.id && status === 'cancelada'
      && ['ativa', 'pendente', 'atrasada'].includes(g.cobranca_status)) {
    console.log('[webhook] gestão: aviso de assinatura antiga ignorado', sub.id);
    return;
  }

  const item = sub.items && sub.items.data && sub.items.data[0];
  const fim = sub.current_period_end || (item && item.current_period_end) || null;
  const pm = sub.default_payment_method && typeof sub.default_payment_method === 'object' ? sub.default_payment_method : null;
  const metodo = pm && (pm.type === 'card' || pm.type === 'pix') ? pm.type : null;
  const detalhe = pm && pm.card
    ? `${BANDEIRAS[pm.card.brand] || pm.card.brand} final ${pm.card.last4}`
    : (metodo === 'pix' ? 'Pix Automático' : null);
  const cancelaEm = sub.cancel_at || (sub.cancel_at_period_end ? fim : null);

  await supaAdmin(`gestao_clientes?id=eq.${g.id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      cobranca_status: status,
      cobranca_metodo: metodo || g.cobranca_metodo || null,
      cobranca_detalhe: detalhe || g.cobranca_detalhe || null,
      cobranca_valor: item && item.price && item.price.unit_amount != null ? item.price.unit_amount / 100 : g.cobranca_valor,
      proxima_cobranca: status === 'cancelada' || cancelaEm ? null : quando(fim),
      cobranca_cancela_em: status === 'cancelada' ? (quando(sub.canceled_at) || new Date().toISOString()) : quando(cancelaEm),
      stripe_subscription_id: sub.id,
      stripe_customer_id: sub.customer,
      cobranca_atualizada_em: new Date().toISOString()
    })
  });
  console.log('[webhook] gestão', sub.id, sub.status, 'empresa', g.id);

  // Atendimento já encerrado: a cobrança não renova
  if (g.status !== 'ativo' && ['active', 'trialing', 'past_due', 'unpaid'].includes(sub.status) && !sub.cancel_at_period_end && !sub.cancel_at) {
    await stripePost(`subscriptions/${sub.id}`, { cancel_at_period_end: 'true' });
    console.log('[webhook] gestão encerrada: cobrança para no fim do período', sub.id);
  }

  // O Gestão já inclui o app: a assinatura do app para no fim do período já pago
  if (status === 'ativa' && g.status === 'ativo' && g.cliente_id) {
    const a = ((await supaAdmin(`assinaturas?user_id=eq.${g.cliente_id}&select=stripe_subscription_id,status`)) || [])[0];
    if (a && a.stripe_subscription_id && a.stripe_subscription_id !== sub.id && ['active', 'trialing'].includes(a.status)) {
      const app = await stripeGet(`subscriptions/${a.stripe_subscription_id}`);
      if ((app.metadata || {}).tipo !== 'gestao' && ['active', 'trialing'].includes(app.status) && !app.cancel_at_period_end && !app.cancel_at) {
        await stripePost(`subscriptions/${app.id}`, { cancel_at_period_end: 'true' });
        console.log('[webhook] plano do app para no fim do período (cliente agora no Gestão)', app.id);
      }
    }
  }
}

// Busca a assinatura na Stripe (fonte da verdade) e grava o status no Supabase
async function sincronizar(subscriptionId, userIdDica) {
  const sub = await stripeGet(`subscriptions/${subscriptionId}?expand[]=default_payment_method`);
  if (sub.metadata && sub.metadata.tipo === 'gestao') return sincronizarGestao(sub);
  const userId = (sub.metadata && sub.metadata.user_id) || userIdDica || (await userPorCliente(sub.customer));
  if (!userId) {
    console.warn('[webhook] assinatura sem usuário', subscriptionId);
    return;
  }
  const fim = sub.current_period_end
    || (sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].current_period_end)
    || null;

  await supaAdmin('assinaturas?on_conflict=user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      user_id: userId,
      status: sub.status,
      stripe_customer_id: sub.customer,
      stripe_subscription_id: sub.id,
      periodo_fim: fim ? new Date(fim * 1000).toISOString() : null,
      atualizado_em: new Date().toISOString()
    })
  });
  console.log('[webhook] assinatura', sub.id, sub.status, 'usuário', userId);
}

function idAssinaturaDaFatura(invoice) {
  return invoice.subscription
    || (invoice.parent && invoice.parent.subscription_details && invoice.parent.subscription_details.subscription)
    || null;
}

export async function POST(request) {
  const corpo = await request.text();
  if (!assinaturaValida(corpo, request.headers.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET)) {
    return json({ error: 'Assinatura do webhook inválida' }, 400);
  }

  let evento;
  try { evento = JSON.parse(corpo); } catch (e) { return json({ error: 'JSON inválido' }, 400); }
  const obj = evento.data && evento.data.object;

  try {
    switch (evento.type) {
      case 'checkout.session.completed':
        if (obj.mode === 'subscription' && obj.subscription) {
          await sincronizar(obj.subscription, obj.client_reference_id || (obj.metadata && obj.metadata.user_id));
        }
        break;
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
      case 'customer.subscription.paused':
      case 'customer.subscription.resumed':
        await sincronizar(obj.id);
        break;
      case 'invoice.paid':
      case 'invoice.payment_succeeded':
      case 'invoice.payment_failed': {
        const subId = idAssinaturaDaFatura(obj);
        if (subId) await sincronizar(subId);
        break;
      }
      default:
        break; // outros eventos são ignorados
    }
    return json({ recebido: true });
  } catch (e) {
    console.error('[webhook] erro', evento.type, e);
    return json({ error: e.message }, 500); // a Stripe tenta de novo
  }
}

export function GET() {
  return json({ ok: true, info: 'Webhook do Elevare ativo. Use POST.' });
}
