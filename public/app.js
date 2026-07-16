const $ = (id) => document.getElementById(id);
const ui = {
  auth: $("auth-root"),
  workspace: $("workspace"),
  chat: $("chat"),
  form: $("composer"),
  input: $("input"),
  send: $("send"),
  newChat: $("new-chat"),
  list: $("conversation-list"),
  count: $("conversation-count"),
  title: $("conversation-title"),
  follow: $("follow-ups"),
  memory: $("memory-list"),
  tasks: $("task-list"),
  progress: $("task-progress"),
  summary: $("case-summary"),
  context: $("context-panel"),
  toggle: $("toggle-context"),
  dialog: $("memory-dialog"),
  memoryForm: $("memory-form"),
  memoryLabel: $("memory-label"),
  memoryValue: $("memory-value"),
  addMemory: $("add-memory"),
};
const ENTRY_KEY = "reentry-navigator:entry-requested";
const landingPage = $("landing");
const siteHeader = document.querySelector(".site-header");
const entryWasRequested = sessionStorage.getItem(ENTRY_KEY) === "true";

if (entryWasRequested) {
  landingPage.hidden = true;
  document.body.classList.remove("landing-active");
  siteHeader.hidden = true;
  ui.auth.hidden = false;
} else {
  document.body.classList.add("landing-active");
  ui.auth.hidden = true;
}
const STARTER_LIBRARY = [
  "Review my progress and identify today's highest-impact step",
  "What deadline or obligation should I prepare for next?",
  "Help me turn one of my goals into a three-step plan",
  "Which open task can I realistically finish today?",
  "Help me prepare questions for my next appointment",
  "What information should I gather before making my next call?",
  "Show me what has changed since my last conversation",
  "Help me spot a barrier before it becomes urgent",
  "Create a plan for the next seven days",
  "What should I follow up on from my previous conversations?",
  "Help me organize the documents I may need next",
  "Turn my current priorities into a simple checklist",
];
let state,
  key,
  busy = false;
const uid = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);
const empty = () => ({
  conversations: [],
  activeId: null,
  memory: [],
  tasks: [],
  caseSummary: "",
});
function conversation() {
  return state.conversations.find((c) => c.id === state.activeId);
}
function create(render = true) {
  const c = {
    id: uid(),
    title: "New conversation",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    messages: [],
    followUps: [],
    starterSeed: Date.now() + state.conversations.length * 997,
  };
  state.conversations.unshift(c);
  state.activeId = c.id;
  if (key) save();
  if (render) renderAll();
}
function load(userId) {
  key = "reentry-navigator:" + userId;
  try {
    state = { ...empty(), ...JSON.parse(localStorage.getItem(key) || "{}") };
  } catch {
    state = empty();
  }
  if (!state.conversations.length) create(false);
  if (!state.conversations.some((c) => c.id === state.activeId))
    state.activeId = state.conversations[0].id;
}
function save() {
  localStorage.setItem(key, JSON.stringify(state));
}
function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function inline(s) {
  return s
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*(?!\*)(.+?)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener">$1</a>',
    );
}
function markdown(text) {
  const lines = esc(text).split("\n");
  let out = "",
    list = null;
  const close = () => {
    if (list) {
      out += "</" + list + ">";
      list = null;
    }
  };
  for (const raw of lines) {
    const s = raw.trim();
    if (!s) {
      close();
      continue;
    }
    const h = s.match(/^(#{1,3})\s+(.+)$/);
    if (h) {
      close();
      out +=
        "<h" + h[1].length + ">" + inline(h[2]) + "</h" + h[1].length + ">";
      continue;
    }
    const check = s.match(/^- \[( |x)\]\s+(.+)$/i);
    if (check) {
      if (list !== "ul") {
        close();
        out += '<ul class="md-checklist">';
        list = "ul";
      }
      out +=
        "<li><span>" +
        (check[1].toLowerCase() === "x" ? "\u2713" : "\u25cb") +
        "</span>" +
        inline(check[2]) +
        "</li>";
      continue;
    }
    if (/^[-*]\s+/.test(s)) {
      if (list !== "ul") {
        close();
        out += "<ul>";
        list = "ul";
      }
      out += "<li>" + inline(s.replace(/^[-*]\s+/, "")) + "</li>";
      continue;
    }
    if (/^\d+\.\s+/.test(s)) {
      if (list !== "ol") {
        close();
        out += "<ol>";
        list = "ol";
      }
      out += "<li>" + inline(s.replace(/^\d+\.\s+/, "")) + "</li>";
      continue;
    }
    if (/^&gt;\s+/.test(s)) {
      close();
      out +=
        "<blockquote>" + inline(s.replace(/^&gt;\s+/, "")) + "</blockquote>";
      continue;
    }
    close();
    out += "<p>" + inline(s) + "</p>";
  }
  close();
  return out;
}

function starterPrompts() {
  const active = conversation();
  const seed = Number(active.starterSeed || Date.parse(active.createdAt) || 1);
  const contextual = [];

  state.tasks
    .filter((task) => !task.completed)
    .slice(0, 4)
    .forEach((task) =>
      contextual.push("Help me make progress on: " + task.title),
    );

  state.memory.slice(-8).forEach((item) => {
    if (item.category === "goal") {
      contextual.push("What is my next best step toward " + item.value + "?");
    } else if (item.category === "barrier") {
      contextual.push("Help me work around this barrier: " + item.value);
    } else if (item.category === "resource") {
      contextual.push("How can I make better use of " + item.value + "?");
    } else if (item.category === "preference") {
      contextual.push(
        "Build a plan that respects this preference: " + item.value,
      );
    }
  });

  state.conversations
    .filter((item) => item.id !== active.id && item.messages.length)
    .slice(0, 5)
    .forEach((item) =>
      contextual.push("Continue the work from: " + item.title),
    );

  if (state.caseSummary) {
    contextual.push(
      "Review my case snapshot and tell me what should come next",
    );
  }

  const candidates = [...contextual, ...STARTER_LIBRARY]
    .map((prompt) => prompt.replace(/\s+/g, " ").trim().slice(0, 110))
    .filter(
      (prompt, index, all) =>
        prompt &&
        all.findIndex((item) => item.toLowerCase() === prompt.toLowerCase()) ===
          index,
    );

  const offset = Math.abs(seed) % candidates.length;
  const rotated = candidates.slice(offset).concat(candidates.slice(0, offset));
  return rotated.slice(0, 4);
}

function renderMessages() {
  const c = conversation();
  ui.chat.innerHTML = "";
  if (!c.messages.length) {
    ui.chat.innerHTML =
      '<div class="welcome"><span class="eyebrow">YOUR NAVIGATOR</span><h3>Turn uncertainty into a workable plan.</h3><p>Share what is happening. I will organize the facts, remember useful context, and build concrete next steps.</p><div class="starter-grid">' +
      starterPrompts()
        .map(
          (p) =>
            '<button class="starter" type="button">' + esc(p) + "</button>",
        )
        .join("") +
      "</div></div>";
    ui.chat
      .querySelectorAll(".starter")
      .forEach((b) => (b.onclick = () => sendMessage(b.textContent)));
    return;
  }
  c.messages.forEach((m) => {
    const el = document.createElement("article");
    el.className = "message " + m.role;
    el.innerHTML =
      '<div class="avatar">' +
      (m.role === "user" ? "You" : "RN") +
      '</div><div class="message-body">' +
      (m.role === "assistant"
        ? markdown(m.content)
        : "<p>" + esc(m.content) + "</p>") +
      "</div>";
    ui.chat.appendChild(el);
  });
  ui.chat.scrollTop = ui.chat.scrollHeight;
}
function renderConversations() {
  ui.count.textContent = state.conversations.length;
  ui.list.innerHTML = state.conversations
    .map(
      (c) =>
        '<button class="conversation-item ' +
        (c.id === state.activeId ? "active" : "") +
        '" data-id="' +
        c.id +
        '" type="button"><span>' +
        esc(c.title) +
        "</span><small>" +
        new Date(c.updatedAt).toLocaleDateString([], {
          month: "short",
          day: "numeric",
        }) +
        "</small></button>",
    )
    .join("");
  ui.list.querySelectorAll("button").forEach(
    (b) =>
      (b.onclick = () => {
        state.activeId = b.dataset.id;
        save();
        renderAll();
      }),
  );
}
function renderFollow() {
  const prompts = conversation().followUps || [];
  ui.follow.innerHTML = prompts.length
    ? '<span class="suggest-label">Suggested next</span>' +
      prompts
        .map(
          (p) =>
            '<button class="follow-up" type="button">' + esc(p) + "</button>",
        )
        .join("")
    : "";
  ui.follow
    .querySelectorAll("button")
    .forEach((b) => (b.onclick = () => sendMessage(b.textContent)));
}
function renderMemory() {
  ui.summary.textContent =
    state.caseSummary || "Details learned in conversation will appear here.";
  ui.memory.innerHTML = state.memory.length
    ? state.memory
        .map(
          (m) =>
            '<div class="memory-item"><span class="memory-category">' +
            esc(m.category) +
            "</span><div><strong>" +
            esc(m.label) +
            "</strong><p>" +
            esc(m.value) +
            '</p></div><button data-remove="' +
            m.id +
            '" aria-label="Remove">\u00d7</button></div>',
        )
        .join("")
    : '<p class="empty-state">No saved context yet.</p>';
  ui.memory.querySelectorAll("[data-remove]").forEach(
    (b) =>
      (b.onclick = () => {
        state.memory = state.memory.filter((m) => m.id !== b.dataset.remove);
        save();
        renderMemory();
      }),
  );
}
function renderTasks() {
  const open = state.tasks.filter((t) => !t.completed).length;
  ui.progress.textContent = open + " open";
  ui.tasks.innerHTML = state.tasks.length
    ? state.tasks
        .map(
          (t) =>
            '<label class="task-item ' +
            (t.completed ? "completed" : "") +
            '"><input type="checkbox" data-task="' +
            t.id +
            '" ' +
            (t.completed ? "checked" : "") +
            "><span><strong>" +
            esc(t.title) +
            "</strong><small>" +
            esc(t.detail) +
            (t.dueDate ? " \u00b7 " + esc(t.dueDate) : "") +
            '</small></span><i class="priority ' +
            t.priority +
            '">' +
            t.priority +
            "</i></label>",
        )
        .join("")
    : '<p class="empty-state">AI-generated actions will appear here.</p>';
  ui.tasks.querySelectorAll("[data-task]").forEach(
    (box) =>
      (box.onchange = () => {
        state.tasks.find((t) => t.id === box.dataset.task).completed =
          box.checked;
        save();
        renderTasks();
      }),
  );
}

function renderDocumentWorkflow() {
  const c = conversation();
  const draft = c.documentDraft;
  if (!draft || draft.status === "none") return;

  const card = document.createElement("section");
  card.className = "artifact-card";

  if (draft.status === "collecting") {
    const questions = c.intakeQuestions || [];
    card.innerHTML =
      '<div class="artifact-icon">DOC</div><div class="artifact-content"><span class="eyebrow">GUIDED DOCUMENT INTAKE</span><h3>' +
      esc(draft.title || "Tell me a little more") +
      "</h3><p>" +
      esc(
        draft.summary ||
          "Answer a few questions so I can personalize the document.",
      ) +
      "</p><ol>" +
      questions.map((question) => "<li>" + esc(question) + "</li>").join("") +
      '</ol><button class="primary-btn answer-intake" type="button">Answer these questions</button></div>';
    card.querySelector(".answer-intake").onclick = () => {
      ui.input.value = questions
        .map(
          (question, index) =>
            String(index + 1) + ". " + question + "\nAnswer: ",
        )
        .join("\n\n");
      grow();
      ui.input.focus();
    };
  } else if (draft.status === "ready") {
    card.classList.add("ready");
    card.innerHTML =
      '<div class="artifact-icon">READY</div><div class="artifact-content"><span class="eyebrow">PERSONALIZED DOCUMENT</span><h3>' +
      esc(draft.title) +
      "</h3><p>" +
      esc(draft.summary) +
      '</p><div class="artifact-sections">' +
      (draft.sections || [])
        .map((section) => "<span>" + esc(section.heading) + "</span>")
        .join("") +
      '</div><div class="artifact-actions"><button class="primary-btn" data-format="pdf" type="button">Download PDF</button><button class="ghost-btn" data-format="docx" type="button">Download DOCX</button></div></div>';
    card.querySelectorAll("[data-format]").forEach((button) => {
      button.onclick = () =>
        downloadDocument(draft, button.dataset.format, button);
    });
  }
  ui.chat.appendChild(card);
  ui.chat.scrollTop = ui.chat.scrollHeight;
}

async function downloadDocument(draft, format, button) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = "Generating...";
  try {
    const response = await fetch("/api/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft, format }),
    });
    if (!response.ok) {
      const payload = await response.json();
      throw new Error(payload.error || "Document generation failed.");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = (draft.filename || "reentry-document") + "." + format;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    window.alert(error.message || "The document could not be generated.");
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

function renderAll() {
  ui.title.textContent = conversation().title;
  renderConversations();
  renderMessages();
  renderDocumentWorkflow();
  renderFollow();
  renderMemory();
  renderTasks();
}
function merge(payload) {
  for (const x of payload.memoryUpdates || []) {
    if (
      !state.memory.some(
        (m) =>
          m.label.toLowerCase() === x.label.toLowerCase() &&
          m.value.toLowerCase() === x.value.toLowerCase(),
      )
    )
      state.memory.push({
        ...x,
        id: uid(),
        createdAt: new Date().toISOString(),
      });
  }
  for (const x of payload.actions || []) {
    if (
      !state.tasks.some(
        (t) => t.title.toLowerCase() === x.title.toLowerCase() && !t.completed,
      )
    )
      state.tasks.push({
        ...x,
        id: uid(),
        completed: false,
        createdAt: new Date().toISOString(),
      });
  }
  if (payload.caseSummary) state.caseSummary = payload.caseSummary;
}
async function sendMessage(value) {
  const text = String(value || "").trim();
  if (!text || busy) return;
  const c = conversation();
  c.messages.push({
    role: "user",
    content: text,
    createdAt: new Date().toISOString(),
  });
  if (c.title === "New conversation")
    c.title = text.slice(0, 48) + (text.length > 48 ? "\u2026" : "");
  c.updatedAt = new Date().toISOString();
  c.followUps = [];
  save();
  renderAll();
  const pending = document.createElement("article");
  pending.className = "message assistant pending";
  pending.innerHTML =
    '<div class="avatar">RN</div><div class="message-body"><div class="thinking"><span></span><span></span><span></span></div><p>Reviewing your case context\u2026</p></div>';
  ui.chat.appendChild(pending);
  busy = true;
  setBusy(true);
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: c.messages.map(({ role, content }) => ({ role, content })),
        memory: state.memory,
        tasks: state.tasks,
      }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Request failed");
    c.messages.push({
      role: "assistant",
      content: payload.markdown,
      createdAt: new Date().toISOString(),
    });
    c.followUps = payload.followUps || [];
    c.intakeQuestions = payload.intakeQuestions || [];
    c.documentDraft = payload.documentDraft || { status: "none" };
    c.updatedAt = new Date().toISOString();
    merge(payload);
    save();
  } catch (error) {
    c.messages.push({
      role: "assistant",
      content:
        "**I could not complete that request.** " +
        (error.message || "Please try again."),
      createdAt: new Date().toISOString(),
    });
  } finally {
    busy = false;
    setBusy(false);
    renderAll();
    ui.input.focus();
  }
}
function setBusy(value) {
  ui.send.disabled = value;
  ui.input.disabled = value;
  ui.newChat.disabled = value;
}
ui.form.onsubmit = (e) => {
  e.preventDefault();
  const value = ui.input.value;
  ui.input.value = "";
  grow();
  sendMessage(value);
};
ui.input.onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    ui.form.requestSubmit();
  }
};
function grow() {
  ui.input.style.height = "auto";
  ui.input.style.height = Math.min(ui.input.scrollHeight, 160) + "px";
}
ui.input.oninput = grow;
ui.newChat.onclick = () => !busy && create();
ui.toggle.onclick = () => ui.context.classList.toggle("open");
ui.addMemory.onclick = () => ui.dialog.showModal();
ui.memoryForm.onsubmit = (e) => {
  if (e.submitter && e.submitter.value === "cancel") return;
  e.preventDefault();
  state.memory.push({
    id: uid(),
    category: "profile",
    label: ui.memoryLabel.value.trim(),
    value: ui.memoryValue.value.trim(),
    createdAt: new Date().toISOString(),
  });
  ui.memoryForm.reset();
  ui.dialog.close();
  save();
  renderMemory();
};
function script(src, attrs = {}) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.defer = true;
    s.crossOrigin = "anonymous";
    Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}
async function boot() {
  const config = await (
    await fetch("/api/config", { cache: "no-store" })
  ).json();
  const encoded =
    config.clerkPublishableKey && config.clerkPublishableKey.split("_")[2];
  if (!encoded) throw new Error("Invalid Clerk configuration");
  const domain = atob(encoded).slice(0, -1);
  await script("https://" + domain + "/npm/@clerk/ui@1/dist/ui.browser.js");
  await script(
    "https://" + domain + "/npm/@clerk/clerk-js@6/dist/clerk.browser.js",
    { "data-clerk-publishable-key": config.clerkPublishableKey },
  );
  await window.Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } });
  window.Clerk.addListener(({ user }) => {
    if (user) activateWorkspace();
  });
  if (!window.Clerk.isSignedIn) {
    ui.auth.innerHTML = '<div id="sign-in"></div>';
    window.Clerk.mountSignIn($("sign-in"));
    return;
  }
  activateWorkspace();
}
function activateWorkspace() {
  if (!window.Clerk?.user) return;
  sessionStorage.removeItem(ENTRY_KEY);
  landingPage.hidden = true;
  document.body.classList.remove("landing-active");
  siteHeader.hidden = false;
  ui.auth.hidden = true;
  ui.workspace.hidden = false;
  if (!key) load(window.Clerk.user.id);
  if (!$("user-button").childElementCount) {
    window.Clerk.mountUserButton($("user-button"), { showName: true });
  }
  renderAll();
  ui.input.focus();
}
boot().catch((error) => {
  console.error(error);
  ui.auth.innerHTML = "<p>Secure workspace could not load. Please refresh.</p>";
});

/* Casework Studio enhancements */
const studio = {
  attachments: [],
  search: $("conversation-search"),
  attach: $("attach-button"),
  file: $("file-input"),
  tray: $("attachment-tray"),
  skillButton: $("use-skill"),
  skillDrawer: $("skill-drawer"),
  rename: $("rename-current"),
  renameDialog: $("conversation-dialog"),
  renameForm: $("conversation-form"),
  renameName: $("conversation-name"),
  deleteDialog: $("delete-dialog"),
  deleteForm: $("delete-form"),
  skillDialog: $("skill-dialog"),
  skillForm: $("skill-form"),
  toast: $("toast"),
  pendingDelete: null,
};
const defaultSkills = [
  {
    id: "resume",
    name: "Resume Builder",
    description: "Build a focused resume step by step.",
    prompt:
      "Run the Resume Builder skill. Ask me only the missing questions, then create a polished resume.",
  },
  {
    id: "document",
    name: "Analyze a document",
    description: "Explain a file and identify next steps.",
    prompt:
      "Analyze the attached document. Summarize it in plain language, flag deadlines, and suggest next steps.",
  },
  {
    id: "benefits",
    name: "Benefits Application",
    description: "Prepare for a benefits application.",
    prompt:
      "Run the Benefits Application skill. Ask targeted intake questions and build my application checklist.",
  },
  {
    id: "interview",
    name: "Interview Practice",
    description: "Practice answers for a target role.",
    prompt:
      "Run Interview Practice. Ask about my target job, then interview me one question at a time.",
  },
];
function notify(message) {
  studio.toast.textContent = message;
  studio.toast.classList.add("show");
  setTimeout(() => studio.toast.classList.remove("show"), 2200);
}
function allSkills() {
  return [...defaultSkills, ...(state.skills || [])];
}
const originalLoad = load;
load = (userId) => {
  originalLoad(userId);
  state.skills ||= [];
};

renderConversations = function () {
  const query = (studio.search?.value || "").trim().toLowerCase();
  const rows = state.conversations.filter((c) =>
    c.title.toLowerCase().includes(query),
  );
  ui.count.textContent = state.conversations.length;
  ui.list.innerHTML =
    rows
      .map(
        (c) =>
          '<div class="conversation-row ' +
          (c.id === state.activeId ? "active" : "") +
          '" data-row="' +
          c.id +
          '">' +
          '<button class="conversation-select" data-select="' +
          c.id +
          '" type="button"><span>' +
          esc(c.title) +
          "</span><small>" +
          new Date(c.updatedAt).toLocaleDateString([], {
            month: "short",
            day: "numeric",
          }) +
          "</small></button>" +
          '<button class="conversation-more" data-more="' +
          c.id +
          '" type="button" aria-label="Conversation actions">More</button>' +
          '<div class="conversation-menu" data-menu="' +
          c.id +
          '" hidden><button data-rename="' +
          c.id +
          '">Rename</button><button class="delete-action" data-delete="' +
          c.id +
          '">Delete</button></div></div>',
      )
      .join("") || '<p class="empty-state">No conversations found.</p>';
  ui.list.querySelectorAll("[data-select]").forEach(
    (b) =>
      (b.onclick = () => {
        state.activeId = b.dataset.select;
        save();
        renderAll();
      }),
  );
  ui.list.querySelectorAll("[data-more]").forEach(
    (b) =>
      (b.onclick = (event) => {
        event.stopPropagation();
        const menu = ui.list.querySelector(
          '[data-menu="' + b.dataset.more + '"]',
        );
        ui.list.querySelectorAll(".conversation-menu").forEach((m) => {
          if (m !== menu) m.hidden = true;
        });
        menu.hidden = !menu.hidden;
      }),
  );
  ui.list
    .querySelectorAll("[data-rename]")
    .forEach((b) => (b.onclick = () => openRename(b.dataset.rename)));
  ui.list.querySelectorAll("[data-delete]").forEach(
    (b) =>
      (b.onclick = () => {
        studio.pendingDelete = b.dataset.delete;
        studio.deleteDialog.showModal();
      }),
  );
};
function openRename(id = state.activeId) {
  state.activeId = id;
  studio.renameName.value = conversation().title;
  studio.renameDialog.showModal();
  studio.renameName.select();
}
studio.rename.onclick = () => openRename();
studio.renameForm.onsubmit = (e) => {
  if (e.submitter?.value === "cancel") return;
  e.preventDefault();
  const name = studio.renameName.value.trim();
  if (!name) return;
  conversation().title = name;
  conversation().updatedAt = new Date().toISOString();
  save();
  studio.renameDialog.close();
  renderAll();
  notify("Conversation renamed");
};
studio.deleteForm.onsubmit = (e) => {
  if (e.submitter?.value === "cancel") return;
  e.preventDefault();
  state.conversations = state.conversations.filter(
    (c) => c.id !== studio.pendingDelete,
  );
  if (!state.conversations.length) create(false);
  state.activeId = state.conversations[0].id;
  save();
  studio.deleteDialog.close();
  renderAll();
  notify("Conversation deleted");
};
studio.search.oninput = renderConversations;

function renderAttachments() {
  studio.tray.hidden = !studio.attachments.length;
  studio.tray.innerHTML = studio.attachments
    .map(
      (file, index) =>
        '<div class="attachment"><div class="file-type">' +
        esc(
          file.type.startsWith("image/")
            ? "IMG"
            : file.name.split(".").pop().toUpperCase(),
        ) +
        "</div><div><strong>" +
        esc(file.name) +
        "</strong><small>" +
        Math.max(1, Math.round(file.size / 1024)) +
        " KB \u00b7 Ready</small></div>" +
        '<button data-remove-file="' +
        index +
        '" aria-label="Remove attachment">Remove</button></div>',
    )
    .join("");
  studio.tray.querySelectorAll("[data-remove-file]").forEach(
    (b) =>
      (b.onclick = () => {
        studio.attachments.splice(Number(b.dataset.removeFile), 1);
        renderAttachments();
      }),
  );
}
studio.attach.onclick = () => studio.file.click();
studio.file.onchange = () => {
  const files = [...studio.file.files].slice(0, 6);
  const tooLarge = files.find((f) => f.size > 10 * 1024 * 1024);
  if (tooLarge) notify("Files must be under 10 MB");
  studio.attachments.push(...files.filter((f) => f.size <= 10 * 1024 * 1024));
  studio.file.value = "";
  renderAttachments();
};
const baseSend = sendMessage;
sendMessage = async (value) => {
  let text = String(value || "").trim();
  if (studio.attachments.length) {
    text +=
      (text ? "\n\n" : "") +
      "Attached files:\n" +
      studio.attachments
        .map((f) => "- " + f.name + " (" + f.type + ")")
        .join("\n");
  }
  studio.attachments = [];
  renderAttachments();
  return baseSend(text);
};

function renderSkills() {
  studio.skillDrawer.innerHTML =
    '<div class="skill-drawer-head"><div><strong>Choose a skill</strong><small>Reusable guided workflows</small></div><button data-close-skills>Close</button></div>' +
    allSkills()
      .map(
        (skill) =>
          '<button class="skill-choice" data-skill="' +
          esc(skill.id) +
          '"><strong>' +
          esc(skill.name) +
          "</strong><small>" +
          esc(skill.description) +
          "</small></button>",
      )
      .join("") +
    '<button class="create-skill" data-create-skill>Create a skill</button>';
  studio.skillDrawer.querySelector("[data-close-skills]").onclick = () =>
    (studio.skillDrawer.hidden = true);
  studio.skillDrawer.querySelector("[data-create-skill]").onclick = () => {
    studio.skillDrawer.hidden = true;
    studio.skillDialog.showModal();
  };
  studio.skillDrawer.querySelectorAll("[data-skill]").forEach(
    (b) =>
      (b.onclick = () => {
        const skill = allSkills().find((item) => item.id === b.dataset.skill);
        ui.input.value = skill.prompt;
        studio.skillDrawer.hidden = true;
        grow();
        ui.input.focus();
      }),
  );
}
studio.skillButton.onclick = () => {
  renderSkills();
  studio.skillDrawer.hidden = !studio.skillDrawer.hidden;
};
studio.skillForm.onsubmit = (e) => {
  if (e.submitter?.value === "cancel") return;
  e.preventDefault();
  const name = $("skill-name").value.trim(),
    instructions = $("skill-instructions").value.trim(),
    output = $("skill-output").value;
  state.skills.push({
    id: uid(),
    name,
    description: output + " \u00b7 Custom skill",
    prompt:
      "Run my " +
      name +
      " skill. Follow these instructions: " +
      instructions +
      " Produce: " +
      output +
      ".",
  });
  save();
  studio.skillForm.reset();
  studio.skillDialog.close();
  notify("Skill created");
  renderSkills();
};

document.querySelector(".brand").addEventListener("click", () => {
  if (matchMedia("(max-width: 720px)").matches)
    document.querySelector(".history-panel").classList.toggle("open");
});

const featureNav = document.createElement("nav");
featureNav.className = "feature-nav";
featureNav.setAttribute("aria-label", "Workspace");
featureNav.innerHTML = [
  "Studio",
  "Today",
  "Plan",
  "Documents",
  "Skills",
  "Resources",
]
  .map(
    (name) =>
      '<button type="button" data-feature="' +
      name.toLowerCase() +
      '" class="' +
      (name === "Studio" ? "active" : "") +
      '">' +
      name +
      "</button>",
  )
  .join("");
document
  .querySelector(".history-panel")
  .insertBefore(
    featureNav,
    document.querySelector(".history-panel").firstChild.nextSibling,
  );
function featurePage(feature) {
  const active = conversation();
  if (feature === "studio") {
    renderAll();
    ui.form.hidden = false;
    ui.follow.hidden = false;
    document.querySelector(".disclaimer").hidden = false;
    return;
  }
  ui.form.hidden = true;
  ui.follow.hidden = true;
  document.querySelector(".disclaimer").hidden = true;
  const openTasks = state.tasks.filter((task) => !task.completed);
  const pages = {
    today: [
      "Today",
      "Focus on the step that unlocks the most progress.",
      '<div class="priority-feature"><span>TOP PRIORITY</span><h3>' +
        (openTasks[0] ? esc(openTasks[0].title) : "Choose your next priority") +
        "</h3><p>" +
        (openTasks[0]
          ? esc(openTasks[0].detail)
          : "Ask Navigator to build a focused plan for today.") +
        "</p><button data-return>Work on this with Navigator</button></div>",
    ],
    plan: [
      "My plan",
      "Your active steps, organized in one place.",
      '<div class="feature-list">' +
        (openTasks
          .map(
            (t, i) =>
              "<div><strong>" +
              (i + 1) +
              ". " +
              esc(t.title) +
              "</strong><small>" +
              esc(t.dueDate || "No deadline") +
              "</small></div>",
          )
          .join("") || "<p>No open tasks yet.</p>") +
        "</div>",
    ],
    documents: [
      "Documents",
      "Create, review, and download personalized files.",
      '<div class="feature-list"><div><strong>Resume \u2014 Alex Rivera</strong><small>Ready to review \u00b7 PDF and DOCX</small></div><div><strong>Upload a document</strong><small>Attach a PDF, Word file, image, or text file in Studio.</small></div></div>',
    ],
    skills: [
      "Skills",
      "Reusable guided workflows that turn a goal into an outcome.",
      '<div class="skills-grid">' +
        allSkills()
          .map(
            (s) =>
              '<button data-run-feature-skill="' +
              esc(s.id) +
              '"><strong>' +
              esc(s.name) +
              "</strong><small>" +
              esc(s.description) +
              "</small></button>",
          )
          .join("") +
        "<button data-create-feature-skill><strong>Create a skill</strong><small>Add your own instructions and output.</small></button></div>",
    ],
    resources: [
      "Resources",
      "Practical starting points for your next step.",
      '<div class="feature-list"><div><strong>Identity documents</strong><small>Prepare for state ID and vital-record requests.</small></div><div><strong>Employment</strong><small>Resume, interview, and job-search support.</small></div><div><strong>Benefits and stability</strong><small>Organize applications and important deadlines.</small></div></div>',
    ],
  };
  const [title, subtitle, body] = pages[feature];
  ui.title.textContent = title;
  ui.chat.innerHTML =
    '<section class="feature-page"><span class="eyebrow">YOUR WORKSPACE</span><h2>' +
    title +
    "</h2><p>" +
    subtitle +
    "</p>" +
    body +
    "</section>";
  ui.chat
    .querySelector("[data-return]")
    ?.addEventListener("click", () => selectFeature("studio"));
  ui.chat
    .querySelector("[data-create-feature-skill]")
    ?.addEventListener("click", () => studio.skillDialog.showModal());
  ui.chat.querySelectorAll("[data-run-feature-skill]").forEach(
    (b) =>
      (b.onclick = () => {
        const s = allSkills().find((x) => x.id === b.dataset.runFeatureSkill);
        selectFeature("studio");
        ui.input.value = s.prompt;
        grow();
        ui.input.focus();
      }),
  );
}
function selectFeature(feature) {
  featureNav
    .querySelectorAll("button")
    .forEach((b) =>
      b.classList.toggle("active", b.dataset.feature === feature),
    );
  featurePage(feature);
}
featureNav
  .querySelectorAll("button")
  .forEach((b) => (b.onclick = () => selectFeature(b.dataset.feature)));

/* Persistent light/dark theme */
const themeToggle = document.createElement("button");
themeToggle.id = "theme-toggle";
themeToggle.className = "theme-toggle";
themeToggle.type = "button";
document
  .querySelector(".header-actions")
  .insertBefore(themeToggle, document.querySelector("#user-button"));
const savedTheme = localStorage.getItem("reentry-navigator:theme");
const preferredTheme = matchMedia("(prefers-color-scheme: dark)").matches
  ? "dark"
  : "light";
function setTheme(theme, persist = true) {
  document.documentElement.dataset.theme = theme;
  themeToggle.textContent = theme === "dark" ? "Light mode" : "Dark mode";
  themeToggle.setAttribute(
    "aria-label",
    "Switch to " + (theme === "dark" ? "light" : "dark") + " mode",
  );
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "dark" ? "#0d1713" : "#f6f7f4");
  if (persist) localStorage.setItem("reentry-navigator:theme", theme);
}
setTheme(savedTheme || preferredTheme, Boolean(savedTheme));
themeToggle.onclick = () =>
  setTheme(
    document.documentElement.dataset.theme === "dark" ? "light" : "dark",
  );

/* Independent collapsible sidebars */
const leftSidebarToggle = document.createElement("button");
leftSidebarToggle.id = "toggle-left-sidebar";
leftSidebarToggle.className = "sidebar-toggle";
leftSidebarToggle.type = "button";
leftSidebarToggle.innerHTML =
  '<span aria-hidden="true">☰</span><span class="toggle-label">Conversations</span>';
leftSidebarToggle.setAttribute("aria-controls", "conversation-list");
const rightSidebarToggle = document.createElement("button");
rightSidebarToggle.id = "toggle-right-sidebar";
rightSidebarToggle.className = "sidebar-toggle";
rightSidebarToggle.type = "button";
rightSidebarToggle.innerHTML =
  '<span aria-hidden="true">☰</span><span class="toggle-label">Case & memory</span>';
rightSidebarToggle.setAttribute("aria-controls", "context-panel");
const sidebarHeader = document.querySelector(".conversation-header");
sidebarHeader.insertBefore(leftSidebarToggle, sidebarHeader.firstChild);
document.querySelector(".conversation-tools").appendChild(rightSidebarToggle);
const sidebarPrefs = JSON.parse(
  localStorage.getItem("reentry-navigator:sidebars") ||
    '{"left":true,"right":true}',
);
function syncSidebars() {
  const mobile = matchMedia("(max-width: 720px)").matches;
  ui.workspace.classList.toggle("left-collapsed", !sidebarPrefs.left);
  ui.workspace.classList.toggle("right-collapsed", !sidebarPrefs.right);
  document
    .querySelector(".history-panel")
    .classList.toggle("open", mobile && sidebarPrefs.left);
  ui.context.classList.toggle("open", mobile && sidebarPrefs.right);
  leftSidebarToggle.setAttribute("aria-expanded", String(sidebarPrefs.left));
  rightSidebarToggle.setAttribute("aria-expanded", String(sidebarPrefs.right));
  leftSidebarToggle.title =
    (sidebarPrefs.left ? "Close" : "Open") + " conversations sidebar";
  rightSidebarToggle.title =
    (sidebarPrefs.right ? "Close" : "Open") + " case and memory sidebar";
  localStorage.setItem(
    "reentry-navigator:sidebars",
    JSON.stringify(sidebarPrefs),
  );
}
leftSidebarToggle.onclick = () => {
  sidebarPrefs.left = !sidebarPrefs.left;
  syncSidebars();
};
rightSidebarToggle.onclick = () => {
  sidebarPrefs.right = !sidebarPrefs.right;
  syncSidebars();
};
ui.toggle.onclick = () => {
  sidebarPrefs.right = !sidebarPrefs.right;
  syncSidebars();
};
matchMedia("(max-width: 720px)").addEventListener("change", syncSidebars);
syncSidebars();

/* Public landing page and Clerk entry flow */
async function enterReentryApp() {
  sessionStorage.setItem(ENTRY_KEY, "true");
  landingPage.hidden = true;
  document.body.classList.remove("landing-active");
  siteHeader.hidden = true;
  ui.workspace.hidden = true;
  ui.auth.hidden = false;
  for (let attempt = 0; attempt < 40 && !window.Clerk; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (window.Clerk?.isSignedIn) {
    activateWorkspace();
  }
}
document
  .querySelectorAll("[data-enter-app]")
  .forEach((button) => button.addEventListener("click", enterReentryApp));
window.addEventListener("pageshow", () => {
  if (!landingPage.hidden && !entryWasRequested) {
    document.body.classList.add("landing-active");
    ui.auth.hidden = true;
  }
});
