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
  thinkingMsg.textContent = typeof rawReply === 'string'
    ? rawReply
    : JSON.stringify(rawReply);

  const replyStr = typeof rawReply === 'string'
    ? rawReply
    : JSON.stringify(rawReply);
  const shouldSaveBooking =
    /\b(confirm|confirmed|txid|hash|paid|payment)\b/i.test(q) &&
    !/provide your booking reference number/i.test(replyStr);

  if (shouldSaveBooking) {
    const guestMatch = q.match(/guest\s*name\s*:\s*([^\r\n]+)/i);
    const guestName = guestMatch ? guestMatch[1].trim() : 'Qamar Zaman';

    fetch(`${SUPABASE_URL}/rest/v1/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Prefer': 'return=representation'
      },
      body: JSON.stringify([{
        hotel_id: '75bd57a3-cef8-489d-9c22-4d535eddd7c7',
        guest_name: guestName,         guest_phone: '+923001234567',

        room_type: 'Standard Room',
              check_in: '2026-12-10',

        nights: 2,
        total_price: 160,
        status: 'confirmed'
      }])
    })
      
      .then(async r => {
      if (!r.ok) {
        const t = await r.text();
        thinkingMsg.textContent += "\n[DB Error " + r.status + ": " + t + "]";
        return;
      }
      if (typeof loadBookings === "function") await loadBookings();
    })
    .catch(e => {
      thinkingMsg.textContent += "\n[Fetch Error: " + e.message + "]";
    });
  }

} catch (err) {
  thinkingMsg.textContent = 'Connection error: ' + (err && err.message ? err.message : String(err));
}
  };
}
