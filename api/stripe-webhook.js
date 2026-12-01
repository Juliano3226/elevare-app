// Webhook da Stripe: é aqui que o acesso é liberado ou bloqueado.
// A Stripe avisa quando o pagamento é confirmado, renovado, falha ou é cancelado,
// e este arquivo atualiza a tabela "assinaturas" no Supabase.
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

// Busca a assinatura na Stripe (fonte da verdade) e grava o status no Supabase
async function sincronizar(subscriptionId, userIdDica) {
  const sub = await stripeGet(`subscriptions/${subscriptionId}`);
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
