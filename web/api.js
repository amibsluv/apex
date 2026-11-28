// ===================== APEX shared API + login =====================
// Used by every page part: keeps the JWT token, the logged-in user,
// sends requests with "Authorization: Bearer <token>" and shows errors.

const Auth = {
    token: null,
    user: null,      // {id, email, full_name, role, student_id, school_id}
};

const ROLE_NAMES = { user: "Student", jury: "Jury", admin: "Admin", teacher: "Teacher" };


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
    return `Request failed (HTTP ${status})`;
}

function storage(action, value) {
    try {
        if (action === "get") return localStorage.getItem("apex_token");
        if (action === "set") localStorage.setItem("apex_token", value);
        if (action === "remove") localStorage.removeItem("apex_token");
    } catch (e) { /* storage not available: the token stays in memory only */ }
    return null;
}


// ---------- Requests ----------

// Sends a request. Returns the JSON data, or throws an Error with a readable message.
async function api(path, method = "GET", body = null) {
    const options = { method, headers: {} };
    if (Auth.token) options.headers["Authorization"] = "Bearer " + Auth.token;
    if (body !== null) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    let response;
    try {
        response = await fetch(path, options);
    } catch (e) {
        throw new Error("The server is not available. Check that it is running and try again.");
    }

    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);

    if (response.status === 401 && Auth.token && !path.startsWith("/auth/login")) {
        logout();   // token expired or invalid
        openLogin("Your session has expired. Please log in again.");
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
    box.timer = setTimeout(() => { box.className = "toast"; }, 3500);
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
    if (!Auth.user) {
        box.innerHTML = `<button class="btn btn-accent" id="login-open">Log in</button>`;
        document.getElementById("login-open").addEventListener("click", () => openLogin());
        return;
    }
    box.innerHTML = `
        <a href="#panel" class="account-chip" title="${esc(Auth.user.email)}">
            <span class="account-avatar">${esc(Auth.user.full_name.charAt(0).toUpperCase())}</span>
            <span><b>${esc(Auth.user.full_name.split(" ")[0])}</b><small>${ROLE_NAMES[Auth.user.role]}</small></span>
        </a>
        <button class="btn btn-dark" id="logout-btn">Log out</button>`;
    document.getElementById("logout-btn").addEventListener("click", () => {
        logout();
        toast("You have logged out.");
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
    document.getElementById("login-title").textContent = on ? "Create an account" : "Log in to APEX";
    document.getElementById("login-submit").textContent = on ? "Create account" : "Log in";
    document.getElementById("login-switch").textContent = on ? "Already have an account? Log in" : "No account? Create one";
    document.getElementById("login-demo").hidden = on;
    showStatus("login-status", "");
}

async function submitLogin(event) {
    event.preventDefault();
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;
    const button = document.getElementById("login-submit");
    button.disabled = true;
    showStatus("login-status", "Please wait...");

    try {
        if (registerMode) {
            const full_name = document.getElementById("login-name").value.trim();
            await api("/auth/register", "POST", { email, full_name, password });
        }
        const user = await login(email, password);
        closeLogin();
        event.target.reset();
        toast(`Welcome, ${user.full_name}!`);
    } catch (error) {
        showStatus("login-status", error.message, "error");
    } finally {
        button.disabled = false;
    }
}

function initAuth() {
    document.getElementById("login-form").addEventListener("submit", submitLogin);
    document.getElementById("login-close").addEventListener("click", closeLogin);
    document.getElementById("login-modal").addEventListener("click", event => {
        if (event.target.id === "login-modal") closeLogin();   // click outside the window
    });
    document.getElementById("login-switch").addEventListener("click", event => {
        event.preventDefault();
        setRegisterMode(!registerMode);
    });
    // demo accounts: click to fill the form
    document.getElementById("login-demo").addEventListener("click", event => {
        const row = event.target.closest("[data-email]");
        if (!row) return;
        document.getElementById("login-email").value = row.dataset.email;
        document.getElementById("login-password").value = row.dataset.password;
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") closeLogin();
    });
    restoreSession();
}
