/**
 * debug-selectors.js
 *
 * Conecta ao Scraping Browser, abre o dashboard com IDs conhecidos
 * e imprime todos os seletores/textos para você mapear os campos reais.
 *
 * Uso:
 *   BD_CUSTOMER=xxx BD_ZONE=yyy BD_PASSWORD=zzz \
 *   ID_LEAD=7daf15fd-12fd-4b74-b1e9-9057bd849147 \
 *   ID_COMP=44ff64eb-7be1-405b-a38b-b8e2871a990f \
 *   node src/debug-selectors.js
 */

require("dotenv").config();
const puppeteer = require("puppeteer-core");

const BD_CUSTOMER  = process.env.BD_CUSTOMER  || "SEU_CUSTOMER_ID";
const BD_ZONE      = process.env.BD_ZONE      || "scraping_browser1";
const BD_PASSWORD  = process.env.BD_PASSWORD  || "SUA_SENHA";

const ID_LEAD = process.env.ID_LEAD || "7daf15fd-12fd-4b74-b1e9-9057bd849147";
const ID_COMP = process.env.ID_COMP || "44ff64eb-7be1-405b-a38b-b8e2871a990f";

const SBR_WS = `wss://${BD_CUSTOMER}-zone-${BD_ZONE}:${BD_PASSWORD}@brd.superproxy.io:9222`;

const DASHBOARD_URL = `https://meiportaldoempreendedor.com.br/servicos/checkup-mei/dashboard?idLeadCheckup=${ID_LEAD}&idComprovanteMei=${ID_COMP}`;

(async () => {
  console.log("Conectando ao Scraping Browser...");
  const browser = await puppeteer.connect({ browserWSEndpoint: SBR_WS });
  const page    = await browser.newPage();

  // Captura todas as chamadas de API
  const apis = [];
  page.on("response", async (res) => {
    const url = res.url();
    const ct  = res.headers()["content-type"] || "";
    if (ct.includes("json") && !url.includes("_next")) {
      try {
        const json = await res.json();
        apis.push({ url, json });
      } catch (_) {}
    }
  });

  console.log("Abrindo dashboard...");
  await page.goto(DASHBOARD_URL, { waitUntil: "networkidle2", timeout: 30_000 });

  // Aguarda conteúdo carregar
  await new Promise((r) => setTimeout(r, 5000));

  // ── Dump das APIs capturadas ───────────────────────────────────────────────
  console.log("\n========== APIs INTERCEPTADAS ==========");
  apis.forEach(({ url, json }) => {
    console.log(`\n→ ${url}`);
    console.log(JSON.stringify(json, null, 2));
  });

  // ── Dump do DOM ───────────────────────────────────────────────────────────
  const domReport = await page.evaluate(() => {
    const result = {
      title: document.title,
      bodyText: document.body.innerText.slice(0, 3000),
      inputs: [...document.querySelectorAll("input, select, textarea")].map((el) => ({
        tag:         el.tagName,
        type:        el.type,
        name:        el.name,
        id:          el.id,
        placeholder: el.placeholder,
        value:       el.value,
      })),
      headings: [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((h) => ({
        tag:  h.tagName,
        text: h.innerText.trim(),
      })),
      allClasses: [...new Set(
        [...document.querySelectorAll("*")]
          .flatMap((el) => [...el.classList])
          .filter((c) => c.length < 50)
      )].sort(),
    };
    return result;
  });

  console.log("\n========== DOM REPORT ==========");
  console.log("Título:", domReport.title);
  console.log("\nTexto do body (primeiros 3000 chars):");
  console.log(domReport.bodyText);
  console.log("\nHeadings:");
  console.log(JSON.stringify(domReport.headings, null, 2));
  console.log("\nClasses CSS encontradas:");
  console.log(domReport.allClasses.join(", "));

  await browser.close();
  console.log("\n[debug] Concluído.");
})();
