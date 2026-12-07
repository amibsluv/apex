// ===================== AI Tutor page =====================
// Chat with Google Gemini (through our backend), saved conversations, 3 modes, 3 languages.
// tutor.html?subject=Physics&mode=explain&ask=... starts with a ready question (from the Learn page).

const TUTOR = {
    subject: "Mathematics",
    conversationId: null,     // the open saved conversation (null = a new one)
};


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
    TUTOR.conversationId = null;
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
        <div class="ai-conv ${c.id === TUTOR.conversationId ? "active" : ""}" data-id="${c.id}">
            <span>${esc(c.title)}<small>${esc(subjectLabel(c.subject))}</small></span>
            <button class="ai-conv-del" data-delete="${c.id}" aria-label="Delete">×</button>
        </div>`).join("");
}

async function openConversation(id) {
    try {
        const c = await api(`${AI_API}/conversations/${id}`);
        TUTOR.conversationId = c.id;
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
        if (TUTOR.conversationId === id) newConversation();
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
            subject: TUTOR.subject,
            grade: grade ? Number(grade) : null,
            language: document.getElementById("ai-lang").value,
            mode: document.getElementById("ai-mode").value,
            conversation_id: TUTOR.conversationId,
        });
        loading.remove();
        addMessage("ai", data.reply);
        celebrate(data.new_badges);
        if (TUTOR.conversationId !== data.conversation_id) {
            TUTOR.conversationId = data.conversation_id;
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


// ---------- Start ----------

function fillTutorSelects() {
    const grade = document.getElementById("ai-grade");
    const chosen = grade.value;
    grade.innerHTML = `<option value="">${t("tutor.gradeAuto")}</option>` +
        [5, 6, 7, 8, 9, 10, 11].map(g => `<option value="${g}">${t("tutor.grade", { n: g })}</option>`).join("");
    grade.value = chosen;
    document.getElementById("tutor-subject").innerHTML = Object.keys(SUBJECT_IMAGES).map(s =>
        `<option value="${s}" ${s === TUTOR.subject ? "selected" : ""}>${esc(subjectLabel(s))}</option>`).join("");
}

let pendingQuestion = null;   // a question sent from the Learn page

function initTutor() {
    const params = new URLSearchParams(location.search);
    if (SUBJECT_IMAGES[params.get("subject")]) TUTOR.subject = params.get("subject");
    pendingQuestion = params.get("ask");
    fillTutorSelects();
    document.getElementById("ai-lang").value = LANG;
    if (["explain", "practice", "hint"].includes(params.get("mode"))) document.getElementById("ai-mode").value = params.get("mode");

    document.getElementById("tutor-subject").addEventListener("change", e => { TUTOR.subject = e.target.value; });
    document.getElementById("ai-chat-form").addEventListener("submit", sendMessage);
    document.getElementById("ai-new-chat").addEventListener("click", newConversation);
    document.getElementById("ai-conv-list").addEventListener("click", event => {
        const del = event.target.closest("[data-delete]");
        if (del) { deleteConversation(Number(del.dataset.delete)); return; }
        const item = event.target.closest("[data-id]");
        if (item) openConversation(Number(item.dataset.id));
    });

    document.addEventListener("apex:user", event => {
        TUTOR.conversationId = null;
        if (!event.detail) { conversations = []; return; }
        greeting();
        loadConversations();
        if (pendingQuestion) {               // send the question from the Learn page once
            document.getElementById("ai-message").value = pendingQuestion;
            pendingQuestion = null;
            history.replaceState(null, "", "tutor.html");
            sendMessage();
        }
    });
    document.addEventListener("apex:lang", () => {
        fillTutorSelects();
        document.getElementById("ai-lang").value = LANG;   // the tutor answers in the site language
        if (!Auth.user) return;
        if (TUTOR.conversationId === null) greeting();
        renderConversationList();
    });
}

initTutor();
