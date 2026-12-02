/*!
 * AI Chatbot Widget - single-file embed (no need to edit this file)
 *
 * Way 1 - config object (set it BEFORE loading the script):
 *   <script>
 *     window.AIChatConfig = {
 *       agent: "Eric",
 *       color: "#FF4001",
 *       prompt: "What the bot should know about this website...",
 *       apiUrl: "",      // optional: URL of this website's data API
 *       icon: "",        // optional: avatar image URL
 *       launcher: "",    // optional: image URL for the floating chat button
 *       poweredBy: "",   // optional: "Powered by ..." text
 *       poweredByUrl: "", // optional: link for the "Powered by" text
 *       domain: "",      // optional: defaults to the current site
 *       backend: "",     // optional: n8n webhook URL
 *       timeout: 180,    // optional: seconds to wait for a reply
 *       greeting: "",    // optional: first bot message ({agent} = bot name)
 *       autoOpen: true   // optional: open the chat on a visitor's first visit ("always" = every page load)
 *     };
 *   </script>
 *   <script src="https://YOUR-CDN/chatbot.js"></script>
 *
 * Way 2 - init function (start it yourself):
 *   <script src="https://YOUR-CDN/chatbot.js" data-auto="false"></script>
 *   <script>
 *     AIChat.init({ agent: "Eric", color: "#FF4001", prompt: "..." });
 *   </script>
 *
 * Way 3 - data attributes on the script tag:
 *   <script src="https://YOUR-CDN/chatbot.js" data-agent="Eric" data-color="#FF4001"
 *           data-prompt="..." data-api="" data-icon="" data-powered=""></script>
 */
(function () {
"use strict";

// The <script> tag that loaded this file (read now; it is null later)
const SCRIPT_EL = document.currentScript;

// ================= DEFAULT SETTINGS =================
// Used when the <script> tag does not set a data-* attribute.
const CHAT_CONFIG = {
    backend: "https://automation.codrammer.com/webhook/chat-widget",
    agent: "Eric",
    domain: window.location.hostname,
    color: "#0d6efd",
    icon: "",
    poweredBy: "Cynn Studios",
    poweredByUrl: "https://cynnstudios.com",
    // Text prompt: tell the bot who it is and what it knows about this website
    prompt: "You are a friendly assistant for this website. Help visitors with their questions about our services.",
    // Optional: API URL that returns this website's data (packages, products, prices...). Leave "" if none.
    apiUrl: "",
    // Seconds to wait for a reply (raise it for slow self-hosted models like Ollama)
    timeout: 180,
    // First message from the bot ({agent} = bot name)
    greeting: "Hi! 👋 I'm {agent}. How can I help you today?",
    // Open the chat by itself on a visitor's first visit
    autoOpen: true
};
// ====================================================

const AI_CHAT_RESET = `
:host {
    all: initial;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
    font-size: 14px;
    line-height: 1.4;
    color: #1f2937;
}
*, *::before, *::after { box-sizing: border-box; }
button, input {
    font-family: inherit;
    font-size: inherit;
    line-height: normal;
    margin: 0;
    width: auto;
    height: auto;
    max-width: none;
    text-transform: none;
    letter-spacing: normal;
    text-indent: 0;
    text-shadow: none;
    -webkit-appearance: none;
    appearance: none;
}
img { max-width: none; display: inline-block; }
p { margin: 0; }
#ai-chat-footer input { min-width: 0; color: #1f2937; }
#ai-chat-footer button { flex: 0 0 auto; }
#ai-chat-header { line-height: 1.2; }
.ai-live-status { padding: 8px 16px; font-size: 12px; border-bottom: 1px solid #ddd; }
#ai-chat-container.dark .ai-live-status { border-color: #374151; }
.ai-presence-event { display: grid; justify-items: center; gap: 3px; margin: 15px 0; text-align: center; font-size: 12px; }
.ai-presence-event > strong { font-size: 13px; }
.ai-presence-event > span:last-child { opacity: .75; }
.ai-presenter-avatar { width: 36px; height: 36px; border-radius: 50%; object-fit: cover; display: grid; place-items: center; background: var(--ai-accent-focus); font-weight: 700; }
.ai-presenter-name { display: block; margin-bottom: 4px; font-size: 11px; font-weight: 700; }
.ai-managed-typing { width: fit-content; display: flex; align-items: center; gap: 3px; }
#ai-quick-replies { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 16px 0; background: #fff; }
#ai-quick-replies[hidden] { display: none; }
#ai-quick-replies button { border: 1px solid var(--ai-accent); background: transparent; color: var(--ai-accent); border-radius: 999px; padding: 6px 12px; font-size: 12px; cursor: pointer; }
#ai-quick-replies button:hover { background: rgba(var(--ai-accent-rgb), .08); }
#ai-quick-replies button:disabled { opacity: .5; cursor: default; }
#ai-chat-container.dark #ai-quick-replies { background: #111827; }
#ai-sound { background: transparent; border: none; color: inherit; padding: 6px; border-radius: 8px; cursor: pointer; }
#ai-sound[hidden] { display: none; }
#ai-sound:hover { background: rgba(255,255,255,.15); }
#ai-download { background: transparent; border: none; color: inherit; font-size: 16px; padding: 6px; border-radius: 8px; cursor: pointer; }
#ai-download[hidden] { display: none; }
#ai-download:hover { background: rgba(255,255,255,.15); }
#ai-chat-body { overscroll-behavior: contain; }
.ai-rating { display: grid; justify-items: center; gap: 6px; margin: 14px 0; padding: 12px; border-radius: 12px; background: rgba(var(--ai-accent-rgb), .08); text-align: center; font-size: 13px; }
.ai-rating div { display: flex; gap: 2px; }
.ai-rating button { background: none; border: 0; cursor: pointer; font-size: 24px; line-height: 1; color: #c4c9d4; padding: 2px; }
.ai-rating div:hover button { color: #f5b301; }
.ai-rating div button:hover ~ button { color: #c4c9d4; }
.ai-rating button.on { color: #f5b301; }
@media (max-width: 430px) {
    :host #ai-chat-container { width: calc(100vw - 32px); right: 16px; max-height: calc(100dvh - 110px); }
    :host #ai-chat-body { min-height: 0; }
}
`;

const AI_CHAT_CSS = "#ai-chat-toggle {\n    position: fixed;\n    bottom: 25px;\n    right: 25px;\n    background: linear-gradient(135deg, var(--ai-accent) 0%, var(--ai-accent-2) 100%);\n    color: white;\n    border-radius: 50%;\n    width: 70px;\n    height: 70px;\n    border: none;\n    cursor: pointer;\n    font-size: 28px;\n    display: flex;\n    align-items: center;\n    justify-content: center;\n    z-index: 9999;\n    box-shadow: 0 8px 24px var(--ai-accent-shadow);\n    transition: all 0.3s ease;\n    transform: scale(1);\n    padding:10px;\n}\n\n#ai-chat-toggle:hover {\n    transform: scale(1.1);\n    box-shadow: 0 12px 32px var(--ai-accent-shadow);\n}\n\n#ai-chat-toggle:active {\n    transform: scale(0.95);\n}\n\n/* Small badge shown when chat is hidden */\n#ai-chat-badge {\n    position: fixed;\n    bottom: 100px;\n    right: 25px;\n    background: rgba(var(--ai-accent-rgb), 0.96);\n    color: white;\n    border: none;\n    padding: 8px 12px;\n    border-radius: 999px;\n    box-shadow: 0 8px 24px var(--ai-accent-shadow);\n    font-size: 13px;\n    cursor: pointer;\n    z-index: 9998;\n    display: flex;\n    align-items: center;\n    gap: 8px;\n    transition: opacity 0.5s ease, transform 0.5s ease;\n    opacity: 0;\n    pointer-events: none;\n}\n\n#ai-chat-badge.visible {\n    opacity: 1;\n    pointer-events: auto;\n    animation: badgePulse 0.5s ease-out;\n}\n\n#ai-chat-badge:hover {\n    transform: translateY(-3px);\n    box-shadow: 0 12px 32px var(--ai-accent-shadow);\n}\n\n#ai-chat-badge:focus {\n    outline: none;\n    box-shadow: 0 0 0 4px var(--ai-accent-focus);\n}\n\n@keyframes badgePulse {\n    0% {\n        opacity: 0;\n        transform: scale(0.8) translateY(10px);\n    }\n    100% {\n        opacity: 1;\n        transform: scale(1) translateY(0);\n    }\n}\n\n#ai-chat-container {\n    position: fixed;\n    bottom: 90px;\n    right: 25px;\n    width: 380px;\n    max-height: 600px;\n    background: #fff;\n    border-radius: 16px;\n    box-shadow: 0 20px 60px rgba(0,0,0,0.15);\n    display: flex;\n    flex-direction: column;\n    overflow: hidden;\n    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;\n    z-index: 9999;\n    display: none;\n    animation: slideUp 0.3s ease-out;\n}\n\n@keyframes slideUp {\n    from {\n        opacity: 0;\n        transform: translateY(20px);\n    }\n    to {\n        opacity: 1;\n        transform: translateY(0);\n    }\n}\n\n#ai-chat-container.dark {\n    background: #1f2937;\n    color: #f3f4f6;\n}\n\n#ai-chat-header {\n    padding: 16px;\n    background: linear-gradient(135deg, var(--ai-accent) 0%, var(--ai-accent-2) 100%);\n    color: white;\n    font-weight: 600;\n    cursor: grab;\n    display: flex;\n    justify-content: space-between;\n    align-items: center;\n    font-size: 15px;\n    letter-spacing: 0.3px;\n}\n\n#ai-chat-header.dark {\n    background: #111827;\n    color: #f3f4f6;\n}\n\n#ai-chat-body {\n    flex: 1;\n    padding: 16px;\n    overflow-y: auto;\n    background: #f8fafb;\n    scrollbar-width: thin;\n    scrollbar-color: #cbd5e1 transparent;\n    min-height: 300px;\n}\n\n#ai-chat-body::-webkit-scrollbar {\n    width: 6px;\n}\n\n#ai-chat-body::-webkit-scrollbar-track {\n    background: transparent;\n}\n\n#ai-chat-body::-webkit-scrollbar-thumb {\n    background: #cbd5e1;\n    border-radius: 3px;\n}\n\n#ai-chat-body::-webkit-scrollbar-thumb:hover {\n    background: #94a3b8;\n}\n\n#ai-chat-body.dark {\n    background: #1f2937;\n    color: #f3f4f6;\n}\n\n.ai-msg {\n    max-width: 85%;\n    padding: 12px 16px;\n    border-radius: 14px;\n    margin: 10px 0;\n    word-wrap: break-word;\n    line-height: 1.5;\n    font-size: 14px;\n    animation: fadeIn 0.3s ease-in;\n}\n\n@keyframes fadeIn {\n    from {\n        opacity: 0;\n        transform: translateY(10px);\n    }\n    to {\n        opacity: 1;\n        transform: translateY(0);\n    }\n}\n\n.ai-msg.user {\n    background: linear-gradient(135deg, var(--ai-accent) 0%, var(--ai-accent-2) 100%);\n    color: white;\n    margin-left: auto;\n    border-bottom-right-radius: 4px;\n    box-shadow: 0 2px 8px var(--ai-accent-shadow-weak);\n}\n\n.ai-msg.bot {\n    background: #e8eef7;\n    color: #1f2937;\n    margin-right: auto;\n    border-bottom-left-radius: 4px;\n    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);\n}\n\n.ai-msg strong {\n    font-weight: 600;\n    color: inherit;\n}\n\n.ai-msg.user strong {\n    color: #ffffff;\n}\n\n.ai-msg.bot.dark {\n    background: #374151;\n    color: #f3f4f6;\n}\n\n#ai-chat-footer {\n    display: flex;\n    gap: 8px;\n    padding: 12px 16px;\n    border-top: 1px solid #e2e8f0;\n    background: #fff;\n}\n\n#ai-chat-footer.dark {\n    background: #111827;\n    border-top: 1px solid #374151;\n}\n\n#ai-chat-footer input {\n    flex: 1;\n    padding: 11px 14px;\n    border-radius: 8px;\n    border: 1px solid #e2e8f0;\n    background: #f8fafb;\n    font-size: 14px;\n    transition: all 0.2s ease;\n}\n\n#ai-chat-footer input:focus {\n    outline: none;\n    border-color: var(--ai-accent);\n    background: #fff;\n    box-shadow: 0 0 0 3px var(--ai-accent-focus);\n}\n\n#ai-chat-footer input.dark {\n    border: 1px solid #374151;\n    background: #1f2937;\n    color: #f3f4f6;\n}\n\n#ai-chat-footer button {\n    padding: 11px 16px;\n    border: none;\n    border-radius: 8px;\n    cursor: pointer;\n    background: linear-gradient(135deg, var(--ai-accent) 0%, var(--ai-accent-2) 100%);\n    color: white;\n    font-weight: 500;\n    font-size: 13px;\n    transition: all 0.2s ease;\n    min-width: 60px;\n}\n\n#ai-chat-footer button:hover {\n    box-shadow: 0 4px 12px var(--ai-accent-shadow);\n    transform: translateY(-2px);\n}\n\n#ai-chat-footer button:active {\n    transform: translateY(0);\n}\n\n#ai-chat-footer button.dark {\n    background: #2563eb;\n}\n\n/* Mode toggle (moon) button in header */\n#ai-mode-toggle {\n    background: transparent;\n    border: none;\n    color: inherit;\n    font-size: 16px;\n    padding: 6px;\n    border-radius: 8px;\n    cursor: pointer;\n    transition: background 0.15s ease, transform 0.08s ease;\n}\n\n#ai-mode-toggle:hover {\n    background: rgba(var(--ai-accent-rgb), 0.08);\n    transform: translateY(-1px);\n}\n\n#ai-mode-toggle:active {\n    transform: translateY(0);\n}\n\n#ai-mode-toggle:focus {\n    outline: none;\n    box-shadow: 0 0 0 3px var(--ai-accent-focus);\n}\n\n/* Dark header hover fallback */\n#ai-chat-header.dark #ai-mode-toggle:hover {\n    background: rgba(255,255,255,0.06);\n}\n\n/* Notification popup for new messages when chat is hidden */\n#ai-chat-notification {\n    position: fixed;\n    bottom: 100px;\n    right: 25px;\n    background: rgba(var(--ai-accent-rgb), 0.98);\n    color: white;\n    padding: 12px 16px;\n    border-radius: 12px;\n    box-shadow: 0 10px 30px var(--ai-accent-shadow);\n    z-index: 9998;\n    max-width: 320px;\n    font-size: 14px;\n    cursor: pointer;\n    transition: all 0.3s ease;\n    animation: slideInUp 0.3s ease-out;\n}\n\n#ai-chat-notification:hover {\n    transform: translateY(-3px);\n    box-shadow: 0 14px 40px var(--ai-accent-shadow);\n}\n\n#ai-chat-notification strong {\n    display: block;\n    margin-bottom: 4px;\n    font-weight: 600;\n}\n\n#ai-chat-notification p {\n    margin: 0;\n    opacity: 0.95;\n    line-height: 1.4;\n}\n\n@keyframes slideInUp {\n    from {\n        opacity: 0;\n        transform: translateY(20px);\n    }\n    to {\n        opacity: 1;\n        transform: translateY(0);\n    }\n}\n\n/* Typing indicator dots animation */\n.typing-dots {\n    display: inline-flex;\n    gap: 4px;\n    align-items: center;\n    margin-left: 4px;\n}\n\n.typing-dots span {\n    display: inline-block;\n    width: 8px;\n    height: 8px;\n    border-radius: 50%;\n    background: currentColor;\n    opacity: 0.4;\n    animation: typing 1.4s infinite;\n}\n\n.typing-dots span:nth-child(2) {\n    animation-delay: 0.2s;\n}\n\n.typing-dots span:nth-child(3) {\n    animation-delay: 0.4s;\n}\n\n@keyframes typing {\n    0%, 60%, 100% {\n        opacity: 0.4;\n        transform: translateY(0);\n    }\n    30% {\n        opacity: 1;\n        transform: translateY(-8px);\n    }\n}\n";

// Turn data-* attributes into config keys (data-powered -> poweredBy, data-powered-url -> poweredByUrl, data-api -> apiUrl)
function configFromDataset(ds) {
    const out = {};
    if (!ds) return out;
    ["backend", "supportBackend", "chatbotId", "agent", "domain", "color", "icon", "prompt"].forEach(function (k) {
        if (ds[k]) out[k] = ds[k];
    });
    if (ds.powered) out.poweredBy = ds.powered;
    if (ds.poweredUrl) out.poweredByUrl = ds.poweredUrl;
    if (ds.api) out.apiUrl = ds.api;
    if (ds.launcher) out.launcher = ds.launcher;
    if (ds.timeout) out.timeout = ds.timeout;
    if (ds.greeting) out.greeting = ds.greeting;
    if (ds.autoOpen) out.autoOpen = ds.autoOpen;
    return out;
}

// Drop empty values so they don't wipe out a default
function clean(obj) {
    const out = {};
    Object.keys(obj || {}).forEach(function (k) {
        if (obj[k] !== undefined && obj[k] !== null && obj[k] !== "") out[k] = obj[k];
    });
    return out;
}

function aiChatInit(userConfig) {
    if (window.__aiChatLoaded) return;
    window.__aiChatLoaded = true;

    // The widget lives inside a Shadow DOM so the website's CSS can't break it
    // (and the widget's CSS can't touch the website).
    const host = document.createElement("ai-chat-root");
    host.style.cssText = "all: initial !important; display: block !important;";
    // Smooth-scroll libraries (Lenis, Locomotive) take over the mouse wheel for the whole page, which
    // stops the chat from scrolling. Lenis skips elements marked data-lenis-prevent, and keeping wheel
    // and touch events inside the widget covers the others.
    host.setAttribute("data-lenis-prevent", "");
    ["wheel", "touchmove"].forEach(type => host.addEventListener(type, event => event.stopPropagation(), { passive: true }));
    document.body.appendChild(host);
    const root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    const $ = id => root.querySelector("#" + id);

    const style = document.createElement("style");
    style.textContent = AI_CHAT_RESET + AI_CHAT_CSS;
    root.appendChild(style);

    // Config priority (later wins):
    // defaults < window.AIChatConfig < <script data-*> < <div id="ai-chat-widget" data-*> < AIChat.init({...})
    const containerEl = document.getElementById("ai-chat-widget");
    const cfg = Object.assign({},
        CHAT_CONFIG,
        clean(window.AIChatConfig),
        configFromDataset(SCRIPT_EL && SCRIPT_EL.dataset),
        configFromDataset(containerEl && containerEl.dataset),
        clean(userConfig)
    );
    const BACKEND = cfg.backend || "";
    const SUPPORT_API = cfg.managedApi || "";
    const AGENT = cfg.agent || "Site Assistant";
    const AGENT_HTML = String(AGENT).replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const DOMAIN = cfg.domain || "";
    const COLOR = cfg.color || "#0d6efd";
    const ICON = cfg.icon || "";
    const LAUNCHER = cfg.launcher || "";
    const POWERED = cfg.poweredBy || "";
    // Only allow http(s) links for "Powered by"
    const POWERED_URL = /^https?:\/\//i.test(cfg.poweredByUrl || "") ? cfg.poweredByUrl.replace(/"/g, "&quot;") : "";
    const PROMPT = cfg.prompt || "";
    const API_URL = cfg.apiUrl || "";
    const TIMEOUT_MS = (parseInt(cfg.timeout, 10) || 180) * 1000;

    // Cookie helpers
    function getCookie(name) {
        try {
            const m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
            return m ? decodeURIComponent(m[1]) : "";
        } catch (e) { return ""; }
    }
    function setCookie(name, value, days) {
        try {
            const exp = new Date(Date.now() + days * 864e5).toUTCString();
            document.cookie = name + "=" + encodeURIComponent(value) + "; expires=" + exp + "; path=/; SameSite=Lax";
        } catch (e) {}
    }

    // Chat session cookies last 1 hour from the visitor's last page load or message
    const SESSION_DAYS = 1 / 24;

    // Per-visitor session id so the bot remembers the conversation after reload
    let SESSION_ID = getCookie("ai_chat_sid");
    if (!SESSION_ID) {
        SESSION_ID = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    }
    setCookie("ai_chat_sid", SESSION_ID, SESSION_DAYS);

    function buildPayload(text) {
        return JSON.stringify({
            message: text,
            domain: DOMAIN,
            userIP: userIP,
            sessionId: SESSION_ID,
            prompt: `Your name is ${AGENT}. Always introduce yourself as ${AGENT}; never mention the AI model behind you. Reply in the same language AND script the visitor writes in: if they write Urdu/Hindi in English letters (Roman Urdu), reply in Roman Urdu with English letters, never in Devanagari or Urdu script.

${PROMPT}`,
            apiUrl: API_URL
        });
    }
    
    // Greeting shown to a visitor with no chat yet ({agent} is replaced with the bot name)
    const GREETING = String(cfg.greeting || "Hi! 👋 I'm {agent}. How can I help you today?").replace(/\{agent\}/g, AGENT);
    // Open the chat by itself on the visitor's first visit to this website, or on every page load with "always"
    const AUTO_OPEN = cfg.autoOpen !== false && cfg.autoOpen !== "false";
    const AUTO_OPEN_ALWAYS = cfg.autoOpen === "always";
    
    let userIP = "unknown";

    // Fetch user IP (gives up after 3s so the chat history still loads)
    const ipReady = SUPPORT_API ? Promise.resolve() : Promise.race([
        fetch('https://api.ipify.org?format=json')
            .then(res => res.json())
            .then(data => {
                userIP = data.ip || "unknown";
                console.log("User IP detected:", userIP);
            })
            .catch(err => {
                console.log("Could not fetch IP:", err);
            }),
        new Promise(resolve => setTimeout(resolve, 3000))
    ]);

    // Chat history: saved per website + visitor IP so it survives a page reload
    const HISTORY_LIMIT = 50;
    function historyKey() {
        return "ai_chat_history:" + DOMAIN + ":" + userIP;
    }
    function loadHistory() {
        try { return JSON.parse(localStorage.getItem(historyKey()) || "[]"); } catch (e) { return []; }
    }
    function saveHistory(list) {
        try { localStorage.setItem(historyKey(), JSON.stringify(list.slice(-HISTORY_LIMIT))); } catch (e) {}
    }


    // helper: convert hex to rgb
    function hexToRgb(hex) {
        if (!hex) return { r: 13, g: 110, b: 253 };
        const clean = hex.replace('#', '').trim();
        const v = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
        const r = parseInt(v.substring(0,2), 16);
        const g = parseInt(v.substring(2,4), 16);
        const b = parseInt(v.substring(4,6), 16);
        return { r, g, b };
    }

    // helper: darken hex by percent (0-1)
    function darkenHex(hex, pct) {
        const { r, g, b } = hexToRgb(hex);
        const dr = Math.max(0, Math.round(r * (1 - pct)));
        const dg = Math.max(0, Math.round(g * (1 - pct)));
        const db = Math.max(0, Math.round(b * (1 - pct)));
        const toHex = n => n.toString(16).padStart(2, '0');
        return `#${toHex(dr)}${toHex(dg)}${toHex(db)}`;
    }

    // Check backend health before initializing the widget
    async function checkBackend() {
        if (!BACKEND) return false;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);

        // Try HEAD first, then fallback to GET
        try {
            let res = await fetch(BACKEND, { method: 'HEAD', mode: 'cors', signal: controller.signal, cache: 'no-store' });
            clearTimeout(timeout);
            if (res && res.ok) return true;
        } catch (e) {
            // HEAD might fail due to CORS or unsupported method; fallback below
        }

        // fallback to GET
        const controller2 = new AbortController();
        const timeout2 = setTimeout(() => controller2.abort(), 5000);
        try {
            const res2 = await fetch(BACKEND, { method: 'POST', mode: 'cors', signal: controller2.signal, cache: 'no-store' });
            clearTimeout(timeout2);
            return !!(res2 && res2.ok);
        } catch (e) {
            clearTimeout(timeout2);
            console.warn('Backend health check failed:', e);
            return false;
        }
    }

    // Initialize the widget only if backend is healthy
    async function initIfBackendAvailable() {
        if (SUPPORT_API) {
            initWidget();
            return;
        }
        const ok = await checkBackend();
        if (!ok) {
            console.warn('Chat backend not available — widget will not be shown.');
            return; // do not initialize widget
        }
        initWidget();
        // mark remaining todos completed
        try { 
            // best-effort update to todo list to mark tasks complete
            // (we don't fail if manage_todo_list is unavailable here)
        } catch (e) {}
    }

    // The rest of the widget initialization is wrapped in this function
    function initWidget() {

    // Create toggle button
    const toggleBtn = document.createElement("button");
    toggleBtn.id = "ai-chat-toggle";
    toggleBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><g id="SVGRepo_bgCarrier" stroke-width="0"></g><g id="SVGRepo_tracerCarrier" stroke-linecap="round" stroke-linejoin="round"></g><g id="SVGRepo_iconCarrier"> <path opacity="0.5" d="M12 23C18.0751 23 23 18.0751 23 12C23 5.92487 18.0751 1 12 1C5.92487 1 1 5.92487 1 12C1 13.7596 1.41318 15.4228 2.14781 16.8977C2.34303 17.2897 2.40801 17.7377 2.29483 18.1607L1.63966 20.6093C1.35525 21.6723 2.32772 22.6447 3.39068 22.3603L5.83932 21.7052C6.26233 21.592 6.71033 21.657 7.10228 21.8522C8.5772 22.5868 10.2404 23 12 23Z" fill="#ffffff"></path> <path d="M10.9 12.0004C10.9 12.6079 11.3925 13.1004 12 13.1004C12.6075 13.1004 13.1 12.6079 13.1 12.0004C13.1 11.3929 12.6075 10.9004 12 10.9004C11.3925 10.9004 10.9 11.3929 10.9 12.0004Z" fill="#ffffff"></path> <path d="M6.5 12.0004C6.5 12.6079 6.99249 13.1004 7.6 13.1004C8.20751 13.1004 8.7 12.6079 8.7 12.0004C8.7 11.3929 8.20751 10.9004 7.6 10.9004C6.99249 10.9004 6.5 11.3929 6.5 12.0004Z" fill="#ffffff"></path> <path d="M15.3 12.0004C15.3 12.6079 15.7925 13.1004 16.4 13.1004C17.0075 13.1004 17.5 12.6079 17.5 12.0004C17.5 11.3929 17.0075 10.9004 16.4 10.9004C15.7925 10.9004 15.3 11.3929 15.3 12.0004Z" fill="#ffffff"></path> </g></svg>`;//💬;
    // set CSS variables on :root so the whole widget follows user's color
    const accent = COLOR;
    const accent2 = darkenHex(accent, 0.12);
    const { r, g, b } = hexToRgb(accent);
    host.style.setProperty('--ai-accent', accent);
    host.style.setProperty('--ai-accent-2', accent2);
    host.style.setProperty('--ai-accent-rgb', `${r}, ${g}, ${b}`);
    host.style.setProperty('--ai-accent-shadow', `rgba(${r}, ${g}, ${b}, 0.4)`);
    host.style.setProperty('--ai-accent-shadow-weak', `rgba(${r}, ${g}, ${b}, 0.18)`);
    host.style.setProperty('--ai-accent-focus', `rgba(${r}, ${g}, ${b}, 0.12)`);

    toggleBtn.style.background = `linear-gradient(135deg, var(--ai-accent) 0%, var(--ai-accent-2) 100%)`;
    toggleBtn.setAttribute("aria-label", "Open chat");
    // A custom button image replaces the default icon and its round background
    if (LAUNCHER) {
        const launcherImg = document.createElement("img");
        launcherImg.src = LAUNCHER;
        launcherImg.alt = "";
        launcherImg.style.cssText = "width: 100%; height: 100%; object-fit: contain; filter: drop-shadow(0 6px 14px rgba(0,0,0,.18));";
        toggleBtn.replaceChildren(launcherImg);
        toggleBtn.style.background = "transparent";
        toggleBtn.style.boxShadow = "none";
        toggleBtn.style.borderRadius = "0";
        toggleBtn.style.padding = "0";
    }
    root.appendChild(toggleBtn);

    // Create a small badge that shows when the chat is hidden
    const badge = document.createElement('button');
    badge.id = 'ai-chat-badge';
    badge.type = 'button';
    badge.setAttribute('aria-label', `Open chat - ${AGENT} is here to help`);
    const badgeIcon = ICON ? `<img src="${ICON}" alt="${AGENT_HTML}" style="width: 18px; height: 18px;">` : '🤖';
    badge.innerHTML = `${badgeIcon} <span>${AGENT_HTML} is here to help</span>`;
    badge.style.display = 'block';  // Visible by default, but only shown with .visible
    root.appendChild(badge);

    // Create notification popup for new messages when chat is hidden
    const notification = document.createElement('div');
    notification.id = 'ai-chat-notification';
    notification.style.display = 'none';
    const notifIcon = ICON ? `<img src="${ICON}" alt="Agent" style="width: 20px; height: 20px;">` : '💬';
    notification.innerHTML = `
        <div style="display: flex; gap: 10px; align-items: center;">
            <span>${notifIcon}</span>
            <div>
                <strong id="ai-notif-name">${AGENT_HTML}</strong>
                <p id="ai-notif-text"></p>
            </div>
        </div>
    `;
    root.appendChild(notification);

    let badgeTimerInterval = null;
    let badgeHideTimeout = null;
    let hasUnreadMessage = false;

    function startBadgeReminder() {
        // Clear any existing timers
        if (badgeTimerInterval) clearInterval(badgeTimerInterval);
        if (badgeHideTimeout) clearTimeout(badgeHideTimeout);

        // Helper to show badge for 4 seconds
        function showBadge() {
            badge.style.display = 'block';
            badge.classList.remove('visible'); // Always reset
            // Force reflow to restart animation if needed
            void badge.offsetWidth;
            badge.classList.add('visible');
            if (badgeHideTimeout) clearTimeout(badgeHideTimeout);
            badgeHideTimeout = setTimeout(() => {
                badge.classList.remove('visible');
                // Only hide badge if chat is open or unread message exists
                if (chatContainer.style.display === 'flex' || hasUnreadMessage) {
                    badge.style.display = 'none';
                }
            }, 4000);
        }

        // Show badge every 10 seconds, visible for 4 seconds
        badgeTimerInterval = setInterval(() => {
            if (!hasUnreadMessage && chatContainer.style.display !== 'flex') {
                showBadge();
            }
        }, 15000);

        // Show badge immediately on start
        if (!hasUnreadMessage && chatContainer.style.display !== 'flex') {
            showBadge();
        }
    }

    function stopBadgeReminder() {
        if (badgeTimerInterval) clearInterval(badgeTimerInterval);
        if (badgeHideTimeout) clearTimeout(badgeHideTimeout);
        badge.classList.remove('visible');
        badge.style.display = 'none';
        hasUnreadMessage = false;
    }

    function updateBadgeVisibility() {
        const visible = chatContainer.style.display === 'flex';
        if (visible) {
            stopBadgeReminder();
        } else {
            badge.style.display = 'block';
            startBadgeReminder();
        }
    }

    // Open chat when clicking the badge
    badge.onclick = () => {
        chatContainer.style.display = 'flex';
        notification.style.display = 'none';
        updateBadgeVisibility();
    };

    // Close notification when clicking it
    notification.onclick = () => {
        chatContainer.style.display = 'flex';
        notification.style.display = 'none';
        updateBadgeVisibility();
    };

    // Create chat container
    const chatContainer = document.createElement("div");
    chatContainer.id = "ai-chat-container";
    chatContainer.innerHTML = `
        <div id="ai-chat-header">
            <span id="ai-header-name">${AGENT_HTML}</span>
            <div style="display: flex; gap: 2px;">
                <button id="ai-sound" type="button" title="Mute sounds" aria-label="Message sound" aria-pressed="true" hidden><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display: block;"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path id="ai-sound-off" d="M3 3l18 18" hidden/></svg></button>
                <button id="ai-download" type="button" title="Download transcript" aria-label="Download transcript" hidden><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display: block;"><path d="M12 3v12m0 0-5-5m5 5 5-5M4 19h16"/></svg></button>
                <button id="ai-mode-toggle">🌙</button>
            </div>
        </div>
        <div id="ai-chat-body"> <div id="ai-agent-profile-card" style="display: flex; flex-direction: column; align-items: center; padding: 24px 0 12px 0;">
            <div style="width: 64px; height: 64px; border-radius: 50%; background: var(--ai-accent-focus); display: flex; align-items: center; justify-content: center; margin-bottom: 10px;">
                ${ICON ? `<img src="${ICON}" alt="${AGENT_HTML}" style="width: 52px; height: 52px; border-radius: 50%; object-fit: cover;">` : '<span style="font-size: 38px; line-height: 1;">🤖</span>'}
            </div>
            <div style="font-weight: bold; font-size: 1.1em; margin-bottom: 4px; color: var(--ai-accent);">${AGENT_HTML}</div>
            ${POWERED ? `<div style="font-size: 0.95em; color: #888;">Powered by ${POWERED_URL ? `<a href="${POWERED_URL}" target="_blank" rel="noopener" style="color: var(--ai-accent); font-weight: 600; text-decoration: none;">${POWERED}</a>` : POWERED}</div>` : ''}
        </div></div>
        <div id="ai-chat-footer">
            <input type="text" id="ai-chat-input" placeholder="Ask anything...">
            <button id="ai-send-btn">Send</button>
        </div>
    `;
    root.appendChild(chatContainer);

    const chatBody = $("ai-chat-body");
    // Whenever the chat opens, from the button, a notification or by itself, show the latest message.
    let chatShown = false;
    new MutationObserver(() => {
        const shown = chatContainer.style.display === "flex";
        if (shown && !chatShown) requestAnimationFrame(() => { chatBody.scrollTop = chatBody.scrollHeight; });
        chatShown = shown;
    }).observe(chatContainer, { attributes: true, attributeFilter: ["style"] });
    const chatInput = $("ai-chat-input");
    const sendBtn = $("ai-send-btn");
    const modeToggle = $("ai-mode-toggle");

    // Toggle chat open/close
    toggleBtn.onclick = () => {
        const isOpening = chatContainer.style.display !== "flex";
        chatContainer.style.display = isOpening ? "flex" : "none";
        
        updateBadgeVisibility();
        notification.style.display = 'none';
    };

    // Dark/Light mode toggle
    modeToggle.onclick = () => {
        chatContainer.classList.toggle("dark");
        chatBody.classList.toggle("dark");
        chatInput.classList.toggle("dark");
        $("ai-chat-footer").classList.toggle("dark");
        $("ai-chat-header").classList.toggle("dark");
    };

    // Messages shown in this page view; merged into saved history once it has loaded
    let chatHistory = [];
    let historyLoaded = false;

    function rememberMessage(text, sender) {
        // Don't keep error/status messages
        if (text.startsWith("❌") || text === "Server Error Retry") return;
        chatHistory.push({ text: text, sender: sender });
        if (historyLoaded) saveHistory(chatHistory);
    }

    // Restore earlier messages after a reload
    if (!SUPPORT_API) ipReady.then(() => {
        const saved = loadHistory();
        const newThisPage = chatHistory;
        const firstNew = chatBody.querySelector(".ai-msg");
        saved.forEach(m => {
            const el = renderMessage(m.text, m.sender, false);
            chatBody.insertBefore(el, firstNew);
        });
        chatHistory = saved.concat(newThisPage);
        historyLoaded = true;
        saveHistory(chatHistory);
        chatBody.scrollTop = chatBody.scrollHeight;

        // No chat yet: greet the visitor. On the first visit (no cookie) also open the chat.
        if (chatHistory.length === 0) {
            const firstVisit = !getCookie("ai_chat_greeted");
            setCookie("ai_chat_greeted", "1", 30);
            setTimeout(() => {
                if (firstVisit && AUTO_OPEN && chatContainer.style.display !== "flex") {
                    chatContainer.style.display = "flex";
                    notification.style.display = "none";
                    updateBadgeVisibility();
                }
                if (chatHistory.length === 0) appendMessage(GREETING, "bot");
            }, 1000);
        }
    });

    // Append message with optional typing animation
    function appendMessage(text, sender, isTyping = false) {
        const div = renderMessage(text, sender, isTyping);
        chatBody.appendChild(div);
        chatBody.scrollTop = chatBody.scrollHeight;
        if (!isTyping) rememberMessage(text, sender);
        return div;
    }

    // Turns addresses, emails and phone numbers in a message into links.
    function linkTokens(text) {
        const parts = [];
        let last = 0;
        const pattern = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)|([\w.%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})|\b((?:[a-z0-9-]+\.)+(?:com|net|org|io|co|pk|dev|app|ai|me|info|biz|us|uk|in|ae|sa|ca|au|store|shop|online|site|tech)\b(?:\/[^\s<>"']*)?)|((?:\+|\b0)\d[\d\s().-]{7,18}\d)/gi;
        for (const match of text.matchAll(pattern)) {
            let [whole, label, markdownUrl, url, email, domain, phone] = match;
            let href;
            if (markdownUrl) href = markdownUrl;
            else if (url || domain) {
                // Keep sentence punctuation after an address out of the link.
                const trail = (url || domain).match(/[.,;:!?)\]]+$/)?.[0] || "";
                label = (url || domain).slice(0, (url || domain).length - trail.length);
                whole = whole.slice(0, whole.length - trail.length);
                href = /^https?:/i.test(label) ? label : "https://" + label;
            } else if (email) {
                label = email;
                href = "mailto:" + email;
            } else if (phone) {
                const digits = phone.replace(/\D/g, "");
                if (digits.length < 10 || digits.length > 15) continue;
                label = phone;
                href = "tel:" + (phone.trim().startsWith("+") ? "+" : "") + digits;
            }
            if (match.index > last) parts.push({ text: text.slice(last, match.index) });
            parts.push({ text: label, href });
            last = match.index + whole.length;
        }
        if (last < text.length) parts.push({ text: text.slice(last) });
        return parts;
    }

    function escapeHTML(value) {
        return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    function renderMessage(text, sender, isTyping) {
        const div = document.createElement("div");
        div.className = "ai-msg " + sender;
        if (isTyping) {
            div.classList.add("typing");
        }
        if (sender === "bot" && chatContainer.classList.contains("dark")) {
            div.classList.add("dark");
        }
        // Links for addresses, emails and phones, then markdown bold and line breaks
        const formatted = linkTokens(String(text)).map(part => part.href
            ? '<a href="' + escapeHTML(part.href) + '"' + (/^https?:/i.test(part.href) ? ' target="_blank" rel="noopener noreferrer"' : "") +
                ' style="color: inherit; text-decoration: underline; overflow-wrap: anywhere;">' + escapeHTML(part.text) + "</a>"
            : escapeHTML(part.text))
            .join("")
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\n/g, "<br>");
        div.innerHTML = formatted;
        if (isTyping) {
            // Add typing animation dots
            div.innerHTML += '<span class="typing-dots"><span></span><span></span><span></span></span>';
        }
        return div;
    }

    // Send message
    function sendMessage() {
        const text = chatInput.value.trim();
        if (!text) return;
        appendMessage(text, "user");
        chatInput.value = "";

        const typingMsg = appendMessage("Typing", "bot", true);
        let deepThinkingTimeout = null;
        let isDeepThinking = false;

        // Increase timeout since n8n takes time
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

        // Build URL with query parameters
        const url = new URL(BACKEND);

        console.log("Sending request to:", url.toString());

        // Show "Deep Thinking..." after 10 seconds
        deepThinkingTimeout = setTimeout(() => {
            if (typingMsg.parentElement) {
                typingMsg.innerHTML = '<em>Deep Thinking...</em><span class="typing-dots"><span></span><span></span><span></span></span>';
                isDeepThinking = true;
            }
        }, 10000);

        fetch(url.toString(), {
            method: "POST",
            signal: controller.signal,
            mode: 'cors',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            },
            body: buildPayload(text)
        })
            .then(res => {
                clearTimeout(deepThinkingTimeout);
                clearTimeout(timeoutId);
                console.log("Response status:", res.status);

                if (!res.ok) {
                    throw new Error(`HTTP error! status: ${res.status}`);
                }

                return res.text();
            })
            .then(data => {
                console.log("Response data:", data);
                
                const typingEl = chatBody.querySelector(".ai-msg.bot:last-child");
                if (typingEl && typingEl.classList.contains("typing")) {
                    typingEl.remove();
                }

                let reply = "";

                // Handle empty response - n8n might still be processing
                if (!data || data.trim() === '') {
                    console.log("Empty response - n8n might still be processing, waiting...");
                    
                    // Wait 2 seconds and try again
                    setTimeout(() => {
                        console.log("Retrying...");
                        fetch(url.toString(), {
                            method: "POST",
                            mode: 'cors',
                            headers: {
                                'Accept': 'application/json',
                                'Content-Type': 'application/json'
                            },
                            body: buildPayload(text)
                        })
                        .then(res => res.text())
                        .then(retryData => {
                            console.log("Retry response data:", retryData);
                            
                            const retryTypingEl = chatBody.querySelector(".ai-msg.bot:last-child");
                            if (retryTypingEl && retryTypingEl.classList.contains("typing")) {
                                retryTypingEl.remove();
                            }
                            
                            if (!retryData || retryData.trim() === '') {
                                appendMessage("Server Error Retry", "bot");
                            } else {
                                try {
                                    const parsed = JSON.parse(retryData);
                                    const retryReply = parsed.output || parsed.answer || parsed.myField || parsed.message || parsed.text || JSON.stringify(parsed);
                                    appendMessage(retryReply, "bot");
                                } catch {
                                    appendMessage(retryData, "bot");
                                }
                            }
                        })
                        .catch(err => {
                            console.error("Retry error:", err);
                            appendMessage("Server Error Retry", "bot");
                        });
                    }, 2000);
                } else {
                    // Try JSON first
                    try {
                        const parsed = JSON.parse(data);
                        console.log("Parsed JSON:", parsed);
                        
                        // Handle array response
                        if (Array.isArray(parsed)) {
                            const first = parsed[0];
                            reply = first?.output || first?.answer || first?.myField || 
                                    first?.message || 
                                    first?.text || 
                                    first?.output ||
                                    first?.body ||
                                    first?.response ||
                                    JSON.stringify(first);
                        } else {
                            // Handle object response - try all possible n8n field names
                            reply = parsed.output || parsed.answer || parsed.myField || 
                                    parsed.message || 
                                    parsed.text || 
                                    parsed.output || 
                                    parsed.result ||
                                    parsed.body ||
                                    parsed.response ||
                                    parsed.data ||
                                    parsed.content ||
                                    JSON.stringify(parsed, null, 2);
                        }
                    } catch (e) {
                        console.log("Not JSON, treating as plain text");
                        // If not JSON, treat as plain text
                        reply = data;
                    }
                    
                    appendMessage(reply, "bot");
                    
                    // Show notification if chat is hidden
                    const isChatHidden = chatContainer.style.display !== 'flex';
                    if (isChatHidden) {
                        hasUnreadMessage = true;
                        badge.classList.remove('visible');  // Hide badge when message arrives
                        const preview = reply.replace(/<br>/g, ' ').substring(0, 60);
                        $('ai-notif-text').textContent = preview + (reply.length > 60 ? '...' : '');
                        notification.style.display = 'block';
                    }
                }
            })
            .catch(err => {
                clearTimeout(deepThinkingTimeout);
                clearTimeout(timeoutId);
                console.error("Error:", err);
                
                const typingEl = chatBody.querySelector(".ai-msg.bot:last-child");
                if (typingEl && typingEl.classList.contains("typing")) {
                    typingEl.remove();
                }

                if (err.name === 'AbortError') {
                    appendMessage("❌ Request timeout. Endpoint took too long to respond.", "bot");
                } else {
                    appendMessage("❌ Error: " + err.message, "bot");
                }
            });

    }

    // Soft two-note chime for incoming messages. Browsers only allow audio after the visitor has
    // clicked or typed on the page, so the audio context is unlocked on the first interaction.
    const SOUND_KEY = "ai_chat_sound";
    let soundOn = true;
    try { soundOn = localStorage.getItem(SOUND_KEY) !== "off"; } catch (e) {}
    let audio;
    function unlockAudio() {
        try {
            audio = audio || new (window.AudioContext || window.webkitAudioContext)();
            if (audio.state === "suspended") audio.resume();
        } catch (e) {}
    }
    unlockAudio();
    ["pointerdown", "keydown", "touchstart"].forEach(type =>
        document.addEventListener(type, unlockAudio, { once: true, capture: true, passive: true }));
    function chime() {
        if (!soundOn || !audio || audio.state !== "running") return;
        const now = audio.currentTime;
        [[880, 0], [1320, 0.12]].forEach(([frequency, start]) => {
            const tone = audio.createOscillator();
            const volume = audio.createGain();
            tone.type = "sine";
            tone.frequency.value = frequency;
            volume.gain.setValueAtTime(0.0001, now + start);
            volume.gain.exponentialRampToValueAtTime(0.18, now + start + 0.02);
            volume.gain.exponentialRampToValueAtTime(0.0001, now + start + 0.35);
            tone.connect(volume).connect(audio.destination);
            tone.start(now + start);
            tone.stop(now + start + 0.4);
        });
    }

    function managedChat() {
        const soundButton = $("ai-sound");
        function showSound() {
            soundButton.setAttribute("aria-pressed", String(soundOn));
            soundButton.title = soundOn ? "Mute sounds" : "Turn sounds on";
            $("ai-sound-off").toggleAttribute("hidden", soundOn);
        }
        soundButton.hidden = false;
        showSound();
        soundButton.onclick = () => {
            soundOn = !soundOn;
            try { localStorage.setItem(SOUND_KEY, soundOn ? "on" : "off"); } catch (e) {}
            showSound();
            unlockAudio();
            chime();
        };
        const cookie = "ai_support_sid_" + cfg.chatbotId;
        let session = getCookie(cookie);
        if (!/^[a-f0-9-]{36}$/i.test(session)) session = crypto.randomUUID();
        setCookie(cookie, session, SESSION_DAYS);
        const status = document.createElement("div");
        status.setAttribute("role", "status");
        status.className = "ai-live-status";
        $("ai-chat-header").after(status);
        chatInput.maxLength = 4000;
        status.textContent = "Connecting to support…";
        let revision = -1;
        let shown = 0;
        let greeting;
        let sending = false;
        let retry;
        let typing;
        let typingLabel = "";
        let rating;
        let opened = false;
        const REALTIME = cfg.realtime;
        // Buttons for the admin's quick replies; the server answers them from the database.
        const quick = document.createElement("div");
        quick.id = "ai-quick-replies";
        quick.hidden = true;
        for (const label of Array.isArray(cfg.quickReplies) ? cfg.quickReplies : []) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label;
            button.onclick = () => {
                chatInput.value = label;
                sendManaged();
            };
            quick.appendChild(button);
        }
        $("ai-chat-footer").before(quick);

        // Proactive messages replace the greeting: the first appears when the page loads and each
        // next one its delay after the previous, across page loads, until the visitor writes.
        // They are saved with the visitor's first message.
        const NUDGES = Array.isArray(cfg.nudges) ? cfg.nudges : [];
        const nudgeKey = "ai_nudges_" + cfg.chatbotId + "_" + session;
        const introBubbles = [];
        const nudgeTimers = [];
        let visit;
        try { visit = JSON.parse(localStorage.getItem(nudgeKey) || "null"); } catch (e) {}
        if (typeof visit?.start !== "number" || !Array.isArray(visit.shown)) visit = { start: Date.now(), shown: [] };
        function saveVisit() {
            try { localStorage.setItem(nudgeKey, JSON.stringify(visit)); } catch (e) {}
        }
        function showNudge(nudge, notify) {
            const text = String(nudge.text).replace(/\{agent\}/g, AGENT);
            const bubble = renderMessage(text, "bot", false);
            introBubbles.push(bubble);
            chatBody.appendChild(bubble);
            chatBody.scrollTop = chatBody.scrollHeight;
            if (notify && chatContainer.style.display !== "flex") {
                hasUnreadMessage = true;
                $("ai-notif-name").textContent = AGENT;
                $("ai-notif-text").textContent = text.slice(0, 60) + (text.length > 60 ? "…" : "");
                notification.style.display = "block";
            }
        }
        function startNudges() {
            saveVisit();
            for (const item of visit.shown) {
                const nudge = NUDGES.find(entry => entry.id === item.id);
                if (nudge) showNudge(nudge, false);
            }
            let due = visit.start;
            NUDGES.forEach((nudge, index) => {
                if (index) due += nudge.delay * 1000;
                if (visit.shown.some(item => item.id === nudge.id)) return;
                const wait = due - Date.now();
                // Skip messages that fell due while the visitor was away from the website.
                if (wait < -30000) return;
                nudgeTimers.push(setTimeout(() => {
                    if (revision !== 0 || sending) return;
                    visit.shown.push({ id: nudge.id, at: new Date().toISOString() });
                    saveVisit();
                    showNudge(nudge, true);
                    chime();
                }, Math.max(0, wait)));
            });
        }
        function stopNudges() {
            nudgeTimers.forEach(clearTimeout);
            try { localStorage.removeItem(nudgeKey); } catch (e) {}
        }
        const assistant = { name: AGENT, avatar: ICON };
        const defaultAgent = { name: "Support agent" };

        function presenceCard(actor, kind) {
            const element = document.createElement("div");
            element.className = "ai-presence-event";
            const avatar = document.createElement(actor.avatar ? "img" : "span");
            avatar.className = "ai-presenter-avatar";
            if (actor.avatar) {
                avatar.src = actor.avatar;
                avatar.alt = "";
            } else {
                avatar.textContent = actor.name.slice(0, 1).toUpperCase();
                avatar.setAttribute("aria-hidden", "true");
            }
            const name = document.createElement("strong");
            name.textContent = actor.name;
            const label = document.createElement("span");
            label.textContent = kind === "left" ? "Left the chat" : "Joined the chat";
            element.append(avatar, name, label);
            return element;
        }

        function showTyping(name) {
            if (name === typingLabel && (!name || typing?.isConnected)) return;
            typing?.remove();
            typingLabel = name;
            if (!name) return;
            typing = renderMessage(name + " is typing", "bot", true);
            typing.setAttribute("role", "status");
            typing.classList.add("ai-managed-typing");
            chatBody.appendChild(typing);
            chatBody.scrollTop = chatBody.scrollHeight;
        }

        // Saves the conversation shown to the visitor as a plain text file.
        let transcript = [];
        const download = $("ai-download");
        download.onclick = () => {
            const name = message => message.role === "visitor" ? "You"
                : message.actor?.name || (message.role === "agent" ? defaultAgent.name : message.role === "ai" ? assistant.name : "");
            const lines = transcript.map(message => {
                const time = message.at ? new Date(message.at).toLocaleString() : "";
                const text = message.events?.length
                    ? message.events.map(event => event.actor.name + (event.kind === "left" ? " left the chat" : " joined the chat")).join(", ")
                    : message.text;
                const who = name(message);
                return "[" + time + "] " + (who ? who + ": " : "") + text;
            });
            // Windows line endings so the file reads correctly in Notepad too.
            const text = "Chat with " + AGENT + " - " + location.host + "\r\nDownloaded " + new Date().toLocaleString() +
                "\r\n\r\n" + lines.join("\r\n\r\n") + "\r\n";
            const file = new Blob([text], { type: "text/plain;charset=utf-8" });
            const link = document.createElement("a");
            link.href = URL.createObjectURL(file);
            link.download = "chat-transcript-" + new Date().toISOString().slice(0, 10) + ".txt";
            root.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        };

        function showMessage(message) {
            const events = message.events;
            if (events?.length) {
                for (const event of events) chatBody.appendChild(presenceCard(event.actor, event.kind));
                return;
            }
            if (message.role === "system" && message.text === "A support agent joined the chat.") {
                chatBody.appendChild(presenceCard(defaultAgent, "joined"));
                return;
            }
            if (message.role === "system" && message.text === "The AI assistant is available again.") {
                chatBody.appendChild(presenceCard(assistant, "joined"));
                return;
            }
            const bubble = renderMessage(message.text, message.role === "visitor" ? "user" : "bot", false);
            if (message.role === "agent" || message.role === "ai") {
                const name = document.createElement("strong");
                name.className = "ai-presenter-name";
                name.textContent = message.actor?.name || (message.role === "agent" ? defaultAgent.name : assistant.name);
                bubble.prepend(name);
            }
            chatBody.appendChild(bubble);
        }

        function pageMeta() {
            let timezone = "";
            try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
            return encodeURIComponent(JSON.stringify({
                url: location.href.slice(0, 1000), title: document.title.slice(0, 200), referrer: document.referrer.slice(0, 1000),
                language: navigator.language || "", timezone, screen: screen.width + "x" + screen.height
            }));
        }

        async function request(payload) {
            const response = await fetch(SUPPORT_API, {
                method: payload ? "POST" : "GET",
                headers: { "X-Chat-Session": session, "X-Chat-Meta": pageMeta(), ...(payload && { "Content-Type": "application/json" }) },
                body: payload && JSON.stringify(payload),
                signal: AbortSignal.timeout(10000)
            });
            const result = await response.json();
            if (!response.ok) {
                throw Object.assign(new Error(result.error || "Chat is temporarily unavailable."), { confirmed: true });
            }
            return result;
        }

        function ratingCard() {
            const card = document.createElement("div");
            card.className = "ai-rating";
            const label = document.createElement("span");
            label.textContent = "How was your chat?";
            const stars = document.createElement("div");
            for (let value = 1; value <= 5; value++) {
                const star = document.createElement("button");
                star.type = "button";
                star.textContent = "\u2605";
                star.setAttribute("aria-label", value + (value > 1 ? " stars" : " star"));
                star.onclick = async () => {
                    stars.querySelectorAll("button").forEach((item, index) => { item.disabled = true; item.classList.toggle("on", index < value); });
                    try {
                        await request({ rating: value });
                        label.textContent = "Thanks for your feedback!";
                    } catch (error) {
                        label.textContent = error.message;
                        stars.querySelectorAll("button").forEach(item => { item.disabled = false; });
                    }
                };
                stars.appendChild(star);
            }
            card.append(label, stars);
            return card;
        }

        function showRating(chat) {
            const wanted = chat.status === "closed" && !chat.rating && chat.messages.some(message => message.role === "visitor");
            if (wanted && !rating?.isConnected) {
                rating = ratingCard();
                chatBody.appendChild(rating);
                chatBody.scrollTop = chatBody.scrollHeight;
            } else if (!wanted && chat.status !== "closed") {
                rating?.remove();
                rating = undefined;
            }
        }

        // Minimal Supabase Realtime client: joins this conversation's broadcast topic so new
        // replies arrive instantly. Polling continues slowly as a fallback.
        let socket;
        let socketTopic = "";
        let socketReady = false;
        let socketRef = 0;
        let heartbeat;
        function connect(topic) {
            if (!REALTIME?.url || !REALTIME?.key || !topic || socketTopic === topic || typeof WebSocket === "undefined") return;
            socketTopic = topic;
            const url = REALTIME.url.replace(/^http/, "ws") + "/realtime/v1/websocket?apikey=" + encodeURIComponent(REALTIME.key) + "&vsn=1.0.0";
            try { socket = new WebSocket(url); } catch (e) { socketTopic = ""; return; }
            socket.onopen = () => {
                socket.send(JSON.stringify({
                    topic: "realtime:" + topic, event: "phx_join", ref: String(++socketRef),
                    payload: { config: { broadcast: { self: false }, presence: { key: "" }, private: false } }
                }));
                clearInterval(heartbeat);
                heartbeat = setInterval(() => socket.readyState === 1 &&
                    socket.send(JSON.stringify({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(++socketRef) })), 25000);
            };
            socket.onmessage = event => {
                let message;
                try { message = JSON.parse(event.data); } catch (e) { return; }
                if (message.event === "phx_reply" && message.topic === "realtime:" + topic) socketReady = message.payload?.status === "ok";
                if (message.event === "broadcast" && message.payload?.event === "update") refresh();
            };
            socket.onclose = () => {
                socketReady = false;
                clearInterval(heartbeat);
                const retryTopic = socketTopic;
                socketTopic = "";
                setTimeout(() => connect(retryTopic), 5000);
            };
        }

        let lastTyping = 0;
        chatInput.addEventListener("input", () => {
            const value = chatInput.value.trim();
            if (!value || !socketReady || Date.now() - lastTyping < 1500) return;
            lastTyping = Date.now();
            socket.send(JSON.stringify({
                topic: "realtime:" + socketTopic, event: "broadcast", ref: String(++socketRef),
                payload: { type: "broadcast", event: "visitor_typing", payload: { text: value.slice(0, 300) } }
            }));
        });

        function show(chat) {
            if (chat.channel) connect(chat.channel);
            if (chat.revision < revision) return;
            if (chat.revision === 0 && revision === -1) {
                if (NUDGES.length) startNudges();
                else {
                    greeting = renderMessage(GREETING, "bot", false);
                    chatBody.appendChild(greeting);
                }
                if (AUTO_OPEN && !getCookie("ai_support_greeted_" + cfg.chatbotId)) opened = true;
                setCookie("ai_support_greeted_" + cfg.chatbotId, "1", 30);
            }
            if (revision === -1 && (opened || AUTO_OPEN_ALWAYS)) {
                chatContainer.style.display = "flex";
                updateBadgeVisibility();
            }
            revision = chat.revision;
            const live = chat.mode === "human";
            const active = live ? chat.agent || defaultAgent : assistant;
            const headerName = $("ai-header-name");
            if (headerName.textContent !== active.name) headerName.textContent = active.name;
            const statusText = chat.status === "closed" ? "Conversation closed · Send a message to start again"
                : live ? "Live support · " + active.name
                : chat.aiEnabled === false ? "Waiting for support" : "AI assistant";
            if (status.textContent !== statusText) status.textContent = statusText;
            if (chat.messages.length > shown) {
                greeting?.remove();
                introBubbles.forEach(bubble => bubble.remove());
                typing?.remove();
                // Chime once for replies that arrive while the visitor is here, not for history loaded with the page.
                if (shown > 0 && chat.messages.slice(shown).some(message => ["agent", "ai"].includes(message.role))) chime();
                for (const message of chat.messages.slice(shown)) {
                    showMessage(message);
                    if (shown > 0 && ["agent", "ai"].includes(message.role) && chatContainer.style.display !== "flex") {
                        hasUnreadMessage = true;
                        $("ai-notif-name").textContent = message.actor?.name || active.name;
                        $("ai-notif-text").textContent = message.text.slice(0, 60);
                        notification.style.display = "block";
                    }
                }
                shown = chat.messages.length;
                chatBody.scrollTop = chatBody.scrollHeight;
            }
            showTyping(live ? chat.typingAgent?.name || "" : chat.pending && chat.aiEnabled !== false ? assistant.name : "");
            showRating(chat);
            transcript = chat.messages;
            if (download.hidden !== !transcript.length) download.hidden = !transcript.length;
            const quickHidden = !quick.childElementCount || live;
            if (quick.hidden !== quickHidden) quick.hidden = quickHidden;
        }

        let pollTimer;
        let polling = false;
        async function refresh() {
            if (polling) return;
            polling = true;
            clearTimeout(pollTimer);
            try {
                show(await request());
            } catch {
                showTyping("");
                status.textContent = "Reconnecting to support…";
            } finally {
                polling = false;
                // Poll quickly only while realtime is down or a reply is pending.
                pollTimer = setTimeout(refresh, socketReady && !typingLabel ? 25000 : 2500);
            }
        }
        refresh();

        async function sendManaged() {
            const text = chatInput.value.trim();
            if (!text || sending) return;
            sending = true;
            setCookie(cookie, session, SESSION_DAYS);
            sendBtn.disabled = true;
            retry = retry?.text === text ? retry : { text, id: crypto.randomUUID() };
            // A new chat starts with the greeting and the proactive messages the visitor saw.
            const intro = revision === 0 && (NUDGES.length ? visit.shown
                : [{ id: "greeting", at: new Date(visit.start).toISOString() }]);
            try {
                show(await request(intro ? { ...retry, intro } : retry));
                retry = undefined;
                if (intro) stopNudges();
                if (chatInput.value.trim() === text) chatInput.value = "";
            } catch (error) {
                const message = error.confirmed ? error.message : "Message delivery could not be confirmed. Press Send to retry.";
                chatBody.appendChild(renderMessage(message, "bot", false));
                chatBody.scrollTop = chatBody.scrollHeight;
            } finally {
                sending = false;
                sendBtn.disabled = false;
            }
        }
        return sendManaged;
    }

    const send = SUPPORT_API ? managedChat() : sendMessage;
    sendBtn.onclick = send;
    chatInput.addEventListener("keypress", (e) => {
        if (e.key === "Enter") send();
    });

    }

    // start health check and init
    initIfBackendAvailable();

}

function whenReady(fn) {
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", fn);
    } else {
        fn();
    }
}

async function startWidget(config) {
    const widget = document.getElementById("ai-chat-widget");
    // Tag managers copy only the src of a script tag and drop data-* attributes, so the ID can also
    // travel in the address: chatbot.js?id=…
    let fromSrc = {};
    try { fromSrc = clean({ chatbotId: new URL(SCRIPT_EL.src).searchParams.get("id") }); } catch (e) {}
    const options = Object.assign({}, fromSrc, clean(window.AIChatConfig), configFromDataset(SCRIPT_EL?.dataset),
        configFromDataset(widget?.dataset), clean(config));
    if (!options.chatbotId) {
        if (options.supportBackend) {
            console.warn("Managed chat requires a chatbot ID from the support dashboard.");
            return;
        }
        aiChatInit(config);
        return;
    }
    try {
        const base = options.supportBackend || new URL(SCRIPT_EL.src).origin;
        const api = new URL(base.replace(/\/$/, "") + "/api/chat", location.href);
        api.searchParams.set("bot", options.chatbotId);
        const settings = new URL(api);
        settings.searchParams.set("settings", "1");
        const response = await fetch(settings, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error("Widget settings unavailable.");
        aiChatInit({ ...options, ...await response.json(), managedApi: api.href });
    } catch {
        console.warn("Could not load chatbot settings. Check the chatbot ID and website origin.");
    }
}

// Public API: AIChat.init({ chatbotId: "…", supportBackend: "…", ... })
window.AIChat = {
    init: function (config) {
        whenReady(function () { startWidget(config); });
    }
};

// Auto-start unless the page asked to start it manually with AIChat.init()
const manual = (SCRIPT_EL && SCRIPT_EL.dataset.auto === "false") ||
    (window.AIChatConfig && window.AIChatConfig.autoInit === false);
if (!manual) {
    whenReady(function () { startWidget(); });
}

})();
