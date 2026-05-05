/* global fetch, Swal */

const THEME_STORAGE_KEY = "mensajeria_theme";
const STRUCTURED_PREFIX = "@msg:";

const PINNED_STORAGE_PREFIX = "mensajeria_pinned_chats:";
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB (además del límite de PHP/Apache).

const EMOJIS = [
  "😀",
  "😁",
  "😂",
  "🤣",
  "😊",
  "😍",
  "😘",
  "😎",
  "🤔",
  "😅",
  "😭",
  "😡",
  "👍",
  "👎",
  "🙏",
  "👏",
  "🔥",
  "🎉",
  "❤️",
  "✨",
  "⭐",
  "☕",
  "🍕",
  "🎶",
  "⚽",
  "🎮",
  "📷",
  "📎",
  "✅",
  "❌",
  "🚀",
  "🌈",
  "🐱",
  "🐶",
  "🙌",
  "😴",
  "😮",
  "🥳",
];

const STICKERS = [
  { id: "party", label: "Fiesta" },
  { id: "love", label: "Amor" },
  { id: "cool", label: "Cool" },
  { id: "lol", label: "Risa" },
  { id: "wow", label: "Wow" },
  { id: "hi", label: "Hola" },
  { id: "sad", label: "Triste" },
  { id: "fire", label: "Fuego" },
  { id: "ok", label: "OK" },
];

const state = {
  me: null,
  contacts: [],
  activeContactId: null,
  lastMessageId: null,
  pollTimer: null,
  isAtBottom: true,
  initialized: false,
  bootErrorShown: false,
  pendingFile: null,
  isSending: false,
  pinnedChats: new Set(),
};

function $(id) {
  return document.getElementById(id);
}

function resetAuthForms() {
  const resetForm = (form) => {
    if (!form) return;
    form.reset();

    // Si el usuario dejó visible la contraseña, vuelve a "password" y resetea el botón.
    form.querySelectorAll("[data-password-toggle]").forEach((btn) => {
      btn.classList.remove("is-on");
      btn.setAttribute("aria-label", "Mostrar contraseña");
      btn.setAttribute("title", "Mostrar contraseña");

      const wrapper = btn.closest(".input-with-btn");
      const input = wrapper?.querySelector("input");
      if (input) input.type = "password";
    });
  };

  resetForm($("loginForm"));
  resetForm($("registerForm"));
  $("authError").textContent = "";
}

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme) {
  const normalized = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = normalized;
}

function pinnedStorageKey(userId) {
  const id = Number(userId);
  if (!Number.isFinite(id) || id <= 0) return `${PINNED_STORAGE_PREFIX}0`;
  return `${PINNED_STORAGE_PREFIX}${id}`;
}

function loadPinnedChats(userId) {
  try {
    const raw = localStorage.getItem(pinnedStorageKey(userId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();

    const ids = parsed
      .map((v) => Number(v))
      .filter((v) => Number.isFinite(v) && v > 0);
    return new Set(ids);
  } catch {
    return new Set();
  }
}

function savePinnedChats(userId, pinnedSet) {
  try {
    localStorage.setItem(pinnedStorageKey(userId), JSON.stringify(Array.from(pinnedSet || [])));
  } catch {
    // ignore
  }
}

function isChatPinned(contactId) {
  const id = Number(contactId);
  if (!Number.isFinite(id) || id <= 0) return false;
  return Boolean(state.pinnedChats?.has(id));
}

function togglePinnedChat(contactId) {
  if (!state.me?.id) return false;
  const id = Number(contactId);
  if (!Number.isFinite(id) || id <= 0) return false;

  const next = new Set(state.pinnedChats || []);
  if (next.has(id)) next.delete(id);
  else next.add(id);

  state.pinnedChats = next;
  savePinnedChats(state.me.id, next);
  renderContacts();
  return next.has(id);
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

function formatBytes(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const exp = Math.min(Math.floor(Math.log(num) / Math.log(1024)), units.length - 1);
  const value = num / 1024 ** exp;
  const digits = exp === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[exp]}`;
}

function encodeStructured(payload) {
  return `${STRUCTURED_PREFIX}${JSON.stringify(payload)}`;
}

function insertAtCursor(textarea, text) {
  const el = textarea;
  if (!el) return;
  el.focus();

  const start = typeof el.selectionStart === "number" ? el.selectionStart : el.value.length;
  const end = typeof el.selectionEnd === "number" ? el.selectionEnd : el.value.length;
  if (typeof el.setRangeText === "function") {
    el.setRangeText(text, start, end, "end");
  } else {
    const before = el.value.slice(0, start);
    const after = el.value.slice(end);
    el.value = `${before}${text}${after}`;
  }
  el.dispatchEvent(new Event("input"));
}

function isAllowedAttachment(file) {
  if (!file) return { ok: false, error: "Archivo inválido" };
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `El archivo supera el límite (${formatBytes(MAX_UPLOAD_BYTES)})` };
  }

  const name = String(file.name || "").toLowerCase();
  const ext = name.includes(".") ? name.split(".").pop() : "";
  const type = String(file.type || "").toLowerCase();

  if (type.startsWith("image/")) {
    if (type === "image/svg+xml") return { ok: false, error: "Por seguridad, SVG no está permitido" };
    return { ok: true };
  }
  if (type.startsWith("video/")) return { ok: true };
  if (type.startsWith("audio/")) return { ok: true };

  const docs = new Set(["pdf", "txt", "doc", "docx", "xls", "xlsx", "ppt", "pptx"]);
  if (ext && docs.has(ext)) return { ok: true };

  return { ok: false, error: "Tipo de archivo no permitido (solo fotos, documentos, video y audio)" };
}

function buildEmojiPicker(container, onPick) {
  container.innerHTML = "";
  const grid = document.createElement("div");
  grid.className = "emoji-grid";

  for (const emoji of EMOJIS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "emoji-btn";
    btn.textContent = emoji;
    btn.addEventListener("click", () => onPick(emoji));
    grid.appendChild(btn);
  }

  container.appendChild(grid);
}

function buildStickerPicker(container, onPick) {
  container.innerHTML = "";
  const grid = document.createElement("div");
  grid.className = "sticker-grid";

  for (const st of STICKERS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sticker-btn";
    btn.setAttribute("title", st.label);
    btn.setAttribute("aria-label", st.label);

    const img = document.createElement("img");
    img.src = `stickers/${encodeURIComponent(st.id)}.svg`;
    img.alt = st.label;
    btn.appendChild(img);

    btn.addEventListener("click", () => onPick(st.id));
    grid.appendChild(btn);
  }

  container.appendChild(grid);
}

function parseMessageBody(body) {
  const raw = String(body ?? "");
  if (!raw.startsWith(STRUCTURED_PREFIX)) {
    return { t: "text", text: raw };
  }

  try {
    const payload = JSON.parse(raw.slice(STRUCTURED_PREFIX.length));
    if (!payload || typeof payload !== "object") {
      return { t: "text", text: raw };
    }

    const t = String(payload.t || "");
    if (t === "sticker") {
      return { t: "sticker", id: String(payload.id || "") };
    }
    if (t === "file") {
      return {
        t: "file",
        p: String(payload.p || ""),
        n: String(payload.n || "archivo"),
        m: String(payload.m || ""),
        s: Number(payload.s || 0),
        c: String(payload.c || ""),
      };
    }

    return { t: "text", text: raw };
  } catch {
    return { t: "text", text: raw };
  }
}

function stickerMeta(id) {
  const key = String(id || "");
  return STICKERS.find((s) => s.id === key) || null;
}

function attachmentUrl(messageId) {
  return `api/attachment.php?m=${encodeURIComponent(messageId)}`;
}

function avatarUrl(user) {
  if (!user || !user.avatar) return "";
  const id = Number(user.id);
  if (!Number.isFinite(id) || id <= 0) return "";
  const v = String(user.avatar);
  return `api/avatar.php?u=${encodeURIComponent(id)}&v=${encodeURIComponent(v)}`;
}

function applyAvatar(el, user) {
  if (!el) return;

  const name = user?.display_name || user?.username || "";
  const fallback = initialFor(name);
  const url = avatarUrl(user);

  if (url) {
    el.textContent = "";
    el.style.backgroundImage = `url(\"${url}\")`;
    el.style.backgroundSize = "cover";
    el.style.backgroundPosition = "center";
    el.style.backgroundRepeat = "no-repeat";
    el.style.color = "transparent";
    return;
  }

  el.style.backgroundImage = "";
  el.style.backgroundSize = "";
  el.style.backgroundPosition = "";
  el.style.backgroundRepeat = "";
  el.style.color = "";
  el.textContent = fallback;
}

function previewForBody(body) {
  const parsed = parseMessageBody(body);
  if (parsed.t === "sticker") return "Sticker";
  if (parsed.t === "file") {
    const mime = String(parsed.m || "").toLowerCase();
    const name = String(parsed.n || "archivo");
    const caption = String(parsed.c || "").trim();

    let icon = "📎";
    if (mime.startsWith("image/")) icon = "📷";
    else if (mime.startsWith("video/")) icon = "🎞️";
    else if (mime.startsWith("audio/")) icon = "🎵";
    else if (mime === "application/pdf") icon = "📄";

    const base = `${icon} ${name}`;
    if (!caption) return base;
    return `${base} — ${escapePreview(caption)}`;
  }
  return escapePreview(parsed.text);
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.headers || {}),
    },
  });

  const raw = await res.text();
  let data = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }

  if (!res.ok || !data || data.ok === false) {
    const cleaned = raw ? raw.replace(/<\/?[^>]+(>|$)/g, " ").replace(/\s+/g, " ").trim() : "";
    const snippet = cleaned ? cleaned.slice(0, 180) : "";
    const msg = data?.error || (snippet ? snippet : `Error HTTP ${res.status}`);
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

  const pinned = [];
  const unpinned = [];
  for (const c of filtered) {
    (isChatPinned(c.id) ? pinned : unpinned).push(c);
  }
  const ordered = pinned.concat(unpinned);

  for (const c of ordered) {
    const item = document.createElement("div");
    item.className = `contact${c.id === state.activeContactId ? " is-active" : ""}`;
    item.setAttribute("role", "listitem");
    item.dataset.id = String(c.id);

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    applyAvatar(avatar, c);

    const meta = document.createElement("div");
    const name = document.createElement("div");
    name.className = "contact-name";
    name.textContent = c.display_name || c.username;
    const preview = document.createElement("div");
    preview.className = "contact-preview";
    if (c.last_message?.body) {
      const you = c.last_message.sender_id === state.me?.id ? "Tú: " : "";
      preview.textContent = `${you}${previewForBody(c.last_message.body)}`;
    } else {
      preview.textContent = "Sin mensajes";
    }
    meta.appendChild(name);
    meta.appendChild(preview);

    const right = document.createElement("div");
    right.className = "contact-right";

    if (isChatPinned(c.id)) {
      const pin = document.createElement("div");
      pin.className = "pin-indicator";
      pin.textContent = "📌";
      pin.title = "Chat fijado";
      right.appendChild(pin);
    }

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

    const parsed = parseMessageBody(m.body);
    if (parsed.t === "text") {
      bubble.textContent = parsed.text;
    } else if (parsed.t === "sticker") {
      const meta = stickerMeta(parsed.id);
      bubble.classList.add("is-media", "is-sticker");
      if (!meta) {
        bubble.textContent = "Sticker";
      } else {
        const img = document.createElement("img");
        img.className = "sticker-img";
        img.src = `stickers/${encodeURIComponent(meta.id)}.svg`;
        img.alt = meta.label;
        bubble.appendChild(img);
        img.addEventListener("load", () => {
          if (state.isAtBottom) scrollMessagesToBottom();
        });
      }
    } else if (parsed.t === "file") {
      bubble.classList.add("is-media");
      const url = attachmentUrl(m.id);
      const mime = String(parsed.m || "").toLowerCase();
      const name = String(parsed.n || "archivo");
      const caption = String(parsed.c || "").trim();

      if (mime.startsWith("image/")) {
        const link = document.createElement("a");
        link.className = "media-link";
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener";

        const img = document.createElement("img");
        img.className = "media-image";
        img.src = url;
        img.alt = name;
        img.loading = "lazy";
        link.appendChild(img);

        bubble.appendChild(link);
        img.addEventListener("load", () => {
          if (state.isAtBottom) scrollMessagesToBottom();
        });
      } else if (mime.startsWith("video/")) {
        const video = document.createElement("video");
        video.className = "media-video";
        video.controls = true;
        video.preload = "metadata";
        video.src = url;
        bubble.appendChild(video);
        video.addEventListener("loadedmetadata", () => {
          if (state.isAtBottom) scrollMessagesToBottom();
        });
      } else if (mime.startsWith("audio/")) {
        const audio = document.createElement("audio");
        audio.className = "media-audio";
        audio.controls = true;
        audio.preload = "none";
        audio.src = url;
        bubble.appendChild(audio);
      } else {
        const card = document.createElement("a");
        card.className = "file-card";
        card.href = url;
        card.target = "_blank";
        card.rel = "noopener";

        const icon = document.createElement("div");
        icon.className = "file-icon";
        icon.textContent = mime === "application/pdf" ? "📄" : "📎";

        const meta = document.createElement("div");
        meta.className = "file-meta";

        const title = document.createElement("div");
        title.className = "file-name";
        title.textContent = name;

        const info = document.createElement("div");
        info.className = "file-info";
        const sizeText = Number.isFinite(parsed.s) && parsed.s > 0 ? formatBytes(parsed.s) : "";
        info.textContent = sizeText ? `${sizeText}${mime ? ` • ${mime}` : ""}` : mime;

        meta.appendChild(title);
        meta.appendChild(info);
        card.appendChild(icon);
        card.appendChild(meta);

        bubble.appendChild(card);
      }

      if (caption) {
        const cap = document.createElement("div");
        cap.className = "media-caption";
        cap.textContent = caption;
        bubble.appendChild(cap);
      }
    } else {
      bubble.textContent = String(m.body ?? "");
    }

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
  applyAvatar($("chatAvatar"), contact);
}

function refreshActiveChatHeader() {
  if (!state.activeContactId) return;
  const contact = state.contacts.find((c) => c.id === state.activeContactId);
  if (!contact) return;
  setChatHeader(contact);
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

function bindSingleMediaPlayback() {
  let activeAudio = null;
  let activeVideo = null;

  const pauseSafely = (media) => {
    if (!media) return;
    try {
      if (!media.paused) media.pause();
    } catch {
      // ignore
    }
  };

  const onPlay = (e) => {
    const media = e.target;
    if (!(media instanceof HTMLMediaElement)) return;

    if (media.tagName === "AUDIO") {
      if (activeAudio && activeAudio !== media) pauseSafely(activeAudio);
      if (activeVideo && activeVideo !== media) pauseSafely(activeVideo);
      activeAudio = media;
      return;
    }

    if (media.tagName === "VIDEO") {
      if (activeVideo && activeVideo !== media) pauseSafely(activeVideo);
      if (activeAudio && activeAudio !== media) pauseSafely(activeAudio);
      activeVideo = media;
    }
  };

  const onStop = (e) => {
    const media = e.target;
    if (!(media instanceof HTMLMediaElement)) return;
    if (media === activeAudio) activeAudio = null;
    if (media === activeVideo) activeVideo = null;
  };

  // `play/pause/ended` no burbujean: usamos captura para delegar globalmente.
  document.addEventListener("play", onPlay, true);
  document.addEventListener("pause", onStop, true);
  document.addEventListener("ended", onStop, true);
}

async function clearChatWith(contactId) {
  if (!state.me?.id) return;
  const id = Number(contactId);
  if (!Number.isFinite(id) || id <= 0) return;

  const contact = state.contacts.find((c) => c.id === id) || null;
  const label = contact ? (contact.display_name || contact.username) : "este chat";

  const confirm = await swalFire({
    icon: "warning",
    title: "Vaciar chat",
    text: `¿Seguro que quieres borrar todos los mensajes con ${label}?`,
    showCancelButton: true,
    confirmButtonText: "Sí, vaciar",
    cancelButtonText: "Cancelar",
  });

  if (!confirm?.isConfirmed) return;

  await api("api/clear_chat.php", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ with: id }),
  });

  if (state.activeContactId === id) {
    $("messages").innerHTML = "";
    state.lastMessageId = null;
    state.isAtBottom = true;
  }

  await refreshContacts();
}

function bindChatMenu() {
  const btn = $("chatMenuBtn");
  if (!btn) return;

  btn.addEventListener("click", async () => {
    if (!state.activeContactId) return;

    const contact = state.contacts.find((c) => c.id === state.activeContactId) || null;
    if (!contact) return;

    const pinned = isChatPinned(contact.id);
    const res = await swalFire({
      title: "Opciones del chat",
      text: contact.display_name || contact.username,
      showCancelButton: true,
      cancelButtonText: "Cerrar",
      showDenyButton: true,
      denyButtonText: pinned ? "Quitar fijo" : "Fijar chat",
      confirmButtonText: "Vaciar chat",
    });

    if (res?.isConfirmed) {
      await clearChatWith(contact.id);
    } else if (res?.isDenied) {
      togglePinnedChat(contact.id);
    }
  });
}

function validateAvatarFile(file) {
  if (!file) return { ok: false, error: "Archivo inválido" };
  if (!Number.isFinite(file.size) || file.size <= 0) return { ok: false, error: "La imagen está vacía" };
  if (file.size > MAX_AVATAR_BYTES) return { ok: false, error: "La imagen supera el límite (5 MB)" };

  const type = String(file.type || "").toLowerCase();
  if (!type || !type.startsWith("image/")) return { ok: false, error: "Solo se permiten imágenes" };
  if (type === "image/svg+xml") return { ok: false, error: "Por seguridad, SVG no está permitido" };

  return { ok: true };
}

function normalizeSingleFile(value) {
  if (!value) return null;
  if (value instanceof File) return value;
  if (Array.isArray(value) && value[0] instanceof File) return value[0];
  return null;
}

async function uploadProfilePhoto(file) {
  const verdict = validateAvatarFile(file);
  if (!verdict.ok) {
    await showInfoAlert("Foto inválida", verdict.error);
    return false;
  }

  const fd = new FormData();
  fd.set("file", file, file.name || "avatar");
  await api("api/profile_photo.php", { method: "POST", body: fd });
  await refreshContacts();
  return true;
}

async function deleteProfilePhoto() {
  await api("api/profile_photo.php", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "delete" }),
  });
  await refreshContacts();
}

async function updateAccountSettings(payload) {
  return api("api/account.php", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function openPhotoSettingsDialog() {
  if (!state.me) return;

  const hasAvatar = Boolean(state.me.avatar);
  const res = await swalFire({
    title: "Ajustes",
    text: "Foto de perfil",
    showCancelButton: true,
    cancelButtonText: "Cerrar",
    showDenyButton: hasAvatar,
    denyButtonText: "Borrar foto",
    confirmButtonText: hasAvatar ? "Cambiar foto" : "Agregar foto",
  });

  if (res?.isConfirmed) {
    const pick = await swalFire({
      title: hasAvatar ? "Cambiar foto" : "Agregar foto",
      input: "file",
      inputAttributes: {
        accept: "image/*",
        "aria-label": "Selecciona una imagen",
      },
      showCancelButton: true,
      confirmButtonText: "Guardar",
      cancelButtonText: "Cancelar",
    });

    if (!pick?.isConfirmed) return;
    const file = normalizeSingleFile(pick.value);
    if (!file) return;

    try {
      await uploadProfilePhoto(file);
      await swalFire({ icon: "success", title: "Listo", text: "Foto de perfil actualizada" });
    } catch (err) {
      await showErrorAlert("No se pudo guardar", errorMessage(err, "No se pudo actualizar la foto"));
    }
    return;
  }

  if (res?.isDenied) {
    const confirm = await swalFire({
      icon: "warning",
      title: "Borrar foto",
      text: "¿Seguro que quieres borrar tu foto de perfil?",
      showCancelButton: true,
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });

    if (!confirm?.isConfirmed) return;

    try {
      await deleteProfilePhoto();
      await swalFire({ icon: "success", title: "Listo", text: "Foto de perfil borrada" });
    } catch (err) {
      await showErrorAlert("No se pudo borrar", errorMessage(err, "No se pudo borrar la foto"));
    }
  }
}

async function openUsernameSettingsDialog() {
  if (!state.me) return;

  const res = await swalFire({
    title: "Cambiar nombre de usuario",
    input: "text",
    inputValue: state.me.username || "",
    inputAttributes: {
      autocomplete: "username",
      autocapitalize: "off",
      autocorrect: "off",
      spellcheck: "false",
    },
    inputValidator: (value) => {
      const v = String(value ?? "").trim();
      if (!/^[a-zA-Z0-9_.]{3,30}$/.test(v)) {
        return "El usuario debe tener 3-30 caracteres (letras, números, _ o .)";
      }
    },
    showCancelButton: true,
    confirmButtonText: "Guardar",
    cancelButtonText: "Cancelar",
  });

  if (!res?.isConfirmed) return;

  const username = String(res.value ?? "").trim();
  try {
    await updateAccountSettings({ action: "username", username });
    await refreshContacts();
    await swalFire({ icon: "success", title: "Listo", text: "Nombre de usuario actualizado" });
  } catch (err) {
    await showErrorAlert("No se pudo guardar", errorMessage(err, "No se pudo actualizar el usuario"));
  }
}

async function openDisplayNameSettingsDialog() {
  if (!state.me) return;

  const res = await swalFire({
    title: "Apodo",
    input: "text",
    inputValue: state.me.display_name || "",
    inputAttributes: {
      autocomplete: "nickname",
      maxlength: "60",
    },
    inputValidator: (value) => {
      const v = String(value ?? "").trim();
      if (v.length > 60) return "El apodo es demasiado largo (máx. 60)";
    },
    showCancelButton: true,
    confirmButtonText: "Guardar",
    cancelButtonText: "Cancelar",
    footer: '<span class="hint">Si lo dejas vacío, se usará tu usuario.</span>',
  });

  if (!res?.isConfirmed) return;

  const displayName = String(res.value ?? "").trim();
  try {
    await updateAccountSettings({ action: "displayName", displayName });
    await refreshContacts();
    await swalFire({ icon: "success", title: "Listo", text: "Apodo actualizado" });
  } catch (err) {
    await showErrorAlert("No se pudo guardar", errorMessage(err, "No se pudo actualizar el apodo"));
  }
}

async function openEmailSettingsDialog() {
  if (!state.me) return;

  const res = await swalFire({
    title: "Cambiar correo",
    input: "email",
    inputValue: state.me.email || "",
    inputAttributes: {
      autocomplete: "email",
      maxlength: "255",
    },
    inputValidator: (value) => {
      const v = String(value ?? "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
        return "Email inválido";
      }
    },
    showCancelButton: true,
    confirmButtonText: "Guardar",
    cancelButtonText: "Cancelar",
  });

  if (!res?.isConfirmed) return;

  const email = String(res.value ?? "").trim();
  try {
    await updateAccountSettings({ action: "email", email });
    await refreshContacts();
    await swalFire({ icon: "success", title: "Listo", text: "Correo actualizado" });
  } catch (err) {
    await showErrorAlert("No se pudo guardar", errorMessage(err, "No se pudo actualizar el correo"));
  }
}

async function openPasswordSettingsDialog() {
  if (!state.me) return;

  const res = await swalFire({
    title: "Cambiar contraseña",
    html: `
      <input id="pwCurrent" class="swal2-input" type="password" placeholder="Contraseña actual" autocomplete="current-password" />
      <input id="pwNew" class="swal2-input" type="password" placeholder="Nueva contraseña (mín. 6)" autocomplete="new-password" />
      <input id="pwNew2" class="swal2-input" type="password" placeholder="Confirmar nueva contraseña" autocomplete="new-password" />
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: "Guardar",
    cancelButtonText: "Cancelar",
    preConfirm: () => {
      const currentPassword = String(document.getElementById("pwCurrent")?.value ?? "");
      const newPassword = String(document.getElementById("pwNew")?.value ?? "");
      const newPassword2 = String(document.getElementById("pwNew2")?.value ?? "");

      if (!currentPassword || !newPassword || !newPassword2) {
        window.Swal?.showValidationMessage?.("Completa todos los campos");
        return;
      }
      if (newPassword.length < 6) {
        window.Swal?.showValidationMessage?.("La contraseña debe tener al menos 6 caracteres");
        return;
      }
      if (newPassword !== newPassword2) {
        window.Swal?.showValidationMessage?.("Las contraseñas no coinciden");
        return;
      }

      return { currentPassword, newPassword, newPassword2 };
    },
  });

  if (!res?.isConfirmed || !res.value) return;

  try {
    await updateAccountSettings({ action: "password", ...res.value });
    await swalFire({ icon: "success", title: "Listo", text: "Contraseña actualizada" });
  } catch (err) {
    await showErrorAlert("No se pudo guardar", errorMessage(err, "No se pudo actualizar la contraseña"));
  }
}

async function openSettingsDialog() {
  if (!state.me) return;

  const res = await swalFire({
    title: "Ajustes",
    input: "select",
    inputOptions: {
      photo: "Foto de perfil",
      username: "Cambiar nombre de usuario",
      displayName: "Poner/Cambiar apodo",
      email: "Cambiar correo",
      password: "Cambiar contraseña",
    },
    inputPlaceholder: "Selecciona una opción",
    inputValidator: (value) => {
      if (!value) return "Selecciona una opción";
    },
    showCancelButton: true,
    confirmButtonText: "Continuar",
    cancelButtonText: "Cerrar",
  });

  if (!res?.isConfirmed) return;

  const choice = String(res.value ?? "");
  if (choice === "photo") return openPhotoSettingsDialog();
  if (choice === "username") return openUsernameSettingsDialog();
  if (choice === "displayName") return openDisplayNameSettingsDialog();
  if (choice === "email") return openEmailSettingsDialog();
  if (choice === "password") return openPasswordSettingsDialog();
}

function bindSettings() {
  const btn = $("settingsBtn");
  if (!btn) return;
  btn.addEventListener("click", () => openSettingsDialog());
}

async function refreshContacts() {
  const data = await api("api/contacts.php");
  state.me = data.me;
  state.contacts = data.contacts || [];
  state.pinnedChats = loadPinnedChats(state.me?.id);
  $("meLabel").textContent = `${state.me.display_name} (@${state.me.username})`;
  renderContacts();
  refreshActiveChatHeader();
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
  const sendBtn = form.querySelector('button[type="submit"]');
  const emojiBtn = $("emojiBtn");
  const stickerBtn = $("stickerBtn");
  const attachBtn = $("attachBtn");
  const attachInput = $("attachInput");
  const attachChip = $("attachChip");
  const attachChipName = $("attachChipName");
  const attachChipInfo = $("attachChipInfo");
  const attachRemoveBtn = $("attachRemoveBtn");
  const emojiPicker = $("emojiPicker");
  const stickerPicker = $("stickerPicker");

  const closePickers = () => {
    emojiPicker.classList.add("is-hidden");
    stickerPicker.classList.add("is-hidden");
  };

  const togglePicker = (picker) => {
    const willShow = picker.classList.contains("is-hidden");
    closePickers();
    picker.classList.toggle("is-hidden", !willShow);
  };

  const setComposerEnabled = (enabled) => {
    const disabled = !enabled;
    input.disabled = disabled;
    if (sendBtn) sendBtn.disabled = disabled;
    if (emojiBtn) emojiBtn.disabled = disabled;
    if (stickerBtn) stickerBtn.disabled = disabled;
    if (attachBtn) attachBtn.disabled = disabled;
    if (attachInput) attachInput.disabled = disabled;
    if (attachRemoveBtn) attachRemoveBtn.disabled = disabled;
  };

  const updateAttachChip = () => {
    const file = state.pendingFile;
    const has = Boolean(file);
    attachChip.classList.toggle("is-hidden", !has);
    if (!has) return;

    attachChipName.textContent = file.name || "Archivo";
    const info = [];
    info.push(formatBytes(file.size));
    if (file.type) info.push(file.type);
    attachChipInfo.textContent = info.join(" • ");
  };

  const autoGrow = () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  };
  input.addEventListener("input", autoGrow);
  autoGrow();

  buildEmojiPicker(emojiPicker, (emoji) => {
    insertAtCursor(input, emoji);
    closePickers();
  });

  buildStickerPicker(stickerPicker, async (stickerId) => {
    closePickers();
    if (!state.activeContactId) {
      await showInfoAlert("Selecciona un chat", "Elige un usuario para enviar stickers.");
      return;
    }
    if (state.isSending) return;

    state.isSending = true;
    setComposerEnabled(false);
    try {
      const body = encodeStructured({ t: "sticker", id: stickerId });
      const data = await api("api/send.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: state.activeContactId, body }),
      });
      const msg = data.message;
      renderMessages([msg]);
      state.lastMessageId = msg.id;
      scrollMessagesToBottom();
      state.isAtBottom = true;
      await refreshContacts();
    } catch (err) {
      const msg = errorMessage(err, "No se pudo enviar el sticker");
      await showErrorAlert("No se pudo enviar", msg);
    } finally {
      state.isSending = false;
      setComposerEnabled(true);
    }
  });

  emojiBtn.addEventListener("click", () => togglePicker(emojiPicker));
  stickerBtn.addEventListener("click", () => togglePicker(stickerPicker));

  attachBtn.addEventListener("click", () => {
    closePickers();
    attachInput.click();
  });

  attachInput.addEventListener("change", async () => {
    const file = attachInput.files?.[0] || null;
    if (!file) return;

    const verdict = isAllowedAttachment(file);
    if (!verdict.ok) {
      state.pendingFile = null;
      attachInput.value = "";
      updateAttachChip();
      await showInfoAlert("Adjunto", verdict.error);
      return;
    }

    state.pendingFile = file;
    updateAttachChip();
  });

  attachRemoveBtn.addEventListener("click", () => {
    state.pendingFile = null;
    attachInput.value = "";
    updateAttachChip();
  });

  document.addEventListener("click", (e) => {
    const target = e.target;
    if (form.contains(target)) return;
    closePickers();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    closePickers();
  });

  updateAttachChip();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.activeContactId) return;
    if (state.isSending) return;

    const text = String(input.value ?? "").trim();
    const file = state.pendingFile;
    if (!text && !file) return;

    closePickers();

    const draftText = text;
    input.value = "";
    input.dispatchEvent(new Event("input"));

    state.isSending = true;
    setComposerEnabled(false);
    try {
      let data;
      if (file) {
        const verdict = isAllowedAttachment(file);
        if (!verdict.ok) throw new Error(verdict.error);

        const fd = new FormData();
        fd.set("to", String(state.activeContactId));
        fd.set("body", draftText);
        fd.set("file", file, file.name);
        data = await api("api/send.php", { method: "POST", body: fd });
      } else {
        data = await api("api/send.php", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ to: state.activeContactId, body: draftText }),
        });
      }

      const msg = data.message;
      renderMessages([msg]);
      state.lastMessageId = msg.id;
      scrollMessagesToBottom();
      state.isAtBottom = true;

      if (file) {
        state.pendingFile = null;
        attachInput.value = "";
        updateAttachChip();
      }

      await refreshContacts();
    } catch (err) {
      // Si falló, restaura el texto para no perderlo.
      input.value = draftText;
      input.dispatchEvent(new Event("input"));
      const msg = errorMessage(err, file ? "No se pudo enviar el archivo" : "No se pudo enviar el mensaje");
      await showErrorAlert("No se pudo enviar", msg);
    } finally {
      state.isSending = false;
      setComposerEnabled(true);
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
      resetAuthForms();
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
      resetAuthForms();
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
      state.pinnedChats = new Set();
      setChatVisible(false);
      showAuth("");
      resetAuthForms();
      $("searchInput").value = "";

      const composerInput = $("composerInput");
      composerInput.value = "";
      composerInput.dispatchEvent(new Event("input"));

      state.pendingFile = null;
      state.isSending = false;
      const attachInput = $("attachInput");
      if (attachInput) attachInput.value = "";
      const attachChip = $("attachChip");
      if (attachChip) attachChip.classList.add("is-hidden");
      const attachChipName = $("attachChipName");
      if (attachChipName) attachChipName.textContent = "";
      const attachChipInfo = $("attachChipInfo");
      if (attachChipInfo) attachChipInfo.textContent = "";
      $("emojiPicker").classList.add("is-hidden");
      $("stickerPicker").classList.add("is-hidden");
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
    bindSingleMediaPlayback();
    bindChatMenu();
    bindSettings();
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
