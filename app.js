const SUPABASE_URL = "https://idsiatzjostngkaeurjf.supabase.co";
const SUPABASE_KEY =
  "sb_publishable_toTV3pBGYgTwnLndqKyVXQ__0mW_JKM";
const EDGE_FUNCTION_NAME = "hotel-ai-chat";

const $ = s => document.querySelector(s);
const all = s => document.querySelectorAll(s);

const setColor = c => document.documentElement.style.setProperty('--gold', c);
try {
  const c = localStorage.getItem('color');
  if (c) {
    setColor(c);
    if ($('#color')) $('#color').value = c;
  }
} catch (e) {}

if ($('#color')) {
  $('#color').oninput = e => {
    setColor(e.target.value);
    try {
      localStorage.setItem('color', e.target.value);
    } catch (x) {}
  };
}

if ($('#q')) {
  const f = () => {
    let n = 0;
    all('.hotel').forEach(h => {
      h.hidden = !(h.textContent.toLowerCase().includes($('#q').value.trim().toLowerCase()) && +h.dataset.price <= +$('#max').value);
      if (!h.hidden) n++;
    });
    if ($('#none')) $('#none').hidden = n > 0;
  };
  $('#q').oninput = f;
  if ($('#max')) $('#max').onchange = f;
}

if ($('#chat')) {
  $('#chat').onsubmit = async e => {
    e.preventDefault();
    const input = $('#msg');
    const q = input.value.trim();
    if (!q) return;

    const add = (t, c) => {
      const p = document.createElement('p');
      p.textContent = t;
      p.className = c;
      $('#log').appendChild(p);
      $('#log').scrollTop = $('#log').scrollHeight;
    };

    add(q, 'me');
    input.value = '';
    add('Thinking...', 'bot');
    const thinkingMsg = $('#log').lastElementChild;

    try {
      const res = await fetch(
        `${SUPABASE_URL}/functions/v1/${EDGE_FUNCTION_NAME}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${SUPABASE_KEY}`
          },
          body: JSON.stringify({
            message: q,
            hotel_id:'75bd57a3-cef8-489d-9c22-4d535eddd7c7'
          })
        });

      const data = await res.json();
    const rawReply = typeof data === 'string'
  ? data
  : (data.reply ?? data.response ?? data.message ?? data.output ?? data.text ?? 'No reply received.');
thinkingMsg.textContent = typeof rawReply === 'string' ? rawReply : JSON.stringify(rawReply);
const replyStr = typeof rawReply === "string" ? rawReply : JSON.stringify(rawReply);
const shouldSaveBooking = /\b(confirm|confirmed|txid|hash|paid|payment)\b/i.test(q) && !/provide your booking reference number/i.test(replyStr);

if (shouldSaveBooking) {
  const guestMatch = q.match(/guest\s*name\s*:\s*([^\r\n]+)/i);
  const guestName = guestMatch ? guestMatch[1].trim() : "Qamar Zaman";

  fetch(`${SUPABASE_URL}/rest/v1/bookings`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": SUPABASE_KEY,
      "Authorization": `Bearer ${SUPABASE_KEY}`,
      "Prefer": "return=representation"
    },
    body: JSON.stringify([{
      hotel_id: "75bd57a3-cef8-489d-9c22-4d535eddd7c7",
      guest_name: guestName,
      room_type: "Standard Room",
      check_in: "2026-12-10",
      check_out: "2026-12-12",
      nights: 2,
      total_price: 160,
      status: "confirmed"
    }])
  })
    .then(r => r.ok ? (typeof loadBookings === "function" ? loadBookings() : null) : null)
    .catch(() => {});
}


  /\b(confirm|confirmed|txid|hash|paid|payment)\b/i.test(q) &&
  !/provide your booking reference number/i.test(replyStr);

if (shouldSaveBooking) {
  const guestMatch = q.match(/guest\s*name\s*:\s*([^\n]+)/i);
  const guestName = guestMatch ? guestMatch[1].trim() : 'Qamar Zaman';

  const bkRes = await fetch(`${SUPABASE_URL}/rest/v1/bookings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`,
      'Prefer': 'return=representation'
    },
    body: JSON.stringify([{
      hotel_id: '75bd57a3-cef8-489d-9c22-4d535eddd7c7',
      guest_name: guestName,
      room_type: 'Standard Room',
      check_in: '2026-12-10',
      check_out: '2026-12-12',
      nights: 2,
      total_price: 160,
      status: 'confirmed'
    }])
  });

  if (bkRes.ok && typeof loadBookings === 'function') {
    await loadBookings();
  }
}


const inputEl = document.querySelector('input[type="text"], textarea');
const typedVal = inputEl ? String(inputEl.value || '') : '';
const shouldSaveBooking =
  /\b(confirm|confirmed|txid|hash|paid|payment)\b/i.test(typedVal + ' ' + replyStr) &&
  !/provide your booking reference number/i.test(replyStr);

const supaClient = typeof sb !== 'undefined' ? sb : window.sb;
if (shouldSaveBooking && supaClient && typeof supaClient.from === 'function') {
  supaClient
    .from('bookings')
    .insert([{
      hotel_id: '75bd57a3-cef8-489d-9c22-4d535eddd7c7',
      guest_name: 'Guest',
      room_type: 'Standard Room',
      check_in: '2026-12-10',
      check_out: '2026-12-12',
      nights: 2,
      total_price: 160,
      status: 'confirmed'
    }])
    .select()
    .then(({ error: bkErr }) => {
      if (!bkErr && typeof loadBookings === 'function') {
        loadBookings();
      }
    });
}

const userMsgText = typeof userMessage === 'string' ? userMessage : '';
const hasConfirmIntent = /\b(confirm|confirmed|txid|hash|paid|payment)\b/i.test(userMsgText)
  && !/provide your booking reference number/i.test(replyText);

const supaClient = typeof sb !== 'undefined' ? sb : window.sb;
if (hasConfirmIntent && supaClient) {
  const { error: bkErr } = await supaClient
    .from('bookings')
    .insert([{
      hotel_id: '75bd57a3-cef8-489d-9c22-4d535eddd7c7',
      guest_name: 'Guest',
      room_type: 'Standard Room',
      check_in: '2026-12-10',
      check_out: '2026-12-12',
      nights: 2,
      total_price: 160,
      status: 'confirmed'
    }])
    .select();

  if (!bkErr && typeof loadBookings === 'function') {
    await loadBookings();
  }
}


    } catch (err) {
      thinkingMsg.textContent = 'Connection error: ' + err.message;
    }
  };
}
document.addEventListener("DOMContentLoaded", () => {
  const confirmBookingBtn = document.getElementById("btn-confirm-booking");
  if (!confirmBookingBtn) return;

  confirmBookingBtn.addEventListener("click", async () => {
    const statusEl = document.getElementById("bk-status-msg");
    const guestName = document.getElementById("bk-guest-name").value.trim();
    const roomType = document.getElementById("bk-room-type").value.trim() || "Standard Room";
    const checkIn = document.getElementById("bk-checkin").value;
    const checkOut = document.getElementById("bk-checkout").value;
    const nights = Number(document.getElementById("bk-nights").value || 1);
    const totalPrice = Number(document.getElementById("bk-total-price").value || 0);

    if (!guestName) {
      statusEl.textContent = "Please enter guest name.";
      return;
    }

    const client = typeof sb !== "undefined" ? sb : window.sb;
    if (!client) {
      statusEl.textContent = "Supabase client (sb) not found on this page.";
      return;
    }

    confirmBookingBtn.disabled = true;
    statusEl.textContent = "Saving booking...";

    const { data, error } = await client
      .from("bookings")
      .insert([
        {
          hotel_id: "75bd57a3-cef8-489d-9c22-4d535eddd7c7",
          guest_name: guestName,
          room_type: roomType,
          check_in: checkIn || null,
          check_out: checkOut || null,
          nights,
          total_price: totalPrice,
          status: "confirmed"
        }
      ])
      .select();

    confirmBookingBtn.disabled = false;

    if (error) {
      statusEl.textContent = "Error: " + error.message;
      return;
    }

    const bookingRef = data?.[0]?.id || "Confirmed";
    statusEl.textContent = "Booking confirmed! Ref: " + bookingRef;
    if (typeof loadBookings === "function") {
      await loadBookings();
    }
  });
});

all('.city').forEach(b => b.onclick = () => {
  if ($('#map')) {
    $('#map').src = 'https://maps.google.com/maps?output=embed&q=' + encodeURIComponent(b.textContent);
  }
});

if ($('#plan')) {
  $('#plan').textContent = new URLSearchParams(location.search).get('plan') || 'none';
}

document.addEventListener("DOMContentLoaded", () => {
  const activeNav = document.querySelector('header nav a[aria-current="page"]');
  if (activeNav) {
    activeNav.scrollIntoView({
      behavior: "instant",
      inline: "center",
      block: "nearest"
    });
  }
});
