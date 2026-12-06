function scanConfigFromPage() {
  const win = window;
  let url =
    win.SUPABASE_URL ||
    win.supabaseUrl ||
    win.VITE_SUPABASE_URL ||
    win.NEXT_PUBLIC_SUPABASE_URL ||
    document.querySelector('meta[name="supabase-url"]')?.content ||
    localStorage.getItem('SUPABASE_URL') ||
    localStorage.getItem('supabaseUrl') ||
    '';

  let key =
    win.SUPABASE_KEY ||
    win.supabaseKey ||
    win.SUPABASE_ANON_KEY ||
    win.supabaseAnonKey ||
    win.VITE_SUPABASE_ANON_KEY ||
    win.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    document.querySelector('meta[name="supabase-key"]')?.content ||
    localStorage.getItem('SUPABASE_KEY') ||
    localStorage.getItem('supabaseKey') ||
    '';

  let fnUrl =
    win.EDGE_FUNCTION_URL ||
    win.edgeFunctionUrl ||
    localStorage.getItem('EDGE_FUNCTION_URL') ||
    '';

  if (!url || !key || !fnUrl) {
    const scripts = Array.from(document.querySelectorAll('script'));
    for (const s of scripts) {
      const txt = s.textContent || '';
      if (!url) {
        const uMatch = txt.match(/https:\/\/[a-z0-9-]+\.supabase\.co/i);
        if (uMatch) url = uMatch[0];
      }
      if (!key) {
        const kMatch = txt.match(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/);
        if (kMatch) key = kMatch[0];
      }
      if (!fnUrl) {
        const fMatch = txt.match(/https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1\/[A-Za-z0-9_-]+/i);
        if (fMatch) fnUrl = fMatch[0];
      }
    }
  }

  url = String(url || '').replace(/\/+$/, '');
  key = String(key || '').trim();
  fnUrl = String(fnUrl || (url ? `${url}/functions/v1/booking-chat` : '')).trim();

  return { url, key, fnUrl };
}

const scanned = scanConfigFromPage();
const SUPABASE_URL = scanned.url || 'https://YOUR-PROJECT.supabase.co';
const SUPABASE_KEY = scanned.key || 'YOUR-SUPABASE-ANON-KEY';
const EDGE_FUNCTION_URL =
  scanned.fnUrl || `${SUPABASE_URL}/functions/v1/booking-chat`;
const TARGET_HOTEL_ID = '75bd57a3-cef8-489d-9c22-4d535eddd7c7';

const ROOM_RATES = {
  'Standard Room': 80,
  'Deluxe Room': 130,
  'Executive Suite': 210
};

const conversationState = {
  history: [],
  draft: {
    guest_name: 'Qamar Zaman',
    guest_phone: '+923001234567',
    room_type: null,
    check_in: null,
    nights: null,
    total_price: null,
    txid: null,
    payment_confirmed: false
  }
};

function parseMonthDate(text) {
  const isoMatch =
    text.match(/check[\s_-]*in\s*[:=-]?\s*(\d{4}-\d{2}-\d{2})/i) ||
    text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  const months = {
    january: '01',
    february: '02',
    march: '03',
    april: '04',
    may: '05',
    june: '06',
    july: '07',
    august: '08',
    september: '09',
    october: '10',
    november: '11',
    december: '12'
  };

  const m1 = text.match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/i
  );
  if (m1) {
    const mm = months[m1[1].toLowerCase()];
    const dd = String(parseInt(m1[2], 10)).padStart(2, '0');
    const yyyy = m1[3] || '2026';
    return `${yyyy}-${mm}-${dd}`;
  }

  const m2 = text.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(January|February|March|April|May|June|July|August|September|October|November|December)(?:,?\s*(\d{4}))?\b/i
  );
  if (m2) {
    const dd = String(parseInt(m2[1], 10)).padStart(2, '0');
    const mm = months[m2[2].toLowerCase()];
    const yyyy = m2[3] || '2026';
    return `${yyyy}-${mm}-${dd}`;
  }

  return null;
}

function updateBookingDraftFromText(text) {
  const input = String(text || '');
  const d = conversationState.draft;

  const nameMatch =
    input.match(/guest[\s_-]*name\s*[:=-]?\s*([A-Za-z][A-Za-z\s.'-]{1,60}?)(?=,|\n|\bphone\b|\bguest[\s_-]*phone\b|\bcontact\b|\broom[\s_-]*type\b|\bcheck[\s_-]*in\b|\bnights?\b|\btotal\b|\btxid\b|$)/i) ||
    input.match(/\bfull\s+name\s+([A-Za-z][A-Za-z\s.'-]{1,60}?)(?=\s+and\b|,|\n|\bphone\b|\bcontact\b|$)/i) ||
    input.match(/\bfor\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3})(?=,|\n|\bphone\b|\broom\b|\bstandard\b|\bdeluxe\b|\bexecutive\b|\b1\s*night|\b\d+\s*nights|\btxid\b|$)/);

  if (nameMatch && nameMatch[1]) {
    d.guest_name = nameMatch[1].trim();
  }

  const phoneMatch =
    input.match(/(?:guest[\s_-]*phone|phone(?:\s*number)?|contact)\s*[:=-]?\s*(\+?\d[\d\s-]{6,16}\d)/i) ||
    input.match(/(\+92\d{10}|03\d{9})/);

  if (phoneMatch && phoneMatch[1]) {
    d.guest_phone = phoneMatch[1].replace(/\s+/g, '');
  }

  const roomMatch = input.match(/\b(Standard Room|Deluxe Room|Executive Suite)\b/i);
  if (roomMatch) {
    d.room_type =
      Object.keys(ROOM_RATES).find(
        (r) => r.toLowerCase() === roomMatch[1].toLowerCase()
      ) || 'Standard Room';
  }

  const parsedDate = parseMonthDate(input);
  if (parsedDate) {
    d.check_in = parsedDate;
  }

  const nightsMatch =
    input.match(/\bnights?\s*[:=-]?\s*(\d{1,3})\b/i) ||
    input.match(/\b(\d{1,3})\s*nights?\b/i) ||
    (/\b(?:one|1)\s*night\b/i.test(input) ? [null, '1'] : null);

  if (nightsMatch && nightsMatch[1]) {
    d.nights = Math.max(1, parseInt(nightsMatch[1], 10) || 1);
  }

  const priceMatch =
    input.match(/(?:total[\s_-]*(?:price|amount)|price|amount)\s*[:=-]?\s*\$?\s*(\d+(?:\.\d{1,2})?)/i) ||
    input.match(/\btotal\s+\$?\s*(\d+(?:\.\d{1,2})?)/i);

  if (priceMatch && priceMatch[1]) {
    d.total_price = Number(priceMatch[1]);
  }

  const txidMatch = input.match(/\b(?:txid|hash)\s*[:=-]?\s*`?([A-Za-z0-9]{10,100})`?/i);
  if (txidMatch && txidMatch[1]) {
    d.txid = txidMatch[1].trim();
    d.payment_confirmed = true;
  }

  if (/\b(paid|payment|confirmed|confirm)\b/i.test(input)) {
    d.payment_confirmed = true;
  }

  const resolvedRoom = d.room_type || 'Standard Room';
  const resolvedNights = d.nights || 2;
  d.total_price =
    d.total_price != null && d.total_price > 0
      ? d.total_price
      : (ROOM_RATES[resolvedRoom] || 80) * resolvedNights;

  return {
    hotel_id: TARGET_HOTEL_ID,
    guest_name: d.guest_name || 'Qamar Zaman',
    guest_phone: d.guest_phone || '+923001234567',
    room_type: resolvedRoom,
    check_in: d.check_in || '2026-12-10',
    nights: resolvedNights,
    total_price: d.total_price,
    status: 'confirmed'
  };
}

function buildStatefulPrompt(userQuery) {
  const d = conversationState.draft;
  const knownSummary = [
    `guest_name: ${d.guest_name || 'Qamar Zaman'}`,
    `guest_phone: ${d.guest_phone || '+923001234567'}`,
    `room_type: ${d.room_type || 'Standard Room'}`,
    `check_in: ${d.check_in || '2026-12-10'}`,
    `nights: ${d.nights || 1}`,
    `total_price: $${d.total_price ?? ((ROOM_RATES[d.room_type || 'Standard Room'] || 80) * (d.nights || 1))}`,
    d.txid ? `txid: ${d.txid}` : null,
    d.payment_confirmed ? 'payment_status: confirmed' : null
  ]
    .filter(Boolean)
    .join(', ');

  return [
    'SYSTEM INSTRUCTION: Maintain active reservation state. Do NOT restart the conversation, re-greet, or re-list all room types when details are already provided. If payment/TXID/confirm is provided, confirm the booking immediately.',
    `KNOWN RESERVATION DETAILS: ${knownSummary}`,
    `USER MESSAGE: ${userQuery}`
  ].join('\n');
}

async function saveBookingToSupabase(bookingPayload, thinkingMsg) {
  if (
    !SUPABASE_URL ||
    !SUPABASE_KEY ||
    SUPABASE_URL.includes('YOUR-PROJECT') ||
    SUPABASE_KEY.includes('YOUR-SUPABASE-ANON-KEY')
  ) {
    if (thinkingMsg) {
      thinkingMsg.textContent += '\n[Config Error: Set real SUPABASE_URL & SUPABASE_KEY in app.js]';
    }
    return null;
  }

  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        Prefer: 'return=representation'
      },
      body: JSON.stringify([bookingPayload])
    });

    if (!response.ok) {
      const errorText = await response.text();
      if (thinkingMsg) {
        thinkingMsg.textContent += `\n[DB Error ${response.status}: ${errorText}]`;
      }
      return null;
    }

    const savedRows = await response.json();
    if (typeof loadBookings === 'function') {
      await loadBookings();
    }
    return savedRows;
  } catch (err) {
    if (thinkingMsg) {
      thinkingMsg.textContent += `\n[Fetch Error: ${err && err.message ? err.message : String(err)}]`;
    }
    return null;
  }
}

function getOrCreateMessageList(inputEl, sendBtn) {
  const existing =
    document.querySelector('#chat-messages, #messages, .chat-messages, .messages') || null;
  if (existing) return existing;

  const anchor = inputEl.closest('form') || sendBtn || inputEl;
  const parent = anchor.parentElement || document.body;
  let log = parent.querySelector('[data-ai-chat-log="1"]');
  if (!log) {
    log = document.createElement('div');
    log.dataset.aiChatLog = '1';
    log.style.width = '100%';
    log.style.maxHeight = '320px';
    log.style.overflowY = 'auto';
    log.style.marginBottom = '10px';
    parent.insertBefore(log, anchor);
  }
  return log;
}

function appendChatBubble(container, text, isUser = false) {
  if (!container) return null;
  const bubble = document.createElement('div');
  bubble.style.display = 'block';
  bubble.style.width = '100%';
  bubble.style.boxSizing = 'border-box';
  bubble.style.whiteSpace = 'pre-line';
  bubble.style.wordBreak = 'break-word';
  bubble.style.margin = '6px 0';
  bubble.style.padding = '10px 12px';
  bubble.style.borderRadius = '10px';
  bubble.style.background = isUser ? '#1d4ed8' : '#e5e7eb';
  bubble.style.color = isUser ? '#ffffff' : '#111827';
  bubble.textContent = text;
  container.appendChild(bubble);
  container.scrollTop = container.scrollHeight;
  return bubble;
}

async function handleUserChatMessage(userQuery, thinkingMsg, externalHistory = null) {
  const q = String(userQuery || '').trim();
  if (!q) return;

  updateBookingDraftFromText(q);

  const historyToSend =
    Array.isArray(externalHistory) && externalHistory.length > 0
      ? externalHistory
      : conversationState.history;

  conversationState.history.push({ role: 'user', content: q });

  const shouldSaveBooking =
    /\b(confirm|confirmed|txid|hash|paid|payment)\b/i.test(q);

  const hasPlaceholderConfig =
    !SUPABASE_URL ||
    !SUPABASE_KEY ||
    SUPABASE_URL.includes('YOUR-PROJECT') ||
    SUPABASE_KEY.includes('YOUR-SUPABASE-ANON-KEY');

  if (hasPlaceholderConfig) {
    if (thinkingMsg) {
      thinkingMsg.textContent =
        '[Config Error: Paste real SUPABASE_URL & SUPABASE_KEY at top of app.js]';
    }
    return;
  }

  try {
    const aiResponse = await fetch(EDGE_FUNCTION_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`
      },
      body: JSON.stringify({
        message: buildStatefulPrompt(q),
        raw_message: q,
        hotel_id: TARGET_HOTEL_ID,
        draft: conversationState.draft,
        history: historyToSend
      })
    });

    const data = await aiResponse.json().catch(() => ({}));
    const rawReply =
      data?.reply ??
      data?.message ??
      data?.text ??
      data?.choices?.[0]?.message?.content ??
      '';

    const replyStr =
      typeof rawReply === 'string' ? rawReply : JSON.stringify(rawReply);

    if (replyStr) {
      conversationState.history.push({ role: 'assistant', content: replyStr });
      updateBookingDraftFromText(replyStr);
      if (thinkingMsg) {
        thinkingMsg.textContent = replyStr;
      }
    } else if (thinkingMsg && !aiResponse.ok) {
      thinkingMsg.textContent = `[AI Error ${aiResponse.status}]`;
    }

    if (shouldSaveBooking) {
      const bookingPayload = updateBookingDraftFromText(`${q}\n${replyStr}`);
      const saved = await saveBookingToSupabase(bookingPayload, thinkingMsg);
      if (saved && thinkingMsg && conversationState.draft.txid) {
        thinkingMsg.textContent += `\nPayment & booking confirmed (TXID: ${conversationState.draft.txid}).`;
      }
    }
  } catch (err) {
    if (thinkingMsg) {
      thinkingMsg.textContent =
        '[Fetch Error: ' +
        (err && err.message ? err.message : String(err)) +
        ']';
    }
    if (shouldSaveBooking) {
      const bookingPayload = updateBookingDraftFromText(q);
      await saveBookingToSupabase(bookingPayload, thinkingMsg);
    }
  }
}

function bindLiveChatUI() {
  const inputEl =
    document.querySelector('#chat-input, #message-input, input[placeholder*="rooms"], input[placeholder*="Ask"], textarea') ||
    null;
  if (!inputEl) return;

  const formEl = inputEl.closest('form');
  const sendBtn =
    (formEl && formEl.querySelector('button[type="submit"], button')) ||
    Array.from(document.querySelectorAll('button')).find((b) =>
      /send/i.test((b.textContent || '').trim())
    ) ||
    null;

  const chatBox = getOrCreateMessageList(inputEl, sendBtn);

  const triggerSend = async (e) => {
    if (e) e.preventDefault();
    const val = (inputEl.value || '').trim();
    if (!val) return;
    inputEl.value = '';
    appendChatBubble(chatBox, val, true);
    const botBubble = appendChatBubble(chatBox, 'Thinking...', false);
    await handleUserChatMessage(val, botBubble);
  };

  if (formEl && !formEl.dataset.boundChat) {
    formEl.dataset.boundChat = '1';
    formEl.addEventListener('submit', triggerSend);
  } else if (sendBtn && !sendBtn.dataset.boundChat) {
    sendBtn.dataset.boundChat = '1';
    sendBtn.addEventListener('click', triggerSend);
  }

  if (!inputEl.dataset.boundEnter) {
    inputEl.dataset.boundEnter = '1';
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        triggerSend(e);
      }
    });
  }
}

function resetBookingConversation() {
  conversationState.history = [];
  conversationState.draft = {
    guest_name: 'Qamar Zaman',
    guest_phone: '+923001234567',
    room_type: null,
    check_in: null,
    nights: null,
    total_price: null,
    txid: null,
    payment_confirmed: false
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindLiveChatUI);
} else {
  bindLiveChatUI();
}

window.handleUserChatMessage = handleUserChatMessage;
window.saveBookingToSupabase = saveBookingToSupabase;
window.resetBookingConversation = resetBookingConversation;
window.conversationState = conversationState;
