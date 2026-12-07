// ===================== Achievements, badges, leaderboard + small helpers =====================
// Used by the Learn page and the Profile page.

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


// ---------- Achievements + leaderboard ----------

// Fills the achievement strip (level, XP, streak) and the badge grid, if they are on the page
function renderAchievementStrip(a) {
    if (!a || !document.getElementById("ach-level")) return;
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
    renderBadges(a);
}

function renderBadges(a) {
    if (!document.getElementById("ach-badges")) return;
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
        renderAchievementStrip(await api(`${AI_API}/achievements`));
        if (document.getElementById("ach-leaderboard")) renderLeaderboard(await api(`${AI_API}/leaderboard`));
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
