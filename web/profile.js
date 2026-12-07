// ===================== Profile page =====================
// Account information, change name and password, readiness in every subject,
// achievements (level, streak, badges) and the leaderboard.
// Uses api.js, i18n.js, script.js (subject names and pictures) and achievements.js.

function formatDate(value) {
    return value ? new Date(value).toLocaleDateString(LANG === "en" ? "en-GB" : "ru-RU") : "—";
}

// ---------- Account ----------

async function renderAccountCard() {
    const user = await api("/auth/me");      // fresh data from the server
    Auth.user = user;
    let student = t("prof.notLinked");
    if (user.student_id) {
        try {
            const s = await api(`/api/students/${user.student_id}`);
            student = `${s.first_name} ${s.last_name} · ${t("p.grade").toLowerCase()} ${s.grade}`;
        } catch (e) { /* keep "not linked" */ }
    }
    document.getElementById("prof-avatar").textContent = user.full_name.charAt(0).toUpperCase();
    document.getElementById("prof-name-title").textContent = user.full_name;
    document.getElementById("prof-role").textContent = roleName(user.role);
    document.getElementById("prof-info").innerHTML = `
        <div><span class="ai-muted">${t("prof.email")}</span><b>${esc(user.email)}</b></div>
        <div><span class="ai-muted">${t("prof.role")}</span><b>${roleName(user.role)}</b></div>
        <div><span class="ai-muted">${t("prof.student")}</span><b>${esc(student)}</b></div>
        <div><span class="ai-muted">${t("prof.since")}</span><b>${formatDate(user.created_at)}</b></div>`;
    document.getElementById("prof-name").value = user.full_name;
}

async function saveName(event) {
    event.preventDefault();
    try {
        const user = await api("/auth/me", "PATCH", { full_name: document.getElementById("prof-name").value.trim() });
        Auth.user = user;
        renderAccount();            // the name in the menu changes too
        renderAccountCard();
        toast(t("prof.nameSaved"));
    } catch (error) {
        toast(error.message, "error");
    }
}

async function changePassword(event) {
    event.preventDefault();
    const form = event.target;
    try {
        await api("/auth/me/password", "POST", {
            current_password: document.getElementById("prof-current").value,
            new_password: document.getElementById("prof-new").value,
        });
        form.reset();
        toast(t("prof.passSaved"));
    } catch (error) {
        toast(error.message, "error");
    }
}


// ---------- My subjects (latest readiness in every subject) ----------

async function renderSubjectsOverview() {
    const rows = await api(`${AI_API}/overview`);
    document.getElementById("prof-subjects").innerHTML = rows.map(r => {
        const change = r.previous == null || r.readiness == null ? "" :
            `<span class="${r.readiness >= r.previous ? "up" : "down"}">${r.readiness >= r.previous ? "▲" : "▼"} ${Math.abs(r.readiness - r.previous)}</span>`;
        return `<a class="subject-tile" href="learn.html?subject=${encodeURIComponent(r.subject)}">
            <img src="${SUBJECT_IMAGES[r.subject] || "img/subject.svg"}" alt="">
            <div>
                <b>${esc(r.name)}</b>
                ${r.readiness == null
                    ? `<span class="ai-muted">${t("prof.noTest")}</span>`
                    : `<span class="tile-ready">${r.readiness}<small>/100</small> ${change}</span>
                       <span class="ai-muted">${t("prof.tests", { n: r.tests })} · ${esc(r.date)}</span>`}
                <div class="ai-bar ai-bar-thin"><div class="${barClass(r.readiness || 0)}" style="width:${r.readiness || 0}%"></div></div>
            </div>
        </a>`;
    }).join("");
}


// ---------- Start ----------

async function loadProfile() {
    if (!Auth.user) return;
    try {
        await renderAccountCard();
        await renderSubjectsOverview();
        await loadAchievements();     // achievements.js: level, streak, badges, leaderboard
    } catch (error) {
        toast(error.message, "error");
    }
}

document.getElementById("prof-name-form").addEventListener("submit", saveName);
document.getElementById("prof-pass-form").addEventListener("submit", changePassword);
document.addEventListener("apex:user", event => { if (event.detail) loadProfile(); });
document.addEventListener("apex:lang", () => { if (Auth.user) loadProfile(); });
