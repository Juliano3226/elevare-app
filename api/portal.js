// Abre o portal da Stripe para o cliente trocar o cartão ou cancelar.
// Variáveis na Vercel: STRIPE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY

const SUPA_URL = process.env.SUPABASE_URL || 'https://znkbnkxpgrlhpqduvxar.supabase.co';
const SUPA_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inpua2Jua3hwZ3JsaHBxZHV2eGFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk4MzAyNjIsImV4cCI6MjA5NTQwNjI2Mn0.8ROvXqNrwUnU8yqaHyBpPpy8s6EdIyeh4S0W2vPxZHk';
const APP_URL = (process.env.APP_URL || 'https://elevare-app-beta.vercel.app').replace(/\/$/, '');

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });
  if (!process.env.STRIPE_SECRET_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(500).json({ error: 'Pagamento ainda não configurado.' });
  }

  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const ru = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SUPA_ANON, Authorization: `Bearer ${token}` } });
    if (!ru.ok) return res.status(401).json({ error: 'Faça login novamente.' });
    const user = await ru.json();

    const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const ra = await fetch(`${SUPA_URL}/rest/v1/assinaturas?user_id=eq.${user.id}&select=stripe_customer_id`, {
      headers: { apikey: chave, Authorization: `Bearer ${chave}` }
    });
    const linhas = await ra.json();
    const customer = linhas && linhas[0] && linhas[0].stripe_customer_id;
    if (!customer) return res.status(400).json({ error: 'Você ainda não tem assinatura.' });

    const rs = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({ customer, return_url: APP_URL + '/', locale: 'pt-BR' }).toString()
    });
    const sessao = await rs.json();
    if (!rs.ok) throw new Error(sessao?.error?.message || 'Erro na Stripe');
    return res.status(200).json({ url: sessao.url });
  } catch (e) {
    console.error('[portal]', e);
    return res.status(500).json({ error: 'Não foi possível abrir: ' + e.message });
  }
}
