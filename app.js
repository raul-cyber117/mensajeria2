/* global fetch, Swal */

const THEME_STORAGE_KEY = "mensajeria_theme";

const state = {
  me: null,
  contacts: [],
  activeContactId: null,
  lastMessageId: null,
  pollTimer: null,
  isAtBottom: true,
  initialized: false,
  bootErrorShown: false,
};

function $(id) {
  return document.getElementById(id);
}

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme) {
  const normalized = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = normalized;
}

function initTheme() {
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === "light" || stored === "dark") {
    applyTheme(stored);
    return;
  }

  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
  applyTheme(prefersDark ? "dark" : "light");
}

function toggleTheme() {
  const next = currentTheme() === "dark" ? "light" : "dark";
  applyTheme(next);
  localStorage.setItem(THEME_STORAGE_KEY, next);
}

function bindThemeToggles() {
  document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => toggleTheme());
  });
}

function bindPasswordToggles() {
  document.querySelectorAll("[data-password-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const wrapper = btn.closest(".input-with-btn");
      const input = wrapper?.querySelector("input");
      if (!input) return;

      const willShow = input.type === "password";
      input.type = willShow ? "text" : "password";
      btn.classList.toggle("is-on", willShow);
      const label = willShow ? "Ocultar contraseña" : "Mostrar contraseña";
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    });
  });
}

function swalFire(options) {
  if (window.Swal?.fire) {
    const styles = getComputedStyle(document.documentElement);
    return window.Swal.fire({
      confirmButtonColor: styles.getPropertyValue("--primary").trim() || "#1877f2",
      background: styles.getPropertyValue("--panel").trim() || "#ffffff",
      color: styles.getPropertyValue("--text").trim() || "#050505",
      ...options,
    });
  }

  // Sin SweetAlert2: no mostramos alert() (pedido). Dejamos el error en consola.
  // eslint-disable-next-line no-console
  console.error(options);
  return Promise.resolve();
}

function errorMessage(err, fallback) {
  const msg = String(err?.message ?? "").trim();
  if (msg) return msg;
  return String(fallback ?? "Ocurrió un error");
}

function showErrorAlert(title, message) {
  return swalFire({
    icon: "error",
    title: String(title ?? "Error"),
    text: String(message ?? ""),
  });
}

function showInfoAlert(title, message) {
  return swalFire({
    icon: "info",
    title: String(title ?? ""),
    text: String(message ?? ""),
  });
}

function escapePreview(text) {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  return t.length > 60 ? `${t.slice(0, 60)}…` : t;
}

function initialFor(name) {
  const t = String(name ?? "").trim();
  if (!t) return "?";
  return t[0].toUpperCase();
}

function formatTime(iso) {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return "";
  }
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.ok === false) {
    const msg = data?.error || `Error HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

function showAuth(errorText = "") {
  $("auth").classList.remove("is-hidden");
  $("app").classList.add("is-hidden");
  $("authError").textContent = errorText;
}

function showApp() {
  $("auth").classList.add("is-hidden");
  $("app").classList.remove("is-hidden");
  $("authError").textContent = "";
}

function setActiveTab(tab) {
  const isLogin = tab === "login";
  $("tabLogin").classList.toggle("is-active", isLogin);
  $("tabLogin").setAttribute("aria-selected", String(isLogin));
  $("tabRegister").classList.toggle("is-active", !isLogin);
  $("tabRegister").setAttribute("aria-selected", String(!isLogin));
  $("panelLogin").classList.toggle("is-hidden", !isLogin);
  $("panelRegister").classList.toggle("is-hidden", isLogin);
  $("authError").textContent = "";
}

function renderContacts() {
  const list = $("contactsList");
  list.innerHTML = "";

  const q = String($("searchInput").value ?? "").trim().toLowerCase();

  const filtered = state.contacts.filter((c) => {
    if (!q) return true;
    const hay = `${c.display_name} ${c.username}`.toLowerCase();
    return hay.includes(q);
  });

  for (const c of filtered) {
    const item = document.createElement("div");
    item.className = `contact${c.id === state.activeContactId ? " is-active" : ""}`;
    item.setAttribute("role", "listitem");
    item.dataset.id = String(c.id);

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = initialFor(c.display_name || c.username);

    const meta = document.createElement("div");
    const name = document.createElement("div");
    name.className = "contact-name";
    name.textContent = c.display_name || c.username;
    const preview = document.createElement("div");
    preview.className = "contact-preview";
    if (c.last_message?.body) {
      const you = c.last_message.sender_id === state.me?.id ? "Tú: " : "";
      preview.textContent = `${you}${escapePreview(c.last_message.body)}`;
    } else {
      preview.textContent = "Sin mensajes";
    }
    meta.appendChild(name);
    meta.appendChild(preview);

    const right = document.createElement("div");
    if (c.unseen_count > 0) {
      const badge = document.createElement("div");
      badge.className = "badge";
      badge.textContent = String(c.unseen_count);
      right.appendChild(badge);
    }

    item.appendChild(avatar);
    item.appendChild(meta);
    item.appendChild(right);
    item.addEventListener("click", () => openChat(c.id));

    list.appendChild(item);
  }
}

function renderMessages(messages) {
  const container = $("messages");

  for (const m of messages) {
    const row = document.createElement("div");
    const isOut = m.sender_id === state.me.id;
    row.className = `row ${isOut ? "out" : "in"}`;

    const bubble = document.createElement("div");
    bubble.className = `bubble ${isOut ? "out" : "in"}`;
    bubble.textContent = m.body;

    const time = document.createElement("div");
    time.className = "bubble-time";
    time.textContent = formatTime(m.created_at);

    row.appendChild(bubble);
    row.appendChild(time);
    container.appendChild(row);
  }
}

function setChatHeader(contact) {
  $("chatName").textContent = contact.display_name || contact.username;
  $("chatUsername").textContent = `@${contact.username}`;
  $("chatAvatar").textContent = initialFor(contact.display_name || contact.username);
}

function setChatVisible(visible) {
  $("chatEmpty").classList.toggle("is-hidden", visible);
  $("chatPanel").classList.toggle("is-hidden", !visible);
}

function stopPolling() {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

function startPolling() {
  stopPolling();
  state.pollTimer = setInterval(async () => {
    if (!state.activeContactId) return;
    try {
      const after = state.lastMessageId ? `&after=${encodeURIComponent(state.lastMessageId)}` : "";
      const data = await api(`api/messages.php?with=${encodeURIComponent(state.activeContactId)}${after}`);
      const newMessages = data.messages || [];
      if (newMessages.length > 0) {
        renderMessages(newMessages);
        state.lastMessageId = newMessages[newMessages.length - 1].id;
        if (state.isAtBottom) scrollMessagesToBottom();
        await refreshContacts();
      }
    } catch {
      // Silencioso: si falla el poll, reintenta en el siguiente tick.
    }
  }, 2000);
}

function scrollMessagesToBottom() {
  const el = $("messages");
  el.scrollTop = el.scrollHeight;
}

function bindScrollTracking() {
  const el = $("messages");
  el.addEventListener("scroll", () => {
    const threshold = 40;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - threshold;
    state.isAtBottom = atBottom;
  });
}

async function refreshContacts() {
  const data = await api("api/contacts.php");
  state.me = data.me;
  state.contacts = data.contacts || [];
  $("meLabel").textContent = `${state.me.display_name} (@${state.me.username})`;
  renderContacts();
}

async function openChat(contactId) {
  state.activeContactId = contactId;
  state.lastMessageId = null;

  const contact = state.contacts.find((c) => c.id === contactId);
  if (!contact) return;

  setChatHeader(contact);
  setChatVisible(true);

  const container = $("messages");
  container.innerHTML = "";

  const data = await api(`api/messages.php?with=${encodeURIComponent(contactId)}`);
  const messages = data.messages || [];
  renderMessages(messages);
  if (messages.length > 0) {
    state.lastMessageId = messages[messages.length - 1].id;
  }
  scrollMessagesToBottom();
  state.isAtBottom = true;

  await refreshContacts();
  startPolling();
}

function bindComposer() {
  const input = $("composerInput");
  const form = $("composerForm");

  const autoGrow = () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  };
  input.addEventListener("input", autoGrow);
  autoGrow();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = String(input.value ?? "").trim();
    if (!text || !state.activeContactId) return;
    input.value = "";
    input.dispatchEvent(new Event("input"));

    try {
      const data = await api("api/send.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: state.activeContactId, body: text }),
      });
      const msg = data.message;
      renderMessages([msg]);
      state.lastMessageId = msg.id;
      scrollMessagesToBottom();
      state.isAtBottom = true;
      await refreshContacts();
    } catch (err) {
      // Si falló, restaura el texto para no perderlo.
      input.value = text;
      input.dispatchEvent(new Event("input"));
      const msg = errorMessage(err, "No se pudo enviar el mensaje");
      await showErrorAlert("No se pudo enviar", msg);
    }
  });
}

function validateRegister({ username, displayName, email, password, password2 }) {
  if (!/^[A-Za-z0-9_.]{3,30}$/.test(username)) {
    return "Usuario inválido. Usa 3–30 caracteres (letras, números, _ o .)";
  }
  if (displayName && displayName.length > 60) {
    return "El nombre a mostrar no puede exceder 60 caracteres";
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Email inválido";
  }
  if (!password || password.length < 6) {
    return "La contraseña debe tener al menos 6 caracteres";
  }
  if (password !== password2) {
    return "Las contraseñas no coinciden";
  }
  return null;
}

function bindAuth() {
  $("tabLogin").addEventListener("click", () => setActiveTab("login"));
  $("tabRegister").addEventListener("click", () => setActiveTab("register"));

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const login = String(fd.get("login") || "").trim();
    const password = String(fd.get("password") || "");

    if (!login || !password) {
      const msg = "Ingresa tu usuario/email y contraseña";
      $("authError").textContent = msg;
      await showInfoAlert("Faltan datos", msg);
      return;
    }
    try {
      await api("api/login.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login, password }),
      });
      await boot();
    } catch (err) {
      const msg = errorMessage(err, "No se pudo iniciar sesión");
      showAuth(msg);
      await showErrorAlert("Inicio de sesión", msg);
    }
  });

  $("registerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const username = String(fd.get("username") || "").trim();
    const displayName = String(fd.get("displayName") || "").trim();
    const email = String(fd.get("email") || "").trim();
    const password = String(fd.get("password") || "");
    const password2 = String(fd.get("password2") || "");

    const validationError = validateRegister({ username, displayName, email, password, password2 });
    if (validationError) {
      $("authError").textContent = validationError;
      await showInfoAlert("Datos inválidos", validationError);
      return;
    }
    try {
      await api("api/register.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, displayName, email, password }),
      });
      await boot();
    } catch (err) {
      const msg = errorMessage(err, "No se pudo registrar");
      showAuth(msg);
      await showErrorAlert("Registro", msg);
    }
  });

  $("logoutBtn").addEventListener("click", async () => {
    stopPolling();
    try {
      await api("api/logout.php", { method: "POST" });
    } finally {
      state.me = null;
      state.contacts = [];
      state.activeContactId = null;
      state.lastMessageId = null;
      setChatVisible(false);
      showAuth("");
    }
  });

  $("searchInput").addEventListener("input", renderContacts);
}

async function boot() {
  if (!state.initialized) {
    initTheme();
    bindThemeToggles();
    bindPasswordToggles();
    bindAuth();
    bindComposer();
    bindScrollTracking();
    state.initialized = true;
  }

  try {
    const data = await api("api/me.php");
    if (!data.authenticated) {
      showAuth("");
      return;
    }
    state.me = data.user;
    showApp();
    await refreshContacts();
    setChatVisible(false);
  } catch {
    const msg = "No se pudo conectar con el servidor. Revisa que Apache + MySQL estén encendidos.";
    showAuth(msg);
    if (!state.bootErrorShown) {
      state.bootErrorShown = true;
      await showErrorAlert("Servidor", msg);
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  boot();
});
