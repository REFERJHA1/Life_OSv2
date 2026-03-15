import { renderStreakBadge } from "./streak.js";
import { aiChat } from "../services/common.js";

const STORAGE_KEY = "lifeos_ai_workspace";

const sessionListEl = document.getElementById("aiSessionList");
const activeTitleEl = document.getElementById("aiActiveSessionTitle");
const messagesEl = document.getElementById("aiMessages");
const statusEl = document.getElementById("aiStatus");
const promptInput = document.getElementById("aiPromptInput");
const composerForm = document.getElementById("aiComposerForm");
const sendBtn = document.getElementById("aiSendBtn");
const micBtn = document.getElementById("aiMicBtn");
const providerSelect = document.getElementById("aiProviderSelect");
const profileInput = document.getElementById("aiProfileInput");
const includeSiteContextInput = document.getElementById("aiIncludeSiteContext");
const includeCodeContextInput = document.getElementById("aiIncludeCodeContext");
const voiceRepliesInput = document.getElementById("aiVoiceReplies");
const contextStatusEl = document.getElementById("aiContextStatus");

const newSessionBtn = document.getElementById("aiNewSessionBtn");
const renameBtn = document.getElementById("aiRenameSessionBtn");
const deleteBtn = document.getElementById("aiDeleteSessionBtn");
const saveProfileBtn = document.getElementById("aiSaveProfileBtn");

let state = loadState_();
let speechRecognition_ = null;
let isListening_ = false;
let codeContextCache_ = null;
let siteContextCache_ = null;

function getDefaultState_() {
  return {
    provider: "DeepSeek",
    profile: "",
    includeSiteContext: true,
    includeCodeContext: true,
    voiceReplies: false,
    activeSessionId: "s1",
    sessions: [
      {
        id: "s1",
        name: "Session 1",
        messages: []
      }
    ]
  };
}

function normalizeMessage_(message) {
  return {
    role: String(message && message.role || "user"),
    text: String(message && message.text || ""),
    createdAt: normalizeTimestamp_(message && (message.createdAt || message.timestamp || message.date))
  };
}

function normalizeTimestamp_(value) {
  if (!value) return "";

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}

function createMessage_(role, text) {
  return {
    role: role,
    text: String(text || ""),
    createdAt: new Date().toISOString()
  };
}

function getMessageDateKey_(message) {
  const stamp = normalizeTimestamp_(message && message.createdAt);
  return stamp ? stamp.slice(0, 10) : "";
}

function formatMessageDate_(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";

  return new Intl.DateTimeFormat(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(parsed);
}

function formatMessageTime_(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";

  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(parsed);
}

function loadState_() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return getDefaultState_();
    }

    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.sessions) || !parsed.sessions.length) {
      return getDefaultState_();
    }

    return {
      provider: String(parsed.provider || "DeepSeek"),
      profile: String(parsed.profile || ""),
      includeSiteContext: parsed.includeSiteContext !== false,
      includeCodeContext: parsed.includeCodeContext !== false,
      voiceReplies: Boolean(parsed.voiceReplies),
      activeSessionId: String(parsed.activeSessionId || parsed.sessions[0].id),
      sessions: parsed.sessions.map((session) => {
        return {
          id: String(session.id),
          name: String(session.name || "Session"),
          messages: Array.isArray(session.messages) ? session.messages.map(normalizeMessage_) : []
        };
      })
    };
  } catch (error) {
    return getDefaultState_();
  }
}

function persistState_() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function getActiveSession_() {
  const selected = state.sessions.find((session) => session.id === state.activeSessionId);
  return selected || state.sessions[0];
}

function renderSessionList_() {
  sessionListEl.innerHTML = "";

  state.sessions.forEach((session) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ai-session-item";
    if (session.id === state.activeSessionId) {
      button.classList.add("active");
    }
    button.textContent = session.name;
    button.addEventListener("click", () => {
      state.activeSessionId = session.id;
      persistState_();
      render_();
    });
    sessionListEl.appendChild(button);
  });
}

function renderMessages_() {
  const session = getActiveSession_();
  messagesEl.innerHTML = "";
  let lastDateKey = "";

  if (!session.messages.length) {
    const empty = document.createElement("p");
    empty.className = "muted ai-empty-state";
    empty.textContent = "No messages yet. Start the conversation!";
    messagesEl.appendChild(empty);
    return;
  }

  session.messages.forEach((message) => {
    const dateKey = getMessageDateKey_(message);
    if (dateKey && dateKey !== lastDateKey) {
      const separator = document.createElement("div");
      separator.className = "ai-date-separator";

      const separatorLabel = document.createElement("span");
      separatorLabel.textContent = formatMessageDate_(message.createdAt);

      separator.appendChild(separatorLabel);
      messagesEl.appendChild(separator);
      lastDateKey = dateKey;
    }

    const block = document.createElement("article");
    block.className = "ai-message ai-message-" + message.role;

    const role = document.createElement("p");
    role.className = "ai-message-role";
    role.textContent = message.role === "user" ? "You" : state.provider;

    const text = document.createElement("p");
    text.className = "ai-message-text";
    text.textContent = message.text;

    const meta = document.createElement("div");
    meta.className = "ai-message-meta";

    const time = document.createElement("span");
    time.className = "ai-message-time";
    time.textContent = formatMessageTime_(message.createdAt);

    block.appendChild(role);
    block.appendChild(text);
    if (time.textContent) {
      meta.appendChild(time);
      block.appendChild(meta);
    }
    messagesEl.appendChild(block);
  });

  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function render_() {
  const session = getActiveSession_();
  activeTitleEl.textContent = session ? session.name : "Session";
  providerSelect.value = state.provider;
  profileInput.value = state.profile;
  if (includeSiteContextInput) includeSiteContextInput.checked = state.includeSiteContext !== false;
  if (includeCodeContextInput) includeCodeContextInput.checked = state.includeCodeContext !== false;
  if (voiceRepliesInput) voiceRepliesInput.checked = Boolean(state.voiceReplies);
  renderSessionList_();
  renderMessages_();
  renderContextStatus_();
}

function setStatus_(text, isError) {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", Boolean(isError));
}

function renderContextStatus_() {
  if (!contextStatusEl) return;

  const parts = [];
  if (state.includeSiteContext) parts.push("site context on");
  if (state.includeCodeContext) parts.push("code map on");
  if (state.voiceReplies) parts.push("voice replies on");

  contextStatusEl.textContent = parts.length
    ? "AI context: " + parts.join(" • ")
    : "AI context: basic chat only";
}

function createSession_() {
  const nextNumber = state.sessions.length + 1;
  const newSession = {
    id: "s" + String(new Date().getTime()),
    name: "Session " + nextNumber,
    messages: []
  };
  state.sessions.push(newSession);
  state.activeSessionId = newSession.id;
  persistState_();
  render_();
}

function renameSession_() {
  const session = getActiveSession_();
  if (!session) return;

  const nextName = window.prompt("Rename session:", session.name);
  if (nextName == null) return;

  const trimmed = String(nextName || "").trim();
  if (!trimmed) return;

  session.name = trimmed;
  persistState_();
  render_();
}

function deleteSession_() {
  if (state.sessions.length <= 1) {
    setStatus_("At least one session is required.", true);
    return;
  }

  const session = getActiveSession_();
  if (!session) return;

  const shouldDelete = window.confirm("Delete this session?");
  if (!shouldDelete) return;

  state.sessions = state.sessions.filter((item) => item.id !== session.id);
  state.activeSessionId = state.sessions[0].id;
  persistState_();
  render_();
  setStatus_("Session deleted.", false);
}

async function buildAiMessages_(session) {
  const messages = [];
  const profileParts = [];
  const profile = String(state.profile || "").trim();

  if (profile) {
    profileParts.push("User profile context: " + profile);
  }

  if (state.includeSiteContext) {
    const siteContext = await getSiteContext_();
    if (siteContext) {
      profileParts.push(siteContext);
    }
  }

  if (state.includeCodeContext) {
    const codeContext = await getCodeContext_();
    if (codeContext) {
      profileParts.push(codeContext);
    }
  }

  if (profileParts.length) {
    messages.push({
      role: "system",
      content: profileParts.join("\n\n").slice(0, 3600)
    });
  }

  session.messages.forEach((message) => {
    const role = String(message.role || "user").toLowerCase();
    const content = String(message.text || "").trim();
    if (!content) return;

    messages.push({
      role: role === "assistant" ? "assistant" : "user",
      content
    });
  });

  return messages;
}

async function sendMessage_(event) {
  event.preventDefault();
  const text = String(promptInput.value || "").trim();
  if (!text) return;

  const session = getActiveSession_();
  if (!session) return;

  session.messages.push(createMessage_("user", text));
  promptInput.value = "";
  persistState_();
  render_();

  if (sendBtn) {
    sendBtn.disabled = true;
    sendBtn.textContent = "...";
  }

  setStatus_("Thinking...", false);

  try {
    const messages = await buildAiMessages_(session);
    const result = await aiChat({
      provider: state.provider,
      messages: messages,
      temperature: 0.7
    });

    const replyText = String(result.reply || "").trim() || "No response from provider.";
    session.messages.push(createMessage_("assistant", replyText));

    persistState_();
    render_();
    setStatus_("Message sent.", false);
    maybeSpeakReply_(replyText);
  } catch (error) {
    setStatus_("AI request failed: " + String(error && error.message || "Unknown error"), true);
  } finally {
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.textContent = "Send";
    }
  }
}

function getSiteContext_() {
  if (siteContextCache_) {
    return Promise.resolve(siteContextCache_);
  }

  const headings = Array.from(document.querySelectorAll("h1, h2")).map((node) => String(node.textContent || "").trim()).filter(Boolean);
  const navLinks = Array.from(document.querySelectorAll(".top-nav a")).map((node) => String(node.textContent || "").trim()).filter(Boolean);
  const pageSummary = [
    "Current page: AI Assistant",
    "Available navigation: " + navLinks.join(", "),
    "Visible section headings: " + headings.join(", "),
    "Life_OS is a productivity app with dashboard, work, personal, habits, journal, analytics, timetable, and AI pages."
  ].join("\n");

  siteContextCache_ = pageSummary;
  return Promise.resolve(pageSummary);
}

async function getCodeContext_() {
  if (codeContextCache_) {
    return codeContextCache_;
  }

  const files = [
    { path: "../app.js", label: "dashboard logic" },
    { path: "../index.html", label: "dashboard markup" },
    { path: "./work.js", label: "work tasks logic" },
    { path: "./personal.js", label: "personal tasks logic" },
    { path: "../services/common.js", label: "frontend API client" }
  ];

  const chunks = [];
  for (let i = 0; i < files.length; i++) {
    try {
      const response = await fetch(files[i].path, { cache: "no-store" });
      if (!response.ok) continue;
      const text = await response.text();
      chunks.push(files[i].label + ":\n" + text.replace(/\s+/g, " ").trim().slice(0, 700));
    } catch (error) {
    }
  }

  const staticMap = [
    "Code map:",
    "- app.js loads dashboard score, tasks, habits, and quick journal.",
    "- services/common.js handles all Apps Script API requests.",
    "- work.js and personal.js manage task create/edit/reschedule/complete flows.",
    "- AI page is a frontend chat workspace using provider-based backend AI routing."
  ].join("\n");

  codeContextCache_ = [staticMap].concat(chunks).join("\n\n").slice(0, 3200);
  return codeContextCache_;
}

function initVoiceInput_() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition || !micBtn) {
    if (micBtn) {
      micBtn.disabled = true;
      micBtn.textContent = "No Mic";
    }
    return;
  }

  speechRecognition_ = new Recognition();
  speechRecognition_.lang = "en-US";
  speechRecognition_.interimResults = true;
  speechRecognition_.continuous = false;

  speechRecognition_.addEventListener("start", () => {
    isListening_ = true;
    micBtn.classList.add("ai-voice-active");
    micBtn.textContent = "Listening";
    setStatus_("Listening...", false);
  });

  speechRecognition_.addEventListener("result", (event) => {
    const transcript = Array.from(event.results)
      .map((result) => result[0] && result[0].transcript ? result[0].transcript : "")
      .join(" ")
      .trim();

    if (transcript) {
      promptInput.value = transcript;
    }
  });

  speechRecognition_.addEventListener("end", () => {
    isListening_ = false;
    micBtn.classList.remove("ai-voice-active");
    micBtn.textContent = "Voice";
  });

  speechRecognition_.addEventListener("error", () => {
    setStatus_("Voice input failed in this browser/session.", true);
  });

  micBtn.addEventListener("click", () => {
    if (!speechRecognition_) return;

    if (isListening_) {
      speechRecognition_.stop();
      return;
    }

    try {
      speechRecognition_.start();
    } catch (error) {
      setStatus_("Voice input could not start.", true);
    }
  });
}

function maybeSpeakReply_(text) {
  if (!state.voiceReplies || !window.speechSynthesis || !text) {
    return;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(String(text).slice(0, 800));
    utterance.rate = 1;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  } catch (error) {
  }
}

providerSelect.addEventListener("change", () => {
  state.provider = providerSelect.value;
  persistState_();
  render_();
});

saveProfileBtn.addEventListener("click", () => {
  state.profile = String(profileInput.value || "").trim();
  persistState_();
  setStatus_("Profile saved.", false);
});

if (includeSiteContextInput) {
  includeSiteContextInput.addEventListener("change", () => {
    state.includeSiteContext = includeSiteContextInput.checked;
    persistState_();
    renderContextStatus_();
  });
}

if (includeCodeContextInput) {
  includeCodeContextInput.addEventListener("change", () => {
    state.includeCodeContext = includeCodeContextInput.checked;
    persistState_();
    renderContextStatus_();
  });
}

if (voiceRepliesInput) {
  voiceRepliesInput.addEventListener("change", () => {
    state.voiceReplies = voiceRepliesInput.checked;
    persistState_();
    renderContextStatus_();
  });
}

newSessionBtn.addEventListener("click", createSession_);
renameBtn.addEventListener("click", renameSession_);
deleteBtn.addEventListener("click", deleteSession_);
composerForm.addEventListener("submit", sendMessage_);

initVoiceInput_();
render_();
renderStreakBadge();
