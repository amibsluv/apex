// ===================== Dashboard: one panel per role =====================
// Every button calls the real FastAPI endpoints. The backend checks the role again
// (401/403), so hiding a tab is only for convenience, not for security.

const Panel = {
    tab: null,
    olympiadId: null,   // remembered between tabs
    olympiads: [],
};

const TABS = [
    { id: "my-appeals", roles: ["user"], render: renderMyAppeals },
    { id: "class", roles: ["teacher", "admin"], render: renderClass },
    { id: "control", roles: ["admin"], render: renderControl },
    { id: "participants", roles: ["admin"], render: renderParticipants },
    { id: "scoring", roles: ["jury", "admin"], render: renderScoring },
    { id: "appeals", roles: ["admin"], render: renderAppealsReview },
    { id: "data", roles: ["admin"], render: renderData },
    { id: "users", roles: ["admin"], render: renderUsers },
];


// ---------- Helpers ----------

function body() {
    return document.getElementById("panel-body");
}

function card(title, html, extra = "") {
    return `<div class="ai-card"><div class="ai-test-head"><h3>${title}</h3>${extra}</div>${html}</div>`;
}

function badge(status) {
    return `<span class="status-badge s-${esc(status)}">${esc(tStatus(status))}</span>`;
}

// Runs an action, shows a green or red message, and returns true if it worked
async function act(promise, successText) {
    try {
        const result = await promise;
        toast(successText || (result && result.message) || t("p.done"));
        return result || true;
    } catch (error) {
        toast(error.message, "error");
        return null;
    }
}

async function olympiadSelect(filter = null) {
    Panel.olympiads = await api("/api/olympiads");
    const list = filter ? Panel.olympiads.filter(filter) : Panel.olympiads;
    if (!list.some(o => o.id === Panel.olympiadId) && list.length) Panel.olympiadId = list[list.length - 1].id;
    return `<select id="panel-olympiad">${list.map(o =>
        `<option value="${o.id}" ${o.id === Panel.olympiadId ? "selected" : ""}>${esc(o.title)} — ${esc(tStatus(o.status))}</option>`
    ).join("")}</select>`;
}

function onOlympiadChange(rerender) {
    const select = document.getElementById("panel-olympiad");
    if (select) select.addEventListener("change", () => { Panel.olympiadId = Number(select.value); rerender(); });
}

function emptyRow(columns, text) {
    return `<tr><td colspan="${columns}" class="ai-muted center">${text}</td></tr>`;
}


// ---------- Tabs ----------

function renderPanel(user) {
    if (!user) return;
    const tabs = TABS.filter(t => t.roles.includes(user.role));
    if (!tabs.some(t => t.id === Panel.tab)) Panel.tab = tabs[0].id;
    document.getElementById("panel-subtitle").textContent =
        `${user.full_name} · ${roleName(user.role)} — ${t("panel.sub." + user.role)}`;
    document.getElementById("panel-tabs").innerHTML = tabs.map(tab =>
        `<button class="ai-tab ${tab.id === Panel.tab ? "active" : ""}" data-tab="${tab.id}">${t("tab." + tab.id)}</button>`
    ).join("");
    openTab(Panel.tab);
}

async function openTab(id) {
    Panel.tab = id;
    document.querySelectorAll("#panel-tabs .ai-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === id));
    body().innerHTML = `<div class="ai-empty">${t("p.loading")}</div>`;
    try {
        await TABS.find(tab => tab.id === id).render();
    } catch (error) {
        body().innerHTML = `<div class="ai-empty down">${esc(error.message)}</div>`;
    }
}


// ---------- Student: my appeals ----------

async function renderMyAppeals() {
    const select = await olympiadSelect(o => o.status !== "registration");
    const appeals = await api("/api/appeals/my");
    body().innerHTML = card(t("p.submitAppeal"), `
        <p class="ai-muted">${t("p.appealInfo")}</p>
        <form id="appeal-form" class="form">
            <label>${t("p.olympiad")} ${select}</label>
            <label>${t("p.code")} <input id="appeal-code" placeholder="MATH-2026-0013" required minlength="5"></label>
            <label class="full">${t("p.reason")} <input id="appeal-reason" placeholder="${t("p.reasonPh")}"
                   required minlength="10" maxlength="500"></label>
            <button class="btn btn-accent btn-wide">${t("p.submit")}</button>
        </form>`) +
    card(t("p.myAppeals"), `<div class="table-wrap"><table class="table"><thead><tr><th>${t("p.code")}</th><th>${t("p.round")}</th>
        <th>${t("p.reason")}</th><th>${t("p.score")}</th><th>${t("p.status")}</th><th>${t("p.comment")}</th></tr></thead><tbody>
        ${appeals.length ? appeals.map(a => `<tr><td>${esc(a.code)}</td><td>${a.round}</td><td>${esc(a.reason)}</td>
            <td>${a.old_score}${a.new_score != null ? " → " + a.new_score : ""}</td><td>${badge(a.status)}</td>
            <td>${esc(a.comment || "—")}</td></tr>`).join("") : emptyRow(6, t("p.noAppeals"))}
        </tbody></table></div>`);

    document.getElementById("appeal-form").addEventListener("submit", async event => {
        event.preventDefault();
        const id = document.getElementById("panel-olympiad").value;
        const ok = await act(api(`/api/olympiads/${id}/appeals`, "POST", {
            code: document.getElementById("appeal-code").value.trim(),
            reason: document.getElementById("appeal-reason").value.trim(),
        }), t("p.appealSent"));
        if (ok) renderMyAppeals();
    });
}


// ---------- Teacher: class analytics ----------

async function renderClass() {
    let schoolPart = "";
    let query = `subject=${encodeURIComponent(Panel.subject || "Mathematics")}`;
    if (hasRole("admin")) {
        const schools = await api("/api/schools");
        Panel.schoolId = Panel.schoolId || (schools[0] && schools[0].id);
        schoolPart = `<select id="class-school">${schools.map(s =>
            `<option value="${s.id}" ${s.id === Panel.schoolId ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>`;
        query += `&school_id=${Panel.schoolId}`;
    }
    const r = await api(`/api/intelligence/teacher?${query}`);
    const subjects = r.subjects.map(s => `<option value="${esc(s.key)}" ${s.key === r.subject ? "selected" : ""}>${esc(s.name)}</option>`).join("");
    const s = r.summary;

    body().innerHTML = `
        <div class="ai-controls">${schoolPart}<select id="class-subject">${subjects}</select></div>
        <div class="kpis">
            <div class="ai-card"><span class="ai-muted">${t("p.withAccounts")}</span><b>${s.accounts} / ${s.school_students}</b></div>
            <div class="ai-card"><span class="ai-muted">${t("p.took", { subject: esc(r.subject_name) })}</span><b>${s.tested}</b></div>
            <div class="ai-card"><span class="ai-muted">${t("p.avgReady")}</span><b>${s.average_readiness ?? "—"}</b></div>
            <div class="ai-card"><span class="ai-muted">${t("p.needSupport")}</span><b class="${s.need_support ? "down" : ""}">${s.need_support}</b></div>
        </div>
        <div class="ai-two">
            ${card(t("p.classTopics"), r.topics.length ? r.topics.map(x => bar(x.label, x.average,
                ` <span class="ai-muted">(${x.students} ${t("p.st")})</span>`)).join("") +
                (r.difficult_topics.length ? `<p class="ai-note">⚠ ${t("p.attention")} <b>${r.difficult_topics.map(esc).join(", ")}</b></p>` : "")
                : `<div class="ai-empty">${t("p.noResults")}</div>`)}
            ${card(t("p.whoSupport"), r.students.filter(x => x.needs_support).map(x =>
                `<p>⚠ <b>${esc(x.name)}</b> — ${t("p.readinessCol").toLowerCase()} ${x.readiness}${x.change != null ? ` (${x.change >= 0 ? "+" : ""}${x.change})` : ""}${x.weak_topics.length ? `, ${t("p.weak")}: ` + x.weak_topics.map(esc).join(", ") : ""}</p>`
            ).join("") || `<div class="ai-empty">${t("p.nobody")}</div>`)}
        </div>
        ${card(t("p.students", { school: esc(r.school.name) }), `<div class="table-wrap"><table class="table"><thead><tr>
            <th>${t("p.studentCol")}</th><th>${t("p.grade")}</th><th>${t("p.testsCol")}</th><th>${t("p.lastScore")}</th>
            <th>${t("p.readinessCol")}</th><th>${t("p.change")}</th><th>${t("p.weakCol")}</th><th>${t("p.pathDone")}</th></tr></thead><tbody>
            ${r.students.length ? r.students.map(x => `<tr class="${x.needs_support ? "row-warn" : ""}">
                <td>${esc(x.name)}</td><td>${x.grade}</td><td>${x.tests}</td>
                <td>${x.score != null ? x.score + "%" : "—"}</td><td><b>${x.readiness ?? "—"}</b></td>
                <td class="${(x.change || 0) < 0 ? "down" : "up"}">${x.change != null ? (x.change >= 0 ? "▲ +" : "▼ ") + x.change : "—"}</td>
                <td>${x.weak_topics.map(esc).join(", ") || "—"}</td><td>${x.readiness != null ? x.path_progress + "%" : "—"}</td></tr>`
            ).join("") : emptyRow(8, t("p.noLinked"))}
            </tbody></table></div>`)}`;

    document.getElementById("class-subject").addEventListener("change", e => { Panel.subject = e.target.value; renderClass(); });
    const school = document.getElementById("class-school");
    if (school) school.addEventListener("change", e => { Panel.schoolId = Number(e.target.value); renderClass(); });
}


// ---------- Admin: olympiad control ----------

async function renderControl() {
    const select = await olympiadSelect();
    const o = Panel.olympiads.find(x => x.id === Panel.olympiadId);
    const round = o ? tRound(o.current_round_name || "Not started") : "—";

    body().innerHTML = `<div class="ai-two">
        ${card(t("p.current"), o ? `
            <div class="ai-controls">${select}</div>
            <div class="ai-stats">
                <div><b>${badge(o.status)}</b>${t("p.status").toLowerCase()}</div>
                <div><b>${o.current_round} · ${esc(round)}</b>${t("p.roundCol")}</div>
                <div><b>${o.results_published_at ? t("p.yes") : t("p.no")}</b>${t("p.published")}</div>
                <div><b>${o.year}</b>${t("p.year")}</div>
            </div>
            <div class="ai-actions ai-mt">
                <button class="btn btn-accent" data-action="start" ${o.status !== "registration" ? "disabled" : ""}>${t("p.start")}</button>
                <button class="btn btn-ghost" data-action="publish-results" ${o.status !== "ongoing" ? "disabled" : ""}>${t("p.publish")}</button>
                <button class="btn btn-ghost" data-action="close-round" ${o.status !== "ongoing" ? "disabled" : ""}>${t("p.close")}</button>
            </div>
            <p class="ai-muted ai-mt">${t("p.order")}</p>` : `<div class="ai-empty">${t("p.noOlympiads")}</div>`)}
        ${card(t("p.create"), `
            <form id="olympiad-form" class="form">
                <label>${t("p.year")} <input id="new-year" type="number" min="2000" max="2100" value="${new Date().getFullYear() + 1}" required></label>
                <label>${t("p.title")} <input id="new-title" minlength="3" maxlength="100" required placeholder="National School Olympiad 2027"></label>
                <button class="btn btn-accent btn-wide">${t("p.createBtn")}</button>
            </form>
            <p class="ai-muted"><button class="link-btn" id="demo-reset">${t("p.reload")}</button> ${t("p.keeps")}</p>`)}
    </div>`;

    onOlympiadChange(renderControl);
    body().querySelectorAll("[data-action]").forEach(b => b.addEventListener("click", async () => {
        b.disabled = true;
        await act(api(`/api/olympiads/${o.id}/${b.dataset.action}`, "POST"),
                  b.dataset.action === "start" ? t("p.started") : null);
        renderControl();
        loadStats();
    }));
    document.getElementById("olympiad-form").addEventListener("submit", async event => {
        event.preventDefault();
        const created = await act(api("/api/olympiads", "POST", {
            year: Number(document.getElementById("new-year").value),
            title: document.getElementById("new-title").value.trim(),
        }), t("p.created"));
        if (created) { Panel.olympiadId = created.id; renderControl(); loadStats(); loadDropdowns(); }
    });
    document.getElementById("demo-reset").addEventListener("click", async () => {
        if (await act(api("/api/demo/reset", "POST"))) {
            Panel.olympiadId = null;
            renderControl();
            loadStats();
            loadDropdowns();
        }
    });
}


// ---------- Admin: participants (names ↔ codes, only admin) ----------

async function renderParticipants() {
    const select = await olympiadSelect();
    const o = Panel.olympiads.find(x => x.id === Panel.olympiadId);
    if (!o) { body().innerHTML = `<div class="ai-empty">${t("p.noOlympiads")}</div>`; return; }
    const [participants, students, subjects] = await Promise.all([
        api(`/api/olympiads/${o.id}/participants`), api("/api/students"), api("/api/subjects")]);

    body().innerHTML = `<div class="ai-controls">${select}</div>` +
        (o.status === "registration" ? card(t("p.register"), `
            <form id="participant-form" class="form">
                <label>${t("p.studentCol")} <select id="p-student">${students.map(s =>
                    `<option value="${s.id}">${esc(s.first_name)} ${esc(s.last_name)} (${t("p.grade").toLowerCase()} ${s.grade})</option>`).join("")}</select></label>
                <label>${t("p.subject")} <select id="p-subject">${subjects.map(s =>
                    `<option value="${s.id}">${esc(subjectLabel(s.name))}</option>`).join("")}</select></label>
                <button class="btn btn-accent btn-wide">${t("p.registerBtn")}</button>
            </form>`) : "") +
        card(t("p.participants", { n: participants.length }), `<div class="table-wrap"><table class="table"><thead><tr>
            <th>${t("p.code")}</th><th>${t("p.studentCol")}</th><th>${t("p.school")}</th><th>${t("p.subject")}</th>
            <th>${t("p.round")}</th><th>${t("p.status")}</th><th></th></tr></thead><tbody>
            ${participants.length ? participants.map(p => `<tr>
                <td><b>${esc(p.code)}</b></td><td>${esc(p.student_name)}</td><td>${esc(p.school)}</td>
                <td>${esc(subjectLabel(p.subject))}</td><td>${esc(tRound(p.round_name))}</td><td>${badge(p.status)}</td>
                <td class="nowrap">${o.status === "registration"
                    ? `<button class="link-btn down" data-withdraw="${p.id}">${t("p.withdraw")}</button>`
                    : (p.status === "active" ? `<button class="link-btn down" data-disqualify="${p.id}">${t("p.disqualify")}</button>` : "")}</td>
            </tr>`).join("") : emptyRow(7, t("p.noParticipants"))}
            </tbody></table></div>
            <div id="disqualify-box" class="form ai-mt" hidden>
                <label class="full">${t("p.dqReason")} <input id="dq-reason" minlength="5" placeholder="${t("p.dqPh")}"></label>
                <button class="btn btn-accent" id="dq-confirm">${t("p.dqConfirm")}</button>
            </div>`);

    onOlympiadChange(renderParticipants);
    const form = document.getElementById("participant-form");
    if (form) form.addEventListener("submit", async event => {
        event.preventDefault();
        const p = await act(api(`/api/olympiads/${o.id}/participants`, "POST", {
            student_id: Number(document.getElementById("p-student").value),
            subject_id: Number(document.getElementById("p-subject").value),
        }));
        if (p) { toast(t("p.registered", { code: p.code })); renderParticipants(); }
    });
    body().querySelectorAll("[data-withdraw]").forEach(b => b.addEventListener("click", async () => {
        if (await act(api(`/api/participants/${b.dataset.withdraw}`, "DELETE"), t("p.withdrawn"))) renderParticipants();
    }));
    let disqualifyId = null;
    body().querySelectorAll("[data-disqualify]").forEach(b => b.addEventListener("click", () => {
        disqualifyId = b.dataset.disqualify;
        document.getElementById("disqualify-box").hidden = false;
        document.getElementById("dq-reason").focus();
    }));
    const confirm = document.getElementById("dq-confirm");
    if (confirm) confirm.addEventListener("click", async event => {
        event.preventDefault();
        const ok = await act(api(`/api/participants/${disqualifyId}/disqualify`, "POST",
            { reason: document.getElementById("dq-reason").value.trim() }), t("p.dqDone"));
        if (ok) renderParticipants();
    });
}


// ---------- Jury + admin: scoring by anonymous code ----------

async function renderScoring() {
    const select = await olympiadSelect(o => o.status === "ongoing");
    const o = Panel.olympiads.find(x => x.id === Panel.olympiadId && x.status === "ongoing");
    if (!o) {
        body().innerHTML = card(t("tab.scoring"), `<div class="ai-empty">${t("p.noRunning")}
            ${hasRole("admin") ? t("p.startHint") : t("p.waitAdmin")}</div>`);
        return;
    }
    const rows = await api(`/api/olympiads/${o.id}/scores`);
    const done = rows.filter(r => r.scores[String(r.round)]).length;

    body().innerHTML = card(t("p.scoredTitle", { n: o.current_round, name: esc(tRound(o.current_round_name)), done, total: rows.length }), `
        <div class="ai-controls">${select}</div>
        <p class="ai-muted">${t("p.scoreInfo")}
        ${o.results_published_at ? `<b>${t("p.alreadyPublished")}</b>` : ""}</p>
        <div class="table-wrap"><table class="table"><thead><tr><th>${t("p.code")}</th><th>${t("p.written")}</th><th>${t("p.test")}</th>
            <th>${t("p.total")}</th><th></th></tr></thead><tbody>
            ${rows.length ? rows.map(r => {
                const s = r.scores[String(r.round)];
                return `<tr data-code="${esc(r.code)}" data-has="${s ? 1 : 0}">
                    <td><b>${esc(r.code)}</b></td>
                    <td><input class="score-in" type="number" min="0" max="60" step="0.5" value="${s ? s.written : ""}"></td>
                    <td><input class="score-in" type="number" min="0" max="40" step="0.5" value="${s ? s.test : ""}"></td>
                    <td>${s ? `<b>${s.total}</b>` : "—"}</td>
                    <td><button class="btn btn-accent btn-small" data-save>${s ? t("p.update") : t("p.save")}</button></td></tr>`;
            }).join("") : emptyRow(5, t("p.noActive"))}
            </tbody></table></div>`);

    onOlympiadChange(renderScoring);
    body().querySelectorAll("[data-save]").forEach(b => b.addEventListener("click", async () => {
        const row = b.closest("tr");
        const [written, test] = [...row.querySelectorAll("input")].map(i => i.value);
        if (written === "" || test === "") { toast(t("p.bothScores"), "error"); return; }
        const payload = { written: Number(written), test: Number(test) };
        const code = row.dataset.code;
        b.disabled = true;
        const ok = row.dataset.has === "1"
            ? await act(api(`/api/olympiads/${o.id}/scores/${encodeURIComponent(code)}`, "PATCH", payload), t("p.codeSaved", { code }))
            : await act(api(`/api/olympiads/${o.id}/scores`, "POST", { code, ...payload }), t("p.codeSaved", { code }));
        if (ok) renderScoring(); else b.disabled = false;
    }));
}


// ---------- Admin: appeals review ----------

async function renderAppealsReview() {
    const select = await olympiadSelect(o => o.status !== "registration");
    const o = Panel.olympiads.find(x => x.id === Panel.olympiadId);
    if (!o || o.status === "registration") { body().innerHTML = `<div class="ai-empty">${t("p.noFinished")}</div>`; return; }
    const appeals = await api(`/api/olympiads/${o.id}/appeals`);

    body().innerHTML = card(t("p.appealsTitle", { n: appeals.filter(a => a.status === "pending").length }), `
        <div class="ai-controls">${select}</div>
        ${appeals.length ? appeals.map(a => `
            <div class="appeal ${a.status}">
                <div class="ai-step-head"><b>${esc(a.code)} · ${t("p.round").toLowerCase()} ${a.round}</b>${badge(a.status)}</div>
                <p>${esc(a.reason)}</p>
                <p class="ai-muted">${t("p.score")}: ${a.old_score}${a.new_score != null ? " → " + a.new_score : ""}
                   ${a.comment ? " · " + esc(a.comment) : ""}</p>
                ${a.status === "pending" ? `
                <form class="appeal-form form" data-id="${a.id}">
                    <label class="full">${t("p.comment")} <input name="comment" minlength="3" required placeholder="${t("p.checkedPh")}"></label>
                    <label>${t("p.newWritten")} <input name="new_written" type="number" min="0" max="60" step="0.5"></label>
                    <label>${t("p.newTest")} <input name="new_test" type="number" min="0" max="40" step="0.5"></label>
                    <div class="ai-actions full">
                        <button class="btn btn-accent" value="accepted">${t("p.accept")}</button>
                        <button class="btn btn-ghost" value="rejected">${t("p.reject")}</button>
                    </div>
                </form>` : ""}
            </div>`).join("") : `<div class="ai-empty">${t("p.noAppealsOl")}</div>`}`);

    onOlympiadChange(renderAppealsReview);
    body().querySelectorAll(".appeal-form").forEach(form => form.addEventListener("submit", async event => {
        event.preventDefault();
        const data = new FormData(form);
        const decision = event.submitter.value;
        const review = { decision, comment: data.get("comment") };
        if (decision === "accepted") {
            review.new_written = data.get("new_written") === "" ? null : Number(data.get("new_written"));
            review.new_test = data.get("new_test") === "" ? null : Number(data.get("new_test"));
        }
        if (await act(api(`/api/appeals/${form.dataset.id}`, "PATCH", review),
                      t("p.appealDone", { decision: tStatus(decision) }))) renderAppealsReview();
    }));
}


// ---------- Admin: schools and subjects ----------

async function renderData() {
    const [schools, subjects] = await Promise.all([api("/api/schools"), api("/api/subjects")]);
    const regions = ["Dushanbe", "Sughd", "Khatlon", "GBAO", "DRS"];

    body().innerHTML = `<div class="ai-two">
        ${card(t("p.addSchool"), `<form id="school-form" class="form">
            <label class="full">${t("p.name")} <input id="s-name" minlength="2" maxlength="100" required placeholder="School No. 7"></label>
            <label>${t("p.region")} <select id="s-region">${regions.map(r => `<option>${r}</option>`).join("")}</select></label>
            <label>${t("p.type")} <select id="s-type"><option value="general">${t("p.general")}</option><option value="new_type">${t("p.newType")}</option></select></label>
            <button class="btn btn-accent btn-wide">${t("p.addSchoolBtn")}</button></form>`)}
        ${card(t("p.addSubject"), `<form id="subject-form" class="form">
            <label class="full">${t("p.name")} <input id="sub-name" minlength="2" maxlength="50" required placeholder="Literature"></label>
            <button class="btn btn-accent btn-wide">${t("p.addSubjectBtn")}</button></form>
            <p class="ai-muted">${t("p.subjectsList")} ${subjects.map(s => esc(subjectLabel(s.name))).join(", ")}</p>`)}
    </div>` + card(t("p.schools", { n: schools.length }), `<div class="table-wrap"><table class="table"><thead><tr>
        <th>ID</th><th>${t("p.name")}</th><th>${t("p.region")}</th><th>${t("p.type")}</th><th></th></tr></thead><tbody>
        ${schools.map(s => `<tr><td>${s.id}</td><td>${esc(s.name)}</td><td>${esc(s.region)}</td>
            <td>${s.school_type === "general" ? t("p.general") : t("p.newType")}</td>
            <td><button class="link-btn down" data-del-school="${s.id}">${t("p.delete")}</button></td></tr>`).join("")}
        </tbody></table></div>`);

    document.getElementById("school-form").addEventListener("submit", async event => {
        event.preventDefault();
        const ok = await act(api("/api/schools", "POST", {
            name: document.getElementById("s-name").value.trim(),
            region: document.getElementById("s-region").value,
            school_type: document.getElementById("s-type").value,
        }), t("p.schoolAdded"));
        if (ok) { renderData(); loadStats(); loadDropdowns(); }
    });
    document.getElementById("subject-form").addEventListener("submit", async event => {
        event.preventDefault();
        if (await act(api("/api/subjects", "POST", { name: document.getElementById("sub-name").value.trim() }), t("p.subjectAdded"))) {
            renderData(); loadStats(); loadSubjects();
        }
    });
    body().querySelectorAll("[data-del-school]").forEach(b => b.addEventListener("click", async () => {
        if (await act(api(`/api/schools/${b.dataset.delSchool}`, "DELETE"), t("p.schoolDeleted"))) { renderData(); loadStats(); }
    }));
}


// ---------- Admin: users, roles and links ----------

async function renderUsers() {
    const [users, students, schools] = await Promise.all([api("/auth/users"), api("/api/students"), api("/api/schools")]);
    const roles = ["user", "jury", "teacher", "admin"];

    body().innerHTML = card(t("p.users", { n: users.length }), `<p class="ai-muted">${t("p.usersInfo")}</p>
        <div class="table-wrap"><table class="table"><thead><tr><th>${t("p.name")}</th><th>${t("p.email")}</th><th>${t("p.role")}</th>
        <th>${t("p.linked")}</th><th>${t("p.teacherSchool")}</th></tr></thead><tbody>
        ${users.map(u => `<tr data-user="${u.id}">
            <td>${esc(u.full_name)}</td><td>${esc(u.email)}</td>
            <td><select data-field="role" ${u.id === Auth.user.id ? "disabled" : ""}>${roles.map(r =>
                `<option value="${r}" ${r === u.role ? "selected" : ""}>${roleName(r)}</option>`).join("")}</select></td>
            <td><select data-field="student_id"><option value="0">—</option>${students.map(s =>
                `<option value="${s.id}" ${s.id === u.student_id ? "selected" : ""}>${esc(s.first_name)} ${esc(s.last_name)}</option>`).join("")}</select></td>
            <td><select data-field="school_id"><option value="0">—</option>${schools.map(s =>
                `<option value="${s.id}" ${s.id === u.school_id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></td>
        </tr>`).join("")}
        </tbody></table></div>`);

    body().querySelectorAll("select[data-field]").forEach(select => select.addEventListener("change", async () => {
        const id = select.closest("tr").dataset.user;
        const field = select.dataset.field;
        const request = field === "role"
            ? api(`/auth/users/${id}/role`, "PATCH", { role: select.value })
            : api(`/auth/users/${id}/links`, "PATCH", { [field]: Number(select.value) });
        await act(request, t("p.saved"));
        renderUsers();
    }));
}


// ---------- Start ----------

document.getElementById("panel-tabs").addEventListener("click", event => {
    const tab = event.target.dataset.tab;
    if (tab) openTab(tab);
});
document.addEventListener("apex:user", event => {
    Panel.tab = null;
    renderPanel(event.detail);
});
document.addEventListener("apex:lang", () => { if (Auth.user) renderPanel(Auth.user); });

initAuth();   // from api.js: restores the saved login and tells all parts of the page
