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

function parseBookingDetailsFromText(text) {
  const input = String(text || '');

  const nameMatch =
    input.match(/guest[\s_-]*name\s*[:=-]?\s*([A-Za-z][A-Za-z\s.'-]{1,60}?)(?=,|\n|\bphone\b|\bguest[\s_-]*phone\b|\broom[\s_-]*type\b|\bcheck[\s_-]*in\b|\bnights?\b|\btotal\b|\btxid\b|$)/i) ||
    input.match(/\bfor\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3})(?=,|\n|\bphone\b|\broom\b|\bstandard\b|\bdeluxe\b|\bexecutive\b|\b1\s*night|\b\d+\s*nights|\btxid\b|$)/);

  const phoneMatch =
    input.match(/(?:guest[\s_-]*phone|phone(?:\s*number)?|contact)\s*[:=-]?\s*(\+?\d[\d\s-]{6,16}\d)/i) ||
    input.match(/(\+92\d{10}|03\d{9})/);

  const roomMatch = input.match(/\b(Standard Room|Deluxe Room|Executive Suite)\b/i);
  const roomType = roomMatch
    ? Object.keys(ROOM_RATES).find(
        (r) => r.toLowerCase() === roomMatch[1].toLowerCase()
      ) || 'Standard Room'
    : 'Standard Room';

  const dateMatch =
    input.match(/check[\s_-]*in\s*[:=-]?\s*(\d{4}-\d{2}-\d{2})/i) ||
    input.match(/\b(\d{4}-\d{2}-\d{2})\b/);

  const nightsMatch =
    input.match(/\bnights?\s*[:=-]?\s*(\d{1,3})\b/i) ||
    input.match(/\b(\d{1,3})\s*nights?\b/i) ||
    (/\b(?:one|1)\s*night\b/i.test(input) ? [null, '1'] : null);

  const nights = Math.max(1, parseInt(nightsMatch?.[1] || '2', 10) || 2);

  const priceMatch =
    input.match(/(?:total[\s_-]*(?:price|amount)|price|amount)\s*[:=-]?\s*\$?\s*(\d+(?:\.\d{1,2})?)/i) ||
    input.match(/\$\s*(\d+(?:\.\d{1,2})?)/);

  const computedTotal = (ROOM_RATES[roomType] || 80) * nights;
  const totalPrice = priceMatch ? Number(priceMatch[1]) : computedTotal;

  const guestName = nameMatch?.[1]?.trim() || 'Qamar Zaman';
  const guestPhone = phoneMatch?.[1]?.replace(/\s+/g, '') || '+923001234567';
  const checkIn = dateMatch?.[1] || '2026-12-10';

  return {
    hotel_id: TARGET_HOTEL_ID,
    guest_name: guestName,
    guest_phone: guestPhone,
    room_type: roomType,
    check_in: checkIn,
    nights,
    total_price: totalPrice,
    status: 'confirmed'
  };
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

async function handleUserChatMessage(userQuery, thinkingMsg, chatHistory = []) {
  const q = String(userQuery || '').trim();
  if (!q) return;

  try {
    const aiResponse = await fetch(EDGE_FUNCTION_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`
      },
      body: JSON.stringify({
        message: q,
        hotel_id: TARGET_HOTEL_ID,
        history: chatHistory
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

    if (thinkingMsg && replyStr) {
      thinkingMsg.textContent = replyStr;
    }

    const shouldSaveBooking =
      /\b(confirm|confirmed|txid|hash|paid|payment)\b/i.test(q);

    if (shouldSaveBooking) {
      const bookingPayload = parseBookingDetailsFromText(`${q}\n${replyStr}`);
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

window.handleUserChatMessage = handleUserChatMessage;
window.saveBookingToSupabase = saveBookingToSupabase;
