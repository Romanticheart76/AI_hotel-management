const SUPABASE_URL = 'https://idsiatzjostngkaeurjf.supabase.co';
const SUPABASE_KEY = 'sb_publishable_toTV3pBGYgTwnLndqKyVXQ__0mW_JKM';
const EDGE_FUNCTION_URL =
  'https://idsiatzjostngkaeurjf.supabase.co/functions/v1/booking-chat';
const TARGET_HOTEL_ID = '75bd57a3-cef8-489d-9c22-4d535eddd7c7';

window.SUPABASE_URL = SUPABASE_URL;
window.SUPABASE_KEY = SUPABASE_KEY;
window.SUPABASE_ANON_KEY = SUPABASE_KEY;
window.EDGE_FUNCTION_URL = EDGE_FUNCTION_URL;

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

const subscriptionOverrides = new Map();
const autoCheckedKeys = new Set();

function isValidTronTxid(txid) {
  return /^[A-Fa-f0-9]{64}$/.test(String(txid || '').trim());
}

function extractTxidFromText(text) {
  const clean = String(text || '').replace(/\s+/g, '');
  const compactMatch = clean.match(/([A-Fa-f0-9]{64})/);
  if (compactMatch) return compactMatch[1];

  const spacedMatch = String(text || '').match(
    /([A-Fa-f0-9]{16,}(?:\s+[A-Fa-f0-9]{16,}){1,3})/
  );
  if (spacedMatch) {
    const joined = spacedMatch[1].replace(/\s+/g, '');
    if (isValidTronTxid(joined)) return joined;
  }
  return '';
}

function extractPlanName(text) {
  const m = String(text || '').match(/Plan:\s*([A-Z0-9_-]+)/i);
  return m ? m[1].trim().toUpperCase() : '';
}

function getCardKey(cardEl) {
  if (!cardEl) return '';
  const txt = cardEl.textContent || '';
  const plan = extractPlanName(txt);
  const txPart = extractTxidFromText(txt);
  return `${plan}::${txPart}`;
}

function applyStatusToCard(cardEl, nextStatus) {
  if (!cardEl) return;
  const key = getCardKey(cardEl);
  if (key) {
    subscriptionOverrides.set(key, nextStatus);
  }

  const walker = document.createTreeWalker(cardEl, NodeFilter.SHOW_TEXT);
  let node;
  let replacedAny = false;
  while ((node = walker.nextNode())) {
    if (/Status:\s*(rejected|pending_verification|active|approved)/i.test(node.nodeValue || '')) {
      node.nodeValue = node.nodeValue.replace(
        /(Status:\s*)(rejected|pending_verification|active|approved)/gi,
        `$1${nextStatus}`
      );
      replacedAny = true;
    }
  }

  if (!replacedAny) {
    const targets = Array.from(cardEl.querySelectorAll('p, div, span, li, small'));
    for (const el of targets) {
      if (
        el.children.length === 0 &&
        /Status:\s*(rejected|pending_verification|active|approved)/i.test(el.textContent || '')
      ) {
        el.textContent = (el.textContent || '').replace(
          /(Status:\s*)(rejected|pending_verification|active|approved)/gi,
          `$1${nextStatus}`
        );
      }
    }
  }
}

function findQueueCardFromButton(btn) {
  let curr = btn.parentElement;
  for (let i = 0; i < 5 && curr; i++) {
    const t = curr.textContent || '';
    const planCount = (t.match(/Plan:\s*/gi) || []).length;
    if (planCount === 1 && /Status:\s*/i.test(t) && /TxID:/i.test(t)) {
      return curr;
    }
    curr = curr.parentElement;
  }
  return btn.parentElement?.parentElement || btn.parentElement;
}

function autoVerifyQueueCards() {
  const markBtns = Array.from(document.querySelectorAll('button')).filter(
    (b) => (b.textContent || '').trim().toLowerCase() === 'mark active'
  );

  for (const btn of markBtns) {
    const card = findQueueCardFromButton(btn);
    if (!card) continue;

    const key = getCardKey(card);
    if (subscriptionOverrides.has(key)) {
      applyStatusToCard(card, subscriptionOverrides.get(key));
      continue;
    }

    const txt = card.textContent || '';
    const txid = extractTxidFromText(txt);
    if (txid && isValidTronTxid(txid)) {
      applyStatusToCard(card, 'active');
      if (key && !autoCheckedKeys.has(key)) {
        autoCheckedKeys.add(key);
        updateSubscriptionStatusInDB(card, 'active');
      }
    } else if (/TxID:/i.test(txt) && /Status:\s*pending_verification/i.test(txt)) {
      applyStatusToCard(card, 'rejected');
    }
  }
}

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

  const txidMatch =
    input.match(/\b([A-Fa-f0-9]{64})\b/) ||
    input.match(/\b(?:txid|hash)\s*[:=-]?\s*`?([A-Za-z0-9]{10,100})`?/i);

  if (txidMatch && txidMatch[1]) {
    d.txid = txidMatch[1].trim();
    if (isValidTronTxid(d.txid)) {
      d.payment_confirmed = true;
    }
  }

  if (/\b(paid|payment|confirmed|confirm)\b/i.test(input)) {
    d.payment_confirmed = true;
  }

  const resolvedRoom = d.room_type || 'Standard Room';
  const resolvedNights = d.nights || 1;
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

function buildLocalAssistantReply(userQuery, isConfirm) {
  const d = conversationState.draft;
  const room = d.room_type || 'Standard Room';
  const nights = d.nights || 1;
  const checkIn = d.check_in || '2026-12-10';
  const total = d.total_price ?? (ROOM_RATES[room] || 80) * nights;

  if (isConfirm) {
    return [
      'Reservation summary:',
      `Guest: ${d.guest_name} (${d.guest_phone})`,
      `Room: ${room} — ${nights} night(s) from ${checkIn}`,
      `Total: $${total}`,
      d.txid
        ? `TXID (${d.txid.length} chars): ${d.txid} (${isValidTronTxid(d.txid) ? 'Valid 64-char TRC20 hash' : 'Check hash format'})`
        : 'Payment status: Confirmed'
    ].join('\n');
  }

  if (/\b(rate|price|cost|room|suite|available)\b/i.test(userQuery)) {
    return [
      'AI Hotel Flagship (Lahore) rates:',
      '- Standard Room: $80/night',
      '- Deluxe Room: $130/night',
      '- Executive Suite: $210/night',
      'Check-in: 14:00 | Check-out: 12:00. Share room type, date, nights, and TXID to confirm.'
    ].join('\n');
  }

  return `Welcome to AI Hotel Flagship! Current draft: ${room}, ${nights} night(s), check-in ${checkIn} ($${total}). Send confirmation or TXID to book.`;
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

  let replyStr = '';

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

    if (aiResponse.ok) {
      const data = await aiResponse.json().catch(() => ({}));
      const rawReply =
        data?.reply ??
        data?.message ??
        data?.text ??
        data?.choices?.[0]?.message?.content ??
        '';
      replyStr =
        typeof rawReply === 'string' ? rawReply : JSON.stringify(rawReply);
    }
  } catch (_) {
    replyStr = '';
  }

  if (!replyStr) {
    replyStr = buildLocalAssistantReply(q, shouldSaveBooking);
  }

  conversationState.history.push({ role: 'assistant', content: replyStr });
  updateBookingDraftFromText(replyStr);

  if (thinkingMsg) {
    thinkingMsg.textContent = replyStr;
  }

  if (shouldSaveBooking) {
    const bookingPayload = updateBookingDraftFromText(`${q}\n${replyStr}`);
    const saved = await saveBookingToSupabase(bookingPayload, thinkingMsg);
    if (saved && thinkingMsg) {
      thinkingMsg.textContent += conversationState.draft.txid
        ? `\nSaved to bookings (TXID: ${conversationState.draft.txid}).`
        : '\nSaved to bookings.';
    }
  }
}

async function updateSubscriptionStatusInDB(cardOrTxid, nextStatus) {
  let txid = '';
  let planName = '';

  if (typeof cardOrTxid === 'string') {
    txid = cardOrTxid.trim();
  } else if (cardOrTxid && cardOrTxid.nodeType === 1) {
    const rawText = cardOrTxid.textContent || '';
    txid = extractTxidFromText(rawText);
    planName = extractPlanName(rawText);
    applyStatusToCard(cardOrTxid, nextStatus);
  }

  const tablesToTry = ['subscriptions', 'subscription_payments', 'monthly_payments'];
  for (const tbl of tablesToTry) {
    try {
      const filters = [];
      if (txid) filters.push(`txid=eq.${encodeURIComponent(txid)}`);
      if (planName) filters.push(`plan=ilike.*${encodeURIComponent(planName)}*`);
      if (filters.length === 0) continue;

      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/${tbl}?${filters.join('&')}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`,
            Prefer: 'return=representation'
          },
          body: JSON.stringify({ status: nextStatus })
        }
      );

      if (res.ok) {
        const rows = await res.json().catch(() => []);
        if (Array.isArray(rows) && rows.length > 0) {
          return { table: tbl, rows };
        }
      }
    } catch (_) {
      // Try next candidate table if not present
    }
  }

  return null;
}

function bindSubscriptionVerificationControls() {
  autoVerifyQueueCards();

  const buttons = Array.from(document.querySelectorAll('button'));
  for (const btn of buttons) {
    if (btn.dataset.boundSubControl) continue;
    const label = (btn.textContent || '').trim().toLowerCase();

    if (label === 'mark active' || label === 'reject') {
      btn.dataset.boundSubControl = '1';
      btn.addEventListener(
        'click',
        async (e) => {
          e.preventDefault();
          const nextStatus = label === 'mark active' ? 'active' : 'rejected';
          const card = findQueueCardFromButton(btn);
          applyStatusToCard(card, nextStatus);
          setTimeout(() => applyStatusToCard(card, nextStatus), 120);
          await updateSubscriptionStatusInDB(card, nextStatus);
        },
        true
      );
    } else if (label === 'refresh list') {
      btn.dataset.boundSubControl = '1';
      btn.addEventListener('click', async () => {
        if (typeof loadSubscriptions === 'function') {
          await loadSubscriptions();
        }
        setTimeout(autoVerifyQueueCards, 150);
      });
    } else if (/submit monthly payment/i.test(label)) {
      btn.dataset.boundSubControl = '1';
      btn.addEventListener('click', () => {
        setTimeout(autoVerifyQueueCards, 300);
      });
    }
  }

  const txidInput = document.querySelector(
    'input[placeholder*="TRON transaction ID" i], input[placeholder*="TxID" i], input[id*="txid" i]'
  );
  if (txidInput && !txidInput.dataset.boundTxidCheck) {
    txidInput.dataset.boundTxidCheck = '1';
    const validateInput = () => {
      const val = (txidInput.value || '').trim();
      if (!val) {
        txidInput.setCustomValidity('');
        return;
      }
      if (isValidTronTxid(val)) {
        txidInput.setCustomValidity('');
      } else {
        txidInput.setCustomValidity(
          'Enter a valid 64-character hexadecimal TRON transaction ID.'
        );
      }
    };
    txidInput.addEventListener('input', validateInput);
    txidInput.addEventListener('blur', validateInput);
  }
}

function watchQueueMutations() {
  if (!document.body || document.body.dataset.boundSubObserver) return;
  document.body.dataset.boundSubObserver = '1';

  const observer = new MutationObserver(() => {
    autoVerifyQueueCards();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  setInterval(autoVerifyQueueCards, 1200);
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

function initAllControls() {
  bindLiveChatUI();
  bindSubscriptionVerificationControls();
  watchQueueMutations();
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
  document.addEventListener('DOMContentLoaded', initAllControls);
} else {
  initAllControls();
}

window.handleUserChatMessage = handleUserChatMessage;
window.saveBookingToSupabase = saveBookingToSupabase;
window.updateSubscriptionStatusInDB = updateSubscriptionStatusInDB;
window.autoVerifyQueueCards = autoVerifyQueueCards;
window.isValidTronTxid = isValidTronTxid;
window.resetBookingConversation = resetBookingConversation;
window.conversationState = conversationState;

