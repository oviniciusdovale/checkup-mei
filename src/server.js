require("dotenv").config();
const express = require("express");
const puppeteer = require("puppeteer-core");

const app  = express();
const PORT = process.env.PORT || 3001;

const SBR_WS = `wss://${process.env.BD_CUSTOMER}-zone-${process.env.BD_ZONE}:${process.env.BD_PASSWORD}@brd.superproxy.io:9222`;

app.use(express.json());

app.get("/health", (_req, res) => res.json({ status: "ok" }));

app.post("/api/buscar-ids", async (req, res) => {
  const { cnpj, email, telefone } = req.body ?? {};

  if (!cnpj || !email || !telefone) {
    return res.status(400).json({ error: "cnpj, email e telefone são obrigatórios" });
  }

  try {
    const browser = await puppeteer.connect({ browserWSEndpoint: SBR_WS });
    const page    = await browser.newPage();
    let ids       = null;

    await page.setUserAgent(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
    );
    await page.setExtraHTTPHeaders({
      "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    });
    
    page.on("response", async (response) => {
      if (response.url().includes("buscar-checkup")) {
        try { ids = await response.json(); } catch (_) {}
      }
    });

    await page.goto(
      "https://meiportaldoempreendedor.com.br/servicos/checkup-mei",
      { waitUntil: "networkidle2", timeout: 30000 }
    );

    await page.evaluate((cnpj, email, telefone) => {
      function set(selector, value) {
        const el = document.querySelector(selector);
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype, "value"
        ).set;
        setter.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      set('input[placeholder*="CNPJ"]', cnpj);
      set('input[type="email"]', email);
      set('input[placeholder*="DDD"]', telefone);
    }, cnpj, email, telefone);

    await page.click('button[type="submit"]');

    await new Promise((resolve) => {
      const check = setInterval(() => {
        if (ids) { clearInterval(check); resolve(); }
      }, 200);
      setTimeout(() => { clearInterval(check); resolve(); }, 30000);
    });

    await browser.close();

    if (!ids) return res.status(500).json({ error: "Timeout — IDs não capturados" });

    return res.json(ids);

  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
});