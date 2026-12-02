"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, Icon, notify, playSound, readSetting, ThemeSwitch, useChannel, writeSetting } from "./client";
import Inbox from "./inbox";
import { BrandLogo } from "./login";
import { Canned, Chatbots, Overview, Profile, Team, Tutorial, Visitors } from "./sections";

const sections = {
    overview: ["Overview", "◫"], inbox: ["Inbox", "✉"], visitors: ["Visitors", "◉"], chatbots: ["Chatbots", "⚙"],
    team: ["Team", "☺"], canned: ["Saved replies", "↩"], profile: ["My profile", "✎"], tutorial: ["Tutorial", "▶"]
};

function readLocation() {
    const params = new URLSearchParams(location.search);
    return { company: params.get("company"), section: params.get("section"), chat: params.get("chat") };
}

export default function Workspace({ session, onLogout }) {
    const initial = useRef(typeof window === "undefined" ? {} : readLocation());
    const [companyId, setCompanyId] = useState(() => {
        const wanted = initial.current.company || readSetting("company", "");
        return session.companies.some(item => item.id === wanted) ? wanted : session.companies[0]?.id || "";
    });
    const [section, setSection] = useState(() => sections[initial.current.section] ? initial.current.section : "visitors");
    const [focus, setFocus] = useState(initial.current.chat || "");
    const [overview, setOverview] = useState(null);
    const [members, setMembers] = useState([]);
    const [canned, setCanned] = useState([]);
    const [error, setError] = useState("");
    const [live, setLive] = useState(false);
    const [signal, setSignal] = useState(null);
    const [visitorSignal, setVisitorSignal] = useState(0);
    const [unread, setUnread] = useState(0);
    const [sound, setSound] = useState(() => readSetting("sound", true));
    const [visitorSound, setVisitorSound] = useState(() => readSetting("visitorSound", true));
    const [permission, setPermission] = useState(() => typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    const [menuOpen, setMenuOpen] = useState(false);
    const company = session.companies.find(item => item.id === companyId);
    const manage = company && company.role !== "agent";

    const loadOverview = useCallback(async () => {
        if (!companyId) return;
        try {
            const data = await api("/api/companies/" + companyId);
            setOverview(data);
            setError("");
        } catch (problem) {
            if ([401, 403].includes(problem.status)) onLogout();
            else setError(problem.message);
        }
    }, [companyId, onLogout]);

    const loadCanned = useCallback(() => companyId && api(`/api/companies/${companyId}/canned`)
        .then(result => setCanned(result.replies)).catch(() => {}), [companyId]);

    useEffect(() => {
        setOverview(null);
        writeSetting("company", companyId);
        loadOverview();
        loadCanned();
        if (manage) api(`/api/companies/${companyId}/members`).then(result => setMembers(result.members)).catch(() => setMembers([]));
        else setMembers([]);
    }, [companyId, manage, loadOverview, loadCanned]);

    useEffect(() => {
        const params = new URLSearchParams({ company: companyId, section });
        if (section === "inbox" && focus) params.set("chat", focus);
        history.replaceState(null, "", "/dashboard?" + params);
    }, [companyId, section, focus]);

    useEffect(() => {
        document.title = (unread ? `(${unread}) ` : "") + "Cynn Chat";
    }, [unread]);

    const realtime = useMemo(() => session.realtime, [session.realtime]);
    const botIds = useMemo(() => new Set(overview?.bots.map(bot => bot.id) || []), [overview]);

    useChannel(realtime, overview?.topic, (event, payload) => {
        if (payload.bot && !botIds.has(payload.bot)) return;
        if (event === "visitor") {
            setVisitorSignal(value => value + 1);
            if (visitorSound && sound) playSound("visitor");
            notify("New visitor", "Someone just arrived on your website.", () => setSection("visitors"));
            return;
        }
        if (event !== "conversation") return;
        setSignal({ ...payload, at: Date.now() });
        if (["new", "message"].includes(payload.kind)) {
            if (sound) playSound(payload.kind);
            notify(payload.kind === "new" ? "New chat started" : "New message", "Open Cynn Chat to reply.", () => {
                setSection("inbox"); setFocus(payload.id);
            });
            loadOverview();
        }
    }, setLive);

    function go(next) {
        setSection(next);
        setMenuOpen(false);
    }

    async function enableAlerts() {
        playSound("message");
        if (typeof Notification !== "undefined") setPermission(await Notification.requestPermission());
    }

    async function signOut() {
        await api("/api/auth", { action: "logout" }).catch(() => {});
        onLogout();
    }

    const visible = Object.keys(sections).filter(key => manage || !["team", "chatbots"].includes(key));
    if (!company) return <main className="page-loading" role="status">
        <p>Your account isn't part of a company yet.</p>
        {session.platform ? <a className="button-link" href="/admin">Open platform admin</a> : <button type="button" onClick={signOut}>Sign out</button>}
    </main>;

    return <div className={"workspace" + (menuOpen ? " menu-open" : "")}>
        <aside className="sidebar">
            <div className="sidebar-brand"><BrandLogo width={128} />
                <button type="button" className="icon-button menu-toggle" aria-label="Close menu" onClick={() => setMenuOpen(false)}>×</button></div>
            {session.companies.length > 1 ? <div className="company-switcher">
                <label htmlFor="company">Company</label>
                <select id="company" value={companyId} onChange={event => { setCompanyId(event.target.value); setFocus(""); }}>
                    {session.companies.map(item => <option key={item.id} value={item.id}>{item.name}{item.status === "suspended" ? " (suspended)" : ""}</option>)}
                </select>
            </div> : <div className="company-name"><small>Company</small><strong>{company.name}</strong></div>}
            <nav aria-label="Dashboard">
                {visible.map(key => <button key={key} type="button" aria-current={section === key ? "page" : undefined} onClick={() => go(key)}>
                    <span className="nav-icon"><Icon name={key} /></span>{sections[key][0]}
                    {key === "inbox" && unread > 0 && <span className="nav-badge">{unread}</span>}
                    {key === "visitors" && overview?.stats.online > 0 && <span className="nav-badge soft">{overview.stats.online}</span>}
                </button>)}
                {session.platform && <a className="nav-link" href="/admin"><span className="nav-icon"><Icon name="shield" /></span>Platform admin</a>}
            </nav>
            <div className="sidebar-footer">
                <ThemeSwitch />
                <div className="alert-settings">
                    <label className="toggle"><input type="checkbox" checked={sound} onChange={event => { setSound(event.target.checked); writeSetting("sound", event.target.checked); }} /> Sound alerts</label>
                    <label className="toggle"><input type="checkbox" checked={visitorSound} disabled={!sound} onChange={event => { setVisitorSound(event.target.checked); writeSetting("visitorSound", event.target.checked); }} /> Visitor arrival sound</label>
                    {permission === "default" && <button type="button" className="secondary small" onClick={enableAlerts}>Enable desktop alerts</button>}
                    {permission === "denied" && <small className="muted">Desktop alerts are blocked in your browser settings.</small>}
                </div>
                <div className="account">
                    <span className={"live-indicator" + (live ? " on" : "")} title={live ? "Realtime connected" : "Realtime offline, polling"}>{live ? "Live" : "Offline"}</span>
                    <span className="account-email" title={session.email}>{session.email}</span>
                    <small className="muted">{session.platform ? "Platform " + session.platform : company.role[0].toUpperCase() + company.role.slice(1)}</small>
                    <button type="button" className="link-button" onClick={signOut}>Sign out</button>
                </div>
            </div>
        </aside>
        <main className="workspace-main">
            <header className={"workspace-top" + (section === "inbox" ? " compact" : "")}>
                <button type="button" className="icon-button menu-toggle" aria-label="Open menu" onClick={() => setMenuOpen(true)}>☰</button>
                <div><p className="eyebrow">{company.name}</p><h1>{sections[section][0]}</h1></div>
                {permission === "default" && <button type="button" className="secondary small alert-cta" onClick={enableAlerts}>🔔 Enable alerts</button>}
            </header>
            {error && <p className="form-error" role="alert">{error}</p>}
            {!overview && !error && <p className="muted" role="status">Loading…</p>}
            {overview && <>
                {section === "overview" && <Overview overview={overview} onOpen={go} />}
                {section === "inbox" && <Inbox company={companyId} bots={overview.bots} me={session.email} members={members}
                    canned={canned} signal={signal} focus={focus} realtime={live ? realtime : null} onUnread={setUnread} onLogout={onLogout} />}
                {section === "visitors" && <Visitors company={companyId} bots={overview.bots} signal={visitorSignal}
                    onOpenChat={id => { setFocus(id); setSection("inbox"); }} />}
                {section === "chatbots" && <Chatbots key={companyId} overview={overview} onChanged={loadOverview} />}
                {section === "team" && manage && <Team key={companyId} company={companyId} role={company.role} me={session.email} />}
                {section === "canned" && <Canned company={companyId} replies={canned} onChanged={loadCanned} manage={manage} />}
                {section === "profile" && <Profile key={companyId} company={companyId} email={session.email} />}
                {section === "tutorial" && <Tutorial />}
            </>}
        </main>
    </div>;
}
