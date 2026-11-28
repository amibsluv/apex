// ===================== APEX Intelligence (student dashboard) =====================
// Uses api(), esc(), toast(), celebrate(), openLogin() and Auth from api.js, t() from i18n.js.

const AI_API = "/api/intelligence";

const AI = {
    subject: "Mathematics",
    dashboard: null,
    weakestTopic: null,       // translated name of the weakest topic (for the tutor question)
    conversationId: null,     // the open saved conversation (null = new one)
    timerId: null,
    testStart: 0,
    adaptive: null,           // {answers: [...], question: {...}} while an adaptive test is running
};

const BADGE_ICONS = {
    first_test: "🎯", five_tests: "🏃", adaptive: "🧠", explorer: "🧭", all_rounder: "🌍", ready_70: "📈",
    ready_90: "🚀", perfect: "💯", improver: "⬆️", learner: "📘", scholar: "🎓", curious: "💬",
    streak_3: "🔥", streak_7: "⚡",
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

function topicLabel(topic, labels) {
    return (labels && labels[topic]) || topic;
}

function subjectTitle() {
    const d = AI.dashboard;
    return d && d.subject === AI.subject ? d.subject_name : AI.subject;
}


// ---------- Dashboard ----------

async function loadDashboard() {
    if (!Auth.user) return;
    try {
        const d = await api(`${AI_API}/dashboard?subject=${encodeURIComponent(AI.subject)}`);
        AI.dashboard = d;
        document.getElementById("ai-welcome").textContent = t("ai.welcome", { name: d.user.full_name });
        document.getElementById("ai-profile").textContent = d.student
            ? t("ai.profile", { grade: d.student.grade, school: d.student.school }) : t("ai.notLinked");
        renderSubjects(d.subjects);
        renderAchievementStrip(d.achievements);
        if (d.latest) renderDashboard(d); else renderEmpty();
    } catch (error) {
        toast(error.message, "error");
    }
}

function renderSubjects(subjects) {
    document.getElementById("ai-subjects").innerHTML = subjects.map(s =>
        `<button class="ai-tab ${s.key === AI.subject ? "active" : ""}" data-subject="${esc(s.key)}">${esc(s.name)}</button>`
    ).join("");
}

function setRing(value) {
    document.getElementById("ai-ring").style.setProperty("--value", value || 0);
    document.getElementById("ai-ring-value").textContent = value == null ? "–" : value;
}

function renderEmpty() {
    AI.weakestTopic = null;
    setRing(null);
    document.getElementById("ai-ready-change").textContent = t("ai.noScore");
    document.getElementById("ai-next-text").textContent = t("ai.firstTest", { subject: subjectTitle() });
    document.getElementById("ai-path-progress").textContent = t("ai.done", { p: 0 });
    const empty = `<div class="ai-empty">${t("ai.emptyFor", { subject: esc(subjectTitle()) })}</div>`;
    ["ai-latest", "ai-parts", "ai-topics", "ai-path", "ai-history"].forEach(id => {
        document.getElementById(id).innerHTML = empty;
    });
    document.getElementById("ai-tips").innerHTML = `<li>${t("ai.startTip")}</li>`;
}

function renderDashboard(d) {
    const latest = d.latest;
    const labels = d.topic_labels;

    setRing(d.readiness);
    const change = document.getElementById("ai-ready-change");
    if (d.previous_readiness == null) {
        change.textContent = t("ai.firstResult");
        change.className = "ai-muted";
    } else {
        const diff = d.readiness - d.previous_readiness;
        change.textContent = `${t("ai.previous", { value: d.previous_readiness })} (${diff >= 0 ? "▲ +" : "▼ "}${diff})`;
        change.className = diff >= 0 ? "up" : "down";
    }

    const minutes = Math.floor(latest.time_spent / 60), seconds = latest.time_spent % 60;
    const hard = latest.difficulty_results.hard ? latest.difficulty_results.hard.percent + "%" : "—";
    document.getElementById("ai-latest").innerHTML = `
        <div class="ai-big">${latest.score}%</div>
        <div class="ai-muted">${t("ai.mode." + latest.mode)}</div>
        <div class="ai-stats">
            <div><b>${latest.correct} / ${latest.total}</b>${t("ai.correct")}</div>
            <div><b>${minutes}m ${seconds}s</b>${t("ai.time")}</div>
            <div><b>${d.tests_taken}</b>${t("ai.tests")}</div>
            <div><b>${hard}</b>${t("ai.hardQ")}</div>
        </div>`;

    document.getElementById("ai-parts").innerHTML = Object.entries(latest.readiness_parts).map(([key, p]) =>
        bar(`${t("ai.part." + key)} · ${Math.round(p.weight * 100)}%`, Math.round(p.value))
    ).join("");

    document.getElementById("ai-topics").innerHTML = Object.entries(d.topics).map(([topic, r]) =>
        bar(topicLabel(topic, labels), r.percent, ` <span class="ai-muted">(${r.correct}/${r.total})</span>`)
    ).join("");

    document.getElementById("ai-history").innerHTML = d.history.map(h =>
        `<div class="ai-col" title="${t("ai.mode." + h.mode)} · ${h.score}%"><b>${h.readiness}</b>
            <div style="height:${Math.max(h.readiness, 3)}%"></div>${esc(h.date)}</div>`
    ).join("");

    document.getElementById("ai-path-progress").textContent = t("ai.done", { p: d.path_progress });
    document.getElementById("ai-path").innerHTML = d.learning_path.map(step => `
        <div class="ai-step ${step.status}">
            <div class="ai-step-head">
                <b>${t("ai.week", { n: step.week })} — ${esc(step.topic_label)}</b>
                <span class="ai-pill ${step.status}">${t("ai.status." + step.status)} · ${step.percent}%</span>
            </div>
            <div class="ai-bar ai-bar-thin"><div style="width:${step.progress}%"></div></div>
            <ul class="ai-lessons">${step.lessons.map(l => `
                <li><label>
                    <input type="checkbox" data-topic="${esc(step.topic)}" data-lesson="${esc(l.name)}" data-label="${esc(l.label)}" ${l.done ? "checked" : ""}>
                    <span>${esc(l.label)}</span>
                </label></li>`).join("")}
            </ul>
        </div>`).join("");

    document.getElementById("ai-next-text").textContent = d.next_activity.text;
    const first = d.learning_path[0];
    AI.weakestTopic = first.status !== "strong" ? first.topic_label : null;
    document.getElementById("ai-tips").innerHTML = d.recommendations.map(x => `<li>${esc(x)}</li>`).join("");
}

async function toggleLesson(event) {
    const box = event.target;
    if (box.type !== "checkbox") return;
    box.disabled = true;
    try {
        const result = await api(`${AI_API}/progress`, "POST", {
            subject: AI.subject, topic: box.dataset.topic, lesson: box.dataset.lesson, done: box.checked,
        });
        if (box.checked) toast(t("ai.lessonDone", { lesson: box.dataset.label }));
        celebrate(result.new_badges);
        loadDashboard();
        loadAchievements();
    } catch (error) {
        box.checked = !box.checked;
        box.disabled = false;
        toast(error.message, "error");
    }
}


// ---------- Achievements + leaderboard ----------

function renderAchievementStrip(a) {
    if (!a) return;
    document.getElementById("ach-level").textContent = a.level;
    document.getElementById("ach-level-text").textContent = `${t("ach.level", { n: a.level })} · ${t("ach.xp", { xp: a.xp })}`;
    document.getElementById("ach-xp-bar").style.width = a.level_progress + "%";
    document.getElementById("ach-xp-text").textContent = t("ach.toNext", { left: 100 - a.level_progress, n: a.level + 1 });
    document.getElementById("ach-streak").textContent = a.streak;
    document.getElementById("ach-flame").classList.toggle("on", a.streak > 0);
    document.getElementById("ach-streak-sub").textContent =
        `${a.active_today ? t("ach.today") : t("ach.notToday")} · ${t("ach.best", { n: a.best_streak })}`;
    const unlocked = a.badges.filter(b => b.unlocked);
    document.getElementById("ach-badges-mini").innerHTML = unlocked.length
        ? unlocked.map(b => `<span title="${esc(t("badge." + b.code))}">${BADGE_ICONS[b.code]}</span>`).join("")
        : `<span class="ai-muted" style="width:auto;padding:0 12px">${t("ach.badges", { n: 0, total: a.badges.length })}</span>`;
    document.getElementById("ach-count").textContent = t("ach.badges", { n: a.unlocked, total: a.badges.length });
    document.getElementById("ach-badges").innerHTML = a.badges.map(b => `
        <div class="badge-card ${b.unlocked ? "unlocked" : "locked"}" title="${esc(t("badge." + b.code + ".d"))}">
            <div class="icon">${BADGE_ICONS[b.code]}</div>
            <b>${t("badge." + b.code)}</b>
            <small>${t("badge." + b.code + ".d")}</small>
            ${b.unlocked ? "" : `<div class="ai-bar"><div style="width:${Math.round(b.value * 100 / b.goal)}%"></div></div>
                                 <small>${b.value} / ${b.goal}</small>`}
        </div>`).join("");
}

async function loadAchievements() {
    if (!Auth.user) return;
    try {
        const [a, board] = await Promise.all([api(`${AI_API}/achievements`), api(`${AI_API}/leaderboard`)]);
        renderAchievementStrip(a);
        renderLeaderboard(board);
    } catch (error) {
        toast(error.message, "error");
    }
}

function renderLeaderboard(board) {
    const box = document.getElementById("ach-leaderboard");
    if (!board.top.length) {
        box.innerHTML = `<div class="ai-empty">${t("ach.empty")}</div>`;
        return;
    }
    const row = r => `<div class="lb-row ${r.is_me ? "me" : ""}">
        <span class="lb-place">${r.place}</span>
        <span><b>${esc(r.name)}${r.is_me ? ` · ${t("ach.you")}` : ""}</b>
              <small>${esc(r.school || "—")} · ${t("ach.level", { n: r.level })} · 🔥 ${r.streak} · 🏆 ${r.badges}</small></span>
        <span class="lb-xp">${r.xp}<small>XP</small></span></div>`;
    let html = board.top.map(row).join("");
    if (board.me && !board.top.some(r => r.is_me)) html += row(board.me);
    if (board.me) html += `<p class="ai-muted center">${t("ach.yourPlace", { place: board.me.place, total: board.total })}</p>`;
    box.innerHTML = html;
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
            `<label><input type="radio" name="${q.id}" value="${esc(o.value)}">${esc(o.label)}</label>`).join("")}</div>`
        : `<input type="text" name="${q.id}" placeholder="${t("test.number")}" inputmode="decimal" autocomplete="off">`;
    return `<div class="ai-q">
        <div class="ai-q-meta">${t("test.question", { n: number })} · ${esc(q.topic_label)} · ${t("level." + level[q.difficulty])}</div>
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
    celebrate(result.new_badges);
    loadDashboard();      // the new result updates readiness, learning path and recommendations
    loadAchievements();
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
            `<button type="submit" class="btn btn-accent btn-wide">${t("test.finish")}</button>`;
        openTestBox(t("test.fullTitle", { subject: test.subject_name, n: test.questions.length }));
    } catch (error) {
        toast(error.message, "error");
    }
}


// ---------- Adaptive test (one question at a time) ----------

async function startAdaptive() {
    AI.adaptive = { answers: [], question: null, lastLevel: 2 };
    openTestBox(t("test.adaptiveTitle", { subject: subjectTitle() }));
    await nextAdaptive();
}

async function nextAdaptive() {
    try {
        const step = await api(`${AI_API}/adaptive`, "POST", { subject: AI.subject, answers: AI.adaptive.answers });
        const levelChip = document.getElementById("ai-level");
        levelChip.hidden = false;
        levelChip.textContent = t("test.level", { level: t("level." + step.level_name) });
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
                ? `<p class="ai-feedback up">${t("test.right")}${step.level > AI.adaptive.lastLevel ? t("test.harder") : ""}</p>`
                : `<p class="ai-feedback down">${t("test.wrong")}${step.level < AI.adaptive.lastLevel ? t("test.easier") : ""}</p>`;
        }
        AI.adaptive.lastLevel = step.level;
        document.getElementById("ai-test-form").innerHTML = feedback +
            questionHtml(step.question, step.asked + 1) +
            `<div class="ai-actions"><button type="submit" class="btn btn-accent">${t("test.next")}</button>
             <span class="ai-muted">${t("test.of", { n: step.asked + 1, total: step.total })}</span></div>`;
        const input = document.querySelector("#ai-test-form input[type=text]");
        if (input) input.focus();
    } catch (error) {
        toast(error.message, "error");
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
        toast(error.message, "error");
        if (button) button.disabled = false;
    }
}

function showReport(r) {
    const report = document.getElementById("ai-report");
    const labels = r.topic_labels;
    const weak = r.weak_topics.length
        ? t("report.weak", { topics: r.weak_topics.map(x => esc(topicLabel(x, labels))).join(", ") })
        : `<span class="up">${t("report.noWeak")}</span>`;
    const was = r.previous_readiness == null ? "" : t("report.was", { value: r.previous_readiness });
    report.innerHTML = `
        <div class="ai-test-head">
            <h3>${t("report.title", { subject: esc(r.subject_name), mode: t("ai.mode." + r.mode) })}</h3>
            <span class="chip">${t("report.now", { value: r.readiness })}${was}</span>
        </div>
        <div class="ai-stats ai-stats-3">
            <div><b>${r.score}%</b>${t("report.score")}</div>
            <div><b>${r.correct} ✓ / ${r.incorrect} ✗</b>${t("report.ci")}</div>
            <div><b>${Math.floor(r.time_spent / 60)}m ${r.time_spent % 60}s</b>${t("ai.time")}</div>
        </div>
        <p>${weak}</p>
        <div class="ai-two">
            <div><h3>${t("report.byTopic")}</h3>${Object.entries(r.topic_results).map(([x, d]) => bar(topicLabel(x, labels), d.percent)).join("")}</div>
            <div><h3>${t("report.byLevel")}</h3>${Object.entries(r.difficulty_results).map(([l, d]) => bar(t("level." + l), d.percent)).join("")}</div>
        </div>
        <h3>${t("report.steps")}</h3>
        <ul class="ai-tips">${r.next_steps.map(s => `<li>${esc(s)}</li>`).join("")}</ul>
        <h3>${t("report.answers")}</h3>
        ${r.review.map(q => `
            <div class="ai-q ${q.is_correct ? "right" : "wrong"}">
                <div class="ai-q-meta">${esc(q.topic_label)} · ${t("level." + q.difficulty)} · ${q.is_correct ? t("report.isRight") : t("report.isWrong")}</div>
                <p>${esc(q.text)}</p>
                <p class="ai-muted">${t("report.your")}: ${esc(q.your_answer || "—")} · ${t("report.correct")}: <b>${esc(q.correct_answer)}</b></p>
                ${q.explanation ? `<p class="ai-explain">💡 ${esc(q.explanation)}</p>` : ""}
            </div>`).join("")}
        <button class="btn btn-ghost" id="ai-report-close">${t("report.close")}</button>`;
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
    addMessage("ai", t("tutor.hello"));
}

function newConversation() {
    AI.conversationId = null;
    greeting();
    renderConversationList();
    document.getElementById("ai-message").focus({ preventScroll: true });
}

let conversations = [];

async function loadConversations() {
    try {
        conversations = await api(`${AI_API}/conversations`);
        renderConversationList();
    } catch (error) {
        toast(error.message, "error");
    }
}

function renderConversationList() {
    const list = document.getElementById("ai-conv-list");
    if (!conversations.length) {
        list.innerHTML = `<div class="ai-empty ai-empty-small">${t("tutor.none")}</div>`;
        return;
    }
    list.innerHTML = conversations.map(c => `
        <div class="ai-conv ${c.id === AI.conversationId ? "active" : ""}" data-id="${c.id}">
            <span>${esc(c.title)}<small>${esc(subjectLabel(c.subject))}</small></span>
            <button class="ai-conv-del" data-delete="${c.id}" aria-label="Delete">×</button>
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
        toast(error.message, "error");
    }
}

async function deleteConversation(id) {
    try {
        await api(`${AI_API}/conversations/${id}`, "DELETE");
        if (AI.conversationId === id) newConversation();
        conversations = conversations.filter(c => c.id !== id);
        renderConversationList();
        toast(t("tutor.deleted"));
    } catch (error) {
        toast(error.message, "error");
    }
}

async function sendMessage(event) {
    if (event) event.preventDefault();
    const input = document.getElementById("ai-message");
    const message = input.value.trim();
    if (!message) return;
    input.value = "";

    addMessage("student", message);
    const loading = addMessage("ai", t("tutor.thinking"));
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
        celebrate(data.new_badges);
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
        input.focus({ preventScroll: true });
    }
}

function askAboutWeakTopic() {
    newConversation();
    document.getElementById("ai-tutor").scrollIntoView({ behavior: "smooth" });
    if (AI.weakestTopic) {
        document.getElementById("ai-message").value = t("tutor.askWeak", { topic: AI.weakestTopic });
        document.getElementById("ai-mode").value = "explain";
    } else {
        document.getElementById("ai-message").value = t("tutor.askHard", { subject: subjectTitle() });
        document.getElementById("ai-mode").value = "practice";
    }
    sendMessage();
}


// ---------- Start ----------

function fillGradeSelect() {
    const grade = document.getElementById("ai-grade");
    const chosen = grade.value;
    grade.innerHTML = `<option value="">${t("tutor.gradeAuto")}</option>` +
        [5, 6, 7, 8, 9, 10, 11].map(g => `<option value="${g}">${t("tutor.grade", { n: g })}</option>`).join("");
    grade.value = chosen;
}

function chooseSubject(subject) {
    AI.subject = subject;
    AI.adaptive = null;
    clearInterval(AI.timerId);
    document.getElementById("ai-test-box").hidden = true;
    document.getElementById("ai-report").hidden = true;
    loadDashboard();
}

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
        loadAchievements();
    } else {
        conversations = [];
    }
}

function initIntelligence() {
    fillGradeSelect();
    document.getElementById("ai-lang").value = LANG;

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
        if (subject) chooseSubject(subject);
    });

    document.addEventListener("apex:user", event => showIntelligence(event.detail));
    document.addEventListener("apex:subject", event => { if (Auth.user) chooseSubject(event.detail); });
    document.addEventListener("apex:lang", () => {
        fillGradeSelect();
        document.getElementById("ai-lang").value = LANG;   // the tutor answers in the site language
        if (!Auth.user) return;
        if (AI.conversationId === null) greeting();
        renderConversationList();
        loadDashboard();
        loadAchievements();
    });
}

initIntelligence();
