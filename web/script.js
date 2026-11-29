// ===================== Public part of the website =====================
// Numbers, current olympiad, subjects, winners, student history, student registration.
// Uses api(), esc(), showStatus() from api.js and t() from i18n.js.

const API = "/api";
const MEDALS = { 1: "🥇", 2: "🥈", 3: "🥉" };

// Picture for each subject card (the text comes from the translations)
const SUBJECT_IMAGES = {
    "Mathematics": "img/mathematics.svg", "Physics": "img/physics.svg", "Informatics": "img/informatics.svg",
    "Chemistry": "img/chemistry.svg", "Biology": "img/biology.svg", "Geography": "img/geography.svg",
    "History": "img/history.svg",
};
const SUBJECT_NAMES = {
    ru: { Mathematics: "Математика", Physics: "Физика", Informatics: "Информатика", Chemistry: "Химия",
          Biology: "Биология", Geography: "География", History: "История" },
    tg: { Mathematics: "Математика", Physics: "Физика", Informatics: "Информатика", Chemistry: "Химия",
          Biology: "Биология", Geography: "Ҷуғрофия", History: "Таърих" },
};

function subjectLabel(name) {
    return (SUBJECT_NAMES[LANG] && SUBJECT_NAMES[LANG][name]) || name;
}


// ---------- Hero: numbers and current olympiad ----------

async function loadStats() {
    try {
        const [olympiads, schools, students, subjects] = await Promise.all([
            api(API + "/olympiads"), api(API + "/schools"), api(API + "/students"), api(API + "/subjects")]);

        countUp("stat-olympiads", olympiads.length);
        countUp("stat-schools", schools.length);
        countUp("stat-students", students.length);
        countUp("stat-subjects", subjects.length);
        showCurrentOlympiad(olympiads);
    } catch (error) {
        document.getElementById("hero-status").textContent = t("hero.offline");
    }
}

// Numbers count up from 0 (small animation)
function countUp(id, target) {
    const el = document.getElementById(id);
    const start = performance.now();
    const step = now => {
        const progress = Math.min(1, (now - start) / 900);
        el.textContent = Math.round(target * (1 - Math.pow(1 - progress, 3)));
        if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

function showCurrentOlympiad(olympiads) {
    const status = document.getElementById("hero-status");
    document.querySelectorAll(".round-card").forEach(card => card.classList.remove("active"));
    if (olympiads.length === 0) {
        status.textContent = t("hero.none");
        return;
    }
    const latest = olympiads.reduce((a, b) => (b.year > a.year ? b : a));   // the newest olympiad
    document.getElementById("hero-year").textContent = ", " + latest.year;
    document.getElementById("hero-title").textContent = "APEX OLYMPIAD " + latest.year;

    if (latest.status === "registration") {
        status.textContent = t("hero.registration");
    } else if (latest.status === "ongoing") {
        status.textContent = t("hero.ongoing", { round: tRound(latest.current_round_name) });
        const card = document.querySelector(`.round-card[data-round="${latest.current_round}"]`);
        if (card) card.classList.add("active");
    } else {
        status.textContent = t("hero.completed");
    }
}


// ---------- Subjects ----------

async function loadSubjects() {
    const list = document.getElementById("subjects-list");
    try {
        const subjects = await api(API + "/subjects");
        list.innerHTML = subjects.map(subject => {
            const known = subject.name in SUBJECT_IMAGES;
            const desc = t("desc." + subject.name);
            return `<div class="category reveal visible">
                <div class="category-img"><img src="${SUBJECT_IMAGES[subject.name] || "img/subject.svg"}" alt="" loading="lazy"></div>
                <h3>${esc(subjectLabel(subject.name))}</h3>
                ${known ? `<p class="category-meta">${t("subj.topics")}</p>` : ""}
                <p class="category-info">${esc(desc.startsWith("desc.") ? t("desc.other") : desc)}</p>
                <a href="#intelligence" class="learn-more" data-practice="${esc(subject.name)}">${t("subj.more")}</a>
            </div>`;
        }).join("");
    } catch (error) {
        list.innerHTML = `<p class="status error">${t("err.load")}</p>`;
    }
}


// ---------- Dropdowns ----------

async function fillSelect(id, path, label) {
    const select = document.getElementById(id);
    const chosen = select.value;
    try {
        const items = await api(API + path);
        select.innerHTML = items.map(item => `<option value="${item.id}">${esc(label(item))}</option>`).join("");
        if (chosen && items.some(i => String(i.id) === chosen)) select.value = chosen;
    } catch (error) {
        select.innerHTML = `<option>${t("err.load")}</option>`;
    }
}

function loadDropdowns() {
    fillSelect("olympiad-select", "/olympiads", o => `${o.year} — ${o.title} (${tStatus(o.status)})`);
    fillSelect("student-select", "/students", s => `${s.first_name} ${s.last_name} (${t("p.grade").toLowerCase()} ${s.grade})`);
    fillSelect("school-select", "/schools", s => `${s.name} (${s.region})`);
}


// ---------- Winners (results) ----------

async function showResults() {
    const olympiadId = document.getElementById("olympiad-select").value;
    const list = document.getElementById("results-list");
    list.innerHTML = "";
    showStatus("results-status", t("p.loading"));

    try {
        const data = await api(`${API}/olympiads/${olympiadId}/results`);
        if (data.results.length === 0) {
            showStatus("results-status", t("win.none"));
            return;
        }
        showStatus("results-status", t("win.finalists", { n: data.results.length, year: data.year }), "success");
        list.innerHTML = data.results.map(r => {
            const place = r.place || "none";
            return `<div class="card card-${place}">
                <span class="badge place-${place}">${r.place ? t("win.place", { n: r.place }) : t("win.cert")}</span>
                <div class="medal">${MEDALS[r.place] || "📜"}</div>
                <h3>${esc(r.student_name)}</h3>
                <p>${esc(r.school)} · ${esc(r.region)}</p>
                <p class="score">${esc(subjectLabel(r.subject))} · <b>${r.final_score}</b> / 100</p>
            </div>`;
        }).join("");
    } catch (error) {
        showStatus("results-status", error.message, "error");
    }
}


// ---------- Student history ----------

async function showHistory() {
    const studentId = document.getElementById("student-select").value;
    const list = document.getElementById("history-list");
    list.innerHTML = "";
    showStatus("history-status", t("p.loading"));

    try {
        const data = await api(`${API}/students/${studentId}/history`);
        if (data.history.length === 0) {
            showStatus("history-status", t("hist.never", { name: data.student }));
            return;
        }
        showStatus("history-status", `${data.student} · ${data.school}`, "success");
        list.innerHTML = data.history.map(item => {
            // scores look like {"1": {"total": 61}, "2": {...}}
            const chips = Object.entries(item.scores)
                .map(([round, score]) => `<span class="chip">${t("hist.round", { n: round })}: <b>${score.total}</b></span>`).join("");
            return `<div class="card">
                <h3>${item.year} · ${esc(subjectLabel(item.subject))}</h3>
                <p>${t("hist.reached")}: <b>${esc(tRound(item.reached_round))}</b> (${esc(tStatus(item.status))})</p>
                <div class="round-chips">${chips || `<span class="chip">${t("hist.noScores")}</span>`}</div>
                <p>${item.award ? (MEDALS[item.place] || "📜") + " " + esc(item.award) : ""}</p>
            </div>`;
        }).join("");
    } catch (error) {
        showStatus("history-status", error.message, "error");
    }
}


// ---------- Add a student (public form) ----------

async function addStudent(event) {
    event.preventDefault();   // stop the page from reloading
    const newStudent = {
        first_name: document.getElementById("first-name").value.trim(),
        last_name: document.getElementById("last-name").value.trim(),
        grade: Number(document.getElementById("grade").value),
        school_id: Number(document.getElementById("school-select").value),
    };
    showStatus("form-status", t("add.saving"));
    try {
        const data = await api(API + "/students", "POST", newStudent);
        showStatus("form-status", t("add.done", { name: `${data.first_name} ${data.last_name}`, id: data.id }), "success");
        document.getElementById("student-form").reset();
        loadDropdowns();
        loadStats();
    } catch (error) {
        showStatus("form-status", error.message, "error");
    }
}


// ---------- Connect buttons and start ----------

document.getElementById("results-btn").addEventListener("click", showResults);
document.getElementById("history-btn").addEventListener("click", showHistory);
document.getElementById("student-form").addEventListener("submit", addStudent);

// "Practise now" on a subject card opens that subject in APEX Intelligence
document.getElementById("subjects-list").addEventListener("click", event => {
    const link = event.target.closest("[data-practice]");
    if (link) document.dispatchEvent(new CustomEvent("apex:subject", { detail: link.dataset.practice }));
});

// When the language changes, draw the parts that came from the server again
document.addEventListener("apex:lang", () => {
    loadStats();
    loadSubjects();
    loadDropdowns();
    if (document.getElementById("results-list").children.length) showResults();
    if (document.getElementById("history-list").children.length) showHistory();
});

loadStats();
loadSubjects();
loadDropdowns();
