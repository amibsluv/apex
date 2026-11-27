// ===================== APEX Intelligence =====================
// Student dashboard: login, diagnostic test, readiness score, learning path, AI tutor.
// Uses errorMessage() from script.js.

const AI_API = "/api/intelligence";

let token = loadToken();
let currentSubject = "Mathematics";
let weakestTopic = null;
let chatHistory = [];       // the current conversation, sent to the AI every time
let registerMode = false;
let timerId = null;
let testStart = 0;


// ---------- Helpers ----------

function loadToken() {
    try { return localStorage.getItem("apex_token"); } catch (e) { return null; }
}

function saveToken(value) {
    token = value;
    try {
        if (value) localStorage.setItem("apex_token", value);
        else localStorage.removeItem("apex_token");
    } catch (e) { /* storage not available: keep token in memory only */ }
}

// Makes text safe to put into HTML
function esc(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
}

// Request with the JWT token. Returns the JSON, or throws an Error with a readable message.
async function aiRequest(path, method = "GET", body = null) {
    const options = { method, headers: { "Authorization": "Bearer " + token } };
    if (body) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }
    const response = await fetch(path, options);
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
        logout();
        throw new Error("Your session has expired. Please log in again.");
    }
    if (!response.ok) throw new Error(errorMessage(data));
    return data;
}

function barClass(percent) {
    if (percent < 50) return "weak";
    if (percent < 80) return "mid";
    return "";
}

function bar(label, percent, extra = "") {
    return `<div class="ai-bar-row">
        <div class="ai-bar-label"><span>${esc(label)}</span><b>${percent}%${extra}</b></div>
        <div class="ai-bar"><div class="${barClass(percent)}" style="width:${percent}%"></div></div>
    </div>`;
}


// ---------- Login / register ----------

function showLoggedIn(loggedIn) {
    document.getElementById("ai-login").hidden = loggedIn;
    document.getElementById("ai-app").hidden = !loggedIn;
}

function switchMode(event) {
    event.preventDefault();
    registerMode = !registerMode;
    document.getElementById("ai-name-label").hidden = !registerMode;
    document.getElementById("ai-name").required = registerMode;
    document.getElementById("ai-login-title").textContent =
        registerMode ? "Create a student account" : "Log in to your student dashboard";
    document.getElementById("ai-login-btn").textContent = registerMode ? "Create account" : "Log in";
    document.getElementById("ai-switch").textContent = registerMode ? "Already have an account? Log in" : "No account? Create one";
}

async function login(event) {
    event.preventDefault();
    const email = document.getElementById("ai-email").value.trim();
    const password = document.getElementById("ai-password").value;
    showStatus("ai-login-status", "Please wait...");

    try {
        if (registerMode) {
            const full_name = document.getElementById("ai-name").value.trim();
            const r = await fetch("/auth/register", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, full_name, password }),
            });
            if (!r.ok) throw new Error(errorMessage(await r.json()));
        }
        const response = await fetch("/auth/login", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(errorMessage(data));

        saveToken(data.access_token);
        showStatus("ai-login-status", "");
        showLoggedIn(true);
        loadDashboard();
    } catch (error) {
        showStatus("ai-login-status", error.message, "error");
    }
}

function logout() {
    saveToken(null);
    chatHistory = [];
    showLoggedIn(false);
}


// ---------- Dashboard ----------

async function loadDashboard() {
    try {
        const d = await aiRequest(`${AI_API}/dashboard?subject=${encodeURIComponent(currentSubject)}`);
        document.getElementById("ai-welcome").textContent = "Welcome, " + d.user.full_name;
        renderSubjects(d.subjects);
        if (!d.latest) {
            renderEmpty();
        } else {
            renderDashboard(d);
        }
    } catch (error) {
        document.getElementById("ai-tips").innerHTML = `<li class="down">${esc(error.message)}</li>`;
    }
}

function renderSubjects(subjects) {
    document.getElementById("ai-subjects").innerHTML = subjects.map(s =>
        `<button class="ai-tab ${s === currentSubject ? "active" : ""}" data-subject="${esc(s)}">${esc(s)}</button>`
    ).join("");
}

function setRing(value) {
    document.getElementById("ai-ring").style.setProperty("--value", value || 0);
    document.getElementById("ai-ring-value").textContent = value == null ? "–" : value;
}

function renderEmpty() {
    weakestTopic = null;
    setRing(null);
    document.getElementById("ai-ready-change").textContent = "No score yet";
    const empty = `<div class="ai-empty">Take your first ${esc(currentSubject)} diagnostic test to see this.</div>`;
    ["ai-latest", "ai-parts", "ai-topics", "ai-path", "ai-history"].forEach(id => {
        document.getElementById(id).innerHTML = empty;
    });
    document.getElementById("ai-tips").innerHTML =
        `<li>Start with a diagnostic test: it finds your strong and weak topics, builds your learning path and calculates your Olympiad Readiness Score.</li>`;
}

function renderDashboard(d) {
    const latest = d.latest;

    // Readiness ring + change
    setRing(d.readiness);
    const change = document.getElementById("ai-ready-change");
    if (d.previous_readiness == null) {
        change.textContent = "First result — take another test to see your progress";
        change.className = "ai-muted";
    } else {
        const diff = d.readiness - d.previous_readiness;
        change.textContent = `Previous: ${d.previous_readiness} (${diff >= 0 ? "▲ +" : "▼ "}${diff})`;
        change.className = diff >= 0 ? "up" : "down";
    }

    // Latest test
    const minutes = Math.floor(latest.time_spent / 60), seconds = latest.time_spent % 60;
    document.getElementById("ai-latest").innerHTML = `
        <div class="ai-big">${latest.score}%</div>
        <div class="ai-stats">
            <div><b>${latest.correct} / ${latest.total}</b>correct</div>
            <div><b>${minutes}m ${seconds}s</b>time spent</div>
            <div><b>${d.tests_taken}</b>tests taken</div>
            <div><b>${latest.difficulty_results.hard ? latest.difficulty_results.hard.percent : 0}%</b>hard questions</div>
        </div>`;

    // Readiness formula
    const names = { accuracy: "Accuracy", hard_questions: "Hard questions", consistency: "Consistency",
                    improvement: "Improvement", topic_coverage: "Topic coverage" };
    document.getElementById("ai-parts").innerHTML = Object.entries(latest.readiness_parts).map(([key, p]) =>
        bar(`${names[key]} · ${Math.round(p.weight * 100)}%`, Math.round(p.value))
    ).join("");

    // Topics
    document.getElementById("ai-topics").innerHTML = Object.entries(d.topics).map(([topic, r]) =>
        bar(topic, r.percent, ` <span class="ai-muted">(${r.correct}/${r.total})</span>`)
    ).join("");

    // Progress over time (last 10 tests)
    document.getElementById("ai-history").innerHTML = d.history.map(h =>
        `<div class="ai-col"><b>${h.readiness}</b><div style="height:${Math.max(h.readiness, 3)}%"></div>${esc(h.date.split(" ")[0])}</div>`
    ).join("");

    // Learning path
    const labels = { focus: "Focus", review: "Review", strong: "Strong" };
    document.getElementById("ai-path").innerHTML = d.learning_path.map(step => `
        <div class="ai-step ${step.status}">
            <div class="ai-step-head">
                <b>Week ${step.week} — ${esc(step.topic)}</b>
                <span class="ai-pill ${step.status}">${labels[step.status]} · ${step.percent}%</span>
            </div>
            <ul>${step.lessons.map(l => `<li>${esc(l)}</li>`).join("")}</ul>
        </div>`).join("");

    weakestTopic = d.learning_path[0].status !== "strong" ? d.learning_path[0].topic : null;
    document.getElementById("ai-tips").innerHTML = d.recommendations.map(t => `<li>${esc(t)}</li>`).join("");
}


// ---------- Smart Assessment ----------

async function startTest() {
    const box = document.getElementById("ai-test-box");
    document.getElementById("ai-report").hidden = true;
    try {
        const test = await aiRequest(`${AI_API}/test/${encodeURIComponent(currentSubject)}`);
        const level = { 1: "easy", 2: "medium", 3: "hard" };
        document.getElementById("ai-test-title").textContent = `${test.subject} diagnostic test · ${test.questions.length} questions`;
        document.getElementById("ai-test-form").innerHTML = test.questions.map((q, i) => {
            const input = q.options
                ? `<div class="ai-options">${q.options.map(o =>
                    `<label><input type="radio" name="${q.id}" value="${esc(o)}">${esc(o)}</label>`).join("")}</div>`
                : `<input type="text" name="${q.id}" placeholder="Your answer (number)" inputmode="decimal">`;
            return `<div class="ai-q">
                <div class="ai-q-meta">Question ${i + 1} · ${esc(q.topic)} · ${level[q.difficulty]}</div>
                <p>${esc(q.text)}</p>${input}</div>`;
        }).join("") + `<button type="submit" class="btn btn-accent btn-wide">Finish test</button>`;

        box.hidden = false;
        box.scrollIntoView({ behavior: "smooth" });
        testStart = Date.now();
        clearInterval(timerId);
        timerId = setInterval(() => {
            const s = Math.floor((Date.now() - testStart) / 1000);
            document.getElementById("ai-timer").textContent =
                String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
        }, 1000);
    } catch (error) {
        alertInTips(error.message);
    }
}

function alertInTips(message) {
    document.getElementById("ai-tips").insertAdjacentHTML("afterbegin", `<li class="down">${esc(message)}</li>`);
}

async function finishTest(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    const answers = {};
    for (const [id, value] of form.entries()) answers[id] = String(value);
    clearInterval(timerId);

    try {
        const result = await aiRequest(`${AI_API}/test`, "POST", {
            subject: currentSubject, answers, time_spent: Math.round((Date.now() - testStart) / 1000),
        });
        document.getElementById("ai-test-box").hidden = true;
        showReport(result);
        loadDashboard();   // the new result updates readiness, learning path and recommendations
    } catch (error) {
        alertInTips(error.message);
    }
}

function showReport(r) {
    const report = document.getElementById("ai-report");
    const weak = r.weak_topics.length
        ? `Topics to improve: <b class="down">${r.weak_topics.map(esc).join(", ")}</b> — added to the top of your learning path.`
        : `<span class="up">No weak topics — great work!</span>`;
    report.innerHTML = `
        <div class="ai-test-head">
            <h3>Test report · ${esc(r.subject)}</h3>
            <span class="chip">Readiness now: ${r.readiness}/100</span>
        </div>
        <div class="ai-stats">
            <div><b>${r.score}%</b>score</div>
            <div><b>${r.correct} ✓ / ${r.incorrect} ✗</b>correct / incorrect</div>
        </div>
        <p>${weak}</p>
        ${Object.entries(r.difficulty_results).map(([level, d]) => bar("Level: " + level, d.percent)).join("")}
        <h3 class="ai-mt">Answers</h3>
        ${r.review.map(q => `
            <div class="ai-q ${q.is_correct ? "right" : "wrong"}">
                <div class="ai-q-meta">${esc(q.topic)} · ${q.is_correct ? "✓ correct" : "✗ incorrect"}</div>
                <p>${esc(q.text)}</p>
                <p class="ai-muted">Your answer: ${esc(q.your_answer || "—")} · Correct: <b>${esc(q.correct_answer)}</b></p>
                ${q.explanation ? `<p class="ai-explain">💡 ${esc(q.explanation)}</p>` : ""}
            </div>`).join("")}`;
    report.hidden = false;
    report.scrollIntoView({ behavior: "smooth" });
}


// ---------- AI Tutor ----------

// **bold** from the AI becomes bold text (everything else stays plain, safe text)
function formatReply(text) {
    return esc(text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
}

function addMessage(role, text) {
    const chat = document.getElementById("ai-chat");
    const div = document.createElement("div");
    div.className = "ai-msg " + role;
    if (role === "ai") div.innerHTML = formatReply(text);
    else div.textContent = text;
    chat.appendChild(div);
    chat.scrollTop = chat.scrollHeight;
    return div;
}

function newConversation() {
    chatHistory = [];
    document.getElementById("ai-chat").innerHTML = "";
    addMessage("ai", "Hi! I'm your APEX Tutor. Ask me about any topic, choose Practice mode to get problems, or Hint mode to get hints instead of full answers.");
}

async function sendMessage(event) {
    if (event) event.preventDefault();
    const input = document.getElementById("ai-message");
    const message = input.value.trim();
    if (!message) return;
    input.value = "";

    addMessage("student", message);
    const loading = addMessage("ai", "Thinking...");
    loading.classList.add("loading");
    const button = document.querySelector("#ai-chat-form button");
    button.disabled = true;

    try {
        const data = await aiRequest(`${AI_API}/tutor`, "POST", {
            message,
            subject: currentSubject,
            grade: Number(document.getElementById("ai-grade").value),
            language: document.getElementById("ai-lang").value,
            mode: document.getElementById("ai-mode").value,
            history: chatHistory,
        });
        loading.remove();
        addMessage("ai", data.reply);
        chatHistory.push({ role: "student", text: message }, { role: "ai", text: data.reply });
    } catch (error) {
        loading.remove();
        addMessage("error", "⚠ " + error.message);
    } finally {
        button.disabled = false;
        input.focus();
    }
}

function askAboutWeakTopic() {
    document.getElementById("ai-tutor").scrollIntoView({ behavior: "smooth" });
    if (!weakestTopic) {
        document.getElementById("ai-message").value = `Give me a hard ${currentSubject} olympiad problem.`;
        document.getElementById("ai-mode").value = "practice";
    } else {
        document.getElementById("ai-message").value = `Explain ${weakestTopic} to me and give me one practice problem.`;
        document.getElementById("ai-mode").value = "explain";
    }
    sendMessage();
}


// ---------- Start ----------

function initIntelligence() {
    const grade = document.getElementById("ai-grade");
    for (let g = 5; g <= 11; g++) grade.innerHTML += `<option value="${g}" ${g === 9 ? "selected" : ""}>Grade ${g}</option>`;

    document.getElementById("ai-login-form").addEventListener("submit", login);
    document.getElementById("ai-switch").addEventListener("click", switchMode);
    document.getElementById("ai-logout").addEventListener("click", logout);
    document.getElementById("ai-start-test").addEventListener("click", startTest);
    document.getElementById("ai-test-form").addEventListener("submit", finishTest);
    document.getElementById("ai-ask-weak").addEventListener("click", askAboutWeakTopic);
    document.getElementById("ai-chat-form").addEventListener("submit", sendMessage);
    document.getElementById("ai-new-chat").addEventListener("click", newConversation);
    document.getElementById("ai-subjects").addEventListener("click", event => {
        const subject = event.target.dataset.subject;
        if (!subject) return;
        currentSubject = subject;
        document.getElementById("ai-test-box").hidden = true;
        document.getElementById("ai-report").hidden = true;
        loadDashboard();
    });

    newConversation();
    showLoggedIn(Boolean(token));
    if (token) loadDashboard();
}

initIntelligence();
