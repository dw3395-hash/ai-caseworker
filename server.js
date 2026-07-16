import express from "express";
import OpenAI from "openai";
import PDFDocument from "pdfkit";
import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import { clerkMiddleware, getAuth } from "@clerk/express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { SYSTEM_PROMPT } from "./systemPrompt.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load a local .env file if present (as documented in README / .env.example).
// Uses Node's built-in loader - no extra dependency required.
const envPath = path.join(__dirname, ".env");
if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

const MODEL = process.env.MODEL || "gpt-5-mini";
const MAX_TOKENS = Number(process.env.MAX_TOKENS || 4096);
const PORT = Number(process.env.PORT || 3000);
const CLERK_PUBLISHABLE_KEY = process.env.CLERK_PUBLISHABLE_KEY;
const AUTHORIZED_PARTIES = (
  process.env.AUTHORIZED_PARTIES || `http://localhost:${PORT}`
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const missingClerkEnv = ["CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"].filter(
  (name) => !process.env[name],
);

if (missingClerkEnv.length) {
  console.error(
    `\n  Missing required environment variables: ${missingClerkEnv.join(", ")}\n` +
      "  Copy .env.example to .env and add your credentials.\n",
  );
  process.exit(1);
}
if (!process.env.OPENAI_API_KEY) {
  console.error(
    "\n  Missing OPENAI_API_KEY.\n" +
      "  Add it to .env before starting the server.\n",
  );
  process.exit(1);
}

const client = new OpenAI();
const CASE_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    markdown: { type: "string" },
    followUps: {
      type: "array",
      minItems: 3,
      maxItems: 3,
      items: { type: "string" },
    },
    memoryUpdates: {
      type: "array",
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          category: {
            type: "string",
            enum: ["profile", "goal", "barrier", "resource", "preference"],
          },
          label: { type: "string" },
          value: { type: "string" },
        },
        required: ["category", "label", "value"],
      },
    },
    actions: {
      type: "array",
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          type: { type: "string", enum: ["task", "checklist", "note"] },
          title: { type: "string" },
          detail: { type: "string" },
          dueDate: { type: "string" },
          priority: { type: "string", enum: ["low", "medium", "high"] },
        },
        required: ["type", "title", "detail", "dueDate", "priority"],
      },
    },
    intakeQuestions: {
      type: "array",
      maxItems: 6,
      items: { type: "string" },
    },
    documentDraft: {
      type: "object",
      additionalProperties: false,
      properties: {
        status: { type: "string", enum: ["none", "collecting", "ready"] },
        kind: {
          type: "string",
          enum: [
            "none",
            "resume",
            "cover_letter",
            "letter",
            "action_plan",
            "application",
          ],
        },
        title: { type: "string" },
        filename: { type: "string" },
        summary: { type: "string" },
        sections: {
          type: "array",
          maxItems: 12,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              heading: { type: "string" },
              content: { type: "string" },
              bullets: {
                type: "array",
                maxItems: 12,
                items: { type: "string" },
              },
            },
            required: ["heading", "content", "bullets"],
          },
        },
      },
      required: ["status", "kind", "title", "filename", "summary", "sections"],
    },
    caseSummary: { type: "string" },
  },
  required: [
    "markdown",
    "followUps",
    "memoryUpdates",
    "actions",
    "caseSummary",
    "intakeQuestions",
    "documentDraft",
  ],
};

const app = express();
app.disable("x-powered-by");
app.use(clerkMiddleware({ authorizedParties: AUTHORIZED_PARTIES }));
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

function requireApiUser(req, res, next) {
  const auth = getAuth(req);
  if (!auth.isAuthenticated || !auth.userId) {
    res.status(401).json({
      error: { code: "AUTH_REQUIRED", message: "Sign in to continue." },
    });
    return;
  }

  req.actor = {
    userId: auth.userId,
    sessionId: auth.sessionId,
    organizationId: auth.orgId || null,
    organizationRole: auth.orgRole || null,
  };
  next();
}

app.get("/api/config", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ clerkPublishableKey: CLERK_PUBLISHABLE_KEY });
});

app.get("/api/me", requireApiUser, (req, res) => {
  res.json({ actor: req.actor });
});

// All chat traffic must carry a Clerk-verified session.
app.use("/api/chat", requireApiUser);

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

  const memory = Array.isArray(req.body?.memory)
    ? req.body.memory.slice(0, 30)
    : [];
  const tasks = Array.isArray(req.body?.tasks)
    ? req.body.tasks.slice(0, 30)
    : [];
  const context = JSON.stringify({
    memory,
    openTasks: tasks.filter((task) => !task.completed),
  }).slice(0, 16000);

  try {
    let response;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        response = await client.responses.create({
          model: MODEL,
          max_output_tokens: MAX_TOKENS,
          instructions:
            SYSTEM_PROMPT +
            "\n\nYou are operating inside a case-navigation workspace. Respond in useful GitHub-flavored Markdown. " +
            "Use headings, short lists, and checklists when helpful. Never claim an external action was completed. " +
            "Suggest local case-plan actions only when they materially help. Extract only durable, user-provided facts as memory updates. " +
            "When the user requests a resume, letter, application, plan, or other document, do not tell them to paste everything at once or save text manually. " +
            "Start a guided intake: ask only the most important missing questions, at most six at a time. For a resume, collect identity/contact preference, target role, work history with dates and accomplishments, education or credentials, and relevant skills. " +
            "Set documentDraft.status to collecting until enough facts exist. When enough information exists, set it to ready and produce complete, truthful document sections without inventing facts. " +
            "If no document was requested, set documentDraft.status and kind to none with empty strings and sections, and return no intake questions. " +
            "Return exactly three concise follow-up prompts that naturally advance the case. Current workspace context: " +
            context,
          input: messages,
          text: {
            format: {
              type: "json_schema",
              name: "caseworker_response",
              strict: true,
              schema: CASE_RESPONSE_SCHEMA,
            },
          },
        });
        break;
      } catch (error) {
        const code = error?.code || error?.error?.code;
        const canRetry =
          error?.status === 429 && code !== "insufficient_quota" && attempt < 2;
        if (!canRetry) throw error;
        await new Promise((resolve) =>
          setTimeout(resolve, 750 * 2 ** attempt + Math.random() * 250),
        );
      }
    }

    if (response.status !== "completed" || !response.output_text) {
      throw new Error("The model returned an incomplete structured response.");
    }
    const payload = JSON.parse(response.output_text);
    res.json(payload);
  } catch (err) {
    const status = err?.status;
    const code = err?.code || err?.error?.code;
    const message =
      status === 429 && code === "insufficient_quota"
        ? "The AI service quota is exhausted. Check the OpenAI project billing and usage limits, then try again."
        : status === 429
          ? "The AI service is temporarily rate limited. Please wait about 30 seconds and try again."
          : status === 401
            ? "The AI service key is not valid. Please update the server configuration."
            : "Something went wrong reaching the assistant. Please try again.";
    console.error("chat error:", {
      status,
      code,
      type: err?.type || err?.error?.type,
      requestId: err?.request_id || err?.headers?.["x-request-id"],
      message: err?.message || String(err),
    });
    res.status(status === 429 ? 429 : 502).json({ error: message });
  }
});

function cleanDocumentDraft(raw) {
  if (!raw || raw.status !== "ready" || !Array.isArray(raw.sections))
    return null;
  const clean = (value, max = 4000) =>
    String(value || "")
      .trim()
      .slice(0, max);
  return {
    kind: clean(raw.kind, 40),
    title: clean(raw.title, 160) || "Personal Document",
    filename:
      clean(raw.filename, 80)
        .replace(/[^a-zA-Z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "") || "reentry-document",
    summary: clean(raw.summary, 1000),
    sections: raw.sections.slice(0, 12).map((section) => ({
      heading: clean(section.heading, 120),
      content: clean(section.content, 6000),
      bullets: Array.isArray(section.bullets)
        ? section.bullets.slice(0, 12).map((item) => clean(item, 1000))
        : [],
    })),
  };
}

function createPdfBuffer(draft) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "LETTER",
      margins: { top: 54, right: 58, bottom: 54, left: 58 },
      info: { Title: draft.title, Author: "Reentry Navigator AI" },
    });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc
      .font("Helvetica-Bold")
      .fontSize(22)
      .fillColor("#173342")
      .text(draft.title, { align: "center" });
    if (draft.summary) {
      doc
        .moveDown(0.35)
        .font("Helvetica")
        .fontSize(10)
        .fillColor("#516772")
        .text(draft.summary, { align: "center" });
    }
    doc.moveDown(1);
    for (const section of draft.sections) {
      if (section.heading) {
        doc
          .moveDown(0.45)
          .font("Helvetica-Bold")
          .fontSize(12)
          .fillColor("#1f7f61")
          .text(section.heading.toUpperCase());
        doc
          .moveTo(doc.x, doc.y + 2)
          .lineTo(554, doc.y + 2)
          .strokeColor("#d6e2e5")
          .lineWidth(0.7)
          .stroke();
        doc.moveDown(0.45);
      }
      if (section.content)
        doc
          .font("Helvetica")
          .fontSize(10.5)
          .fillColor("#1d2d35")
          .text(section.content, { lineGap: 2 });
      for (const bullet of section.bullets) {
        doc
          .moveDown(0.18)
          .font("Helvetica")
          .fontSize(10.5)
          .fillColor("#1d2d35")
          .text("-  " + bullet, { indent: 10, lineGap: 2 });
      }
      doc.moveDown(0.35);
    }
    doc.end();
  });
}

async function createDocxBuffer(draft) {
  const children = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: draft.title,
          bold: true,
          size: 34,
          font: "Arial",
          color: "173342",
        }),
      ],
    }),
  ];
  if (draft.summary) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 280 },
        children: [
          new TextRun({
            text: draft.summary,
            size: 19,
            font: "Arial",
            color: "516772",
          }),
        ],
      }),
    );
  }
  for (const section of draft.sections) {
    if (section.heading) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 180, after: 80 },
          children: [
            new TextRun({
              text: section.heading.toUpperCase(),
              bold: true,
              size: 23,
              font: "Arial",
              color: "1F7F61",
            }),
          ],
        }),
      );
    }
    if (section.content) {
      children.push(
        new Paragraph({
          spacing: { after: 100, line: 276 },
          children: [
            new TextRun({
              text: section.content,
              size: 21,
              font: "Arial",
              color: "1D2D35",
            }),
          ],
        }),
      );
    }
    for (const bullet of section.bullets) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 70, line: 276 },
          children: [
            new TextRun({
              text: bullet,
              size: 21,
              font: "Arial",
              color: "1D2D35",
            }),
          ],
        }),
      );
    }
  }
  const document = new Document({
    creator: "Reentry Navigator AI",
    title: draft.title,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBuffer(document);
}

app.post("/api/documents", requireApiUser, async (req, res) => {
  const draft = cleanDocumentDraft(req.body?.draft);
  const format = req.body?.format;
  if (!draft || (format !== "pdf" && format !== "docx")) {
    res.status(400).json({
      error: "A completed document draft and valid format are required.",
    });
    return;
  }
  try {
    const buffer =
      format === "pdf"
        ? await createPdfBuffer(draft)
        : await createDocxBuffer(draft);
    res.setHeader(
      "Content-Type",
      format === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="' + draft.filename + "." + format + '"',
    );
    res.setHeader("Cache-Control", "no-store");
    res.send(buffer);
  } catch (error) {
    console.error("document generation error:", error?.message || error);
    res.status(500).json({
      error: "The document could not be generated. Please try again.",
    });
  }
});

export default app;

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`\n  Reentry Navigator AI running at http://localhost:${PORT}`);
    console.log(`  Model: ${MODEL}\n`);
  });
}
