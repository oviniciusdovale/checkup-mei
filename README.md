# MEI Checkup Scraper — Bright Data Scraping Browser

Scraping automatizado do [MEI Portal do Empreendedor](https://meiportaldoempreendedor.com.br/servicos/checkup-mei) usando **Puppeteer + Bright Data Scraping Browser**.

## Por que Scraping Browser?

O dashboard é um **Next.js SPA** — o conteúdo é renderizado 100% no client-side via JavaScript. Ferramentas de scraping simples (axios, fetch) retornam apenas o shell HTML vazio. O Scraping Browser da Bright Data fornece um browser Chrome real gerenciado na nuvem, com bypass de anti-bot incluído.

---

## Pré-requisitos

- Node.js ≥ 18
- Conta na [Bright Data](https://brightdata.com) com uma **Scraping Browser zone** ativa
- Credenciais da zone (Customer ID + Zone name + Password)

---

## Setup

```bash
# 1. Instalar dependências
npm install

# 2. Configurar credenciais
cp .env.example .env
# Edite .env com suas credenciais do Bright Data
```

---

## Uso

### Como servidor API (integração com seu frontend)

```bash
npm start
# Servidor rodando em http://localhost:3001
```

**Request:**
```bash
curl -X POST http://localhost:3001/api/checkup-mei \
  -H "Content-Type: application/json" \
  -d '{"cnpj":"00.000.000/0000-00","email":"fulano@email.com","telefone":"(11) 99999-9999"}'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "meta": {
      "idLeadCheckup": "7daf15fd-...",
      "idComprovanteMei": "44ff64eb-...",
      "cnpj": "00000000000000",
      "email": "fulano@email.com",
      "telefone": "11999999999",
      "scrapedAt": "2025-01-01T12:00:00.000Z",
      "dashboardUrl": "https://..."
    },
    "apiResponses": {
      "/api/checkup/resultado": { ... }
    },
    "dashboard": {
      "cards": ["..."],
      "fields": { "Situação": "Regular", "DAS em aberto": "0" },
      "tables": [{ "headers": [...], "rows": [[...]] }],
      "badges": [{ "text": "Regular", "className": "..." }],
      "fullText": "..."
    }
  }
}
```

---

### Debug — mapear seletores do dashboard

Use este script na primeira vez para inspecionar o HTML real do dashboard e **ajustar os seletores** no scraper:

```bash
npm run debug
```

Ele abre o dashboard com IDs conhecidos (`.env.example`) e imprime:
- Todas as chamadas de API interceptadas (o **ouro** — provavelmente é aqui que ficam os dados)
- Texto completo do body renderizado
- Headings, classes CSS disponíveis

---

## Fluxo técnico

```
Formulário → [POST /api/checkup] → idLeadCheckup + idComprovanteMei
     ↓
Dashboard URL (?idLeadCheckup=...&idComprovanteMei=...)
     ↓
[React hidrata] → [GET /api/dashboard/:id] → dados renderizados
     ↓
Puppeteer extrai DOM → retorna objeto estruturado
```

## Ajustando seletores após o debug

Após rodar `npm run debug`, você saberá:

1. **Se há uma API JSON** — use `apiResponses` diretamente (mais confiável que DOM scraping)
2. **Quais classes/seletores** existem no dashboard real

Edite `extractDashboardData()` em `src/checkup-mei.scraper.js` com os seletores corretos:

```js
// Exemplo após descobrir a estrutura:
return {
  nomeEmpresa:    text('[data-testid="nome-empresa"]'),
  situacao:       text('[class*="situacao-badge"]'),
  dasEmAberto:    text('[data-field="das-aberto"]'),
  pendencias:     texts('[class*="pendencia-item"]'),
  // ...
};
```

---

## Integração com seu frontend React

```ts
// hooks/useCheckupMei.ts
export function useCheckupMei() {
  const [loading, setLoading] = useState(false);
  const [data, setData]       = useState(null);
  const [error, setError]     = useState(null);

  const consultar = async (cnpj: string, email: string, telefone: string) => {
    setLoading(true);
    try {
      const res = await fetch("/api/checkup-mei", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ cnpj, email, telefone }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setData(json.data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return { consultar, loading, data, error };
}
```

---

## Troubleshooting

| Problema | Solução |
|---|---|
| `Error: connect ECONNREFUSED` | Verifique credenciais Bright Data no `.env` |
| Campos não encontrados | Rode `npm run debug` para descobrir seletores reais |
| Timeout no dashboard | Aumente os timeouts no scraper — site pode estar lento |
| Sem dados nas `apiResponses` | O site pode usar GraphQL ou WebSocket — inspect com debug |
