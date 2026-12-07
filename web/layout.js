// ===================== Shared layout for every page =====================
// The menu, the footer, the login window and the message box are the same on every page,
// so they are written once here and added to the page. Each page says which page it is:
// <body data-page="learn">. The text comes from i18n.js (data-i18n).

const PAGES = [
    { id: "home", href: "index.html", key: "nav.home" },
    { id: "olympiad", href: "olympiad.html", key: "nav.olympiad" },
    { id: "learn", href: "learn.html", key: "nav.learn" },
    { id: "tutor", href: "tutor.html", key: "nav.tutor" },
    { id: "dashboard", href: "dashboard.html", key: "nav.dashboard", login: true },
    { id: "profile", href: "profile.html", key: "nav.profile", login: true },
];

function renderLayout() {
    const current = document.body.dataset.page;
    const links = PAGES.map(p =>
        `<a href="${p.href}" class="${p.id === current ? "active" : ""} ${p.login ? "needs-login" : ""}"
            ${p.login ? "hidden" : ""} data-i18n="${p.key}"></a>`).join("");

    const header = `
    <header class="navbar" id="navbar">
        <div class="nav-inner">
            <a href="index.html" class="logo"><span class="logo-mark">A</span><span class="logo-main">APEX</span></a>
            <nav class="nav-links" id="nav-links">${links}</nav>
            <div class="nav-right">
                <div class="lang-switch" role="group" aria-label="Language">
                    <button data-lang="tg" title="Тоҷикӣ">TJ</button>
                    <button data-lang="ru" title="Русский">RU</button>
                    <button data-lang="en" title="English">EN</button>
                </div>
                <div class="nav-buttons" id="account"></div>
                <button class="menu-btn" id="menu-btn" aria-label="Menu" aria-expanded="false">☰</button>
            </div>
        </div>
    </header>`;

    const footer = `
    <footer class="footer" id="contact">
        <div class="container footer-inner">
            <div>
                <a href="index.html" class="logo"><span class="logo-mark">A</span><span class="logo-main">APEX</span></a>
                <p class="footer-text" data-i18n="foot.text"></p>
            </div>
            <div class="footer-col">
                <h4 data-i18n="foot.platform"></h4>
                <a href="olympiad.html" data-i18n="nav.olympiad"></a>
                <a href="learn.html" data-i18n="nav.learn"></a>
                <a href="tutor.html" data-i18n="nav.tutor"></a>
                <a href="/docs" data-i18n="foot.api"></a>
            </div>
            <div class="footer-col">
                <h4 data-i18n="foot.contact"></h4>
                <span data-i18n="foot.city"></span>
                <a href="https://github.com/amibsluv/apex" data-i18n="foot.repo"></a>
                <a href="#top" data-i18n="foot.top"></a>
            </div>
        </div>
        <p class="footer-small" data-i18n="foot.small"></p>
    </footer>

    <div id="login-modal" class="modal" hidden>
        <div class="modal-box" role="dialog" aria-labelledby="login-title">
            <button id="login-close" class="modal-close" aria-label="Close">×</button>
            <h3 id="login-title"></h3>
            <form id="login-form" class="form">
                <label id="login-name-label" hidden><span data-i18n="login.name"></span>
                    <input id="login-name" type="text" maxlength="100" data-i18n-placeholder="login.namePh"></label>
                <label><span data-i18n="login.email"></span>
                    <input id="login-email" type="email" placeholder="you@example.com" required></label>
                <label><span data-i18n="login.password"></span>
                    <input id="login-password" type="password" required data-i18n-placeholder="login.passPh"></label>
                <button type="submit" id="login-submit" class="btn btn-accent btn-wide"></button>
                <p id="login-status" class="status"></p>
            </form>
            <p class="ai-muted"><a href="#" id="login-switch"></a></p>
            <div id="login-demo" class="login-demo">
                <div class="ai-muted" data-i18n="login.demo"></div>
                <button type="button" data-email="user@apex.tj" data-password="User12345"><b data-i18n="role.user"></b> user@apex.tj</button>
                <button type="button" data-email="teacher@apex.tj" data-password="Teacher12345"><b data-i18n="role.teacher"></b> teacher@apex.tj</button>
                <button type="button" data-email="jury@apex.tj" data-password="Jury12345"><b data-i18n="role.jury"></b> jury@apex.tj</button>
                <button type="button" data-email="admin@apex.tj" data-password="Admin12345"><b data-i18n="role.admin"></b> admin@apex.tj</button>
            </div>
        </div>
    </div>

    <div id="toast" class="toast" role="status"></div>`;

    document.body.insertAdjacentHTML("afterbegin",
        `<div class="aurora" aria-hidden="true"><span></span><span></span><span></span></div>` + header);
    document.body.insertAdjacentHTML("beforeend", footer);

    // Mobile menu: the ☰ button opens and closes the list of pages
    const menu = document.getElementById("nav-links");
    const button = document.getElementById("menu-btn");
    button.addEventListener("click", () => {
        const open = menu.classList.toggle("open");
        button.setAttribute("aria-expanded", open);
        button.textContent = open ? "✕" : "☰";
    });
}

// The "Log in to continue" box for pages that need an account
function loginRequiredBox() {
    return `<div class="ai-card ai-guest guest-only">
        <div class="guest-icon">🔒</div>
        <h3 data-i18n="page.loginTitle"></h3>
        <p class="ai-muted" data-i18n="page.loginText"></p>
        <button class="btn btn-accent btn-big" data-open-login data-i18n="nav.login"></button>
    </div>`;
}

renderLayout();
document.querySelectorAll("[data-login-box]").forEach(el => { el.outerHTML = loginRequiredBox(); });
