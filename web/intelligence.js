// ===================== APEX Intelligence (student dashboard) =====================
// Uses api(), esc(), toast(), openLogin() and Auth from api.js.

const AI_API = "/api/intelligence";

const AI = {
    subject: "Mathematics",
    dashboard: null,
    weakestTopic: null,
    conversationId: null,     // the open saved conversation (null = new one)
    timerId: null,
    testStart: 0,
    adaptive: null,           // {answers: [...], question: {...}} while an adaptive test is running
};


// ---------- Small helpers ----------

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

function showAiError(message) {
    toast(message, "error");
}


// ---------- Dashboard ----------

async function loadDashboard() {
    if (!Auth.user) return;
    try {
        const d = await api(`${AI_API}/dashboard?subject=${encodeURIComponent(AI.subject)}`);
        AI.dashboard = d;
        document.getElementById("ai-welcome").textContent = "Welcome, " + d.user.full_name;
        document.getElementById("ai-profile").textContent = d.student
            ? `Grade ${d.student.grade} · ${d.student.school}`
            : "Account not linked to an olympiad student (the admin can link it)";
        renderSubjects(d.subjects);
        if (d.latest) renderDashboard(d); else renderEmpty();
    } catch (error) {
        showAiError(error.message);
    }
}

function renderSubjects(subjects) {
    document.getElementById("ai-subjects").innerHTML = subjects.map(s =>
        `<button class="ai-tab ${s === AI.subject ? "active" : ""}" data-subject="${esc(s)}">${esc(s)}</button>`
    ).join("");
}

function setRing(value) {
    document.getElementById("ai-ring").style.setProperty("--value", value || 0);
    document.getElementById("ai-ring-value").textContent = value == null ? "–" : value;
}

function renderEmpty() {
    AI.weakestTopic = null;
    setRing(null);
    document.getElementById("ai-ready-change").textContent = "No score yet";
    document.getElementById("ai-next-text").textContent =
        `Take your first ${AI.subject} test — the adaptive test takes about 5 minutes.`;
    document.getElementById("ai-path-progress").textContent = "0% done";
    const empty = `<div class="ai-empty">Take your first ${esc(AI.subject)} test to see this.</div>`;
    ["ai-latest", "ai-parts", "ai-topics", "ai-path", "ai-history"].forEach(id => {
        document.getElementById(id).innerHTML = empty;
    });
    document.getElementById("ai-tips").innerHTML =
        `<li>Start with a test: it finds your strong and weak topics, builds your learning path and calculates your Olympiad Readiness Score.</li>`;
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
    const hard = latest.difficulty_results.hard ? latest.difficulty_results.hard.percent + "%" : "—";
    document.getElementById("ai-latest").innerHTML = `
        <div class="ai-big">${latest.score}%</div>
        <div class="ai-muted">${latest.mode === "adaptive" ? "Adaptive test" : "Full diagnostic"}</div>
        <div class="ai-stats">
            <div><b>${latest.correct} / ${latest.total}</b>correct</div>
            <div><b>${minutes}m ${seconds}s</b>time spent</div>
            <div><b>${d.tests_taken}</b>tests taken</div>
            <div><b>${hard}</b>hard questions</div>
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

    // Readiness over time (last 10 tests)
    document.getElementById("ai-history").innerHTML = d.history.map(h =>
        `<div class="ai-col" title="${h.mode} test, score ${h.score}%"><b>${h.readiness}</b>
            <div style="height:${Math.max(h.readiness, 3)}%"></div>${esc(h.date)}</div>`
    ).join("");

    // Learning path with lesson checkboxes
    const labels = { focus: "Focus", review: "Review", strong: "Strong" };
    document.getElementById("ai-path-progress").textContent = `${d.path_progress}% done`;
    document.getElementById("ai-path").innerHTML = d.learning_path.map(step => `
        <div class="ai-step ${step.status}">
            <div class="ai-step-head">
                <b>Week ${step.week} — ${esc(step.topic)}</b>
                <span class="ai-pill ${step.status}">${labels[step.status]} · ${step.percent}%</span>
            </div>
            <div class="ai-bar ai-bar-thin"><div style="width:${step.progress}%"></div></div>
            <ul class="ai-lessons">${step.lessons.map(l => `
                <li><label>
                    <input type="checkbox" data-topic="${esc(step.topic)}" data-lesson="${esc(l.name)}" ${l.done ? "checked" : ""}>
                    <span>${esc(l.name)}</span>
                </label></li>`).join("")}
            </ul>
        </div>`).join("");

    // Next activity
    document.getElementById("ai-next-text").textContent = d.next_activity.text;

    AI.weakestTopic = d.learning_path[0].status !== "strong" ? d.learning_path[0].topic : null;
    document.getElementById("ai-tips").innerHTML = d.recommendations.map(t => `<li>${esc(t)}</li>`).join("");
}

async function toggleLesson(event) {
    const box = event.target;
    if (box.type !== "checkbox") return;
    box.disabled = true;
    try {
        await api(`${AI_API}/progress`, "POST", {
            subject: AI.subject, topic: box.dataset.topic, lesson: box.dataset.lesson, done: box.checked,
        });
        if (box.checked) toast(`Lesson done: ${box.dataset.lesson}`);
        loadDashboard();
    } catch (error) {
        box.checked = !box.checked;
        box.disabled = false;
        showAiError(error.message);
    }
}


// ---------- Tests: shared parts ----------

function startTimer() {
    AI.testStart = Date.now();
    clearInterval(AI.timerId);
    document.getElementById("ai-timer").textContent = "00:00";
    AI.timerId = setInterval(() => {
        const s = Math.floor((Date.now() - AI.testStart) / 1000);
        document.getElementById("ai-timer").textContent =
            String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
    }, 1000);
}

function questionHtml(q, number) {
    const level = { 1: "easy", 2: "medium", 3: "hard" };
    const input = q.options
        ? `<div class="ai-options">${q.options.map(o =>
            `<label><input type="radio" name="${q.id}" value="${esc(o)}">${esc(o)}</label>`).join("")}</div>`
        : `<input type="text" name="${q.id}" placeholder="Your answer (number)" inputmode="decimal" autocomplete="off">`;
    return `<div class="ai-q">
        <div class="ai-q-meta">Question ${number} · ${esc(q.topic)} · ${level[q.difficulty]}</div>
        <p>${esc(q.text)}</p>${input}</div>`;
}

function openTestBox(title) {
    document.getElementById("ai-report").hidden = true;
    document.getElementById("ai-test-title").textContent = title;
    const box = document.getElementById("ai-test-box");
    box.hidden = false;
    box.scrollIntoView({ behavior: "smooth", block: "start" });
    startTimer();
}

async function sendResult(body) {
    clearInterval(AI.timerId);
    body.time_spent = Math.round((Date.now() - AI.testStart) / 1000);
    const result = await api(`${AI_API}/test`, "POST", body);
    document.getElementById("ai-test-box").hidden = true;
    AI.adaptive = null;
    showReport(result);
    loadDashboard();   // the new result updates readiness, learning path and recommendations
}


// ---------- Full diagnostic test ----------

async function startDiagnostic() {
    try {
        const test = await api(`${AI_API}/test/${encodeURIComponent(AI.subject)}`);
        AI.adaptive = null;
        document.getElementById("ai-level").hidden = true;
        document.getElementById("ai-test-progress").hidden = true;
        document.getElementById("ai-test-form").innerHTML =
            test.questions.map((q, i) => questionHtml(q, i + 1)).join("") +
            `<button type="submit" class="btn btn-accent btn-wide">Finish test</button>`;
        openTestBox(`${test.subject} full diagnostic · ${test.questions.length} questions`);
    } catch (error) {
        showAiError(error.message);
    }
}


// ---------- Adaptive test (one question at a time) ----------

async function startAdaptive() {
    AI.adaptive = { answers: [], question: null };
    openTestBox(`${AI.subject} adaptive test`);
    await nextAdaptive();
}

async function nextAdaptive() {
    try {
        const step = await api(`${AI_API}/adaptive`, "POST", { subject: AI.subject, answers: AI.adaptive.answers });
        const levelChip = document.getElementById("ai-level");
        levelChip.hidden = false;
        levelChip.textContent = "Level: " + step.level_name;
        const progress = document.getElementById("ai-test-progress");
        progress.hidden = false;
        progress.firstElementChild.style.width = Math.round(step.asked * 100 / step.total) + "%";

        if (step.done) {
            const answers = {};
            AI.adaptive.answers.forEach(a => { answers[a.id] = a.answer; });
            await sendResult({ subject: AI.subject, mode: "adaptive", answers,
                               question_ids: AI.adaptive.answers.map(a => a.id) });
            return;
        }

        AI.adaptive.question = step.question;
        let feedback = "";
        if (step.last_correct !== null) {
            feedback = step.last_correct
                ? `<p class="ai-feedback up">✓ Correct${step.level > AI.adaptive.lastLevel ? " — moving to harder questions" : ""}</p>`
                : `<p class="ai-feedback down">✗ Not correct${step.level < AI.adaptive.lastLevel ? " — moving to easier questions" : ""}</p>`;
        }
        AI.adaptive.lastLevel = step.level;
        document.getElementById("ai-test-form").innerHTML = feedback +
            questionHtml(step.question, step.asked + 1) +
            `<div class="ai-actions"><button type="submit" class="btn btn-accent">Next →</button>
             <span class="ai-muted">Question ${step.asked + 1} of ${step.total}</span></div>`;
        const input = document.querySelector("#ai-test-form input[type=text]");
        if (input) input.focus();
    } catch (error) {
        showAiError(error.message);
    }
}


// ---------- Finish / next ----------

async function testSubmitted(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    const button = event.target.querySelector("button[type=submit]");
    if (button) button.disabled = true;

    try {
        if (AI.adaptive) {
            const q = AI.adaptive.question;
            AI.adaptive.answers.push({ id: q.id, answer: String(form.get(q.id) || "") });
            await nextAdaptive();
        } else {
            const answers = {};
            for (const [id, value] of form.entries()) answers[id] = String(value);
            await sendResult({ subject: AI.subject, mode: "diagnostic", answers });
        }
    } catch (error) {
        showAiError(error.message);
        if (button) button.disabled = false;
    }
}

function showReport(r) {
    const report = document.getElementById("ai-report");
    const weak = r.weak_topics.length
        ? `Topics to improve: <b class="down">${r.weak_topics.map(esc).join(", ")}</b> — they are now at the top of your learning path.`
        : `<span class="up">No weak topics — great work!</span>`;
    const change = r.previous_readiness == null ? "" :
        ` (was ${r.previous_readiness})`;
    report.innerHTML = `
        <div class="ai-test-head">
            <h3>Test report · ${esc(r.subject)} · ${r.mode === "adaptive" ? "adaptive" : "full diagnostic"}</h3>
            <span class="chip">Readiness now: ${r.readiness}/100${change}</span>
        </div>
        <div class="ai-stats ai-stats-3">
            <div><b>${r.score}%</b>score</div>
            <div><b>${r.correct} ✓ / ${r.incorrect} ✗</b>correct / incorrect</div>
            <div><b>${Math.floor(r.time_spent / 60)}m ${r.time_spent % 60}s</b>time spent</div>
        </div>
        <p>${weak}</p>
        <div class="ai-two">
            <div><h3>By topic</h3>${Object.entries(r.topic_results).map(([t, d]) => bar(t, d.percent)).join("")}</div>
            <div><h3>By difficulty</h3>${Object.entries(r.difficulty_results).map(([l, d]) => bar(l, d.percent)).join("")}</div>
        </div>
        <h3>Recommended next steps</h3>
        <ul class="ai-tips">${r.next_steps.map(s => `<li>${esc(s)}</li>`).join("")}</ul>
        <h3>Answers</h3>
        ${r.review.map(q => `
            <div class="ai-q ${q.is_correct ? "right" : "wrong"}">
                <div class="ai-q-meta">${esc(q.topic)} · ${esc(q.difficulty)} · ${q.is_correct ? "✓ correct" : "✗ incorrect"}</div>
                <p>${esc(q.text)}</p>
                <p class="ai-muted">Your answer: ${esc(q.your_answer || "—")} · Correct: <b>${esc(q.correct_answer)}</b></p>
                ${q.explanation ? `<p class="ai-explain">💡 ${esc(q.explanation)}</p>` : ""}
            </div>`).join("")}
        <button class="btn btn-dark" id="ai-report-close">Close report</button>`;
    report.hidden = false;
    report.scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("ai-report-close").addEventListener("click", () => { report.hidden = true; });
}


// ---------- AI Tutor with saved conversations ----------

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

function greeting() {
    document.getElementById("ai-chat").innerHTML = "";
    addMessage("ai", "Hi! I'm your APEX Tutor. Ask me about any topic, choose Practice mode to get problems, " +
                     "or Hint mode to get hints instead of full answers. Your chats are saved.");
}

function newConversation() {
    AI.conversationId = null;
    greeting();
    renderConversationList();
    document.getElementById("ai-message").focus();
}

let conversations = [];

async function loadConversations() {
    try {
        conversations = await api(`${AI_API}/conversations`);
        renderConversationList();
    } catch (error) {
        showAiError(error.message);
    }
}

function renderConversationList() {
    const list = document.getElementById("ai-conv-list");
    if (!conversations.length) {
        list.innerHTML = `<div class="ai-empty ai-empty-small">No saved chats yet.</div>`;
        return;
    }
    list.innerHTML = conversations.map(c => `
        <div class="ai-conv ${c.id === AI.conversationId ? "active" : ""}" data-id="${c.id}">
            <span>${esc(c.title)}<small>${esc(c.subject)}</small></span>
            <button class="ai-conv-del" data-delete="${c.id}" title="Delete chat" aria-label="Delete chat">×</button>
        </div>`).join("");
}

async function openConversation(id) {
    try {
        const c = await api(`${AI_API}/conversations/${id}`);
        AI.conversationId = c.id;
        document.getElementById("ai-chat").innerHTML = "";
        c.messages.forEach(m => addMessage(m.role, m.text));
        renderConversationList();
    } catch (error) {
        showAiError(error.message);
    }
}

async function deleteConversation(id) {
    try {
        await api(`${AI_API}/conversations/${id}`, "DELETE");
        if (AI.conversationId === id) newConversation();
        conversations = conversations.filter(c => c.id !== id);
        renderConversationList();
        toast("Chat deleted.");
    } catch (error) {
        showAiError(error.message);
    }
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

    const grade = document.getElementById("ai-grade").value;
    try {
        const data = await api(`${AI_API}/tutor`, "POST", {
            message,
            subject: AI.subject,
            grade: grade ? Number(grade) : null,
            language: document.getElementById("ai-lang").value,
            mode: document.getElementById("ai-mode").value,
            conversation_id: AI.conversationId,
        });
        loading.remove();
        addMessage("ai", data.reply);
        if (AI.conversationId !== data.conversation_id) {
            AI.conversationId = data.conversation_id;
            loadConversations();
        }
    } catch (error) {
        loading.remove();
        addMessage("error", "⚠ " + error.message);
        input.value = message;   // give the message back so it can be sent again
    } finally {
        button.disabled = false;
        input.focus();
    }
}

function askAboutWeakTopic() {
    newConversation();
    document.getElementById("ai-tutor").scrollIntoView({ behavior: "smooth" });
    if (AI.weakestTopic) {
        document.getElementById("ai-message").value = `Explain ${AI.weakestTopic} to me and give me one practice problem.`;
        document.getElementById("ai-mode").value = "explain";
    } else {
        document.getElementById("ai-message").value = `Give me a hard ${AI.subject} olympiad problem.`;
        document.getElementById("ai-mode").value = "practice";
    }
    sendMessage();
}


// ---------- Start ----------

function showIntelligence(user) {
    document.getElementById("ai-guest").hidden = Boolean(user);
    document.getElementById("ai-app").hidden = !user;
    clearInterval(AI.timerId);
    document.getElementById("ai-test-box").hidden = true;
    document.getElementById("ai-report").hidden = true;
    if (user) {
        AI.conversationId = null;
        greeting();
        loadDashboard();
        loadConversations();
    } else {
        conversations = [];
    }
}

function initIntelligence() {
    const grade = document.getElementById("ai-grade");
    grade.innerHTML = `<option value="">Grade: from my profile</option>` +
        [5, 6, 7, 8, 9, 10, 11].map(g => `<option value="${g}">Grade ${g}</option>`).join("");

    document.querySelectorAll("[data-open-login]").forEach(b => b.addEventListener("click", () => openLogin()));
    document.getElementById("ai-start-adaptive").addEventListener("click", startAdaptive);
    document.getElementById("ai-start-test").addEventListener("click", startDiagnostic);
    document.getElementById("ai-test-form").addEventListener("submit", testSubmitted);
    document.getElementById("ai-path").addEventListener("change", toggleLesson);
    document.getElementById("ai-ask-weak").addEventListener("click", askAboutWeakTopic);
    document.getElementById("ai-chat-form").addEventListener("submit", sendMessage);
    document.getElementById("ai-new-chat").addEventListener("click", newConversation);
    document.getElementById("ai-conv-list").addEventListener("click", event => {
        const del = event.target.closest("[data-delete]");
        if (del) { deleteConversation(Number(del.dataset.delete)); return; }
        const item = event.target.closest("[data-id]");
        if (item) openConversation(Number(item.dataset.id));
    });
    document.getElementById("ai-subjects").addEventListener("click", event => {
        const subject = event.target.dataset.subject;
        if (!subject) return;
        AI.subject = subject;
        AI.adaptive = null;
        clearInterval(AI.timerId);
        document.getElementById("ai-test-box").hidden = true;
        document.getElementById("ai-report").hidden = true;
        loadDashboard();
    });
    document.addEventListener("apex:user", event => showIntelligence(event.detail));
}

initIntelligence();
