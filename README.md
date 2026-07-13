# Reentry Navigator AI

An AI caseworker assistant that supports individuals returning from incarceration
during their first 90 days after release — housing, employment, ID documents,
benefits, financial literacy, and more. Built on Claude (`claude-opus-4-8`).

> **Guidance only.** This tool does not replace an attorney, therapist, probation
> officer, or licensed social worker.

## What's inside

```
server.js         Express server; streams Claude responses over SSE (keeps the API key server-side)
systemPrompt.js   The Reentry Navigator persona / operating instructions
public/           Chat UI (index.html, styles.css, app.js)
```

## Run it

Requires Node 20+.

```bash
npm install
export ANTHROPIC_API_KEY=sk-ant-...   # your Anthropic API key
npm start
```

Then open http://localhost:3000.

For live reload during development: `npm run dev`.

## Configuration

| Variable            | Default           | Purpose                        |
| ------------------- | ----------------- | ------------------------------ |
| `ANTHROPIC_API_KEY` | —  (**required**) | Your Anthropic API key         |
| `MODEL`             | `claude-opus-4-8` | Claude model to use            |
| `MAX_TOKENS`        | `2048`            | Max tokens per reply           |
| `PORT`              | `3000`            | Server port                    |

## How it works

- The browser holds the full conversation and posts it to `POST /api/chat`.
- The server prepends the system prompt (with prompt caching enabled) and streams
  the reply back token-by-token via Server-Sent Events.
- The API key never reaches the browser.

## Notes & next steps

- **High-stakes accuracy:** benefits eligibility, probation rules, and legal
  deadlines vary by state and change often. Consider backing these with verified,
  sourced, human-reviewed data rather than model recall alone.
- **Privacy:** this starter keeps conversations in the browser only (nothing is
  persisted server-side). If you add storage, treat criminal-history and
  benefits data as sensitive and handle it accordingly.
- Possible additions: state-specific resource directories, resume/cover-letter
  export, save/resume conversations, and authentication for case managers.
