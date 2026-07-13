const chat = document.getElementById("chat");
const form = document.getElementById("composer");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");
const newChatBtn = document.getElementById("new-chat");

// Full conversation history sent to the server each turn (API is stateless).
let history = [];
let streaming = false;

const STARTERS = [
  "I just got out and need housing",
  "Help me find a job",
  "I need to get my ID",
  "How do I apply for SNAP?",
  "Help me build a resume",
];

function renderWelcome() {
  chat.innerHTML = `
    <div class="welcome">
      <h2>Welcome back to the outside. 🌱</h2>
      <p>I'm here to help you get stable in your first 90 days — housing, work,
      ID, benefits, money, and more. No judgment, just next steps.</p>
      <p>Tell me your <strong>state</strong>, <strong>when you were released</strong>,
      and <strong>today's biggest priority</strong>.</p>
      <div class="chips">
        ${STARTERS.map((s) => `<button class="chip" type="button">${s}</button>`).join("")}
      </div>
    </div>`;
  chat.querySelectorAll(".chip").forEach((chip) =>
    chip.addEventListener("click", () => {
      input.value = chip.textContent;
      form.requestSubmit();
    })
  );
}

// Minimal, safe Markdown → HTML (escape first, then format a small subset).
function renderMarkdown(text) {
  const esc = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const lines = esc.split("\n");
  let html = "";
  let inList = null; // 'ul' | 'ol' | null

  const closeList = () => {
    if (inList) { html += `</${inList}>`; inList = null; }
  };

  for (const line of lines) {
    const t = line.trim();
    if (!t) { closeList(); continue; }

    const h = t.match(/^(#{1,3})\s+(.*)$/);
    if (h) { closeList(); const n = h[1].length; html += `<h${n}>${inline(h[2])}</h${n}>`; continue; }

    if (/^[-*]\s+/.test(t)) {
      if (inList !== "ul") { closeList(); html += "<ul>"; inList = "ul"; }
      html += `<li>${inline(t.replace(/^[-*]\s+/, ""))}</li>`;
      continue;
    }
    if (/^\d+\.\s+/.test(t)) {
      if (inList !== "ol") { closeList(); html += "<ol>"; inList = "ol"; }
      html += `<li>${inline(t.replace(/^\d+\.\s+/, ""))}</li>`;
      continue;
    }
    closeList();
    html += `<p>${inline(t)}</p>`;
  }
  closeList();
  return html;
}

function inline(s) {
  return s
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*(?!\*)(.+?)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/`(.+?)`/g, "<code>$1</code>");
}

function addMessage(role, contentHtml) {
  const el = document.createElement("div");
  el.className = `msg ${role}`;
  el.innerHTML = `
    <div class="avatar">${role === "user" ? "You" : "RN"}</div>
    <div class="bubble">${contentHtml}</div>`;
  chat.appendChild(el);
  chat.scrollTop = chat.scrollHeight;
  return el.querySelector(".bubble");
}

async function sendMessage(text) {
  if (streaming) return;
  if (chat.querySelector(".welcome")) chat.innerHTML = "";

  history.push({ role: "user", content: text });
  addMessage("user", renderMarkdown(text));

  const bubble = addMessage("assistant", `<div class="typing"><span></span><span></span><span></span></div>`);
  streaming = true;
  setBusy(true);

  let acc = "";
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history }),
    });
    if (!res.ok || !res.body) throw new Error("Request failed");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() || "";
      for (const chunk of chunks) {
        const evMatch = chunk.match(/^event: (.+)$/m);
        const dataMatch = chunk.match(/^data: (.+)$/m);
        if (!evMatch || !dataMatch) continue;
        const event = evMatch[1];
        const data = JSON.parse(dataMatch[1]);

        if (event === "delta") {
          acc += data.text;
          bubble.innerHTML = renderMarkdown(acc);
          chat.scrollTop = chat.scrollHeight;
        } else if (event === "error") {
          bubble.innerHTML = `<p>${data.message}</p>`;
        }
      }
    }
  } catch {
    bubble.innerHTML = `<p>Sorry — I couldn't reach the assistant. Please try again.</p>`;
  }

  if (acc.trim()) history.push({ role: "assistant", content: acc });
  streaming = false;
  setBusy(false);
  input.focus();
}

function setBusy(busy) {
  sendBtn.disabled = busy;
  input.disabled = busy;
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  autogrow();
  sendMessage(text);
});

input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    form.requestSubmit();
  }
});

function autogrow() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 180) + "px";
}
input.addEventListener("input", autogrow);

newChatBtn.addEventListener("click", () => {
  if (streaming) return;
  history = [];
  renderWelcome();
  input.focus();
});

renderWelcome();
input.focus();
