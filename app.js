const SUPABASE_URL = window.SUPABASE_URL || 'https://YOUR-PROJECT.supabase.co';
const SUPABASE_KEY = window.SUPABASE_KEY || 'YOUR-SUPABASE-ANON-KEY';
const EDGE_FUNCTION_URL =
  window.EDGE_FUNCTION_URL || `${SUPABASE_URL}/functions/v1/booking-chat`;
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
    txid: null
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
    d.txid ? `txid: ${d.txid}` : null
  ]
    .filter(Boolean)
    .join(', ');

  return [
    'SYSTEM INSTRUCTION: Maintain active reservation state. Do NOT restart the conversation, re-greet, or re-list all room types when details are already provided. Use the known reservation details below and move directly toward confirming the booking.',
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

async function handleUserChatMessage(userQuery, thinkingMsg, externalHistory = null) {
  const q = String(userQuery || '').trim();
  if (!q) return;

  updateBookingDraftFromText(q);

  const historyToSend = Array.isArray(externalHistory) && externalHistory.length > 0
    ? externalHistory
    : conversationState.history;

  conversationState.history.push({ role: 'user', content: q });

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
    }

    const shouldSaveBooking =
      /\b(confirm|confirmed|txid|hash|paid|payment)\b/i.test(q);

    if (shouldSaveBooking) {
      const bookingPayload = updateBookingDraftFromText(`${q}\n${replyStr}`);
      await saveBookingToSupabase(bookingPayload, thinkingMsg);
    }
  } catch (err) {
    if (thinkingMsg) {
      thinkingMsg.textContent =
        'Connection error: ' +
        (err && err.message ? err.message : String(err));
    }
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
    txid: null
  };
}

window.handleUserChatMessage = handleUserChatMessage;
window.saveBookingToSupabase = saveBookingToSupabase;
window.resetBookingConversation = resetBookingConversation;
window.conversationState = conversationState;
