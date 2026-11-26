"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const roles = { visitor: "Visitor", ai: "AI assistant", agent: "Support agent", system: "Chat status" };
const time = new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" });

async function api(path, data) {
    const response = await fetch(path, {
        method: data ? "POST" : "GET",
        headers: data ? { "Content-Type": "application/json" } : {},
        body: data ? JSON.stringify(data) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(15000)
    });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || "Request failed."), { status: response.status });
    return result;
}

function Login({ onLogin }) {
    const [email, setEmail] = useState("");
    const [sent, setSent] = useState(false);
    const [token, setToken] = useState("");
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const [resendAt, setResendAt] = useState(0);
    const [now, setNow] = useState(0);
    const countdown = Math.max(0, Math.ceil((resendAt - now) / 1000));

    useEffect(() => {
        if (!countdown) return;
        const timer = setTimeout(() => setNow(Date.now()), 1000);
        return () => clearTimeout(timer);
    }, [countdown, now]);

    async function action(name) {
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            const result = await api("/api/auth", { action: name, email, token });
            if (name === "verify") onLogin(result.email);
            else {
                const stamp = Date.now();
                setSent(true);
                setToken("");
                setNow(stamp);
                setResendAt(stamp + 60000);
                setNotice("If this email has support access, check your inbox for a sign-in code.");
            }
        } catch (problem) {
            setError(problem.message);
        } finally {
            setBusy(false);
        }
    }

    return <section className="login-card" aria-labelledby="login-title">
        <a className="subtle-link" href="/">Open visitor demo</a>
        <h1 id="login-title">{sent ? "Enter your code" : "Sign in to Support"}</h1>
        <p>{sent ? email : "Use your work email to receive a one-time sign-in code."}</p>
        <form onSubmit={event => { event.preventDefault(); action(sent ? "verify" : "send"); }}>
            {sent ? <>
                <label htmlFor="otp">Email code</label>
                <input key="otp" id="otp" autoFocus autoComplete="one-time-code" inputMode="numeric" value={token}
                    onChange={event => setToken(event.target.value.replace(/\D/g, "").slice(0, 10))}
                    pattern="[0-9]{6,10}" required />
            </> : <>
                <label htmlFor="email">Work email</label>
                <input key="email" id="email" autoComplete="email" type="email" maxLength={254}
                    value={email} onChange={event => setEmail(event.target.value)} required />
            </>}
            <button className="primary" type="submit" disabled={busy}>{sent ? "Verify and sign in" : "Email me a code"}</button>
            {notice && <p className="form-notice" role="status">{notice}</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
        </form>
        {sent && <div className="login-options">
            <button type="button" className="secondary" disabled={busy} onClick={() => { setSent(false); setError(""); setNotice(""); }}>Change email</button>
            <button type="button" className="secondary" disabled={busy || Boolean(countdown)} onClick={() => action("send")}>
                {countdown ? `Resend in ${countdown}s` : "Resend code"}
            </button>
        </div>}
    </section>;
}

function Inbox({ email, onLogout }) {
    const [conversations, setConversations] = useState([]);
    const [selected, setSelected] = useState("");
    const [thread, setThread] = useState(null);
    const [filter, setFilter] = useState("all");
    const [text, setText] = useState("");
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState("Connecting…");
    const [error, setError] = useState("");
    const messages = useRef(null);
    const retry = useRef(null);
    const current = thread?.id === selected ? thread : null;

    useEffect(() => {
        let active = true;
        let timer;
        async function poll() {
            try {
                const result = await api("/api/support");
                if (!active) return;
                setConversations(result.conversations);
                setStatus("Connected");
            } catch (problem) {
                if (!active) return;
                if ([401, 403].includes(problem.status)) return onLogout();
                setStatus("Reconnecting…");
            }
            if (active) timer = setTimeout(poll, 3000);
        }
        poll();
        return () => { active = false; clearTimeout(timer); };
    }, [onLogout]);

    useEffect(() => {
        if (!selected) return;
        let active = true;
        let timer;
        async function poll() {
            try {
                const snapshot = await api("/api/support/" + selected);
                if (active) setThread(previous => previous?.id === selected && previous.revision > snapshot.revision ? previous : snapshot);
            } catch (problem) {
                if (!active) return;
                if ([401, 403].includes(problem.status)) return onLogout();
                setError(problem.message);
            }
            if (active) timer = setTimeout(poll, 2000);
        }
        poll();
        return () => { active = false; clearTimeout(timer); };
    }, [selected, onLogout]);

    useLayoutEffect(() => {
        if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
    }, [current?.id, current?.revision]);

    async function signOut() {
        setBusy(true);
        setError("");
        try {
            await api("/api/auth", { action: "logout" });
            onLogout();
        } catch (problem) {
            setError(problem.message);
        } finally {
            setBusy(false);
        }
    }

    async function act(action) {
        if (busy || !current) return;
        const content = text.trim();
        if (action === "reply" && !content) return;
        setBusy(true);
        setError("");
        try {
            let data = {};
            if (action === "reply") {
                if (retry.current?.text !== content) retry.current = { id: crypto.randomUUID(), text: content };
                data = retry.current;
            }
            const snapshot = await api(`/api/support/${selected}/${action}`, data);
            setThread(previous => previous?.id === selected && previous.revision > snapshot.revision ? previous : snapshot);
            setConversations(items => items.map(item => item.id === selected && item.revision < snapshot.revision ? {
                ...item, mode: snapshot.mode, revision: snapshot.revision, preview: snapshot.messages.at(-1)?.text
            } : item));
            if (action === "reply") {
                setText("");
                retry.current = null;
            }
        } catch (problem) {
            if ([401, 403].includes(problem.status)) onLogout();
            else setError(problem.message);
        } finally {
            setBusy(false);
        }
    }

    const visible = conversations.filter(chat => filter === "all" || chat.mode === filter);
    return <>
        <header className="masthead">
            <h1>Support Inbox</h1>
            <div className="account"><span>{email}</span><button type="button" onClick={signOut} disabled={busy}>Sign out</button></div>
        </header>
        <main>
            <aside aria-label="Conversations">
                <div className="thread-header"><label htmlFor="filter">Conversations</label><small role="status">{status}</small></div>
                <select id="filter" value={filter} onChange={event => setFilter(event.target.value)}>
                    <option value="all">All conversations</option>
                    <option value="ai">AI assistant</option>
                    <option value="human">Live support</option>
                </select>
                <ul id="conversations">
                    {visible.map(chat => <li key={chat.id}>
                        <button type="button" aria-pressed={chat.id === selected} disabled={busy} onClick={() => {
                            if (selected === chat.id) return;
                            setSelected(chat.id); setText(""); setError(""); retry.current = null;
                        }}>
                            {chat.site} · {chat.id.slice(0, 8)}
                            <small>{chat.mode === "human" ? "Live support" : "AI"} · {chat.preview}</small>
                        </button>
                    </li>)}
                    {!visible.length && <li>No conversations to show.</li>}
                </ul>
            </aside>
            <section className="thread" aria-label="Selected conversation">
                {!current && <p>{selected ? "Loading conversation…" : "Select a conversation to read its messages or join the chat."}</p>}
                {current && <>
                    <header className="thread-header">
                        <div>
                            <h2>{current.site} · {current.id.slice(0, 8)}</h2>
                            <p id="mode">{current.mode === "human" ? `Live support · ${current.agentEmail || "Agent joined"}` : "AI assistant"}</p>
                        </div>
                        <button type="button" disabled={busy} onClick={() => act(current.mode === "human" ? "release" : "join")}>
                            {current.mode === "human" ? "Return to AI" : "Join conversation"}
                        </button>
                    </header>
                    <div id="messages" role="log" aria-label="Conversation messages" tabIndex={0} ref={messages}>
                        {current.messages.map(message => <article className={"message " + message.role} key={message.id}>
                            <header><strong>{roles[message.role]}</strong><time dateTime={message.at}>{time.format(new Date(message.at))}</time></header>
                            <p>{message.text}</p>
                        </article>)}
                    </div>
                    {current.mode === "human" && <form onSubmit={event => { event.preventDefault(); act("reply"); }}>
                        <label htmlFor="reply">Reply</label>
                        <textarea id="reply" rows="2" maxLength={4000} value={text} disabled={busy}
                            onChange={event => setText(event.target.value)} required />
                        <button id="send" type="submit" disabled={busy}>Send reply</button>
                    </form>}
                </>}
                {error && <p id="action-error" role="alert">{error}</p>}
            </section>
        </main>
    </>;
}

export default function Support() {
    const [email, setEmail] = useState(undefined);
    const [error, setError] = useState("");
    const logout = useCallback(() => {
        setError("");
        setEmail(null);
    }, []);
    useEffect(() => {
        let active = true;
        api("/api/auth").then(result => { if (active) setEmail(result.email); }).catch(problem => {
            if (!active) return;
            if (![401, 403].includes(problem.status)) setError(problem.message);
            setEmail(null);
        });
        return () => { active = false; };
    }, []);
    if (email === undefined) return <section className="login-card" role="status">Checking your session…</section>;
    if (email) return <Inbox email={email} onLogout={logout} />;
    return <>{error && <p className="startup-error" role="alert">{error}</p>}<Login onLogin={setEmail} /></>;
}
