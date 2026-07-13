import express from "express";
import Anthropic from "@anthropic-ai/sdk";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { SYSTEM_PROMPT } from "./systemPrompt.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load a local .env file if present (as documented in README / .env.example).
// Uses Node's built-in loader — no extra dependency required.
const envPath = path.join(__dirname, ".env");
if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

const MODEL = process.env.MODEL || "claude-opus-4-8";
const MAX_TOKENS = Number(process.env.MAX_TOKENS || 2048);
const PORT = Number(process.env.PORT || 3000);

if (!process.env.ANTHROPIC_API_KEY) {
  console.error(
    "\n  Missing ANTHROPIC_API_KEY.\n" +
      "  Set it before starting, e.g.:  export ANTHROPIC_API_KEY=sk-ant-...\n"
  );
  process.exit(1);
}

const client = new Anthropic();
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

// Basic shape guard for incoming conversation history.
function sanitizeMessages(raw) {
  if (!Array.isArray(raw)) return null;
  const messages = [];
  for (const m of raw) {
    if (!m || (m.role !== "user" && m.role !== "assistant")) return null;
    if (typeof m.content !== "string" || m.content.length === 0) return null;
    // Cap any single message to keep requests bounded.
    messages.push({ role: m.role, content: m.content.slice(0, 20000) });
  }
  if (messages.length === 0 || messages[0].role !== "user") return null;
  return messages;
}

app.post("/api/chat", async (req, res) => {
  const messages = sanitizeMessages(req.body?.messages);
  if (!messages) {
    res.status(400).json({ error: "Invalid 'messages' payload." });
    return;
  }

  // Server-Sent Events stream to the browser.
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (event, data) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  try {
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      // cache_control auto-caches the stable system prompt prefix across turns.
      system: [
        { type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
      ],
      messages,
    });

    stream.on("text", (delta) => send("delta", { text: delta }));

    const final = await stream.finalMessage();
    send("done", { stop_reason: final.stop_reason });
  } catch (err) {
    const status = err?.status;
    const message =
      status === 429
        ? "The assistant is busy right now. Please wait a moment and try again."
        : "Something went wrong reaching the assistant. Please try again.";
    console.error("chat error:", err?.message || err);
    send("error", { message });
  } finally {
    res.end();
  }
});

app.listen(PORT, () => {
  console.log(`\n  Reentry Navigator AI running at http://localhost:${PORT}`);
  console.log(`  Model: ${MODEL}\n`);
});
