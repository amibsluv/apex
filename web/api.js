// ===================== APEX shared API + login =====================
// Used by every part of the page: keeps the JWT token and the logged-in user,
// sends requests with "Authorization: Bearer <token>" and the chosen language ("X-Lang"),
// and shows errors. Texts come from i18n.js (t()).

const AI_API = "/api/intelligence";

const Auth = {
    token: null,
    user: null,      // {id, email, full_name, role, student_id, school_id}
};

function roleName(role) {
    return t("role." + role);
}


// ---------- Small helpers ----------

// Makes text safe to put into HTML
function esc(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
}

// Turns an error response from FastAPI into a readable message
function apiErrorMessage(data, status) {
    if (data && typeof data.detail === "string") return data.detail;
    if (data && Array.isArray(data.detail)) {
        return data.detail.map(err => {
            const field = (err.loc || []).filter(x => x !== "body").join(".");
            return (field ? field + ": " : "") + err.msg.replace("Value error, ", "");
        }).join("; ");
    }
    return t("err.request", { status });
}

function storage(action, value) {
    try {
        if (action === "get") return localStorage.getItem("apex_token");
        if (action === "set") localStorage.setItem("apex_token", value);
        if (action === "remove") localStorage.removeItem("apex_token");
    } catch (e) { /* storage not available: the token stays in memory only */ }
    return null;
}

function showStatus(id, text, type) {
    const status = document.getElementById(id);
    status.textContent = text;
    status.className = "status " + (type || "");
}


// ---------- Requests ----------

// Sends a request. Returns the JSON data, or throws an Error with a readable message.
async function api(path, method = "GET", body = null) {
    const options = { method, headers: { "X-Lang": LANG } };
    if (Auth.token) options.headers["Authorization"] = "Bearer " + Auth.token;
    if (body !== null) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    let response;
    try {
        response = await fetch(path, options);
    } catch (e) {
        throw new Error(t("err.server"));
    }

    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);

    if (response.status === 401 && Auth.token && !path.startsWith("/auth/login")) {
        logout();   // token expired or invalid
        openLogin(t("login.expired"));
    }
    if (!response.ok) {
        const error = new Error(apiErrorMessage(data, response.status));
        error.status = response.status;
        throw error;
    }
    return data;
}

// Shows a small message at the bottom of the screen
function toast(text, type = "success") {
    const box = document.getElementById("toast");
    box.textContent = text;
    box.className = "toast show " + type;
    clearTimeout(box.timer);
    box.timer = setTimeout(() => { box.className = "toast"; }, type === "badge-toast" ? 4500 : 3500);
}

// Shows "New badge!" messages one after another
function celebrate(codes) {
    (codes || []).forEach((code, i) => {
        setTimeout(() => toast(t("ach.new", { name: t("badge." + code) }), "badge-toast"), 1200 + i * 4700);
    });
    if (codes && codes.length) document.dispatchEvent(new CustomEvent("apex:badges"));
}


// ---------- Login / logout ----------

function hasRole(...roles) {
    return Auth.user !== null && roles.includes(Auth.user.role);
}

// Tells all parts of the page that the user changed (logged in / out)
function announceUser() {
    renderAccount();
    document.dispatchEvent(new CustomEvent("apex:user", { detail: Auth.user }));
}

async function login(email, password) {
    const data = await api("/auth/login", "POST", { email, password });
    Auth.token = data.access_token;
    Auth.user = data.user;
    storage("set", Auth.token);
    announceUser();
    return data.user;
}

function logout() {
    Auth.token = null;
    Auth.user = null;
    storage("remove");
    announceUser();
}

// On page load: if a token is saved, check it with GET /auth/me
async function restoreSession() {
    Auth.token = storage("get");
    if (Auth.token) {
        try {
            Auth.user = await api("/auth/me");
        } catch (e) {
            Auth.token = null;
            storage("remove");
        }
    }
    announceUser();
}


// ---------- Navbar account button ----------

function renderAccount() {
    const box = document.getElementById("account");
    document.querySelectorAll(".needs-login").forEach(el => { el.hidden = !Auth.user; });
    document.querySelectorAll(".guest-only").forEach(el => { el.hidden = Boolean(Auth.user); });
    if (!Auth.user) {
        box.innerHTML = `<button class="btn btn-accent" id="login-open">${t("nav.login")}</button>`;
        document.getElementById("login-open").addEventListener("click", () => openLogin());
        return;
    }
    box.innerHTML = `
        <a href="profile.html" class="account-chip" title="${esc(Auth.user.email)}">
            <span class="account-avatar">${esc(Auth.user.full_name.charAt(0).toUpperCase())}</span>
            <span><b>${esc(Auth.user.full_name.split(" ")[0])}</b><small>${roleName(Auth.user.role)}</small></span>
        </a>
        <button class="btn btn-ghost" id="logout-btn">${t("nav.logout")}</button>`;
    document.getElementById("logout-btn").addEventListener("click", () => {
        logout();
        toast(t("login.bye"));
    });
}


// ---------- Login / register window ----------

let registerMode = false;

function openLogin(message = "") {
    setRegisterMode(false);
    document.getElementById("login-modal").hidden = false;
    showStatus("login-status", message, message ? "error" : "");
    document.getElementById("login-email").focus();
}

function closeLogin() {
    document.getElementById("login-modal").hidden = true;
}

function setRegisterMode(on) {
    registerMode = on;
    document.getElementById("login-name-label").hidden = !on;
    document.getElementById("login-name").required = on;
    document.getElementById("login-title").textContent = on ? t("login.create") : t("login.title");
    document.getElementById("login-submit").textContent = on ? t("login.createBtn") : t("login.btn");
    document.getElementById("login-switch").textContent = on ? t("login.toLogin") : t("login.toCreate");
    document.getElementById("login-demo").hidden = on;
    showStatus("login-status", "");
}

async function submitLogin(event) {
    event.preventDefault();
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;
    const button = document.getElementById("login-submit");
    button.disabled = true;
    showStatus("login-status", t("login.wait"));

    try {
        if (registerMode) {
            const full_name = document.getElementById("login-name").value.trim();
            await api("/auth/register", "POST", { email, full_name, password });
        }
        const user = await login(email, password);
        closeLogin();
        event.target.reset();
        toast(t("login.welcome", { name: user.full_name }));
    } catch (error) {
        showStatus("login-status", error.message, "error");
    } finally {
        button.disabled = false;
    }
}


// ---------- Start: language buttons, navbar, scroll animations, login ----------

function initPage() {
    applyI18n();
    setRegisterMode(false);

    document.querySelectorAll("[data-lang]").forEach(b => b.addEventListener("click", () => setLang(b.dataset.lang)));
    document.addEventListener("apex:lang", () => { renderAccount(); setRegisterMode(registerMode); });

    // navbar gets a glass background after scrolling a little
    const navbar = document.getElementById("navbar");
    const onScroll = () => navbar.classList.toggle("scrolled", window.scrollY > 20);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    // elements with class "reveal" appear when they come into view
    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(entries => entries.forEach(entry => {
            if (entry.isIntersecting) { entry.target.classList.add("visible"); observer.unobserve(entry.target); }
        }), { threshold: 0.12 });
        document.querySelectorAll(".reveal").forEach(el => observer.observe(el));
    } else {
        document.querySelectorAll(".reveal").forEach(el => el.classList.add("visible"));
    }

    // login window
    document.getElementById("login-form").addEventListener("submit", submitLogin);
    document.getElementById("login-close").addEventListener("click", closeLogin);
    document.getElementById("login-modal").addEventListener("click", event => {
        if (event.target.id === "login-modal") closeLogin();   // click outside the window
    });
    document.getElementById("login-switch").addEventListener("click", event => {
        event.preventDefault();
        setRegisterMode(!registerMode);
    });
    document.getElementById("login-demo").addEventListener("click", event => {
        const row = event.target.closest("[data-email]");
        if (!row) return;
        document.getElementById("login-email").value = row.dataset.email;
        document.getElementById("login-password").value = row.dataset.password;
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") closeLogin();
    });
    // every "Log in" button on any page
    document.addEventListener("click", event => {
        if (event.target.closest("[data-open-login]")) openLogin();
    });
}

initPage();
// after all scripts of the page are loaded: check the saved login and tell every part of the page
document.addEventListener("DOMContentLoaded", restoreSession);
