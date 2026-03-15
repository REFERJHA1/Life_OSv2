(function () {
  const STORAGE_KEY = "lifeos_auth_state";
  const DATE_KEY = "lifeos_selected_date";
  const THEME_KEY = "lifeos_theme";
  const CARD_SIZE_KEY = "lifeos_card_sizes";
  const MODERATOR_PASSWORD_KEY = "m_p";
  const MODERATOR_PASSWORD_B64 = "TW9kZXJuQDQ1Ng==";
  const MODERATOR_PASSWORD = resolveModeratorPassword_();
  const USERS = [
    { value: "viewer", label: "Viewer (View Only)" },
    { value: "moderator", label: "Moderator" },
    { value: "other", label: "Other" }
  ];

  function decodeBase64_(value) {
    try {
      return atob(value);
    } catch (error) {
      return "";
    }
  }

  function resolveModeratorPassword_() {
    try {
      const custom = localStorage.getItem(MODERATOR_PASSWORD_KEY);
      if (custom && String(custom).trim()) {
        return String(custom).trim();
      }
    } catch (error) {
    }

    return decodeBase64_(MODERATOR_PASSWORD_B64);
  }

  function isAuthPage_() {
    return /\/auth\.html$/i.test(window.location.pathname);
  }

  function rootPrefix_() {
    return window.location.pathname.indexOf("/pages/") !== -1 ? "../" : "./";
  }

  function getAuthUrl_() {
    return rootPrefix_() + "auth.html";
  }

  function getIndexUrl_() {
    return rootPrefix_() + "index.html";
  }

  function redirectToAuth_() {
    const next = encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
    window.location.href = getAuthUrl_() + "?next=" + next;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { signedIn: false, user: "viewer", role: "viewer" };
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.user || !parsed.role) {
        return { signedIn: false, user: "viewer", role: "viewer" };
      }

      if (typeof parsed.signedIn !== "boolean") {
        parsed.signedIn = true;
      }

      return parsed;
    } catch (error) {
      return { signedIn: false, user: "viewer", role: "viewer" };
    }
  }

  function saveState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function isAdmin(state) {
    return String(state.role || "").toLowerCase() === "moderator";
  }

  function clearState_() {
    localStorage.removeItem(STORAGE_KEY);
    clearCardSizes_();
  }

  function slugifyText_(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  }

  function loadCardSizes_() {
    try {
      const raw = sessionStorage.getItem(CARD_SIZE_KEY);
      if (!raw) return {};

      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (error) {
      return {};
    }
  }

  function saveCardSizes_(sizes) {
    try {
      sessionStorage.setItem(CARD_SIZE_KEY, JSON.stringify(sizes || {}));
    } catch (error) {
    }
  }

  function clearCardSizes_() {
    try {
      sessionStorage.removeItem(CARD_SIZE_KEY);
    } catch (error) {
    }
  }

  function buildCardResizeKey_(card, index) {
    const cardId = String(card.id || "").trim();
    const heading = card.querySelector("h1, h2, h3");
    const headingKey = heading ? slugifyText_(heading.textContent) : "";
    const fallback = "card-" + String(index + 1);
    return [window.location.pathname, cardId || headingKey || fallback].join("::");
  }

  function applyResizableCards_() {
    const cards = Array.from(document.querySelectorAll("main .card"));
    if (!cards.length) return;

    const applyStoredHeights_ = function () {
      const savedSizes = loadCardSizes_();

      cards.forEach(function (card, index) {
        const key = card.dataset.cardResizeKey || buildCardResizeKey_(card, index);
        card.dataset.cardResizeKey = key;
        card.classList.add("card-resizable");

        if (window.innerWidth < 768) {
          card.style.removeProperty("height");
          return;
        }

        const savedHeight = Number(savedSizes[key]);
        if (savedHeight >= 180) {
          card.style.height = savedHeight + "px";
        }
      });
    };

    applyStoredHeights_();

    if (typeof ResizeObserver === "function") {
      const resizeObserver = new ResizeObserver(function (entries) {
        if (window.innerWidth < 768) return;

        const savedSizes = loadCardSizes_();
        let hasChanges = false;

        entries.forEach(function (entry) {
          const card = entry.target;
          const key = card.dataset.cardResizeKey;
          const nextHeight = Math.round(entry.contentRect.height);
          if (!key || nextHeight < 180) return;

          if (savedSizes[key] !== nextHeight) {
            savedSizes[key] = nextHeight;
            hasChanges = true;
          }
        });

        if (hasChanges) {
          saveCardSizes_(savedSizes);
        }
      });

      cards.forEach(function (card) {
        resizeObserver.observe(card);
      });
    }

    window.addEventListener("resize", applyStoredHeights_);
  }

  function currentDateText_() {
    const value = new Date();
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function getWorkingDate_() {
    try {
      const saved = localStorage.getItem(DATE_KEY);
      if (saved && String(saved).trim()) {
        return String(saved).trim();
      }
    } catch (error) {
    }

    return currentDateText_();
  }

  function setWorkingDate_(dateText) {
    const value = String(dateText || "").trim();
    if (!value) return;

    localStorage.setItem(DATE_KEY, value);
    window.dispatchEvent(new CustomEvent("lifeos:date-change", {
      detail: { date: value }
    }));
  }

  function getTheme_() {
    try {
      const raw = String(localStorage.getItem(THEME_KEY) || "").trim().toLowerCase();
      if (raw === "dark" || raw === "black") {
        return raw;
      }
    } catch (error) {
    }
    return "light";
  }

  function applyTheme_(themeName) {
    const theme = String(themeName || "light").trim().toLowerCase();
    document.body.classList.remove("dark", "black");

    if (theme === "dark") {
      document.body.classList.add("dark");
      return;
    }

    if (theme === "black") {
      document.body.classList.add("black");
    }
  }

  function saveTheme_(themeName) {
    const theme = String(themeName || "light").trim().toLowerCase();
    localStorage.setItem(THEME_KEY, theme);
    applyTheme_(theme);
  }

  function initTheme_() {
    applyTheme_(getTheme_());
  }

  function renderHeaderDatePicker_() {
    const header = document.querySelector(".page-header");
    if (!header) return;
    if (document.getElementById("globalDateInput") && document.getElementById("headerSignOutBtn")) return;

    let rightControls = document.getElementById("headerRightControls");
    if (!rightControls) {
      rightControls = document.createElement("div");
      rightControls.id = "headerRightControls";
      rightControls.className = "header-right-controls";
      header.appendChild(rightControls);
    }

    const wrap = document.createElement("div");
    wrap.className = "header-date-wrap";
    wrap.innerHTML = `
      <label for="globalDateInput" class="header-date-label">Working Date</label>
      <input id="globalDateInput" class="header-date-input" type="date">
    `;

    const signOutBtn = document.createElement("button");
    signOutBtn.id = "headerSignOutBtn";
    signOutBtn.type = "button";
    signOutBtn.className = "header-signout-btn";
    signOutBtn.textContent = "Sign Out";

    const themeWrap = document.createElement("div");
    themeWrap.className = "header-theme-wrap";
    themeWrap.innerHTML = `
      <label for="globalThemeSelect" class="header-theme-label">Mode</label>
      <select id="globalThemeSelect" class="header-theme-select">
        <option value="light">Light</option>
        <option value="dark">Dark</option>
        <option value="black">Black</option>
      </select>
    `;

    rightControls.appendChild(wrap);
    rightControls.appendChild(themeWrap);
    rightControls.appendChild(signOutBtn);

    const input = document.getElementById("globalDateInput");
    const themeInput = document.getElementById("globalThemeSelect");
    input.value = getWorkingDate_();
    themeInput.value = getTheme_();

    input.addEventListener("change", function () {
      const dateText = String(input.value || "").trim();
      if (!dateText) return;

      setWorkingDate_(dateText);
    });

    window.addEventListener("lifeos:date-change", function (event) {
      const nextDate = event && event.detail && event.detail.date ? String(event.detail.date) : getWorkingDate_();
      if (input.value !== nextDate) {
        input.value = nextDate;
      }
    });

    signOutBtn.addEventListener("click", function () {
      clearState_();
      window.location.href = getAuthUrl_();
    });

    themeInput.addEventListener("change", function () {
      saveTheme_(themeInput.value);
    });
  }

  function renderHeaderCredit_() {
    const header = document.querySelector(".page-header");
    if (!header) return;
    if (header.querySelector(".header-credit")) return;

    const credit = document.createElement("p");
    credit.className = "header-credit";
    credit.textContent = "LifeOs by abhishek";
    header.appendChild(credit);
  }

  function bindGlobalShortcuts_() {
    document.addEventListener("keydown", function (event) {
      if (!event.altKey) return;

      const key = String(event.key || "").toLowerCase();
      const routeMap = {
        "1": "index.html",
        "2": "pages/work.html",
        "3": "pages/personal.html",
        "4": "pages/habits.html",
        "5": "pages/journal.html",
        "6": "pages/analytics.html",
        "7": "pages/timetable.html",
        "8": "pages/ai.html"
      };

      if (key === "d") {
        event.preventDefault();
        setWorkingDate_(currentDateText_());
        return;
      }

      const targetPath = routeMap[key];
      if (!targetPath) return;

      event.preventDefault();
      if (window.location.pathname.indexOf("/pages/") !== -1) {
        window.location.href = "../" + targetPath;
      } else {
        window.location.href = "./" + targetPath;
      }
    });
  }

  function getNavShortLabel_(text) {
    const value = String(text || "").trim();
    if (!value) return "NA";

    const parts = value.split(/\s+/).filter(Boolean);
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }

    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  }

  function initResponsiveNav_() {
    const header = document.querySelector(".page-header");
    const nav = document.querySelector(".top-nav");
    if (!header || !nav) return;

    document.body.classList.add("has-app-nav");

    if (!nav.id) {
      nav.id = "appSidebarNav";
    }

    nav.setAttribute("aria-label", "Primary");

    nav.querySelectorAll("a").forEach((link) => {
      const text = String(link.textContent || "").trim();
      link.setAttribute("data-short", getNavShortLabel_(text));
      link.setAttribute("aria-label", text || "Navigation link");
    });

    let overlay = document.querySelector(".nav-drawer-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.className = "nav-drawer-overlay";
      overlay.setAttribute("aria-hidden", "true");
      document.body.appendChild(overlay);
    }

    let toggle = document.getElementById("appNavToggle");
    if (!toggle) {
      toggle = document.createElement("button");
      toggle.id = "appNavToggle";
      toggle.type = "button";
      toggle.className = "nav-toggle-btn";
      toggle.innerHTML = "<span aria-hidden='true'>☰</span><span class='sr-only'>Open menu</span>";
      toggle.setAttribute("aria-controls", nav.id);
      toggle.setAttribute("aria-expanded", "false");
      header.insertBefore(toggle, header.firstChild);
    }

    function closeDrawer_() {
      document.body.classList.remove("nav-open");
      toggle.setAttribute("aria-expanded", "false");
    }

    toggle.addEventListener("click", function () {
      const nextOpen = !document.body.classList.contains("nav-open");
      document.body.classList.toggle("nav-open", nextOpen);
      toggle.setAttribute("aria-expanded", String(nextOpen));
    });

    overlay.addEventListener("click", closeDrawer_);

    nav.addEventListener("click", function (event) {
      const link = event.target && event.target.closest("a");
      if (!link) return;
      if (window.matchMedia("(max-width: 767px)").matches) {
        closeDrawer_();
      }
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth >= 768) {
        closeDrawer_();
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeDrawer_();
      }
    });
  }

  function authenticate_(userValue, enteredPassword) {
    if (userValue === "moderator") {
      if (enteredPassword === MODERATOR_PASSWORD) {
        return { ok: true, state: { signedIn: true, user: "moderator", role: "moderator" } };
      }

      return { ok: false, message: "Wrong password." };
    }

    if (userValue === "other") {
      return { ok: false, message: "Wrong password." };
    }

    return { ok: true, state: { signedIn: true, user: userValue, role: "viewer" } };
  }

  function getNextUrl_() {
    const params = new URLSearchParams(window.location.search);
    const nextRaw = params.get("next");
    if (!nextRaw) return getIndexUrl_();

    const next = decodeURIComponent(nextRaw);
    if (/^https?:\/\//i.test(next)) return getIndexUrl_();
    if (next.indexOf(".html") === -1 && next.indexOf("/") !== 0) return getIndexUrl_();

    return next;
  }

  function renderAuthPage_(state) {
    const mount = document.getElementById("authPageMount");
    if (!mount) return;

    mount.innerHTML = `
      <section class="card">
        <h2>Sign In</h2>
        <p class="muted">Choose user mode before opening the dashboard.</p>
        <div class="stack-form">
          <label class="auth-label" for="authUserSelect">User</label>
          <select id="authUserSelect" class="auth-control">
            ${USERS.map((user) => `<option value="${user.value}">${user.label}</option>`).join("")}
          </select>
          <label class="auth-label" for="authPassword">Password</label>
          <input id="authPassword" class="auth-control" type="password" placeholder="Password (if required)">
          <button id="authLoginBtn" type="button" class="button">Continue</button>
          <button id="authViewBtn" type="button" class="auth-btn-secondary">Continue as View Only</button>
          <p id="authStatus" class="auth-status" aria-live="polite"></p>
        </div>
      </section>
    `;

    const userSelect = document.getElementById("authUserSelect");
    const passwordInput = document.getElementById("authPassword");
    const loginBtn = document.getElementById("authLoginBtn");
    const viewBtn = document.getElementById("authViewBtn");
    const statusEl = document.getElementById("authStatus");

    function runLogin_() {
      const userValue = String(userSelect.value || "viewer").toLowerCase();
      const enteredPassword = String(passwordInput.value || "").trim();
      const result = authenticate_(userValue, enteredPassword);

      if (!result.ok) {
        statusEl.textContent = result.message;
        return;
      }

      saveState(result.state);
      statusEl.textContent = "Login successful. Redirecting...";
      window.location.href = getNextUrl_();
    }

    if (state && state.signedIn) {
      userSelect.value = state.role === "moderator" ? "moderator" : state.user;
      statusEl.textContent = isAdmin(state)
        ? "Already signed in as Moderator."
        : `Already signed in as ${state.user}.`;
    }

    loginBtn.addEventListener("click", runLogin_);

    passwordInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        runLogin_();
      }
    });

    viewBtn.addEventListener("click", function () {
      const nextState = { signedIn: true, user: "viewer", role: "viewer" };
      saveState(nextState);
      statusEl.textContent = "View mode selected. Redirecting...";
      window.location.href = getNextUrl_();
    });
  }

  function setReadOnlyControls(readOnly) {
    const controls = document.querySelectorAll(
      "main input, main select, main textarea, main button[type='submit'], main .task-done-btn"
    );

    controls.forEach(function (element) {
      element.disabled = readOnly;
    });
  }

  function applyAuthMode(state) {
    const readOnly = !isAdmin(state);
    document.body.classList.toggle("read-only-mode", readOnly);
    setReadOnlyControls(readOnly);

    if (readOnly) {
      document.body.setAttribute("data-access-mode", "view");
    } else {
      document.body.setAttribute("data-access-mode", "admin");
    }
  }

  document.addEventListener("submit", function (event) {
    const readOnly = document.body.getAttribute("data-access-mode") !== "admin";
    if (!readOnly) return;

    if (event.target && event.target.closest("main form")) {
      event.preventDefault();
      const statusEl = document.getElementById("authStatus");
      if (statusEl) statusEl.textContent = "Read-only mode: switch to Moderator to edit.";
    }
  }, true);

  document.addEventListener("click", function (event) {
    const readOnly = document.body.getAttribute("data-access-mode") !== "admin";
    if (!readOnly) return;

    const doneButton = event.target && event.target.closest(".task-done-btn");
    if (doneButton) {
      event.preventDefault();
      event.stopPropagation();
      const statusEl = document.getElementById("authStatus");
      if (statusEl) statusEl.textContent = "Read-only mode: switch to Moderator to edit.";
    }
  }, true);

  const state = loadState();
  initTheme_();

  if (isAuthPage_()) {
    renderHeaderCredit_();
    renderAuthPage_(state);
    return;
  }

  if (!state.signedIn) {
    redirectToAuth_();
    return;
  }

  renderHeaderCredit_();
  initResponsiveNav_();
  bindGlobalShortcuts_();
  renderHeaderDatePicker_();
  applyResizableCards_();
  applyAuthMode(state);
})();
