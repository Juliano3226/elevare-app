// Assistente IA do Elevare — proxy para a Groq
// Tenta os modelos em ordem; se um for desligado pela Groq, usa o próximo.
// Para trocar o modelo sem mexer no código: crie GROQ_MODEL nas variáveis da Vercel.

const MODELOS = [
  process.env.GROQ_MODEL,
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b'
].filter(Boolean);

function modeloIndisponivel(status, msg) {
  return status === 404 || /model.*(does not exist|decommissioned|deprecated|not found|do not have access)/i.test(msg || '');
}

async function chamarGroq(modelo, mensagens, extras) {
  const body = Object.assign({
    model: modelo,
    messages: mensagens,
    max_completion_tokens: 1500,
    temperature: 0.7
  }, extras);

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${process.env.GROQ_API_KEY}`
    },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });

  if (!process.env.GROQ_API_KEY) {
    return res.status(500).json({ error: 'GROQ_API_KEY não configurada na Vercel.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const { messages, system } = body || {};

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Messages inválido' });
    }

    const groqMessages = [
      { role: 'system', content: system || 'Você é um consultor de negócios especializado em pequenas e médias empresas brasileiras.' },
      ...messages.slice(-10).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '').slice(0, 4000) }))
    ];

    let ultimoErro = 'Erro na API Groq';
    let ultimoStatus = 500;

    for (const modelo of MODELOS) {
      // 1ª tentativa: raciocínio curto (resposta mais rápida)
      let r = await chamarGroq(modelo, groqMessages, { reasoning_effort: 'low' });

      // Se o modelo não aceitar o parâmetro extra, tenta sem ele
      if (!r.ok && r.status === 400 && /reasoning/i.test(r.data?.error?.message || '')) {
        r = await chamarGroq(modelo, groqMessages, {});
      }

      if (r.ok) {
        const text = (r.data.choices?.[0]?.message?.content || '').trim() || 'Não consegui processar. Tente novamente.';
        return res.status(200).json({ text, model: modelo });
      }

      ultimoErro = r.data?.error?.message || ultimoErro;
      ultimoStatus = r.status;
      console.error(`[chat] modelo ${modelo} falhou (${r.status}): ${ultimoErro}`);

      if (!modeloIndisponivel(r.status, ultimoErro)) break; // erro que não é de modelo: não adianta trocar
    }

    return res.status(ultimoStatus).json({ error: ultimoErro });

  } catch (error) {
    return res.status(500).json({ error: 'Erro interno: ' + error.message });
  }
}
