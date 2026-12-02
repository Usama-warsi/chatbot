"use client";

import { useCallback, useEffect, useState } from "react";
import { ago, api, Icon, IconButton, ThemeSwitch } from "../ui/client";
import { BrandLogo } from "../ui/login";
import { useSession } from "../ui/session";

const sections = {
    overview: ["Overview", "overview"], companies: ["Companies", "companies"], users: ["Users", "users"], staff: ["Admins & moderators", "shield"]
};
const roleLabels = { owner: "Main admin", admin: "Admin", moderator: "Moderator" };
const companyRoles = ["owner", "admin", "agent"];
const title = value => value[0].toUpperCase() + value.slice(1);

function useRunner(onDone) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const run = useCallback(async (action, success) => {
        setBusy(true); setError(""); setNotice("");
        try {
            const result = await action();
            await onDone?.();
            if (success) setNotice(typeof success === "function" ? success(result) : success);
        } catch (problem) {
            setError(problem.message);
        } finally {
            setBusy(false);
        }
    }, [onDone]);
    const messages = <>
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
    </>;
    return { busy, run, messages };
}

const inviteNote = result => result.sent ? `Invitation code sent to ${result.email}.`
    : `${result.email} was added, but the email failed. They can request a code on the login page.`;

function CreateCompany({ onCreated }) {
    const [name, setName] = useState("");
    const [owner, setOwner] = useState("");
    const { busy, run, messages } = useRunner(onCreated);
    return <section className="panel">
        <h2>Create a company</h2>
        <p className="muted">The owner gets a sign-in code by email and can invite their own admins and agents.</p>
        <form className="invite-grid" onSubmit={event => {
            event.preventDefault();
            run(() => api("/api/admin/companies", { name, ownerEmail: owner || undefined }), company => {
                setName(""); setOwner("");
                return `Created ${company.name}.` + (company.invite ? " " + inviteNote(company.invite) : "");
            });
        }}>
            <div><label htmlFor="company-name">Company name</label>
                <input id="company-name" required maxLength={80} value={name} onChange={event => setName(event.target.value)} /></div>
            <div><label htmlFor="owner-email">Owner email</label>
                <input id="owner-email" type="email" value={owner} placeholder="owner@company.com" onChange={event => setOwner(event.target.value)} /></div>
            <div className="invite-submit"><button type="submit" disabled={busy}>Create company</button></div>
        </form>
        {messages}
    </section>;
}

function CompanyDetail({ id, admin, onChanged, onClose }) {
    const [data, setData] = useState(null);
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [role, setRole] = useState("agent");
    const load = useCallback(async () => {
        const result = await api("/api/admin/companies/" + id);
        setData(result);
        setName(result.company.name);
        await onChanged();
    }, [id, onChanged]);
    const { busy, run, messages } = useRunner(load);
    useEffect(() => { run(async () => {}); }, [run]);
    const path = "/api/admin/companies/" + id;

    if (!data) return <section className="panel">{messages}<p className="muted">Loading company…</p></section>;
    const { company, members, bots } = data;
    return <div className="section-stack">
        <section className="panel">
            <div className="panel-head">
                <div><p className="eyebrow">Company</p><h2>{company.name}</h2>
                    <small className="muted">Created {ago(company.created_at)} · {bots.length} chatbot{bots.length === 1 ? "" : "s"} · {members.length} user{members.length === 1 ? "" : "s"}</small></div>
                <div className="row-actions">
                    <span className={"pill " + (company.status === "active" ? "human" : "closed")}>{company.status}</span>
                    <a className="button-link secondary small" href={`/dashboard?company=${company.id}&section=overview`}>Open dashboard</a>
                    <button type="button" className="secondary small" onClick={onClose}>Back to list</button>
                </div>
            </div>
            {admin && <div className="invite-grid">
                <form className="inline-form" onSubmit={event => {
                    event.preventDefault();
                    run(() => api(path, { name }), "Company renamed.");
                }}>
                    <input aria-label="Company name" value={name} maxLength={80} required onChange={event => setName(event.target.value)} />
                    <button type="submit" className="small" disabled={busy || name === company.name}>Rename</button>
                </form>
                <div className="row-actions">
                    <button type="button" className={company.status === "active" ? "danger small" : "small"} disabled={busy} onClick={() => {
                        const next = company.status === "active" ? "suspended" : "active";
                        if (next === "suspended" && !window.confirm(`Suspend ${company.name}? Its users lose access and its chat widgets stop working.`)) return;
                        run(() => api(path, { status: next }), next === "active" ? "Company activated." : "Company suspended.");
                    }}>{company.status === "active" ? "Suspend company" : "Activate company"}</button>
                </div>
            </div>}
            {messages}
        </section>
        {admin && <section className="panel">
            <h2>Add a user to {company.name}</h2>
            <form className="invite-grid" onSubmit={event => {
                event.preventDefault();
                run(() => api(path + "/members", { email, role }), result => { setEmail(""); return inviteNote(result); });
            }}>
                <div><label htmlFor="member-email">Email</label>
                    <input id="member-email" type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="user@company.com" /></div>
                <div><label htmlFor="member-role">Role</label>
                    <select id="member-role" value={role} onChange={event => setRole(event.target.value)}>
                        {companyRoles.map(item => <option key={item} value={item}>{title(item)}</option>)}
                    </select></div>
                <div className="invite-submit"><button type="submit" disabled={busy}>Send invitation</button></div>
            </form>
            <p className="hint">Owners and admins see every chatbot. Agents only see the chatbots assigned to them in the company's Team page.</p>
        </section>}
        <section className="panel">
            <h2>Users <span className="count-badge">{members.length}</span></h2>
            {!members.length && <p className="muted">No users yet.</p>}
            {members.length > 0 && <div className="table-wrap"><table className="data-table">
                <thead><tr><th>Email</th><th>Role</th><th>Chatbots</th><th>Added</th>{admin && <th />}</tr></thead>
                <tbody>{members.map(member => <tr key={member.email}>
                    <td><strong>{member.email}</strong></td>
                    <td>{admin ? <select aria-label={"Role for " + member.email} value={member.role} disabled={busy}
                        onChange={event => run(() => api(path + "/members/update", { email: member.email, role: event.target.value }), "Role updated.")}>
                        {companyRoles.map(item => <option key={item} value={item}>{title(item)}</option>)}
                    </select> : title(member.role)}</td>
                    <td>{member.role === "agent" ? (bots.filter(bot => member.bots.includes(bot.id)).map(bot => bot.name).join(", ") || <span className="muted">None assigned</span>)
                        : <span className="muted">All chatbots</span>}</td>
                    <td>{ago(member.created_at)}</td>
                    {admin && <td><IconButton icon="trash" label="Remove user" danger disabled={busy} onClick={() => {
                        if (!window.confirm(`Remove ${member.email} from ${company.name}?`)) return;
                        run(() => api(path + "/members/update", { email: member.email, remove: true }), "User removed.");
                    }} /></td>}
                </tr>)}</tbody>
            </table></div>}
        </section>
    </div>;
}

function Companies({ data, admin, reload, open, setOpen }) {
    const [search, setSearch] = useState("");
    if (open) return <CompanyDetail key={open} id={open} admin={admin} onChanged={reload} onClose={() => setOpen("")} />;
    const query = search.trim().toLowerCase();
    const companies = data.companies.filter(company => !query || company.name.toLowerCase().includes(query) ||
        company.owners.some(owner => owner.includes(query)));
    return <div className="section-stack">
        <CreateCompany onCreated={reload} />
        <section className="panel">
            <div className="panel-head"><h2>All companies <span className="count-badge">{data.companies.length}</span></h2>
                <input type="search" className="search-input" placeholder="Search companies or owners" value={search} onChange={event => setSearch(event.target.value)} /></div>
            <div className="table-wrap"><table className="data-table">
                <thead><tr><th>Company</th><th>Owners</th><th>Users</th><th>Chatbots</th><th>Status</th><th /></tr></thead>
                <tbody>{companies.map(company => <tr key={company.id}>
                    <td><strong>{company.name}</strong><small>Created {ago(company.created_at)}</small></td>
                    <td>{company.owners.join(", ") || <span className="muted">No owner yet</span>}</td>
                    <td>{company.staff}</td>
                    <td>{company.bots}</td>
                    <td><span className={"pill " + (company.status === "active" ? "human" : "closed")}>{company.status}</span></td>
                    <td><div className="row-actions">
                        <button type="button" className="small" onClick={() => setOpen(company.id)}>{admin ? "Manage" : "View"}</button>
                        {admin && <a className="button-link secondary small" href={`/dashboard?company=${company.id}&section=overview`}>Dashboard</a>}
                    </div></td>
                </tr>)}</tbody>
            </table></div>
            {!companies.length && <p className="muted empty-state">No companies match.</p>}
        </section>
    </div>;
}

function Users({ companies, admin, onOpenCompany }) {
    const [data, setData] = useState(null);
    const [search, setSearch] = useState("");
    const [email, setEmail] = useState("");
    const [company, setCompany] = useState("");
    const [role, setRole] = useState("agent");
    const load = useCallback(() => api("/api/admin/users").then(setData), []);
    const { busy, run, messages } = useRunner(load);
    useEffect(() => { run(async () => {}); }, [run]);
    const query = search.trim().toLowerCase();
    const users = (data?.users || []).filter(user => !query || user.email.includes(query) ||
        user.companies.some(item => item.name.toLowerCase().includes(query)));

    return <div className="section-stack">
        {admin && <section className="panel">
            <h2>Add a user to a company</h2>
            <form className="invite-grid" onSubmit={event => {
                event.preventDefault();
                run(() => api(`/api/admin/companies/${company}/members`, { email, role }), result => { setEmail(""); return inviteNote(result); });
            }}>
                <div><label htmlFor="user-email">Email</label>
                    <input id="user-email" type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="user@company.com" /></div>
                <div><label htmlFor="user-company">Company</label>
                    <select id="user-company" required value={company} onChange={event => setCompany(event.target.value)}>
                        <option value="">Choose a company</option>
                        {companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select></div>
                <div><label htmlFor="user-role">Role</label>
                    <select id="user-role" value={role} onChange={event => setRole(event.target.value)}>
                        {companyRoles.map(item => <option key={item} value={item}>{title(item)}</option>)}
                    </select></div>
                <div className="invite-submit"><button type="submit" disabled={busy}>Send invitation</button></div>
            </form>
            {messages}
        </section>}
        <section className="panel">
            <div className="panel-head"><h2>All users <span className="count-badge">{data?.users.length ?? "…"}</span></h2>
                <input type="search" className="search-input" placeholder="Search email or company" value={search} onChange={event => setSearch(event.target.value)} /></div>
            {!admin && messages}
            {data && <div className="table-wrap"><table className="data-table">
                <thead><tr><th>Email</th><th>Platform</th><th>Companies</th><th>Since</th></tr></thead>
                <tbody>{users.map(user => <tr key={user.email}>
                    <td><strong>{user.email}</strong></td>
                    <td>{user.platform ? <span className="pill human">{roleLabels[user.platform]}</span> : <span className="muted">—</span>}</td>
                    <td>{user.companies.length ? <div className="chips">{user.companies.map(item => <button key={item.id} type="button"
                        className="chip" onClick={() => onOpenCompany(item.id)}>{item.name} · {title(item.role)}</button>)}</div>
                        : <span className="muted">No company</span>}</td>
                    <td>{user.since ? ago(user.since) : <span className="muted">Server setting</span>}</td>
                </tr>)}</tbody>
            </table></div>}
            {data && !users.length && <p className="muted empty-state">No users match.</p>}
        </section>
    </div>;
}

function Staff({ me, admin }) {
    const [data, setData] = useState(null);
    const [email, setEmail] = useState("");
    const [role, setRole] = useState("moderator");
    const load = useCallback(() => api("/api/admin/users").then(result => setData(result.staff)), []);
    const { busy, run, messages } = useRunner(load);
    useEffect(() => { run(async () => {}); }, [run]);

    return <div className="section-stack">
        <section className="panel">
            <h2>Platform roles</h2>
            <ul className="role-list">
                <li><strong>Main admin</strong> Set in <code>SUPPORT_ADMIN_EMAILS</code> on the server. Full access; can't be removed here.</li>
                <li><strong>Admin</strong> Full access: companies, every company's users, and other admins and moderators.</li>
                <li><strong>Moderator</strong> Can view companies and users, and create new companies.</li>
            </ul>
        </section>
        {admin && <section className="panel">
            <h2>Add an admin or moderator</h2>
            <form className="invite-grid" onSubmit={event => {
                event.preventDefault();
                run(() => api("/api/admin/staff", { email, role }), result => { setEmail(""); return inviteNote(result); });
            }}>
                <div><label htmlFor="staff-email">Email</label>
                    <input id="staff-email" type="email" required value={email} onChange={event => setEmail(event.target.value)} /></div>
                <div><label htmlFor="staff-role">Role</label>
                    <select id="staff-role" value={role} onChange={event => setRole(event.target.value)}>
                        <option value="moderator">Moderator</option>
                        <option value="admin">Admin</option>
                    </select></div>
                <div className="invite-submit"><button type="submit" disabled={busy}>Add and send code</button></div>
            </form>
            {messages}
        </section>}
        <section className="panel">
            <h2>Platform staff <span className="count-badge">{data?.length ?? "…"}</span></h2>
            {!admin && messages}
            {data && <div className="table-wrap"><table className="data-table">
                <thead><tr><th>Email</th><th>Role</th><th>Added by</th>{admin && <th />}</tr></thead>
                <tbody>{data.map(item => {
                    const fixed = item.locked || item.email === me || !admin;
                    return <tr key={item.email}>
                        <td><strong>{item.email}</strong>{item.email === me && <small>You</small>}</td>
                        <td>{fixed ? <span className="pill human">{roleLabels[item.role]}</span>
                            : <select aria-label={"Role for " + item.email} value={item.role} disabled={busy}
                                onChange={event => run(() => api("/api/admin/staff/update", { email: item.email, role: event.target.value }), "Role updated.")}>
                                <option value="moderator">Moderator</option>
                                <option value="admin">Admin</option>
                            </select>}</td>
                        <td>{item.locked ? <span className="muted">Server setting</span> : <>{item.added_by || "—"}<small>{item.created_at && ago(item.created_at)}</small></>}</td>
                        {admin && <td>{!fixed && <IconButton icon="trash" label="Remove access" danger disabled={busy} onClick={() => {
                            if (!window.confirm(`Remove platform access for ${item.email}?`)) return;
                            run(() => api("/api/admin/staff/update", { email: item.email, remove: true }), "Access removed.");
                        }} />}</td>}
                    </tr>;
                })}</tbody>
            </table></div>}
        </section>
    </div>;
}

function Admin({ session, onLogout }) {
    const [section, setSection] = useState("overview");
    const [data, setData] = useState(null);
    const [open, setOpen] = useState("");
    const [error, setError] = useState("");
    const [menuOpen, setMenuOpen] = useState(false);
    const admin = session.superAdmin;

    const load = useCallback(() => api("/api/admin").then(setData).catch(problem => {
        if ([401, 403].includes(problem.status)) onLogout();
        else setError(problem.message);
    }), [onLogout]);
    useEffect(() => { load(); }, [load]);

    function go(next) { setSection(next); setOpen(""); setMenuOpen(false); }

    if (!session.platform) return <main className="page-loading"><p>Only platform staff can open this page.</p>
        <a className="button-link" href="/dashboard">Go to dashboard</a></main>;

    const totals = data?.totals;
    return <div className={"workspace" + (menuOpen ? " menu-open" : "")}>
        <aside className="sidebar">
            <div className="sidebar-brand"><BrandLogo width={128} />
                <button type="button" className="icon-button menu-toggle" aria-label="Close menu" onClick={() => setMenuOpen(false)}>×</button></div>
            <div className="company-name"><small>Platform</small><strong>{roleLabels[session.platform]}</strong></div>
            <nav aria-label="Platform admin">
                {Object.entries(sections).map(([key, [label, icon]]) => <button key={key} type="button"
                    aria-current={section === key ? "page" : undefined} onClick={() => go(key)}>
                    <span className="nav-icon"><Icon name={icon} /></span>{label}
                </button>)}
                {session.companies.length > 0 && <a className="nav-link" href="/dashboard"><span className="nav-icon"><Icon name="inbox" /></span>Company dashboard</a>}
            </nav>
            <div className="sidebar-footer">
                <ThemeSwitch />
                <div className="account">
                    <span className="account-email" title={session.email}>{session.email}</span>
                    <small className="muted">{roleLabels[session.platform]}</small>
                    <button type="button" className="link-button" onClick={async () => {
                        await api("/api/auth", { action: "logout" }).catch(() => {}); onLogout();
                    }}>Sign out</button>
                </div>
            </div>
        </aside>
        <main className="workspace-main">
            <header className="workspace-top">
                <button type="button" className="icon-button menu-toggle" aria-label="Open menu" onClick={() => setMenuOpen(true)}>☰</button>
                <div><p className="eyebrow">Platform admin</p><h1>{sections[section][0]}</h1></div>
            </header>
            {error && <p className="form-error" role="alert">{error}</p>}
            {!data && !error && <p className="muted" role="status">Loading…</p>}
            {data && <>
                {section === "overview" && <div className="section-stack">
                    <div className="stat-grid">
                        {[["Companies", totals.companies, "companies"], ["Company users", totals.staff, "users"], ["Chatbots", totals.bots],
                            ["Conversations", totals.conversations], ["Visitors online", totals.online]].map(([label, value, target]) =>
                            <button key={label} type="button" className="stat-card" disabled={!target} onClick={() => target && go(target)}>
                                <span>{label}</span><strong>{value}</strong></button>)}
                    </div>
                    <section className="panel">
                        <div className="panel-head"><h2>Newest companies</h2>
                            <button type="button" className="secondary small" onClick={() => go("companies")}>All companies</button></div>
                        <ul className="bot-cards">{[...data.companies].reverse().slice(0, 6).map(company => <li key={company.id}>
                            <span className="bot-dot" style={{ background: "var(--indigo)" }} aria-hidden="true">{company.name[0]}</span>
                            <div><strong>{company.name}</strong><small>{company.staff} users · {company.bots} chatbots · {company.status}</small></div>
                            <button type="button" className="secondary small" onClick={() => { setSection("companies"); setOpen(company.id); }}>{admin ? "Manage" : "View"}</button>
                        </li>)}</ul>
                        {!data.companies.length && <p className="muted">No companies yet.</p>}
                    </section>
                </div>}
                {section === "companies" && <Companies data={data} admin={admin} reload={load} open={open} setOpen={setOpen} />}
                {section === "users" && <Users companies={data.companies} admin={admin}
                    onOpenCompany={id => { setSection("companies"); setOpen(id); }} />}
                {section === "staff" && <Staff me={session.email} admin={admin} />}
            </>}
        </main>
    </div>;
}

export default function AdminPage() {
    const { session, error, logout } = useSession();
    if (error) return <p className="startup-error" role="alert">{error}</p>;
    if (!session) return <div className="page-loading" role="status">Loading…</div>;
    return <Admin session={session} onLogout={logout} />;
}
