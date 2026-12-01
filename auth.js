import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm";

const SUPABASE_URL = "https://idsiatzjostngkaeurjf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_toTV3pBGYgTwnLndqKyVXQ__0mW_JKM";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const LOGIN_PAGE = "login.html";
const DASHBOARD_PAGE = "dashboard.html";

const emailInput = document.querySelector("#auth-email");
const passwordInput = document.querySelector("#auth-password");
const nameInput = document.querySelector("#auth-name");
const loginBtn = document.querySelector("#login-btn");
const signupBtn = document.querySelector("#signup-btn");
const msgBox = document.querySelector("#auth-msg");

function getCurrentPage() {
  const path = window.location.pathname.split("/").pop();
  return path || "index.html";
}

function showMessage(text, isError = false) {
  if (!msgBox) return;
  msgBox.textContent = text;
  msgBox.style.color = isError ? "#b91c1c" : "#15803d";
}

export async function loginUser(email, password) {
  const cleanEmail = (email || "").trim();
  const cleanPassword = password || "";

  if (!cleanEmail || !cleanPassword) {
    showMessage("Email aur password dono darj karein.", true);
    return { error: new Error("Missing credentials") };
  }

  showMessage("Login ho raha hai...");
  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password: cleanPassword
  });

  if (error) {
    showMessage(error.message, true);
    return { data, error };
  }

  showMessage("Login kamyab! Redirect ho raha hai...");
  window.location.href = DASHBOARD_PAGE;
  return { data, error: null };
}

export async function signupUser(email, password, fullName = "") {
  const cleanEmail = (email || "").trim();
  const cleanPassword = password || "";
  const cleanName = (fullName || "").trim();

  if (!cleanEmail || !cleanPassword) {
    showMessage("Sign up ke liye email aur password zaroori hain.", true);
    return { error: new Error("Missing credentials") };
  }

  showMessage("Account ban raha hai...");
  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password: cleanPassword,
    options: {
      data: { full_name: cleanName }
    }
  });

  if (error) {
    showMessage(error.message, true);
    return { data, error };
  }

  if (data.session) {
    showMessage("Account ban gaya! Redirect ho raha hai...");
    window.location.href = DASHBOARD_PAGE;
  } else {
    showMessage("Account ban gaya! Email confirm karein ya login karein.");
  }

  return { data, error: null };
}

export async function logoutUser() {
  await supabase.auth.signOut();
  window.location.href = LOGIN_PAGE;
}

if (loginBtn) {
  loginBtn.addEventListener("click", async () => {
    await loginUser(emailInput?.value, passwordInput?.value);
  });
}

if (signupBtn) {
  signupBtn.addEventListener("click", async () => {
    await signupUser(emailInput?.value, passwordInput?.value, nameInput?.value);
  });
}

document.addEventListener("click", async (e) => {
  const target = e.target.closest("button, a, [data-auth-logout]");
  if (!target) return;

  const label = target.textContent.trim().toLowerCase();
  const isLogout =
    target.id === "logout-btn" ||
    target.id === "logoutBtn" ||
    target.hasAttribute("data-auth-logout") ||
    label === "log out" ||
    label === "logout";

  if (isLogout) {
    e.preventDefault();
    await logoutUser();
  }
});

function syncAuthUI(session) {
  const page = getCurrentPage();
  const loggedIn = Boolean(session?.user);

  document.querySelectorAll("[data-auth-user-only]").forEach((el) => {
    el.style.display = loggedIn ? "" : "none";
  });

  document.querySelectorAll("[data-auth-guest-only]").forEach((el) => {
    el.style.display = loggedIn ? "none" : "";
  });

  if (page === LOGIN_PAGE && loggedIn) {
    window.location.href = DASHBOARD_PAGE;
  }
}

const {
  data: { session: initialSession }
} = await supabase.auth.getSession();
syncAuthUI(initialSession);

supabase.auth.onAuthStateChange((_event, session) => {
  syncAuthUI(session);
});
