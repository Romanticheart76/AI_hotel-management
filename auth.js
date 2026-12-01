import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm";

const SUPABASE_URL = "https://idsiatzjostngkaeurjf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_toTV3pBGYgTwnLndqKyVXQ__0mW_JKM";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const emailInput = document.querySelector("#auth-email");
const passwordInput = document.querySelector("#auth-password");
const nameInput = document.querySelector("#auth-name");
const loginBtn = document.querySelector("#login-btn");
const signupBtn = document.querySelector("#signup-btn");
const msgBox = document.querySelector("#auth-msg");

function showMessage(text, isError = false) {
  if (!msgBox) return;
  msgBox.textContent = text;
  msgBox.style.color = isError ? "#b91c1c" : "#15803d";
}

// LOGIN
if (loginBtn) {
  loginBtn.addEventListener("click", async () => {
    const email = emailInput?.value.trim() || "";
    const password = passwordInput?.value || "";
    if (!email || !password) {
      showMessage("Email aur password dono darj karein.", true);
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      showMessage(error.message, true);
      return;
    }
    showMessage("Login kamyab! Redirect ho raha hai...");
    window.location.href = "dashboard.html";
  });
}

// SIGN UP
if (signupBtn) {
  signupBtn.addEventListener("click", async () => {
    const email = emailInput?.value.trim() || "";
    const password = passwordInput?.value || "";
    const fullName = nameInput?.value.trim() || "";
    if (!email || !password) {
      showMessage("Sign up ke liye email aur password zaroori hain.", true);
      return;
    }
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName }
      }
    });
    if (error) {
      showMessage(error.message, true);
      return;
    }
    showMessage("Account ban gaya! Email confirm karein ya login karein.");
  });
}

// LOG OUT (chahe button par id="logout-btn" ho ya text "Log out" likha ho)
document.querySelectorAll("button, a").forEach((el) => {
  const isLogout =
    el.id === "logout-btn" ||
    el.textContent.trim().toLowerCase() === "log out" ||
    el.textContent.trim().toLowerCase() === "logout";

  if (isLogout) {
    el.addEventListener("click", async (e) => {
      e.preventDefault();
      await supabase.auth.signOut();
      window.location.href = "login.html";
    });
  }
});
