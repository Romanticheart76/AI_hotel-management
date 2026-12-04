import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm";

const SUPABASE_URL = "https://idsiatzjostngkaeurjf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_toTV3pBGYgTwnLndqKyVXQ__0mW_JKM";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);window.supabaseClient = supabase;


const HOME_PAGE = "index.html";
const LOGIN_PAGE = "login.html";
const SIGNUP_PAGE = "signup.html";
const DASHBOARD_PAGE = "dashboard.html";
const PUBLIC_PAGES = new Set([LOGIN_PAGE, SIGNUP_PAGE]);

const emailInput = document.querySelector("#auth-email");
const passwordInput = document.querySelector("#auth-password");
const nameInput = document.querySelector("#auth-name");
const loginBtn = document.querySelector("#login-btn");
const signupBtn = document.querySelector("#signup-btn");
const msgBox = document.querySelector("#auth-msg");

function getCurrentPage() {
  const path = window.location.pathname.split("/").pop();
  return path || HOME_PAGE;
}

function showMessage(text, isError = false) {
  if (!msgBox) return;
  msgBox.textContent = text;
  msgBox.style.color = isError ? "#b91c1c" : "#15803d";
}

function hideLoginButtonOnOtherPages(page) {
  if (page === HOME_PAGE || PUBLIC_PAGES.has(page)) return;

  document.querySelectorAll("header a, header button, nav a, nav button, [data-auth-guest-only]").forEach((el) => {
    const href = (el.getAttribute("href") || "").toLowerCase();
    const text = (el.textContent || "").trim().toLowerCase();

    if (
      el.hasAttribute("data-auth-guest-only") ||
      href.includes("login.html") ||
      href.includes("signup.html") ||
      text === "login / sign up" ||
      text === "sign up / login" ||
      text === "login" ||
      text === "sign up"
    ) {
      el.style.setProperty("display", "none", "important");
    }
  });
}

function ensureAuthGuardOverlay() {
  let guard = document.querySelector("#auth-guard-overlay");
  if (guard) return guard;

  guard = document.createElement("div");
  guard.id = "auth-guard-overlay";
  guard.style.cssText = [
    "position: fixed",
    "inset: 0",
    "z-index: 99999",
    "display: none",
    "align-items: center",
    "justify-content: center",
    "padding: 20px",
    "background: rgba(10, 31, 92, 0.92)",
    "backdrop-filter: blur(4px)",
    "font-family: Arial, sans-serif"
  ].join(";");

  guard.innerHTML = `
    <div style="
      background: #ffffff;
      color: #0a1f5c;
      width: 100%;
      max-width: 380px;
      padding: 28px 24px;
      border-radius: 16px;
      text-align: center;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.35);
    ">
      <h3 style="margin: 0 0 8px; font-size: 22px;">Session Expired / Logged Out</h3>
      <p style="margin: 0 0 20px; color: #4b5563; font-size: 14px; line-height: 1.5;">
        Is page ko use karne ke liye pehle login karein.
      </p>
      <button type="button" id="first-login-btn" style="
        width: 100%;
        padding: 13px 16px;
        border: 0;
        border-radius: 8px;
        background: #f5b82e;
        color: #0a1f5c;
        font-weight: bold;
        font-size: 16px;
        cursor: pointer;
      ">First Login</button>
    </div>
  `;

  document.body.appendChild(guard);

  guard.querySelector("#first-login-btn")?.addEventListener("click", () => {
    window.location.href = LOGIN_PAGE;
  });

  return guard;
}

function setProtectedPageLocked(locked) {
  const guard = ensureAuthGuardOverlay();

  document.body.style.overflow = locked ? "hidden" : "";
  guard.style.display = locked ? "flex" : "none";

  Array.from(document.body.children).forEach((child) => {
    if (child.id === "auth-guard-overlay" || child.tagName === "SCRIPT") return;
    child.style.pointerEvents = locked ? "none" : "";
    child.style.userSelect = locked ? "none" : "";
  });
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
  setProtectedPageLocked(!PUBLIC_PAGES.has(getCurrentPage()));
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
  const isPublic = PUBLIC_PAGES.has(page);
  const isHome = page === HOME_PAGE;

  document.querySelectorAll("[data-auth-user-only]").forEach((el) => {
    el.style.display = isHome && loggedIn ? "" : "none";
  });

  document.querySelectorAll("[data-auth-guest-only]").forEach((el) => {
    el.style.display = isHome && !loggedIn ? "" : "none";
  });

  hideLoginButtonOnOtherPages(page);

  if (!loggedIn && !isPublic) {
    setProtectedPageLocked(true);
    window.location.replace(LOGIN_PAGE);
    return;
  }

  setProtectedPageLocked(false);

  if (page === LOGIN_PAGE && loggedIn) {
    window.location.replace(DASHBOARD_PAGE);
  }
}

hideLoginButtonOnOtherPages(getCurrentPage());

if (!PUBLIC_PAGES.has(getCurrentPage())) {
  document.documentElement.style.visibility = "hidden";
}

const {
  data: { session: initialSession }
} = await supabase.auth.getSession();

document.documentElement.style.visibility = "visible";
syncAuthUI(initialSession);

supabase.auth.onAuthStateChange((_event, session) => {
  document.documentElement.style.visibility = "visible";
  syncAuthUI(session);
});
