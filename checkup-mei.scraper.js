/**
 * MEI Checkup Scraper — Bright Data Scraping Browser
 *
 * Fluxo:
 *  1. Abre o formulário de checkup
 *  2. Preenche CNPJ, email e telefone
 *  3. Intercepta a resposta da API (captura idLeadCheckup + idComprovanteMei)
 *  4. Aguarda o redirecionamento para o dashboard
 *  5. Extrai todos os dados renderizados pelo React/Next.js
 *  6. Retorna um objeto estruturado
 */

const puppeteer = require("puppeteer-core");

// ─── Configuração Bright Data ─────────────────────────────────────────────────
const BD_CUSTOMER  = process.env.BD_CUSTOMER  || "SEU_CUSTOMER_ID";
const BD_ZONE      = process.env.BD_ZONE      || "scraping_browser1";
const BD_PASSWORD  = process.env.BD_PASSWORD  || "SUA_SENHA";

const SBR_WS_ENDPOINT = `wss://${BD_CUSTOMER}-zone-${BD_ZONE}:${BD_PASSWORD}@brd.superproxy.io:9222`;

// ─── URLs ─────────────────────────────────────────────────────────────────────
const FORM_URL      = "https://meiportaldoempreendedor.com.br/servicos/checkup-mei";
const DASHBOARD_URL = "https://meiportaldoempreendedor.com.br/servicos/checkup-mei/dashboard";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Aguarda um seletor e digita o valor campo a campo (evita detecção bot) */
async function typeField(page, selector, value, delay = 60) {
  await page.waitForSelector(selector, { visible: true, timeout: 15_000 });
  await page.click(selector, { clickCount: 3 }); // limpa o campo
  await page.type(selector, value, { delay });
}

/** Aguarda navegação para a URL do dashboard */
function waitForDashboard(page, timeout = 30_000) {
  return page.waitForFunction(
    (url) => window.location.href.startsWith(url),
    { timeout },
    DASHBOARD_URL
  );
}

// ─── Scraper principal ────────────────────────────────────────────────────────

/**
 * @param {object} params
 * @param {string} params.cnpj    — CNPJ do MEI (só dígitos ou formatado)
 * @param {string} params.email   — E-mail do titular
 * @param {string} params.telefone — Telefone com DDD
 * @returns {Promise<CheckupResult>}
 */
async function scrapeCheckupMei({ cnpj, email, telefone }) {
  console.log(`[scraper] Iniciando checkup para CNPJ: ${cnpj}`);

  const browser = await puppeteer.connect({
    browserWSEndpoint: SBR_WS_ENDPOINT,
    defaultViewport: { width: 1280, height: 900 },
  });

  const page = await browser.newPage();

  // Armazena todas as respostas de API que passarem
  const apiResponses = {};

  // ── Interceptação de rede ──────────────────────────────────────────────────
  await page.setRequestInterception(true);

  page.on("request", (req) => req.continue());

  page.on("response", async (res) => {
    const url = res.url();

    // Captura qualquer chamada de API relevante (ajuste o path se necessário)
    if (url.includes("/api/") || url.includes("checkup") || url.includes("lead")) {
      try {
        const ct = res.headers()["content-type"] || "";
        if (ct.includes("application/json")) {
          const body = await res.json().catch(() => null);
          if (body) {
            const key = new URL(url).pathname;
            apiResponses[key] = body;
            console.log(`[network] Capturada: ${key}`, JSON.stringify(body).slice(0, 200));
          }
        }
      } catch (_) {
        // ignora erros de parse
      }
    }
  });

  try {
    // ── 1. Abre o formulário ─────────────────────────────────────────────────
    console.log("[scraper] Abrindo formulário...");
    await page.goto(FORM_URL, { waitUntil: "networkidle2", timeout: 30_000 });

    // ── 2. Preenche os campos ────────────────────────────────────────────────
    console.log("[scraper] Preenchendo campos...");

    // CNPJ — o campo pode ser input[name="cnpj"], input[placeholder*="CNPJ"] etc.
    // Usamos múltiplos seletores em fallback
    const cnpjSelector = await resolveSelector(page, [
      'input[name="cnpj"]',
      'input[id="cnpj"]',
      'input[placeholder*="CNPJ"]',
      'input[placeholder*="cnpj"]',
    ]);
    await typeField(page, cnpjSelector, cnpj.replace(/\D/g, ""));

    const emailSelector = await resolveSelector(page, [
      'input[name="email"]',
      'input[type="email"]',
      'input[placeholder*="mail"]',
    ]);
    await typeField(page, emailSelector, email);

    const telSelector = await resolveSelector(page, [
      'input[name="telefone"]',
      'input[name="phone"]',
      'input[type="tel"]',
      'input[placeholder*="elefone"]',
      'input[placeholder*="elular"]',
    ]);
    await typeField(page, telSelector, telefone.replace(/\D/g, ""));

    // ── 3. Submete o formulário ──────────────────────────────────────────────
    console.log("[scraper] Submetendo formulário...");

    const submitSelector = await resolveSelector(page, [
      'button[type="submit"]',
      'button:contains("Checar")',
      'button:contains("checar")',
      'button:contains("CHECAR")',
      "form button",
    ]);

    await Promise.all([
      page.click(submitSelector),
      waitForDashboard(page, 45_000).catch(() => {
        // fallback: espera qualquer navegação
        return page.waitForNavigation({ waitUntil: "networkidle2", timeout: 45_000 });
      }),
    ]);

    // ── 4. Captura IDs da URL ────────────────────────────────────────────────
    const currentUrl = page.url();
    console.log("[scraper] URL do dashboard:", currentUrl);

    const dashboardParams = new URL(currentUrl).searchParams;
    const idLeadCheckup    = dashboardParams.get("idLeadCheckup");
    const idComprovanteMei = dashboardParams.get("idComprovanteMei");

    // ── 5. Aguarda renderização do dashboard ─────────────────────────────────
    console.log("[scraper] Aguardando renderização do dashboard...");

    // Espera pelo menos um bloco de dados visível
    await page.waitForFunction(
      () => document.body.innerText.length > 500,
      { timeout: 20_000 }
    ).catch(() => console.warn("[scraper] Timeout aguardando conteúdo, extraindo o que tiver..."));

    await sleep(3000); // margem extra para carregamento assíncrono

    // ── 6. Extrai dados do dashboard ─────────────────────────────────────────
    console.log("[scraper] Extraindo dados...");
    const dashboardData = await extractDashboardData(page);

    // ── 7. Monta resultado final ─────────────────────────────────────────────
    const result = {
      meta: {
        idLeadCheckup,
        idComprovanteMei,
        cnpj,
        email,
        telefone,
        scrapedAt: new Date().toISOString(),
        dashboardUrl: currentUrl,
      },
      apiResponses,  // respostas brutas das APIs interceptadas
      dashboard: dashboardData,
    };

    console.log("[scraper] ✅ Concluído!");
    return result;

  } finally {
    await page.close();
    await browser.close();
  }
}

// ─── Extração do DOM do dashboard ────────────────────────────────────────────

async function extractDashboardData(page) {
  return page.evaluate(() => {
    const text  = (selector) => document.querySelector(selector)?.innerText?.trim() ?? null;
    const texts = (selector) => [...document.querySelectorAll(selector)].map((el) => el.innerText.trim());

    // Captura genérica de todos os pares label/valor visíveis
    // (ajuste os seletores após inspecionar o HTML real do dashboard)
    const cards = [...document.querySelectorAll("[class*='card'], [class*='Card'], [class*='item'], [class*='Item']")]
      .map((el) => el.innerText.trim())
      .filter(Boolean);

    // Tenta capturar campos específicos por padrões comuns de dashboard
    const fields = {};
    document.querySelectorAll("dt, [class*='label'], [class*='Label']").forEach((label) => {
      const key   = label.innerText.trim();
      const value = label.nextElementSibling?.innerText?.trim()
        ?? label.parentElement?.querySelector("[class*='value'], [class*='Value'], dd")?.innerText?.trim();
      if (key && value) fields[key] = value;
    });

    // Captura tabelas (ex: DAS, pendências)
    const tables = [...document.querySelectorAll("table")].map((table) => {
      const headers = [...table.querySelectorAll("th")].map((th) => th.innerText.trim());
      const rows    = [...table.querySelectorAll("tbody tr")].map((tr) =>
        [...tr.querySelectorAll("td")].map((td) => td.innerText.trim())
      );
      return { headers, rows };
    });

    // Captura badges/status (situação fiscal, pendências etc.)
    const badges = [...document.querySelectorAll("[class*='badge'], [class*='Badge'], [class*='status'], [class*='Status'], [class*='tag'], [class*='Tag']")]
      .map((el) => ({ text: el.innerText.trim(), className: el.className }))
      .filter((b) => b.text);

    // Texto completo como fallback
    const fullText = document.body.innerText;

    return { cards, fields, tables, badges, fullText };
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Tenta cada seletor e retorna o primeiro que encontrar um elemento visível */
async function resolveSelector(page, selectors, timeout = 8_000) {
  for (const sel of selectors) {
    try {
      await page.waitForSelector(sel, { visible: true, timeout });
      return sel;
    } catch (_) {
      // próximo
    }
  }
  throw new Error(`Nenhum seletor encontrado: ${selectors.join(", ")}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── Export ───────────────────────────────────────────────────────────────────
module.exports = { scrapeCheckupMei };
