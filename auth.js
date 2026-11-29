const SUPABASE_URL = ".   https://idsiatzjostngkaeurjf.supabase.co    ";
const SUPABASE_ANON_KEY = "  sb_publishable_toTV3pBGYgTwnLndqKyVXQ__0mW_JKM ";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

function showMsg(text, isError) {
  const el = document.getElementById("msg");
  if (!el) return;
  el.textContent = text;
  el.style.color = isError ? "#ff6b6b" : "#4caf50";
}

async function handleSignup(e) {
  e.preventDefault();
  const name = document.getElementById("name").value.trim();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  if (password.length < 6) {
    showMsg("Password must be at least 6 characters", true);
    return;
  }
  const { data, error } = await sb.auth.signUp({
    email: email,
    password: password,
    options: { data: { full_name: name } }
  });
  if (error) {
    showMsg(error.message, true);
    return;
  }
  if (data.session) {
    window.location.href = "dashboard.html";
  } else {
    showMsg("Account created. Please check your email to confirm, then log in.", false);
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const { error } = await sb.auth.signInWithPassword({ email: email, password: password });
  if (error) {
    showMsg(error.message, true);
    return;
  }
  window.location.href = "dashboard.html";
}

async function handleLogout() {
  await sb.auth.signOut();
  window.location.href = "login.html";
}

async function protectPage() {
  const { data } = await sb.auth.getSession();
  if (!data.session) {
    window.location.href = "login.html";
    return null;
  }
  return data.session.user;
}