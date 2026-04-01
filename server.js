/**
 * API Server — MEI Checkup Scraper
 *
 * POST /api/checkup-mei
 * Body: { cnpj, email, telefone }
 * Retorna os dados extraídos do dashboard
 */

require("dotenv").config();
const express = require("express");
const { scrapeCheckupMei } = require("./checkup-mei.scraper");

const app  = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());

// ── Health check ──────────────────────────────────────────────────────────────
app.get("/health", (_req, res) => res.json({ status: "ok" }));

// ── Endpoint principal ────────────────────────────────────────────────────────
app.post("/api/checkup-mei", async (req, res) => {
  const { cnpj, email, telefone } = req.body ?? {};

  // Validações básicas
  if (!cnpj)     return res.status(400).json({ error: "cnpj é obrigatório" });
  if (!email)    return res.status(400).json({ error: "email é obrigatório" });
  if (!telefone) return res.status(400).json({ error: "telefone é obrigatório" });

  const cnpjDigits = cnpj.replace(/\D/g, "");
  if (cnpjDigits.length !== 14) {
    return res.status(400).json({ error: "CNPJ inválido (deve ter 14 dígitos)" });
  }

  console.log(`[API] Requisição recebida — CNPJ: ${cnpjDigits}`);

  try {
    const result = await scrapeCheckupMei({
      cnpj:     cnpjDigits,
      email:    email.trim(),
      telefone: telefone.replace(/\D/g, ""),
    });

    return res.json({ success: true, data: result });

  } catch (err) {
    console.error("[API] Erro no scraping:", err);
    return res.status(500).json({
      success: false,
      error:   err.message,
      stack:   process.env.NODE_ENV === "development" ? err.stack : undefined,
    });
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`[API] Servidor rodando em http://localhost:${PORT}`);
  console.log(`[API] Endpoint: POST http://localhost:${PORT}/api/checkup-mei`);
});

module.exports = app;
