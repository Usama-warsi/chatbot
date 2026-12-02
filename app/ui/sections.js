"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { ago, api, IconButton, Place } from "./client";
import BotSettings from "./bot-settings";
import { Headshot } from "./headshot";

function useRunner() {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const run = useCallback(async action => {
        setBusy(true); setError(""); setNotice("");
        try { await action(); }
        catch (problem) { setError(problem.message); }
        finally { setBusy(false); }
    }, []);
    const messages = <>
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
    </>;
    return { busy, run, setNotice, messages };
}

export const TUTORIAL_VIDEO = "https://cdn.cynnstudios.com/videos/cynn-chat-tutorial.mp4";

// The walkthrough video, streamed from the Cynn Studios CDN.
export function Tutorial() {
    return <section className="panel tutorial">
        <div className="panel-head"><h2>Learn Cynn Chat</h2>
            <small className="muted">A short walkthrough of the inbox, visitors and chatbot settings.</small></div>
        <video className="tutorial-video" src={TUTORIAL_VIDEO} controls preload="metadata" playsInline>
            Your browser can't play this video. <a href={TUTORIAL_VIDEO} target="_blank" rel="noopener noreferrer">Open it in a new tab</a>.
        </video>
        <p className="hint">Prefer a bigger screen? <a href={TUTORIAL_VIDEO} target="_blank" rel="noopener noreferrer">Open the video in a new tab</a>.</p>
    </section>;
}

export function Overview({ overview, onOpen }) {
    const { stats, bots } = overview;
    const cards = [
        ["Visitors online", stats.online, "visitors"],
        ["Open chats", stats.open, "inbox"],
        ["Live with agents", stats.human, "inbox"],
        ["New today", stats.today, "inbox"],
        ["Closed", stats.closed, "inbox"],
        ["Average rating", stats.rating ? stats.rating + " ★" : "—", null, stats.ratings ? stats.ratings + " ratings" : "No ratings yet"]
    ];
    return <div className="section-stack">
        <button type="button" className="tutorial-banner" onClick={() => onOpen("tutorial")}>
            <span className="tutorial-play" aria-hidden="true">▶</span>
            <span><strong>New to Cynn Chat?</strong><small>Watch the tutorial to see how chats, visitors and chatbots work.</small></span>
        </button>
        <div className="stat-grid">
            {cards.map(([label, value, target, note]) => <button key={label} type="button" className="stat-card" disabled={!target}
                onClick={() => target && onOpen(target)}>
                <span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}
            </button>)}
        </div>
        <section className="panel">
            <div className="panel-head"><h2>Chatbots</h2><button type="button" className="secondary" onClick={() => onOpen("chatbots")}>Manage</button></div>
            {!bots.length && <p className="muted">No chatbots yet. {overview.company.role !== "agent" ? "Create one under Chatbots." : "Ask an admin to assign you one."}</p>}
            <ul className="bot-cards">
                {bots.map(bot => <li key={bot.id}>
                    <span className="bot-dot" style={{ background: bot.color }} aria-hidden="true">{bot.avatar ? <img src={bot.avatar} alt="" /> : bot.name[0]}</span>
                    <div><strong>{bot.name}</strong><small>{bot.aiEnabled ? "AI replies on" : "Human support only"}</small></div>
                    <a className="button-link secondary" href={`/demo?bot=${bot.id}`} target="_blank" rel="noopener">Preview ↗</a>
                </li>)}
            </ul>
        </section>
    </div>;
}

function host(value) {
    try { return new URL(value).host; } catch { return ""; }
}

// Pages one visitor opened, newest first, with how long they stayed before the next page.
function PageLog({ company, visitor }) {
    const [pages, setPages] = useState(null);
    const [error, setError] = useState("");
    useEffect(() => {
        api(`/api/companies/${company}/visitors/${encodeURIComponent(visitor.key)}`)
            .then(result => setPages(result.pages)).catch(problem => setError(problem.message));
    }, [company, visitor.key]);
    if (error) return <p className="form-error" role="alert">{error}</p>;
    if (!pages) return <p className="muted" role="status">Loading pages…</p>;
    if (!pages.length) return <p className="muted">No pages recorded yet.</p>;
    return <ol className="page-log">{pages.map((page, index) => {
        const next = index ? new Date(pages[index - 1].at) : new Date(visitor.lastSeen);
        const minutes = Math.round((next - new Date(page.at)) / 60000);
        return <li key={index}>
            <a href={page.url} target="_blank" rel="noopener noreferrer">{page.title || page.url}</a>
            <small>{new Date(page.at).toLocaleString()}{minutes > 0 ? ` · ${minutes} min` : ""}</small>
        </li>;
    })}</ol>;
}

export function Visitors({ company, bots, signal, onOpenChat }) {
    const [range, setRange] = useState("live");
    const [visitors, setVisitors] = useState(null);
    const [open, setOpen] = useState("");
    const [error, setError] = useState("");
    const [, setNow] = useState(0);
    const history = range === "history";
    const load = useCallback(() => api(`/api/companies/${company}/visitors${history ? "?range=history" : ""}`).then(result => {
        setVisitors(result.visitors); setError("");
    }).catch(problem => setError(problem.message)), [company, history]);
    useEffect(() => {
        setVisitors(null);
        load();
        const timer = setInterval(() => { load(); setNow(Date.now()); }, history ? 60000 : 15000);
        return () => clearInterval(timer);
    }, [load, history]);
    useEffect(() => { if (signal) load(); }, [signal, load]);

    return <section className="panel">
        <div className="panel-head"><h2>{history ? "Visitor history" : "Live visitors"} <span className="count-badge">{visitors?.length ?? "…"}</span></h2>
            <div className="segmented" role="tablist" aria-label="Visitor views">
                {[["live", "Live now"], ["history", "Last 30 days"]].map(([value, label]) => <button key={value} type="button" role="tab"
                    aria-selected={range === value} onClick={() => { setRange(value); setOpen(""); }}>{label}</button>)}
            </div></div>
        <small className="muted">{history ? "Everyone who opened a page with your chat in the last 30 days." : "Updates automatically. A sound plays when someone arrives."}</small>
        {error && <p className="form-error" role="alert">{error}</p>}
        {visitors && !visitors.length && <p className="muted empty-state">{history ? "No visitors in the last 30 days." : "Nobody is on your websites right now."}</p>}
        {visitors?.length > 0 && <div className="table-wrap"><table className="data-table">
            <thead><tr><th>Visitor</th><th>Location</th><th>{history ? "Last page" : "Current page"}</th><th>Device</th>
                <th>{history ? "Last seen" : "On site"}</th><th>Pages</th><th>Chat</th></tr></thead>
            <tbody>{visitors.map((visitor, index) => <Fragment key={visitor.key}><tr>
                <td><strong>{visitor.name || "Visitor " + (index + 1)}</strong>
                    <small>{visitor.ip}{visitor.visits > 1 ? ` · visit ${visitor.visits}` : ""}{history && visitor.online ? " · online" : ""}</small></td>
                <td><Place visitor={visitor} /></td>
                <td className="page-cell">{visitor.url ? <a href={visitor.url} target="_blank" rel="noopener noreferrer">{visitor.title || visitor.url}</a> : "—"}
                    {visitor.referrer && <small>from {host(visitor.referrer)}</small>}
                    {bots.length > 1 && <small>{bots.find(bot => bot.id === visitor.bot)?.name}</small>}</td>
                <td>{[visitor.device, visitor.browser, visitor.os].filter(Boolean).join(" · ")}</td>
                <td>{history ? ago(visitor.lastSeen) : ago(visitor.firstSeen).replace(" ago", "")}
                    {history && <small>first {new Date(visitor.firstSeen).toLocaleDateString()}</small>}</td>
                <td><button type="button" className="secondary small" aria-expanded={open === visitor.key}
                    onClick={() => setOpen(open === visitor.key ? "" : visitor.key)}>{open === visitor.key ? "Hide" : "View pages"}</button></td>
                <td>{visitor.conversation ? <button type="button" className="secondary small" onClick={() => onOpenChat(visitor.conversation)}>
                    {visitor.status === "closed" ? "View chat" : "Open chat"}</button> : <span className="muted">No chat yet</span>}</td>
            </tr>
            {open === visitor.key && <tr><td colSpan={7}><PageLog company={company} visitor={visitor} /></td></tr>}
            </Fragment>)}</tbody>
        </table></div>}
    </section>;
}

export function Chatbots({ overview, onChanged }) {
    const manage = overview.company.role !== "agent";
    const [selected, setSelected] = useState(overview.bots[0]?.id || "");
    const [tab, setTab] = useState("widget");
    const [name, setName] = useState("");
    const { busy, run, messages } = useRunner();
    const tabs = [["widget", "Widget & embed"], ["ai", "AI & webhooks"], ["data", "Import & export"], ["delete", "Delete"]];

    if (!manage) return <section className="panel"><p className="muted">Only owners and admins can change chatbot settings.</p></section>;
    return <div className="split-layout">
        <aside className="panel side-list">
            <h2>Chatbots</h2>
            <ul>{overview.bots.map(bot => <li key={bot.id}><button type="button" aria-pressed={bot.id === selected}
                onClick={() => { setSelected(bot.id); setTab("widget"); }}>
                <span className="bot-dot" style={{ background: bot.color }} aria-hidden="true">{bot.avatar ? <img src={bot.avatar} alt="" /> : bot.name[0]}</span>{bot.name}</button></li>)}</ul>
            {overview.canCreateBots ? <form className="stack" onSubmit={event => {
                event.preventDefault();
                run(async () => {
                    const bot = await api(`/api/companies/${overview.company.id}/bots`, { name });
                    setName("");
                    await onChanged();
                    setSelected(bot.id);
                });
            }}>
                <label htmlFor="new-bot">New chatbot</label>
                <input id="new-bot" value={name} maxLength={80} required placeholder="e.g. Sales assistant" onChange={event => setName(event.target.value)} />
                <button type="submit" disabled={busy}>Create chatbot</button>
            </form> : <p className="hint">Need another chatbot? Contact your Cynn Studios administrator to add one.</p>}
            {messages}
        </aside>
        <div className="section-stack">
            {selected ? <>
                <div className="segmented wide-tabs" role="tablist">
                    {tabs.map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={tab === value}
                        onClick={() => setTab(value)}>{label}</button>)}
                    <a className="button-link secondary" href={`/demo?bot=${selected}`} target="_blank" rel="noopener">Visitor preview ↗</a>
                </div>
                <BotSettings key={selected} id={selected} section={tab} api={api} onSaved={onChanged}
                    onDeleted={async () => { await onChanged(); setSelected(""); }} />
            </> : <section className="panel"><p className="muted">{overview.canCreateBots ? "Create a chatbot to get its embed code."
                : "No chatbot yet. Contact your Cynn Studios administrator to set one up."}</p></section>}
        </div>
    </div>;
}

export function Team({ company, role, me }) {
    const [data, setData] = useState(null);
    const [email, setEmail] = useState("");
    const [newRole, setNewRole] = useState("agent");
    const [assigned, setAssigned] = useState([]);
    const { busy, run, setNotice, messages } = useRunner();
    const path = `/api/companies/${company}/members`;
    const load = useCallback(() => api(path).then(setData), [path]);
    useEffect(() => { run(load); }, [run, load]);
    const roleOptions = role === "owner" ? ["owner", "admin", "agent"] : ["admin", "agent"];

    function toggle(list, id) { return list.includes(id) ? list.filter(item => item !== id) : [...list, id]; }

    return <div className="section-stack">
        <section className="panel">
            <h2>Invite a teammate</h2>
            <p className="muted">They get a sign-in code by email. Owners and admins see every chatbot; agents only the ones you tick.</p>
            <form className="invite-grid" onSubmit={event => {
                event.preventDefault();
                run(async () => {
                    const result = await api(path, { email, role: newRole, bots: newRole === "agent" ? assigned : [] });
                    setEmail(""); setAssigned([]);
                    await load();
                    setNotice(result.sent ? `Invitation sent to ${result.email}.` : "Access granted, but the email failed. Ask them to request a code on the login page.");
                });
            }}>
                <div><label htmlFor="invite-email">Email</label>
                    <input id="invite-email" type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="teammate@company.com" /></div>
                <div><label htmlFor="invite-role">Role</label>
                    <select id="invite-role" value={newRole} onChange={event => setNewRole(event.target.value)}>
                        {roleOptions.map(item => <option key={item} value={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}
                    </select></div>
                {newRole === "agent" && data?.bots.length > 0 && <fieldset className="checks"><legend>Chatbots</legend>
                    {data.bots.map(bot => <label key={bot.id} className="inline-field"><input type="checkbox" checked={assigned.includes(bot.id)}
                        onChange={() => setAssigned(list => toggle(list, bot.id))} /> {bot.name}</label>)}
                </fieldset>}
                <div className="invite-submit"><button type="submit" disabled={busy}>Send invitation</button></div>
            </form>
            {messages}
        </section>
        <section className="panel">
            <h2>Team <span className="count-badge">{data?.members.length ?? "…"}</span></h2>
            {data && <div className="table-wrap"><table className="data-table">
                <thead><tr><th>Member</th><th>Role</th><th>Chatbots</th><th /></tr></thead>
                <tbody>{data.members.map(member => {
                    const locked = role !== "owner" && member.role === "owner";
                    return <tr key={member.email}>
                        <td><strong>{member.email}</strong>{member.email === me && <small>You</small>}<small>Joined {ago(member.created_at)}</small></td>
                        <td><select aria-label={"Role for " + member.email} value={member.role} disabled={busy || locked}
                            onChange={event => run(async () => { await api(path + "/update", { email: member.email, role: event.target.value }); await load(); setNotice("Role updated."); })}>
                            {(locked ? ["owner"] : roleOptions).map(item => <option key={item} value={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}
                        </select></td>
                        <td>{member.role === "agent" ? <div className="checks compact">{data.bots.map(bot => <label key={bot.id} className="inline-field">
                            <input type="checkbox" checked={member.bots.includes(bot.id)} disabled={busy} onChange={() => run(async () => {
                                await api(path + "/update", { email: member.email, bots: toggle(member.bots, bot.id) });
                                await load();
                            })} /> {bot.name}</label>)}{!data.bots.length && <span className="muted">No chatbots</span>}</div>
                            : <span className="muted">All chatbots</span>}</td>
                        <td><IconButton icon="trash" label="Remove from team" danger disabled={busy || locked} onClick={() => {
                            if (!window.confirm(`Remove ${member.email} from the team?`)) return;
                            run(async () => { await api(path + "/update", { email: member.email, remove: true }); await load(); setNotice("Member removed."); });
                        }} /></td>
                    </tr>;
                })}</tbody>
            </table></div>}
        </section>
    </div>;
}

export function Canned({ company, replies, onChanged, manage }) {
    const empty = { id: "", shortcut: "", body: "" };
    const [form, setForm] = useState(empty);
    const { busy, run, setNotice, messages } = useRunner();
    const path = `/api/companies/${company}/canned`;
    return <div className="section-stack">
        {manage && <section className="panel">
            <h2>{form.id ? "Edit saved reply" : "New saved reply"}</h2>
            <p className="muted">Type <code>/</code> and the shortcut in the inbox to insert a reply.</p>
            <form className="stack" onSubmit={event => {
                event.preventDefault();
                run(async () => { await api(path, form); setForm(empty); await onChanged(); setNotice("Saved."); });
            }}>
                <label htmlFor="canned-shortcut">Shortcut</label>
                <input id="canned-shortcut" value={form.shortcut} maxLength={40} required placeholder="pricing" onChange={event => setForm({ ...form, shortcut: event.target.value })} />
                <label htmlFor="canned-body">Reply</label>
                <textarea id="canned-body" rows={4} value={form.body} maxLength={4000} required onChange={event => setForm({ ...form, body: event.target.value })} />
                <div className="row-actions"><button type="submit" disabled={busy}>{form.id ? "Save changes" : "Add reply"}</button>
                    {form.id && <button type="button" className="secondary" onClick={() => setForm(empty)}>Cancel</button>}</div>
            </form>
            {messages}
        </section>}
        <section className="panel">
            <h2>Saved replies <span className="count-badge">{replies.length}</span></h2>
            {!replies.length && <p className="muted">No saved replies yet.</p>}
            <ul className="canned-list">{replies.map(reply => <li key={reply.id}>
                <div><strong>/{reply.shortcut}</strong><p>{reply.body}</p></div>
                {manage && <div className="row-actions">
                    <IconButton icon="edit" label="Edit reply" onClick={() => setForm(reply)} />
                    <IconButton icon="trash" label="Delete reply" danger disabled={busy} onClick={() => run(async () => {
                        await api(path, { id: reply.id, remove: true }); await onChanged();
                    })} /></div>}
            </li>)}</ul>
        </section>
    </div>;
}

export function Profile({ company, email }) {
    const [profile, setProfile] = useState(null);
    const { busy, run, setNotice, messages } = useRunner();
    const path = `/api/companies/${company}/profile`;
    useEffect(() => { run(async () => setProfile(await api(path))); }, [run, path]);
    if (!profile) return <section className="panel">{messages}<p className="muted">Loading profile…</p></section>;
    return <section className="panel narrow">
        <h2>Your public profile</h2>
        <p className="muted">Visitors see this name and photo when you join a chat. It applies to every chatbot you can access in this company.</p>
        <form className="stack" onSubmit={event => {
            event.preventDefault();
            run(async () => { setProfile(await api(path, profile)); setNotice("Profile saved."); });
        }}>
            <label htmlFor="agent-name">Display name</label>
            <input id="agent-name" value={profile.name} maxLength={80} required onChange={event => setProfile({ ...profile, name: event.target.value })} />
            <Headshot id="agent-headshot" label="Photo" avatar={profile.avatar} name={profile.name}
                disabled={busy} run={run} onChange={avatar => setProfile(current => ({ ...current, avatar }))} />
            <p className="muted small">Signed in as {email}</p>
            <div className="row-actions"><button type="submit" disabled={busy}>Save profile</button></div>
        </form>
        {messages}
    </section>;
}
