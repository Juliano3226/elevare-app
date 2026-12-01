// Cria o checkout da Stripe para a assinatura mensal do Elevare.
// Só funciona para usuário logado (token do Supabase). O preço é definido aqui
// no servidor, então ninguém consegue alterar o valor pelo navegador.
//
// Variáveis na Vercel: STRIPE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY
// Opcionais: PRECO_CENTAVOS (padrão 9900 = R$ 99,00), APP_URL

const SUPA_URL = process.env.SUPABASE_URL || 'https://znkbnkxpgrlhpqduvxar.supabase.co';
const SUPA_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inpua2Jua3hwZ3JsaHBxZHV2eGFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk4MzAyNjIsImV4cCI6MjA5NTQwNjI2Mn0.8ROvXqNrwUnU8yqaHyBpPpy8s6EdIyeh4S0W2vPxZHk';
const APP_URL = (process.env.APP_URL || 'https://elevare-app-beta.vercel.app').replace(/\/$/, '');
const PRECO = parseInt(process.env.PRECO_CENTAVOS || '9900', 10);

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

async function stripe(caminho, params, metodo) {
  const r = await fetch('https://api.stripe.com/v1/' + caminho, {
    method: metodo || 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: params ? new URLSearchParams(achatar(params)).toString() : undefined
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

async function usuarioDoToken(req) {
  const auth = req.headers.authorization || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const r = await fetch(`${SUPA_URL}/auth/v1/user`, {
    headers: { apikey: SUPA_ANON, Authorization: `Bearer ${token}` }
  });
  if (!r.ok) return null;
  return r.json();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });

  if (!process.env.STRIPE_SECRET_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(500).json({ error: 'Pagamento ainda não configurado. Fale com o suporte.' });
  }

  try {
    const user = await usuarioDoToken(req);
    if (!user || !user.id) return res.status(401).json({ error: 'Faça login novamente.' });

    const linhas = await supaAdmin(`assinaturas?user_id=eq.${user.id}&select=*`);
    let a = linhas && linhas[0];
    if (!a) {
      const criadas = await supaAdmin('assinaturas', {
        method: 'POST',
        headers: { Prefer: 'return=representation,resolution=ignore-duplicates' },
        body: JSON.stringify({ user_id: user.id })
      });
      a = (criadas && criadas[0]) || { user_id: user.id, trial_fim: new Date().toISOString() };
    }

    if (['active', 'trialing', 'cortesia'].includes(a.status)) {
      return res.status(200).json({ ja_assinante: true });
    }

    // Cliente na Stripe (reaproveita se já existir)
    let customerId = a.stripe_customer_id;
    if (!customerId) {
      const cliente = await stripe('customers', {
        email: user.email,
        name: user.user_metadata?.nome || undefined,
        metadata: { user_id: user.id }
      });
      customerId = cliente.id;
      await supaAdmin(`assinaturas?user_id=eq.${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stripe_customer_id: customerId, atualizado_em: new Date().toISOString() })
      });
    }

    // Se ainda está no teste grátis, a primeira cobrança acontece só no fim do teste.
    // (A Stripe exige pelo menos 48h de antecedência; com menos que isso, cobra na hora.)
    const fimTeste = a.trial_fim ? Math.floor(new Date(a.trial_fim).getTime() / 1000) : 0;
    const agora = Math.floor(Date.now() / 1000);
    const subscriptionData = { metadata: { user_id: user.id } };
    if (fimTeste - agora > 49 * 3600) subscriptionData.trial_end = fimTeste;

    const sessao = await stripe('checkout/sessions', {
      mode: 'subscription',
      customer: customerId,
      client_reference_id: user.id,
      locale: 'pt-BR',
      payment_method_types: { 0: 'card' },
      line_items: {
        0: {
          quantity: 1,
          price_data: {
            currency: 'brl',
            unit_amount: PRECO,
            recurring: { interval: 'month' },
            product_data: { name: 'Elevare — Plano mensal' }
          }
        }
      },
      subscription_data: subscriptionData,
      metadata: { user_id: user.id },
      success_url: `${APP_URL}/?assinatura=ok`,
      cancel_url: `${APP_URL}/?assinatura=cancelada`
    });

    return res.status(200).json({ url: sessao.url });
  } catch (e) {
    console.error('[assinar]', e);
    return res.status(500).json({ error: 'Não foi possível abrir o pagamento: ' + e.message });
  }
}
