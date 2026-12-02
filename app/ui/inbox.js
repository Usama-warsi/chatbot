"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ago, api, dateTime, Flag, IconButton, initials, Place, RichText, timeOnly, useChannel } from "./client";

const views = [["open", "Open"], ["mine", "Mine"], ["unassigned", "Unassigned"], ["closed", "Closed"], ["all", "All"]];
const roleNames = { visitor: "Visitor", ai: "AI assistant", agent: "Support agent", system: "Status", note: "Internal note" };

export function visitorName(visitor, id) {
    return visitor?.name || visitor?.city || visitor?.country || "Visitor " + id.slice(0, 4).toUpperCase();
}

function Avatar({ visitor, id }) {
    return <span className="avatar" aria-hidden="true">
        {visitor?.countryCode ? <Flag code={visitor.countryCode} size={22} /> : initials(visitorName(visitor, id))}
        {visitor?.online && <i className="online-dot" />}
    </span>;
}

function ConversationList({ items, selected, onSelect, view, setView, search, setSearch, bot, setBot, bots, status }) {
    return <aside className="inbox-list" aria-label="Conversations">
        <div className="inbox-list-top">
            <div className="segmented" role="tablist" aria-label="Conversation views">
                {views.map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={view === value}
                    onClick={() => setView(value)}>{label}</button>)}
            </div>
            <input type="search" placeholder="Search messages, names, emails" value={search} onChange={event => setSearch(event.target.value)}
                aria-label="Search conversations" />
            {bots.length > 1 && <select aria-label="Filter by chatbot" value={bot} onChange={event => setBot(event.target.value)}>
                <option value="">All chatbots</option>
                {bots.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>}
            <small className="connection-status" role="status">{status}</small>
        </div>
        <ul className="conversation-items">
            {items.map(chat => <li key={chat.id}>
                <button type="button" aria-pressed={chat.id === selected} className={chat.unread ? "unread" : ""} onClick={() => onSelect(chat.id)}>
                    <Avatar visitor={chat.visitor} id={chat.id} />
                    <span className="conversation-text">
                        <span className="conversation-row">
                            <strong>{visitorName(chat.visitor, chat.id)}</strong>
                            <time dateTime={chat.updated_at}>{ago(chat.updated_at)}</time>
                        </span>
                        <small className="preview">{chat.preview || "No messages yet"}</small>
                        <span className="conversation-meta">
                            <span className={"pill " + (chat.status === "closed" ? "closed" : chat.mode)}>
                                {chat.status === "closed" ? "Closed" : chat.mode === "human" ? "Live" : "AI"}
                            </span>
                            <span className="site">{chat.site}</span>
                            {chat.assignee_email && <span className="assignee" title={chat.assignee_email}>@{chat.assignee_email.split("@")[0]}</span>}
                            {chat.unread && <i className="unread-dot" aria-label="Unread" />}
                        </span>
                    </span>
                </button>
            </li>)}
            {!items.length && <li className="empty-list">No conversations here yet.</li>}
        </ul>
    </aside>;
}

function dayLabel(value) {
    const day = new Date(value);
    const today = new Date();
    const yesterday = new Date(today.getTime() - 864e5);
    if (day.toDateString() === today.toDateString()) return "Today";
    if (day.toDateString() === yesterday.toDateString()) return "Yesterday";
    return day.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: day.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

function author(message) {
    return message.role === "note" ? "Note · " + (message.actor?.name || "Staff") : message.actor?.name || roleNames[message.role];
}

// A day line starts each new day; messages from the same author within five minutes share one header.
function Message({ message, previous }) {
    const newDay = !previous || new Date(previous.at).toDateString() !== new Date(message.at).toDateString();
    const day = newDay && <p className="day-line"><span>{dayLabel(message.at)}</span></p>;
    if (message.events?.length) {
        return <>{day}{message.events.map((event, index) => <p className="event-line" key={message.id + index}>
            {event.actor.name} {event.kind === "left" ? "left the chat" : "joined the chat"} · {timeOnly.format(new Date(message.at))}
        </p>)}</>;
    }
    if (message.role === "system") return <>{day}<p className="event-line">{message.text} · {timeOnly.format(new Date(message.at))}</p></>;
    const grouped = !newDay && previous && !previous.events?.length && previous.role === message.role &&
        author(previous) === author(message) && new Date(message.at) - new Date(previous.at) < 300000;
    return <>{day}<article className={"bubble " + message.role + (grouped ? " grouped" : "")}>
        {!grouped && <header><strong>{author(message)}</strong>
            {["ai", "agent"].includes(message.role) && <span className="role-tag">{message.role === "ai" ? "AI" : "Agent"}</span>}
            <time dateTime={message.at} title={dateTime.format(new Date(message.at))}>{timeOnly.format(new Date(message.at))}</time></header>}
        <p title={grouped ? dateTime.format(new Date(message.at)) : undefined}><RichText text={message.text} /></p>
    </article></>;
}

// The whole conversation, internal notes included, as a plain text file for staff.
function downloadTranscript(current) {
    const visitor = current.visitor || {};
    const details = [
        ["Visitor", visitorName(visitor, current.id)], ["Email", visitor.email], ["Website", current.site],
        ["Location", [visitor.city, visitor.region, visitor.country].filter(Boolean).join(", ")],
        ["Device", [visitor.device, visitor.browser, visitor.os].filter(Boolean).join(" · ")], ["IP", visitor.ip],
        ["Status", current.status], ["Rating", current.rating ? current.rating + " / 5" : ""]
    ].filter(([, value]) => value).map(([label, value]) => label + ": " + value);
    const lines = current.messages.map(message => {
        const time = "[" + dateTime.format(new Date(message.at)) + "] ";
        if (message.events?.length) {
            return time + message.events.map(event => event.actor.name + (event.kind === "left" ? " left the chat" : " joined the chat")).join(", ");
        }
        if (message.role === "system") return time + message.text;
        const name = message.role === "note" ? "Internal note · " + (message.actor?.name || "Staff") : message.actor?.name || roleNames[message.role];
        return time + name + ": " + message.text;
    });
    const text = ["Chat transcript", ...details, "Downloaded: " + dateTime.format(new Date()), "", ...lines].join("\r\n") + "\r\n";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    link.download = "chat-" + visitorName(visitor, current.id).replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase() + "-" +
        new Date().toISOString().slice(0, 10) + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function Composer({ current, busy, canned, act, onDraft }) {
    const [text, setText] = useState("");
    const [mode, setMode] = useState("reply");
    const retry = useRef(null);
    const live = current.mode === "human" && current.status === "open";
    const target = mode === "note" ? "note" : "reply";
    const suggestions = text.startsWith("/") ? canned.filter(item => item.shortcut.startsWith(text.slice(1).toLowerCase())).slice(0, 6) : [];

    async function submit() {
        const content = text.trim();
        if (!content || busy) return;
        if (retry.current?.text !== content || retry.current?.target !== target) retry.current = { id: crypto.randomUUID(), text: content, target };
        if (await act(target, { id: retry.current.id, text: content })) {
            setText("");
            retry.current = null;
        }
    }

    return <form className={"composer " + target} onSubmit={event => { event.preventDefault(); submit(); }}>
        <div className="composer-tabs">
            <button type="button" aria-pressed={target === "reply"} onClick={() => setMode("reply")}>Reply</button>
            <button type="button" aria-pressed={target === "note"} onClick={() => setMode("note")}>Internal note</button>
            {!live && target === "reply" && <span className="hint">{current.status === "closed"
                ? "Sending reopens this chat." : "Sending takes over from the AI assistant."}</span>}
        </div>
        {suggestions.length > 0 && <ul className="canned-suggestions" role="listbox">
            {suggestions.map(item => <li key={item.id}><button type="button" onClick={() => setText(item.body)}>
                <strong>/{item.shortcut}</strong><span>{item.body}</span></button></li>)}
        </ul>}
        <div className="composer-box">
        <textarea rows="1" maxLength={4000} value={text} disabled={busy} aria-label={target === "note" ? "Internal note" : "Reply"}
            placeholder={target === "note" ? "Write a note only your team sees…" : "Write a reply…"}
            onChange={event => { setText(event.target.value); if (target === "reply") onDraft(event.target.value); }}
            onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    if (suggestions.length === 1 && text !== suggestions[0].body) setText(suggestions[0].body);
                    else submit();
                }
            }} />
        <button type="submit" className="send-button" disabled={busy || !text.trim()}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                strokeLinejoin="round" aria-hidden="true"><path d="M4 12 20 4l-6 16-2-7-8-1z" /></svg>
            {target === "note" ? "Add note" : "Send"}</button>
        </div>
        <small className="composer-help">Enter sends · Shift + Enter for a new line · Type / for saved replies</small>
    </form>;
}

function TagEditor({ tags, disabled, onSave }) {
    const [value, setValue] = useState("");
    return <div className="tag-editor">
        <div className="tags">
            {tags.map(tag => <span key={tag} className="tag">{tag}
                <button type="button" aria-label={"Remove tag " + tag} disabled={disabled} onClick={() => onSave(tags.filter(item => item !== tag))}>×</button>
            </span>)}
        </div>
        <form onSubmit={event => {
            event.preventDefault();
            const tag = value.trim().toLowerCase();
            if (tag && !tags.includes(tag)) onSave([...tags, tag]);
            setValue("");
        }}>
            <input value={value} maxLength={30} placeholder="Add tag" aria-label="Add tag" disabled={disabled || tags.length >= 10}
                onChange={event => setValue(event.target.value)} />
        </form>
    </div>;
}

function Details({ current, bots, members, me, busy, act }) {
    const visitor = current.visitor || {};
    const [name, setName] = useState(visitor.name || "");
    const [email, setEmail] = useState(visitor.email || "");
    const [editing, setEditing] = useState(false);
    const rows = [
        ["Location", <Place key="place" visitor={visitor} />],
        ["IP address", visitor.ip],
        ["Device", [visitor.device, visitor.os].filter(Boolean).join(" · ")],
        ["Browser", visitor.browser],
        ["Language", visitor.language],
        ["Local time zone", visitor.timezone],
        ["Screen", visitor.screen],
        ["Visits", visitor.visits],
        ["First seen", visitor.firstSeen && dateTime.format(new Date(visitor.firstSeen))],
        ["Last seen", visitor.lastSeen && (visitor.online ? "Online now" : ago(visitor.lastSeen))]
    ].filter(([, value]) => value);
    const assignees = members.length ? members : [{ email: me }];

    return <aside className="inbox-details" aria-label="Visitor details">
        <section>
            <div className="details-head">
                <Avatar visitor={visitor} id={current.id} />
                <div>
                    <h3>{visitorName(visitor, current.id)}</h3>
                    <small>{visitor.online ? "● Online" : "Offline"}{visitor.email ? " · " + visitor.email : ""}</small>
                </div>
            </div>
            {editing ? <form className="stack" onSubmit={async event => {
                event.preventDefault();
                if (await act("visitor", { name, email })) setEditing(false);
            }}>
                <label htmlFor="visitor-name">Name</label>
                <input id="visitor-name" value={name} maxLength={80} onChange={event => setName(event.target.value)} />
                <label htmlFor="visitor-email">Email</label>
                <input id="visitor-email" type="email" value={email} onChange={event => setEmail(event.target.value)} />
                <div className="row-actions"><button type="submit" disabled={busy}>Save</button>
                    <button type="button" className="secondary" onClick={() => setEditing(false)}>Cancel</button></div>
            </form> : <button type="button" className="link-button" onClick={() => {
                setName(visitor.name || ""); setEmail(visitor.email || ""); setEditing(true);
            }}>Edit name and email</button>}
        </section>
        {visitor.url && <section>
            <h4>Current page</h4>
            <a className="page-link" href={visitor.url} target="_blank" rel="noopener noreferrer">{visitor.title || visitor.url}</a>
            {visitor.referrer && <p className="muted small">Came from {(() => { try { return new URL(visitor.referrer).host; } catch { return visitor.referrer; } })()}</p>}
        </section>}
        <section>
            <h4>Visitor</h4>
            <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>
        <section>
            <h4>Conversation</h4>
            <dl>
                <div><dt>Chatbot</dt><dd>{bots.find(bot => bot.id === current.bot)?.name || "—"}</dd></div>
                <div><dt>Website</dt><dd>{current.site}</dd></div>
                <div><dt>Started</dt><dd>{current.createdAt && dateTime.format(new Date(current.createdAt))}</dd></div>
                {current.rating && <div><dt>Rating</dt><dd className="stars" aria-label={current.rating + " out of 5"}>{"★".repeat(current.rating)}{"☆".repeat(5 - current.rating)}</dd></div>}
            </dl>
            <label htmlFor="assignee">Assigned to</label>
            <select id="assignee" value={current.assignee || ""} disabled={busy} onChange={event => act("assign", { email: event.target.value || null })}>
                <option value="">Unassigned</option>
                {current.assignee && !assignees.some(item => item.email === current.assignee) && <option value={current.assignee}>{current.assignee}</option>}
                {assignees.map(item => <option key={item.email} value={item.email}>{item.email === me ? "Me (" + me + ")" : item.email}</option>)}
            </select>
            <label>Tags</label>
            <TagEditor tags={current.tags || []} disabled={busy} onSave={tags => act("tags", { tags })} />
        </section>
    </aside>;
}

export default function Inbox({ company, bots, me, members, canned, signal, focus, realtime, onUnread, onLogout }) {
    const [items, setItems] = useState([]);
    const [selected, setSelected] = useState(focus || "");
    const [thread, setThread] = useState(null);
    const [view, setView] = useState("open");
    const [search, setSearch] = useState("");
    const [query, setQuery] = useState("");
    const [bot, setBot] = useState("");
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState("Connecting…");
    const [error, setError] = useState("");
    const [visitorTyping, setVisitorTyping] = useState(null);
    const [showDetails, setShowDetails] = useState(true);
    const messages = useRef(null);
    const typingSentAt = useRef(0);
    const current = thread?.id === selected ? thread : null;
    const base = "?company=" + encodeURIComponent(company);

    useEffect(() => { if (focus) setSelected(focus); }, [focus]);
    useEffect(() => {
        const timer = setTimeout(() => setQuery(search.trim()), 300);
        return () => clearTimeout(timer);
    }, [search]);

    const handleError = useCallback(problem => {
        if ([401, 403].includes(problem.status)) onLogout();
        else setError(problem.message);
    }, [onLogout]);

    const loadList = useCallback(async () => {
        const params = new URLSearchParams({ company, view, ...(query && { q: query }), ...(bot && { bot }) });
        try {
            const result = await api("/api/support?" + params);
            setItems(result.conversations);
            setStatus(realtime ? "Live" : "Connected");
        } catch (problem) {
            if ([401, 403].includes(problem.status)) return onLogout();
            setStatus("Reconnecting…");
        }
    }, [company, view, query, bot, realtime, onLogout]);

    const loadThread = useCallback(async () => {
        if (!selected) return;
        try {
            const snapshot = await api(`/api/support/${selected}${base}`);
            setThread(previous => previous?.id === selected && previous.revision > snapshot.revision ? previous : snapshot);
            setItems(list => list.map(item => item.id === selected ? { ...item, unread: false } : item));
        } catch (problem) {
            handleError(problem);
        }
    }, [selected, base, handleError]);

    useEffect(() => {
        loadList();
        const timer = setInterval(loadList, realtime ? 30000 : 4000);
        return () => clearInterval(timer);
    }, [loadList, realtime]);

    useEffect(() => {
        setVisitorTyping(null);
        loadThread();
        const timer = setInterval(loadThread, realtime ? 20000 : 3000);
        return () => clearInterval(timer);
    }, [loadThread, realtime]);

    useEffect(() => {
        if (!signal) return;
        loadList();
        if (!signal.id || signal.id === selected) loadThread();
    }, [signal]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => { onUnread(items.filter(item => item.unread).length); }, [items, onUnread]);

    useChannel(realtime, current?.channel, (event, payload) => {
        if (event === "visitor_typing") setVisitorTyping({ text: String(payload.text || "").slice(0, 300), until: Date.now() + 4000 });
        if (event === "update") loadThread();
    });

    useEffect(() => {
        if (!visitorTyping) return;
        const timer = setTimeout(() => setVisitorTyping(value => value && value.until <= Date.now() ? null : value), 4100);
        return () => clearTimeout(timer);
    }, [visitorTyping]);

    useLayoutEffect(() => {
        if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
    }, [current?.id, current?.revision, visitorTyping]);

    async function act(action, data = {}) {
        if (busy || !current) return false;
        setBusy(true);
        setError("");
        try {
            const snapshot = await api(`/api/support/${selected}/${action}${base}`, data);
            setThread(previous => previous?.id === selected && previous.revision > snapshot.revision ? previous : snapshot);
            loadList();
            return true;
        } catch (problem) {
            handleError(problem);
            return false;
        } finally {
            setBusy(false);
        }
    }

    function draft(value) {
        if (!value.trim() || current?.mode !== "human" || Date.now() - typingSentAt.current < 2400) return;
        typingSentAt.current = Date.now();
        api(`/api/support/${selected}/typing${base}`, { revision: current.revision }).catch(() => {});
    }

    return <section className={"inbox" + (showDetails && current ? " with-details" : "") + (selected ? " has-selection" : "")} aria-label="Inbox">
        <ConversationList items={items} selected={selected} onSelect={id => { setSelected(id); setError(""); typingSentAt.current = 0; }}
            view={view} setView={setView} search={search} setSearch={setSearch} bot={bot} setBot={setBot} bots={bots} status={status} />
        <section className="inbox-thread" aria-label="Selected conversation">
            {!current && <div className="inbox-empty">
                <div className="empty-icon" aria-hidden="true">💬</div>
                <h2>{selected ? "Loading conversation…" : "Pick a conversation"}</h2>
                {!selected && <p>New chats appear here instantly, with a sound alert.</p>}
            </div>}
            {current && <>
                <header className="thread-top">
                    <button type="button" className="icon-button back-button" aria-label="Back to conversations" onClick={() => setSelected("")}>←</button>
                    <Avatar visitor={current.visitor} id={current.id} />
                    <div className="thread-title">
                        <h2>{visitorName(current.visitor, current.id)}</h2>
                        <p className={"thread-status " + (current.status === "closed" ? "closed" : current.mode)}>{current.status === "closed" ? "Closed" : current.mode === "human" ? "Live · " + (current.agent?.name || "Support agent") : "AI assistant is handling this chat"}</p>
                    </div>
                    <div className="row-actions">
                        {current.status === "open" && <button type="button" disabled={busy} className={current.mode === "human" ? "secondary" : ""}
                            onClick={() => act(current.mode === "human" ? "release" : "join")}>
                            {current.mode === "human" ? "Hand back to AI" : "Join chat"}
                        </button>}
                        <button type="button" className="secondary" disabled={busy} onClick={() => act(current.status === "open" ? "close" : "reopen")}>
                            {current.status === "open" ? "Close" : "Reopen"}
                        </button>
                        <IconButton icon="download" label="Download transcript" onClick={() => downloadTranscript(current)} />
                        <button type="button" className="icon-button" aria-pressed={showDetails} aria-label="Toggle visitor details"
                            onClick={() => setShowDetails(value => !value)}>ⓘ</button>
                    </div>
                </header>
                <div className="thread-messages" role="log" aria-label="Messages" tabIndex={0} ref={messages}>
                    {current.messages.map((message, index) => <Fragment key={message.id}>
                        <Message message={message} previous={current.messages[index - 1]} /></Fragment>)}
                    {visitorTyping && <article className="bubble visitor typing-preview" role="status">
                        <header><strong>Visitor is typing…</strong></header>
                        {visitorTyping.text && <p>{visitorTyping.text}</p>}
                    </article>}
                </div>
                <Composer key={current.id} current={current} busy={busy} canned={canned} act={act} onDraft={draft} />
            </>}
            {error && <p className="form-error inline-error" role="alert">{error}</p>}
        </section>
        {current && showDetails && <Details key={current.id} current={current} bots={bots} members={members} me={me} busy={busy} act={act} />}
    </section>;
}
