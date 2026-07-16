# Reentry Navigator AI

A personalized casework workspace for people returning from incarceration. It combines guided AI support, case context, action planning, document creation, conversation memory, and reusable skills in a responsive, authenticated application.

> Guidance only. This tool does not replace an attorney, therapist, probation officer, or licensed social worker.

## Core capabilities

- Clerk-authenticated, user-scoped workspaces
- Persistent conversation history with rename, search, and delete controls
- Personalized context, memory, and next-action tracking
- Markdown answers with suggested follow-up prompts
- Guided intake flows that create downloadable PDF and DOCX documents
- File and image attachment staging
- Custom reusable skills
- Responsive left and right sidebars, plus light and dark themes
- Public landing page before sign-in

## Run locally

Requires Node.js 20 or newer.

```powershell
npm install
Copy-Item .env.example .env
npm start
```

Fill in `.env` with your OpenAI and Clerk credentials, then open http://localhost:3000.

For automatic reload during development, use `npm run dev`.

## Configuration

| Variable                | Default       | Purpose                                   |
| ----------------------- | ------------- | ----------------------------------------- |
| `OPENAI_API_KEY`        | required      | Server-side OpenAI API key                |
| `MODEL`                 | `gpt-5-mini`  | OpenAI model used for responses           |
| `MAX_TOKENS`            | `4096`        | Maximum output tokens per response        |
| `CLERK_PUBLISHABLE_KEY` | required      | Clerk frontend publishable key            |
| `CLERK_SECRET_KEY`      | required      | Clerk server secret key                   |
| `AUTHORIZED_PARTIES`    | local app URL | Comma-separated origins accepted by Clerk |
| `PORT`                  | `3000`        | Local server port                         |

Secrets stay on the server. Never commit `.env`.

## Architecture

- `server.js` defines the Express application, authenticated API routes, OpenAI orchestration, and document generation.
- `api/index.js` exposes the Express app as a Vercel Function.
- `systemPrompt.js` contains the assistant operating instructions.
- `public/` contains the landing page and authenticated workspace.
- `test/` contains authentication and architecture checks.
- `docs/PRODUCT-ROADMAP.md` documents recommended product and platform improvements.

Clerk owns identity, sessions, account recovery, and organization membership. API routes derive the acting user and organization from the verified session rather than browser-supplied identity fields. Client persistence is namespaced by Clerk user ID.

## Quality checks

```bash
npm run check
npm test
```

High-stakes legal, supervision, and benefits guidance should ultimately use verified jurisdiction-specific sources, explicit citations, and human review. Sensitive case data should move from browser storage to encrypted, access-controlled persistence before production use at scale.
