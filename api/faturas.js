// Dados da assinatura para a aba Empresa: plano, próxima cobrança,
// cartão cadastrado e histórico de faturas (tudo lido direto da Stripe).
// Variáveis na Vercel: STRIPE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY

const SUPA_URL = process.env.SUPABASE_URL || 'https://znkbnkxpgrlhpqduvxar.supabase.co';
const SUPA_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inpua2Jua3hwZ3JsaHBxZHV2eGFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk4MzAyNjIsImV4cCI6MjA5NTQwNjI2Mn0.8ROvXqNrwUnU8yqaHyBpPpy8s6EdIyeh4S0W2vPxZHk';
const PRECO = parseInt(process.env.PRECO_CENTAVOS || '9900', 10);

async function stripeGet(caminho) {
  const r = await fetch('https://api.stripe.com/v1/' + caminho, {
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` }
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data?.error?.message || 'Erro na Stripe');
  return data;
}

function cartaoDe(pm) {
  if (!pm || typeof pm !== 'object' || !pm.card) return null;
  return { bandeira: pm.card.brand, final: pm.card.last4, validade: `${String(pm.card.exp_month).padStart(2, '0')}/${String(pm.card.exp_year).slice(-2)}` };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });

  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const ru = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SUPA_ANON, Authorization: `Bearer ${token}` } });
    if (!ru.ok) return res.status(401).json({ error: 'Faça login novamente.' });
    const user = await ru.json();

    const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!chave) return res.status(500).json({ error: 'Pagamento ainda não configurado.' });
    const ra = await fetch(`${SUPA_URL}/rest/v1/assinaturas?user_id=eq.${user.id}&select=*`, {
      headers: { apikey: chave, Authorization: `Bearer ${chave}` }
    });
    const a = ((await ra.json()) || [])[0] || {};

    const resposta = {
      status: a.status || 'teste',
      trial_fim: a.trial_fim || null,
      preco: PRECO,
      proxima: null,
      cancela_em: null,
      cartao: null,
      faturas: [],
      pagamento_configurado: !!process.env.STRIPE_SECRET_KEY
    };

    if (!a.stripe_customer_id || !process.env.STRIPE_SECRET_KEY) {
      return res.status(200).json(resposta);
    }

    const [cliente, faturas, sub] = await Promise.all([
      stripeGet(`customers/${a.stripe_customer_id}?expand[]=invoice_settings.default_payment_method`),
      stripeGet(`invoices?customer=${a.stripe_customer_id}&limit=12`),
      a.stripe_subscription_id
        ? stripeGet(`subscriptions/${a.stripe_subscription_id}?expand[]=default_payment_method`).catch(() => null)
        : Promise.resolve(null)
    ]);

    resposta.cartao = cartaoDe(sub && sub.default_payment_method) || cartaoDe(cliente.invoice_settings && cliente.invoice_settings.default_payment_method);

    if (sub && ['active', 'trialing', 'past_due'].includes(sub.status)) {
      const item = sub.items && sub.items.data && sub.items.data[0];
      const fimPeriodo = sub.current_period_end || (item && item.current_period_end);
      const quando = sub.status === 'trialing' && sub.trial_end ? sub.trial_end : fimPeriodo;
      const valor = (item && item.price && item.price.unit_amount) || PRECO;
      if (sub.cancel_at_period_end || sub.cancel_at) {
        resposta.cancela_em = (sub.cancel_at || fimPeriodo) ? new Date((sub.cancel_at || fimPeriodo) * 1000).toISOString() : null;
      } else if (quando) {
        resposta.proxima = { data: new Date(quando * 1000).toISOString(), valor };
      }
    }

    resposta.faturas = (faturas.data || [])
      .filter((f) => f.status !== 'draft')
      .map((f) => ({
        id: f.id,
        numero: f.number,
        data: new Date(f.created * 1000).toISOString(),
        vencimento: f.due_date ? new Date(f.due_date * 1000).toISOString() : (f.period_end ? new Date(f.period_end * 1000).toISOString() : null),
        valor: f.status === 'paid' ? f.amount_paid : f.amount_due,
        status: f.status, // paid | open | void | uncollectible
        link: f.hosted_invoice_url || null,
        pdf: f.invoice_pdf || null
      }));

    return res.status(200).json(resposta);
  } catch (e) {
    console.error('[faturas]', e);
    return res.status(500).json({ error: 'Não foi possível carregar as faturas: ' + e.message });
  }
}
