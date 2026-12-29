// ==========================================
// AI Hotel Chat Frontend Script (app.js)
// ==========================================

const CONFIG = {
  SUPABASE_URL:
    window.SUPABASE_URL ||
    window.ENV?.SUPABASE_URL ||
    "https://idsiatzjostngkaeurjf.supabase.co",
  SUPABASE_ANON_KEY:
    window.SUPABASE_ANON_KEY ||
    window.ENV?.SUPABASE_ANON_KEY ||
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imlkc2lhdHpqb3N0bmdrYWV1cmpmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4Mzg1NTQsImV4cCI6MjExMTQxNDU1NH0.nBLY-DW-cmOoz5BybfFRrK8vXYAO8wya0v1oSv9gGoA",
  CHAT_FUNCTION_NAME: window.CHAT_FUNCTION_NAME || "hotel-ai-chat",
  DEFAULT_BUSINESS_ID: window.DEFAULT_BUSINESS_ID || "75bd57a3-cef8-489d-9c22-4d535eddd7c7",
  SESSION_STORAGE_KEY: "ai_hotel_chat_session_id",
};

const BUSINESS_SYSTEM_PROMPT = `
You are a helpful, polite AI assistant for AI Hotel.
Answer questions about rooms, rates, check-in/check-out timings, facilities, and bookings clearly using both hotel configuration and stored business knowledge.
Match the language and script the user uses in their latest message:
* If the user writes in Roman Urdu (e.g., "Kia kamra khali hai?"), reply in clear, natural Roman Urdu.
* If the user writes in Urdu script (e.g., "کیا کمرہ خالی ہے؟"), reply in clear Urdu script.
* If the user writes in English, reply in clear, helpful English.
- Keep responses concise, well-structured, friendly, and easy to read on mobile screens.
- Do not use markdown formatting such as asterisks (* or **), hashtags (#), or backticks. Reply in clean plain text only.
`.trim();

// ------------------------------------------
// Markdown Cleaner Helper
// ------------------------------------------
function stripMarkdown(text) {
  if (typeof text !== "string" || !text) return "";
  return text
    .replace(/\*\*\*(.*?)\*\*\*/g, "$1")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/`{1,3}(.*?)`{1,3}/gs, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .replace(/\*{1,}/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ------------------------------------------
// Session & Business ID Helpers
// ------------------------------------------
function generateSessionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return (
    "sess_" +
    Date.now().toString(36) +
    "_" +
    Math.random().toString(36).substring(2, 10)
  );
}

function getOrCreateSessionId(forceNew = false) {
  let sessionId = localStorage.getItem(CONFIG.SESSION_STORAGE_KEY);
  if (!sessionId || forceNew) {
    sessionId = generateSessionId();
    localStorage.setItem(CONFIG.SESSION_STORAGE_KEY, sessionId);
  }
  return sessionId;
}

function getActiveBusinessId() {
  const selectEl = document.getElementById("businessSelect");
  const inputEl = document.getElementById("businessIdInput");
  const urlParams = new URLSearchParams(window.location.search);

  const id =
    (selectEl && selectEl.value ? selectEl.value.trim() : "") ||
    (inputEl && inputEl.value ? inputEl.value.trim() : "") ||
    (urlParams.get("business_id") || urlParams.get("hotel_id") || "").trim() ||
    (localStorage.getItem("active_business_id") || "").trim() ||
    CONFIG.DEFAULT_BUSINESS_ID;

  if (id) {
    localStorage.setItem("active_business_id", id);
  }
  return id;
}

// ------------------------------------------
// Auth Header Helper
// ------------------------------------------
async function getAuthHeaders() {
  const headers = {
    "Content-Type": "application/json",
  };

  let authToken = "";
  try {
    if (
      typeof supabaseClient !== "undefined" &&
      supabaseClient?.auth?.getSession
    ) {
      const { data: sessionData } = await supabaseClient.auth.getSession();
      if (sessionData?.session?.access_token) {
        authToken = sessionData.session.access_token;
      }
    } else if (
      typeof window.supabaseClient !== "undefined" &&
      window.supabaseClient?.auth?.getSession
    ) {
      const { data: sessionData } = await window.supabaseClient.auth.getSession();
      if (sessionData?.session?.access_token) {
        authToken = sessionData.session.access_token;
      }
    } else {
      const sbKey = Object.keys(localStorage).find(
        (k) => k.startsWith("sb-") && k.endsWith("-auth-token")
      );
      if (sbKey) {
        const parsed = JSON.parse(localStorage.getItem(sbKey) || "null");
        if (parsed?.access_token) {
          authToken = parsed.access_token;
        }
      }
    }
  } catch (_authErr) {
    // Fallback to anon key if session lookup isn't available
  }

  if (CONFIG.SUPABASE_ANON_KEY && !CONFIG.SUPABASE_ANON_KEY.startsWith("YOUR_")) {
    headers["Authorization"] = `Bearer ${authToken || CONFIG.SUPABASE_ANON_KEY}`;
    headers["apikey"] = CONFIG.SUPABASE_ANON_KEY;
  } else if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }

  return headers;
}

// ------------------------------------------
// Auto-Read Stored Knowledge from public.business_knowledge
// ------------------------------------------
let cachedKnowledgeSummary = "";

async function loadStoredKnowledge(businessId = "") {
  const baseUrl = (CONFIG.SUPABASE_URL || "").replace(/\/+$/, "");
  const resolvedBusinessId = (businessId || getActiveBusinessId() || "").trim();

  if (
    !baseUrl ||
    baseUrl.includes("YOUR_PROJECT_REF") ||
    !CONFIG.SUPABASE_ANON_KEY ||
    CONFIG.SUPABASE_ANON_KEY.startsWith("YOUR_") ||
    !resolvedBusinessId
  ) {
    return cachedKnowledgeSummary;
  }

  try {
    const query =
      `${baseUrl}/rest/v1/business_knowledge` +
      `?select=id,category,topic,info_text,updated_at` +
      `&business_id=eq.${encodeURIComponent(resolvedBusinessId)}` +
      `&order=updated_at.desc&limit=50`;

    const res = await fetch(query, {
      method: "GET",
      headers: {
        apikey: CONFIG.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${CONFIG.SUPABASE_ANON_KEY}`,
      },
    });

    if (!res.ok) {
      return cachedKnowledgeSummary;
    }

    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) {
      cachedKnowledgeSummary = rows
        .map((r) => `[${r.category || "general"}] ${r.topic}: ${r.info_text}`)
        .join("\n");
    } else {
      cachedKnowledgeSummary = "";
    }
  } catch (_readErr) {
    // Keep existing cached knowledge if direct REST read is restricted
  }

  return cachedKnowledgeSummary;
}

function buildCombinedSystemPrompt() {
  if (!cachedKnowledgeSummary) {
    return BUSINESS_SYSTEM_PROMPT;
  }
  return (
    `${BUSINESS_SYSTEM_PROMPT}\n\n` +
    `Stored Business Knowledge:\n${cachedKnowledgeSummary}`
  );
}

// ------------------------------------------
// Supabase Edge Function Call
// ------------------------------------------
async function sendChatMessageToEdgeFunction({
  message,
  businessId,
  sessionId,
  systemPrompt,
  history = [],
}) {
  const trimmedMessage = (message || "").trim();
  if (!trimmedMessage) {
    throw new Error("Please enter a message before sending.");
  }

  const resolvedBusinessId = (businessId || CONFIG.DEFAULT_BUSINESS_ID || "").trim();
  const activeSessionId = sessionId || getOrCreateSessionId(false);

  const baseUrl = (CONFIG.SUPABASE_URL || "").replace(/\/+$/, "");
  if (!baseUrl || baseUrl.includes("YOUR_PROJECT_REF")) {
    throw new Error("SUPABASE_URL is not configured in app.js.");
  }

  // Auto-read latest business_knowledge before sending request
  await loadStoredKnowledge(resolvedBusinessId);
  const finalSystemPrompt = systemPrompt || buildCombinedSystemPrompt();

  const functionUrl = `${baseUrl}/functions/v1/${CONFIG.CHAT_FUNCTION_NAME}`;
  const headers = await getAuthHeaders();

  const response = await fetch(functionUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({
      message: trimmedMessage,
      hotel_id: resolvedBusinessId,
      businessId: resolvedBusinessId,
      sessionId: activeSessionId,
      systemPrompt: finalSystemPrompt,
      storedKnowledge: cachedKnowledgeSummary,
      history,
    }),
  });

  const rawText = await response.text();
  let data = {};
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch (_jsonErr) {
    data = { reply: rawText };
  }

  if (!response.ok) {
    const errMsg =
      data?.reply ||
      data?.error ||
      data?.message ||
      `Request failed with status ${response.status}.`;
    throw new Error(errMsg);
  }

  const rawReply =
    typeof data?.reply === "string" && data.reply.trim()
      ? data.reply.trim()
      : typeof data?.message === "string" && data.message.trim()
      ? data.message.trim()
      : "No response received.";
  const replyText = stripMarkdown(rawReply) || "No response received.";

  const savedCount =
    typeof data?.knowledgeSavedCount === "number"
      ? data.knowledgeSavedCount
      : data?.knowledgeSaved
      ? 1
      : 0;

  // Refresh stored knowledge automatically after multi-save
  if (savedCount > 0) {
    await loadStoredKnowledge(resolvedBusinessId);
  }

  return {
    reply: replyText,
    sessionId: data?.sessionId || activeSessionId,
    knowledgeSaved: Boolean(data?.knowledgeSaved || savedCount > 0),
    knowledgeSavedCount: savedCount,
    raw: data,
  };
}

// ------------------------------------------
// UI Rendering & Thinking Indicator Helpers
// ------------------------------------------
function getChatContainer() {
  return (
    document.getElementById("chatMessages") ||
    document.getElementById("messagesContainer") ||
    document.getElementById("chatBox") ||
    document.querySelector("[data-chat-messages]")
  );
}

function ensureChatContainer() {
  let container = getChatContainer();

  if (!container) {
    const inputEl =
      document.getElementById("chatInput") ||
      document.getElementById("messageInput") ||
      document.querySelector("[data-chat-input]");

    if (inputEl && inputEl.parentElement) {
      container = document.createElement("div");
      container.id = "chatMessages";
      container.style.marginTop = "12px";
      container.style.marginBottom = "12px";
      container.style.display = "flex";
      container.style.flexDirection = "column";
      container.style.gap = "8px";
      inputEl.parentElement.insertBefore(container, inputEl);
    }
  }

  return container;
}

function showThinkingIndicator() {
  const container = ensureChatContainer();
  if (!container) return null;

  let thinkingEl = document.getElementById("aiThinkingBubble");
  if (!thinkingEl) {
    thinkingEl = document.createElement("div");
    thinkingEl.id = "aiThinkingBubble";
    thinkingEl.className = "chat-bubble chat-bubble--thinking";
    thinkingEl.style.alignSelf = "flex-start";
    thinkingEl.style.padding = "10px 14px";
    thinkingEl.style.borderRadius = "10px";
    thinkingEl.style.maxWidth = "90%";
    thinkingEl.style.backgroundColor = "#eef2ff";
    thinkingEl.style.color = "#1e3a8a";
    thinkingEl.style.fontSize = "13.5px";
    thinkingEl.style.fontStyle = "italic";
    thinkingEl.textContent = "Thinking...";
    container.appendChild(thinkingEl);
  } else {
    thinkingEl.textContent = "Thinking...";
    thinkingEl.style.display = "block";
  }

  container.scrollTop = container.scrollHeight;
  return thinkingEl;
}

function removeThinkingIndicator() {
  const thinkingEl = document.getElementById("aiThinkingBubble");
  if (thinkingEl && thinkingEl.parentElement) {
    thinkingEl.parentElement.removeChild(thinkingEl);
  }
}

function appendMessageBubble(role, text, isError = false, savedCount = 0) {
  removeThinkingIndicator();
  const container = ensureChatContainer();
  if (!container) return null;

  const bubble = document.createElement("div");
  bubble.className = `chat-bubble chat-bubble--${role}${isError ? " chat-bubble--error" : ""}`;
  bubble.style.padding = "10px 14px";
  bubble.style.borderRadius = "10px";
  bubble.style.maxWidth = "90%";
  bubble.style.whiteSpace = "pre-wrap";
  bubble.style.wordBreak = "break-word";
  bubble.style.fontSize = "14px";
  bubble.style.lineHeight = "1.45";

  if (role === "user") {
    bubble.style.alignSelf = "flex-end";
    bubble.style.backgroundColor = "#1d4ed8";
    bubble.style.color = "#ffffff";
  } else if (isError) {
    bubble.style.alignSelf = "flex-start";
    bubble.style.backgroundColor = "#fee2e2";
    bubble.style.color = "#991b1b";
  } else {
    bubble.style.alignSelf = "flex-start";
    bubble.style.backgroundColor = "#f1f5f9";
    bubble.style.color = "#0f172a";
  }

  bubble.textContent = role === "assistant" && !isError ? stripMarkdown(text) : text;

  if (role === "assistant" && !isError && savedCount > 0) {
    const badge = document.createElement("div");
    badge.style.marginTop = "6px";
    badge.style.fontSize = "12px";
    badge.style.fontWeight = "600";
    badge.style.color = "#065f46";
    badge.textContent = `Saved ${savedCount} knowledge item(s) to database.`;
    bubble.appendChild(badge);
  }

  container.appendChild(bubble);
  container.scrollTop = container.scrollHeight;
  return bubble;
}

function setLoadingState(isLoading) {
  const sendBtn =
    document.getElementById("sendChatBtn") ||
    document.getElementById("sendBtn") ||
    document.querySelector("[data-send-chat]") ||
    document.querySelector('#chatForm button[type="submit"]') ||
    Array.from(document.querySelectorAll("button")).find(
      (b) => (b.textContent || "").trim().toLowerCase() === "send"
    );

  const statusEl =
    document.getElementById("chatStatus") ||
    document.querySelector("[data-chat-status]");

  if (sendBtn) {
    if (!sendBtn.dataset.originalText) {
      sendBtn.dataset.originalText = (sendBtn.textContent || "Send").trim();
    }
    sendBtn.disabled = Boolean(isLoading);
    sendBtn.textContent = isLoading ? "Thinking..." : sendBtn.dataset.originalText;
  }

  if (statusEl) {
    statusEl.textContent = isLoading ? "Thinking..." : "";
  }

  if (isLoading) {
    showThinkingIndicator();
  } else {
    removeThinkingIndicator();
  }
}

// ------------------------------------------
// Chat Submit Handler
// ------------------------------------------
const chatHistory = [];

async function handleChatSubmit(event) {
  if (event && typeof event.preventDefault === "function") {
    event.preventDefault();
  }

  const inputEl =
    document.getElementById("chatInput") ||
    document.getElementById("messageInput") ||
    document.querySelector("[data-chat-input]") ||
    document.querySelector('input[type="text"], textarea');

  if (!inputEl) return;

  const userMessage = inputEl.value.trim();
  if (!userMessage) return;

  const businessId = getActiveBusinessId();
  const sessionId = getOrCreateSessionId(false);

  appendMessageBubble("user", userMessage);
  inputEl.value = "";
  setLoadingState(true);

  try {
    const result = await sendChatMessageToEdgeFunction({
      message: userMessage,
      businessId,
      sessionId,
      systemPrompt: buildCombinedSystemPrompt(),
      history: chatHistory.slice(-8),
    });

    if (result && result.sessionId) {
      localStorage.setItem(CONFIG.SESSION_STORAGE_KEY, result.sessionId);
    }

    const replyText = result?.reply || "No reply received.";
    appendMessageBubble(
      "assistant",
      replyText,
      false,
      result?.knowledgeSavedCount || 0
    );

    chatHistory.push({ role: "user", content: userMessage });
    chatHistory.push({ role: "assistant", content: replyText });
  } catch (err) {
    const errText =
      err?.message || "Something went wrong while sending the message.";
    appendMessageBubble("assistant", errText, true);
  } finally {
    setLoadingState(false);
    inputEl.focus();
  }
}

// ------------------------------------------
// Event Bindings & Auto-Read Initialization
// ------------------------------------------
function initChatWidget() {
  const formEl =
    document.getElementById("chatForm") ||
    document.querySelector("[data-chat-form]");

  const sendBtn =
    document.getElementById("sendChatBtn") ||
    document.getElementById("sendBtn") ||
    document.querySelector("[data-send-chat]") ||
    Array.from(document.querySelectorAll("button")).find(
      (b) => (b.textContent || "").trim().toLowerCase() === "send"
    );

  const inputEl =
    document.getElementById("chatInput") ||
    document.getElementById("messageInput") ||
    document.querySelector("[data-chat-input]") ||
    document.querySelector('input[type="text"], textarea');

  if (formEl && !formEl.dataset.bound) {
    formEl.dataset.bound = "true";
    formEl.addEventListener("submit", handleChatSubmit);
  }

  if (sendBtn && !sendBtn.dataset.bound) {
    sendBtn.dataset.bound = "true";
    sendBtn.addEventListener("click", handleChatSubmit);
  }

  if (inputEl && !inputEl.dataset.bound) {
    inputEl.dataset.bound = "true";
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleChatSubmit(e);
      }
    });
  }

  // Auto-read stored knowledge on page load
  loadStoredKnowledge(getActiveBusinessId());
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initChatWidget);
} else {
  initChatWidget();
}

window.sendChatMessageToEdgeFunction = sendChatMessageToEdgeFunction;
window.handleChatSubmit = handleChatSubmit;
window.appendMessageBubble = appendMessageBubble;
window.showThinkingIndicator = showThinkingIndicator;
window.removeThinkingIndicator = removeThinkingIndicator;
window.loadStoredKnowledge = loadStoredKnowledge;
