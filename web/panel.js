// ===================== Dashboard: one panel per role =====================
// Every button calls the real FastAPI endpoints. The backend checks the role again
// (401/403), so hiding a tab is only for convenience, not for security.

const Panel = {
    tab: null,
    olympiadId: null,   // remembered between tabs
    olympiads: [],
};

const TABS = [
    { id: "my-appeals", label: "My appeals", roles: ["user"], render: renderMyAppeals },
    { id: "class", label: "Class analytics", roles: ["teacher", "admin"], render: renderClass },
    { id: "control", label: "Olympiad control", roles: ["admin"], render: renderControl },
    { id: "participants", label: "Participants", roles: ["admin"], render: renderParticipants },
    { id: "scoring", label: "Scoring", roles: ["jury", "admin"], render: renderScoring },
    { id: "appeals", label: "Appeals review", roles: ["admin"], render: renderAppealsReview },
    { id: "data", label: "Schools & subjects", roles: ["admin"], render: renderData },
    { id: "users", label: "Users", roles: ["admin"], render: renderUsers },
];

const SUBTITLES = {
    user: "Submit appeals and follow their status.",
    jury: "Enter scores by anonymous code — the jury never sees names.",
    teacher: "APEX Intelligence analytics for the students of your school.",
    admin: "Run the olympiad: rounds, participants, scores, appeals and users.",
};


// ---------- Helpers ----------

function body() {
    return document.getElementById("panel-body");
}

function card(title, html, extra = "") {
    return `<div class="ai-card"><div class="ai-test-head"><h3>${title}</h3>${extra}</div>${html}</div>`;
}

function badge(status) {
    return `<span class="status-badge s-${esc(status)}">${esc(status)}</span>`;
}

// Runs an action, shows a green or red message, and returns true if it worked
async function act(promise, successText) {
    try {
        const result = await promise;
        toast(successText || (result && result.message) || "Done.");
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
        `<option value="${o.id}" ${o.id === Panel.olympiadId ? "selected" : ""}>${esc(o.title)} — ${esc(o.status)}</option>`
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
        `${user.full_name} · ${ROLE_NAMES[user.role]} — ${SUBTITLES[user.role]}`;
    document.getElementById("panel-tabs").innerHTML = tabs.map(t =>
        `<button class="ai-tab ${t.id === Panel.tab ? "active" : ""}" data-tab="${t.id}">${t.label}</button>`
    ).join("");
    openTab(Panel.tab);
}

async function openTab(id) {
    Panel.tab = id;
    document.querySelectorAll("#panel-tabs .ai-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === id));
    body().innerHTML = `<div class="ai-empty">Loading...</div>`;
    try {
        await TABS.find(t => t.id === id).render();
    } catch (error) {
        body().innerHTML = `<div class="ai-empty down">${esc(error.message)}</div>`;
    }
}


// ---------- Student: my appeals ----------

async function renderMyAppeals() {
    const select = await olympiadSelect(o => o.status !== "registration");
    const appeals = await api("/api/appeals/my");
    body().innerHTML = card("Submit an appeal", `
        <p class="ai-muted">Use the anonymous code of your work. Appeals are accepted within 24 hours
        after the results of a round are published.</p>
        <form id="appeal-form" class="form">
            <label>Olympiad ${select}</label>
            <label>Anonymous code <input id="appeal-code" placeholder="MATH-2026-0013" required minlength="5"></label>
            <label class="full">Reason <input id="appeal-reason" placeholder="My correct test answers were not counted"
                   required minlength="10" maxlength="500"></label>
            <button class="btn btn-accent btn-wide">Submit appeal</button>
        </form>`) +
    card("My appeals", `<table class="table"><thead><tr><th>Code</th><th>Round</th><th>Reason</th>
        <th>Score</th><th>Status</th><th>Comment</th></tr></thead><tbody>
        ${appeals.length ? appeals.map(a => `<tr><td>${esc(a.code)}</td><td>${a.round}</td><td>${esc(a.reason)}</td>
            <td>${a.old_score}${a.new_score != null ? " → " + a.new_score : ""}</td><td>${badge(a.status)}</td>
            <td>${esc(a.comment || "—")}</td></tr>`).join("") : emptyRow(6, "You have not submitted any appeals.")}
        </tbody></table>`);

    document.getElementById("appeal-form").addEventListener("submit", async event => {
        event.preventDefault();
        const id = document.getElementById("panel-olympiad").value;
        const ok = await act(api(`/api/olympiads/${id}/appeals`, "POST", {
            code: document.getElementById("appeal-code").value.trim(),
            reason: document.getElementById("appeal-reason").value.trim(),
        }), "Appeal submitted. The admin will review it.");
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
    const subjects = ["Mathematics", "Physics", "Informatics"].map(s =>
        `<option ${s === r.subject ? "selected" : ""}>${s}</option>`).join("");
    const s = r.summary;

    body().innerHTML = `
        <div class="ai-controls">${schoolPart}<select id="class-subject">${subjects}</select></div>
        <div class="kpis">
            <div class="ai-card"><span class="ai-muted">Students with accounts</span><b>${s.accounts} / ${s.school_students}</b></div>
            <div class="ai-card"><span class="ai-muted">Took a ${esc(r.subject)} test</span><b>${s.tested}</b></div>
            <div class="ai-card"><span class="ai-muted">Average readiness</span><b>${s.average_readiness ?? "—"}</b></div>
            <div class="ai-card"><span class="ai-muted">Need support</span><b class="${s.need_support ? "down" : ""}">${s.need_support}</b></div>
        </div>
        <div class="ai-two">
            ${card("Topics across the class", r.topics.length ? r.topics.map(t => bar(t.topic, t.average,
                ` <span class="ai-muted">(${t.students} st.)</span>`)).join("") +
                (r.difficult_topics.length ? `<p class="ai-note">⚠ Needs attention in class: <b>${r.difficult_topics.map(esc).join(", ")}</b></p>` : "")
                : `<div class="ai-empty">No test results yet.</div>`)}
            ${card("Who needs support", r.students.filter(x => x.needs_support).map(x =>
                `<p>⚠ <b>${esc(x.name)}</b> — readiness ${x.readiness}${x.change != null ? ` (${x.change >= 0 ? "+" : ""}${x.change})` : ""}${x.weak_topics.length ? ", weak: " + x.weak_topics.map(esc).join(", ") : ""}</p>`
            ).join("") || `<div class="ai-empty">Nobody right now 🎉</div>`)}
        </div>
        ${card(`${esc(r.school.name)} — students`, `<div class="table-wrap"><table class="table"><thead><tr>
            <th>Student</th><th>Grade</th><th>Tests</th><th>Last score</th><th>Readiness</th><th>Change</th>
            <th>Weak topics</th><th>Path done</th></tr></thead><tbody>
            ${r.students.length ? r.students.map(x => `<tr class="${x.needs_support ? "row-warn" : ""}">
                <td>${esc(x.name)}</td><td>${x.grade}</td><td>${x.tests}</td>
                <td>${x.score != null ? x.score + "%" : "—"}</td><td><b>${x.readiness ?? "—"}</b></td>
                <td class="${(x.change || 0) < 0 ? "down" : "up"}">${x.change != null ? (x.change >= 0 ? "▲ +" : "▼ ") + x.change : "—"}</td>
                <td>${x.weak_topics.map(esc).join(", ") || "—"}</td><td>${x.readiness != null ? x.path_progress + "%" : "—"}</td></tr>`
            ).join("") : emptyRow(8, "No student accounts are linked to this school yet.")}
            </tbody></table></div>`)}`;

    document.getElementById("class-subject").addEventListener("change", e => { Panel.subject = e.target.value; renderClass(); });
    const school = document.getElementById("class-school");
    if (school) school.addEventListener("change", e => { Panel.schoolId = Number(e.target.value); renderClass(); });
}


// ---------- Admin: olympiad control ----------

async function renderControl() {
    const select = await olympiadSelect();
    const o = Panel.olympiads.find(x => x.id === Panel.olympiadId);
    const round = o ? (o.current_round_name || "Not started") : "—";

    body().innerHTML = `<div class="ai-two">
        ${card("Current olympiad", o ? `
            <div class="ai-controls">${select}</div>
            <div class="ai-stats">
                <div><b>${badge(o.status)}</b>status</div>
                <div><b>${o.current_round} · ${esc(round)}</b>round</div>
                <div><b>${o.results_published_at ? "Yes" : "No"}</b>results of this round published</div>
                <div><b>${o.year}</b>year</div>
            </div>
            <div class="ai-actions ai-mt">
                <button class="btn btn-accent" data-action="start" ${o.status !== "registration" ? "disabled" : ""}>Start olympiad</button>
                <button class="btn btn-dark" data-action="publish-results" ${o.status !== "ongoing" ? "disabled" : ""}>Publish results</button>
                <button class="btn btn-dark" data-action="close-round" ${o.status !== "ongoing" ? "disabled" : ""}>Close round</button>
            </div>
            <p class="ai-muted ai-mt">Order of a round: jury enters all scores → publish results (appeals open for 24 h)
            → review appeals → close round (students with the pass mark advance).</p>` : `<div class="ai-empty">No olympiads yet.</div>`)}
        ${card("Create an olympiad", `
            <form id="olympiad-form" class="form">
                <label>Year <input id="new-year" type="number" min="2000" max="2100" value="${new Date().getFullYear() + 1}" required></label>
                <label>Title <input id="new-title" minlength="3" maxlength="100" required placeholder="National School Olympiad 2027"></label>
                <button class="btn btn-accent btn-wide">Create</button>
            </form>
            <p class="ai-muted">Demo: <button class="link-btn" id="demo-reset">Reload demo data</button>
            (keeps all user accounts).</p>`)}
    </div>`;

    onOlympiadChange(renderControl);
    body().querySelectorAll("[data-action]").forEach(b => b.addEventListener("click", async () => {
        b.disabled = true;
        await act(api(`/api/olympiads/${o.id}/${b.dataset.action}`, "POST"),
                  b.dataset.action === "start" ? "Olympiad started: round 1 is open." : null);
        renderControl();
    }));
    document.getElementById("olympiad-form").addEventListener("submit", async event => {
        event.preventDefault();
        const created = await act(api("/api/olympiads", "POST", {
            year: Number(document.getElementById("new-year").value),
            title: document.getElementById("new-title").value.trim(),
        }), "Olympiad created.");
        if (created) { Panel.olympiadId = created.id; renderControl(); }
    });
    document.getElementById("demo-reset").addEventListener("click", async () => {
        if (await act(api("/api/demo/reset", "POST"))) { Panel.olympiadId = null; renderControl(); }
    });
}


// ---------- Admin: participants (names ↔ codes, only admin) ----------

async function renderParticipants() {
    const select = await olympiadSelect();
    const o = Panel.olympiads.find(x => x.id === Panel.olympiadId);
    if (!o) { body().innerHTML = `<div class="ai-empty">No olympiads yet.</div>`; return; }
    const [participants, students, subjects] = await Promise.all([
        api(`/api/olympiads/${o.id}/participants`), api("/api/students"), api("/api/subjects")]);

    body().innerHTML = `<div class="ai-controls">${select}</div>` +
        (o.status === "registration" ? card("Register a participant", `
            <form id="participant-form" class="form">
                <label>Student <select id="p-student">${students.map(s =>
                    `<option value="${s.id}">${esc(s.first_name)} ${esc(s.last_name)} (grade ${s.grade})</option>`).join("")}</select></label>
                <label>Subject <select id="p-subject">${subjects.map(s =>
                    `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></label>
                <button class="btn btn-accent btn-wide">Register — an anonymous code is created</button>
            </form>`) : "") +
        card(`Participants (${participants.length})`, `<div class="table-wrap"><table class="table"><thead><tr>
            <th>Code</th><th>Student</th><th>School</th><th>Subject</th><th>Round</th><th>Status</th><th></th></tr></thead><tbody>
            ${participants.length ? participants.map(p => `<tr>
                <td><b>${esc(p.code)}</b></td><td>${esc(p.student_name)}</td><td>${esc(p.school)}</td>
                <td>${esc(p.subject)}</td><td>${esc(p.round_name)}</td><td>${badge(p.status)}</td>
                <td class="nowrap">${o.status === "registration"
                    ? `<button class="link-btn down" data-withdraw="${p.id}">Withdraw</button>`
                    : (p.status === "active" ? `<button class="link-btn down" data-disqualify="${p.id}">Disqualify</button>` : "")}</td>
            </tr>`).join("") : emptyRow(7, "No participants yet.")}
            </tbody></table></div>
            <div id="disqualify-box" class="form ai-mt" hidden>
                <label class="full">Reason for disqualification <input id="dq-reason" minlength="5" placeholder="Used a phone during the olympiad"></label>
                <button class="btn btn-accent" id="dq-confirm">Confirm disqualification</button>
            </div>`);

    onOlympiadChange(renderParticipants);
    const form = document.getElementById("participant-form");
    if (form) form.addEventListener("submit", async event => {
        event.preventDefault();
        const p = await act(api(`/api/olympiads/${o.id}/participants`, "POST", {
            student_id: Number(document.getElementById("p-student").value),
            subject_id: Number(document.getElementById("p-subject").value),
        }));
        if (p) { toast(`Registered with code ${p.code}`); renderParticipants(); }
    });
    body().querySelectorAll("[data-withdraw]").forEach(b => b.addEventListener("click", async () => {
        if (await act(api(`/api/participants/${b.dataset.withdraw}`, "DELETE"), "Participant withdrawn.")) renderParticipants();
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
            { reason: document.getElementById("dq-reason").value.trim() }), "Participant disqualified.");
        if (ok) renderParticipants();
    });
}


// ---------- Jury + admin: scoring by anonymous code ----------

async function renderScoring() {
    const select = await olympiadSelect(o => o.status === "ongoing");
    const o = Panel.olympiads.find(x => x.id === Panel.olympiadId && x.status === "ongoing");
    if (!o) {
        body().innerHTML = card("Scoring", `<div class="ai-empty">No olympiad is running right now.
            ${hasRole("admin") ? "Start one in “Olympiad control”." : "The admin has to start the olympiad first."}</div>`);
        return;
    }
    const rows = await api(`/api/olympiads/${o.id}/scores`);
    const done = rows.filter(r => r.scores[String(r.round)]).length;

    body().innerHTML = card(`Round ${o.current_round} · ${esc(o.current_round_name)} — scored ${done} / ${rows.length}`, `
        <div class="ai-controls">${select}</div>
        <p class="ai-muted">Written work 0–60, test 0–40. Only anonymous codes are shown.
        ${o.results_published_at ? "<b>Results of this round are already published — changes now go through appeals.</b>" : ""}</p>
        <div class="table-wrap"><table class="table"><thead><tr><th>Code</th><th>Written (60)</th><th>Test (40)</th>
            <th>Total</th><th></th></tr></thead><tbody>
            ${rows.length ? rows.map(r => {
                const s = r.scores[String(r.round)];
                return `<tr data-code="${esc(r.code)}" data-has="${s ? 1 : 0}">
                    <td><b>${esc(r.code)}</b></td>
                    <td><input class="score-in" type="number" min="0" max="60" step="0.5" value="${s ? s.written : ""}"></td>
                    <td><input class="score-in" type="number" min="0" max="40" step="0.5" value="${s ? s.test : ""}"></td>
                    <td>${s ? `<b>${s.total}</b>` : "—"}</td>
                    <td><button class="btn btn-accent btn-small" data-save>${s ? "Update" : "Save"}</button></td></tr>`;
            }).join("") : emptyRow(5, "No active participants in this round.")}
            </tbody></table></div>`);

    onOlympiadChange(renderScoring);
    body().querySelectorAll("[data-save]").forEach(b => b.addEventListener("click", async () => {
        const row = b.closest("tr");
        const [written, test] = [...row.querySelectorAll("input")].map(i => i.value);
        if (written === "" || test === "") { toast("Enter both scores.", "error"); return; }
        const payload = { written: Number(written), test: Number(test) };
        const code = row.dataset.code;
        b.disabled = true;
        const ok = row.dataset.has === "1"
            ? await act(api(`/api/olympiads/${o.id}/scores/${encodeURIComponent(code)}`, "PATCH", payload), `${code} updated.`)
            : await act(api(`/api/olympiads/${o.id}/scores`, "POST", { code, ...payload }), `${code} saved.`);
        if (ok) renderScoring(); else b.disabled = false;
    }));
}


// ---------- Admin: appeals review ----------

async function renderAppealsReview() {
    const select = await olympiadSelect(o => o.status !== "registration");
    const o = Panel.olympiads.find(x => x.id === Panel.olympiadId);
    if (!o || o.status === "registration") { body().innerHTML = `<div class="ai-empty">No running or finished olympiads.</div>`; return; }
    const appeals = await api(`/api/olympiads/${o.id}/appeals`);

    body().innerHTML = card(`Appeals (${appeals.filter(a => a.status === "pending").length} pending)`, `
        <div class="ai-controls">${select}</div>
        ${appeals.length ? appeals.map(a => `
            <div class="appeal ${a.status}">
                <div class="ai-step-head"><b>${esc(a.code)} · round ${a.round}</b>${badge(a.status)}</div>
                <p>${esc(a.reason)}</p>
                <p class="ai-muted">Score: ${a.old_score}${a.new_score != null ? " → " + a.new_score : ""}
                   ${a.comment ? " · " + esc(a.comment) : ""}</p>
                ${a.status === "pending" ? `
                <form class="appeal-form form" data-id="${a.id}">
                    <label class="full">Comment <input name="comment" minlength="3" required placeholder="Checked the work again"></label>
                    <label>New written (if accepted) <input name="new_written" type="number" min="0" max="60" step="0.5"></label>
                    <label>New test (if accepted) <input name="new_test" type="number" min="0" max="40" step="0.5"></label>
                    <div class="ai-actions full">
                        <button class="btn btn-accent" value="accepted">Accept</button>
                        <button class="btn btn-dark" value="rejected">Reject</button>
                    </div>
                </form>` : ""}
            </div>`).join("") : `<div class="ai-empty">No appeals for this olympiad.</div>`}`);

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
        if (await act(api(`/api/appeals/${form.dataset.id}`, "PATCH", review), `Appeal ${decision}.`)) renderAppealsReview();
    }));
}


// ---------- Admin: schools and subjects ----------

async function renderData() {
    const [schools, subjects] = await Promise.all([api("/api/schools"), api("/api/subjects")]);
    const regions = ["Dushanbe", "Sughd", "Khatlon", "GBAO", "DRS"];

    body().innerHTML = `<div class="ai-two">
        ${card("Add a school", `<form id="school-form" class="form">
            <label class="full">Name <input id="s-name" minlength="2" maxlength="100" required placeholder="School No. 7"></label>
            <label>Region <select id="s-region">${regions.map(r => `<option>${r}</option>`).join("")}</select></label>
            <label>Type <select id="s-type"><option value="general">general</option><option value="new_type">new type (lyceum)</option></select></label>
            <button class="btn btn-accent btn-wide">Add school</button></form>`)}
        ${card("Add a subject", `<form id="subject-form" class="form">
            <label class="full">Name <input id="sub-name" minlength="2" maxlength="50" required placeholder="Chemistry"></label>
            <button class="btn btn-accent btn-wide">Add subject</button></form>
            <p class="ai-muted">Subjects: ${subjects.map(s => esc(s.name)).join(", ")}</p>`)}
    </div>` + card(`Schools (${schools.length})`, `<div class="table-wrap"><table class="table"><thead><tr>
        <th>ID</th><th>Name</th><th>Region</th><th>Type</th><th></th></tr></thead><tbody>
        ${schools.map(s => `<tr><td>${s.id}</td><td>${esc(s.name)}</td><td>${esc(s.region)}</td><td>${esc(s.school_type)}</td>
            <td><button class="link-btn down" data-del-school="${s.id}">Delete</button></td></tr>`).join("")}
        </tbody></table></div>`);

    document.getElementById("school-form").addEventListener("submit", async event => {
        event.preventDefault();
        const ok = await act(api("/api/schools", "POST", {
            name: document.getElementById("s-name").value.trim(),
            region: document.getElementById("s-region").value,
            school_type: document.getElementById("s-type").value,
        }), "School added.");
        if (ok) renderData();
    });
    document.getElementById("subject-form").addEventListener("submit", async event => {
        event.preventDefault();
        if (await act(api("/api/subjects", "POST", { name: document.getElementById("sub-name").value.trim() }), "Subject added.")) renderData();
    });
    body().querySelectorAll("[data-del-school]").forEach(b => b.addEventListener("click", async () => {
        if (await act(api(`/api/schools/${b.dataset.delSchool}`, "DELETE"), "School deleted.")) renderData();
    }));
}


// ---------- Admin: users, roles and links ----------

async function renderUsers() {
    const [users, students, schools] = await Promise.all([api("/auth/users"), api("/api/students"), api("/api/schools")]);
    const roles = ["user", "jury", "teacher", "admin"];

    body().innerHTML = card(`Users (${users.length})`, `<p class="ai-muted">Link a student account to its olympiad
        student record, and a teacher account to a school. You cannot change your own role.</p>
        <div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Email</th><th>Role</th>
        <th>Linked student</th><th>Teacher's school</th></tr></thead><tbody>
        ${users.map(u => `<tr data-user="${u.id}">
            <td>${esc(u.full_name)}</td><td>${esc(u.email)}</td>
            <td><select data-field="role" ${u.id === Auth.user.id ? "disabled" : ""}>${roles.map(r =>
                `<option value="${r}" ${r === u.role ? "selected" : ""}>${ROLE_NAMES[r]}</option>`).join("")}</select></td>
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
        await act(request, "Saved.");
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

initAuth();   // from api.js: restores the saved login and tells all parts of the page
