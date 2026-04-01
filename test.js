require("dotenv").config();
const puppeteer = require("puppeteer-core");

const SBR_WS = `wss://${process.env.BD_CUSTOMER}-zone-${process.env.BD_ZONE}:${process.env.BD_PASSWORD}@brd.superproxy.io:9222`;

(async () => {
  console.log("Conectando ao Bright Data...");
  const browser = await puppeteer.connect({ browserWSEndpoint: SBR_WS });
  const page = await browser.newPage();

  let ids = null;

  page.on("response", async (res) => {
    if (res.url().includes("buscar-checkup")) {
      try {
        ids = await res.json();
        console.log("✅ IDs capturados:", ids);
      } catch (_) {}
    }
  });

  console.log("Abrindo página...");
  await page.goto("https://meiportaldoempreendedor.com.br/servicos/checkup-mei", {
    waitUntil: "networkidle2"
  });

  console.log("Preenchendo formulário...");
  await page.evaluate(() => {
    function set(selector, value) {
      const el = document.querySelector(selector);
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, "value"
      ).set;
      setter.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    set('input[placeholder*="CNPJ"]', "57.437.002/0001-60");
    set('input[type="email"]', "viniciusdovale10@gmail.com");
    set('input[placeholder*="DDD"]', "(11) 94397-1010");
  });

  console.log("Clicando em Checar Agora...");
  await page.click('button[type="submit"]');

  console.log("Aguardando resposta da API...");
  await new Promise((resolve) => {
    const check = setInterval(() => {
      if (ids) { clearInterval(check); resolve(); }
    }, 200);
    setTimeout(() => { clearInterval(check); resolve(); }, 15000);
  });

  await browser.close();

  if (ids) {
    console.log("\n✅ SUCESSO!");
    console.log(JSON.stringify(ids, null, 2));
  } else {
    console.log("\n❌ Não capturou os IDs — verifique o reCAPTCHA");
  }
})();