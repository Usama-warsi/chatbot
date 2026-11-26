"use client";

import { useCallback, useEffect, useState } from "react";
import { ago, api } from "../ui/client";
import { BrandLogo } from "../ui/login";
import { useSession } from "../ui/session";

function Admin({ session, onLogout }) {
    const [data, setData] = useState(null);
    const [name, setName] = useState("");
    const [owner, setOwner] = useState("");
    const [renaming, setRenaming] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const load = useCallback(() => api("/api/admin").then(setData).catch(problem => {
        if ([401, 403].includes(problem.status)) onLogout();
        else setError(problem.message);
    }), [onLogout]);
    useEffect(() => { load(); }, [load]);

    async function run(action) {
        setBusy(true); setError(""); setNotice("");
        try { await action(); await load(); }
        catch (problem) { setError(problem.message); }
        finally { setBusy(false); }
    }

    if (!session.superAdmin) return <main className="page-loading"><p>Only platform administrators can open this page.</p>
        <a className="button-link" href="/dashboard">Go to dashboard</a></main>;

    const totals = data?.totals;
    return <div className="admin-page">
        <header className="admin-top">
            <BrandLogo width={128} />
            <div className="row-actions">
                <a className="button-link secondary" href="/dashboard">Open dashboard</a>
                <button type="button" className="link-button" onClick={async () => { await api("/api/auth", { action: "logout" }).catch(() => {}); onLogout(); }}>Sign out</button>
            </div>
        </header>
        <main className="admin-main">
            <div><p className="eyebrow">Platform admin</p><h1>Companies</h1></div>
            {totals && <div className="stat-grid">
                {[["Companies", totals.companies], ["Staff accounts", totals.staff], ["Chatbots", totals.bots], ["Conversations", totals.conversations], ["Visitors online", totals.online]]
                    .map(([label, value]) => <div key={label} className="stat-card"><span>{label}</span><strong>{value}</strong></div>)}
            </div>}
            <section className="panel">
                <h2>Create a company</h2>
                <p className="muted">The owner receives a sign-in code by email and can invite their own admins and agents.</p>
                <form className="invite-grid" onSubmit={event => {
                    event.preventDefault();
                    run(async () => {
                        const company = await api("/api/admin", { name, ownerEmail: owner || undefined });
                        setName(""); setOwner("");
                        setNotice(company.invite ? (company.invite.sent ? `Created ${company.name}. Invitation sent to ${company.invite.email}.`
                            : `Created ${company.name}. The invitation email failed; the owner can request a code on the login page.`) : `Created ${company.name}.`);
                    });
                }}>
                    <div><label htmlFor="company-name">Company name</label>
                        <input id="company-name" required maxLength={80} value={name} onChange={event => setName(event.target.value)} /></div>
                    <div><label htmlFor="owner-email">Owner email</label>
                        <input id="owner-email" type="email" value={owner} placeholder="owner@company.com" onChange={event => setOwner(event.target.value)} /></div>
                    <div className="invite-submit"><button type="submit" disabled={busy}>Create company</button></div>
                </form>
                {notice && <p className="form-notice" role="status">{notice}</p>}
                {error && <p className="form-error" role="alert">{error}</p>}
            </section>
            <section className="panel">
                <h2>All companies</h2>
                {!data && <p className="muted">Loading…</p>}
                {data && <div className="table-wrap"><table className="data-table">
                    <thead><tr><th>Company</th><th>Owners</th><th>Staff</th><th>Chatbots</th><th>Status</th><th /></tr></thead>
                    <tbody>{data.companies.map(company => <tr key={company.id}>
                        <td>{renaming?.id === company.id ? <form className="inline-form" onSubmit={event => {
                            event.preventDefault();
                            run(async () => { await api("/api/admin/" + company.id, { name: renaming.name }); setRenaming(null); });
                        }}>
                            <input value={renaming.name} maxLength={80} required aria-label="Company name" autoFocus
                                onChange={event => setRenaming({ ...renaming, name: event.target.value })} />
                            <button type="submit" className="small" disabled={busy}>Save</button>
                            <button type="button" className="secondary small" onClick={() => setRenaming(null)}>Cancel</button>
                        </form> : <><strong>{company.name}</strong><small>Created {ago(company.created_at)}</small></>}</td>
                        <td>{company.owners.join(", ") || <span className="muted">No owner yet</span>}</td>
                        <td>{company.staff}</td>
                        <td>{company.bots}</td>
                        <td><span className={"pill " + (company.status === "active" ? "human" : "closed")}>{company.status}</span></td>
                        <td><div className="row-actions">
                            <a className="button-link secondary small" href={`/dashboard?company=${company.id}&section=overview`}>Open</a>
                            <a className="button-link secondary small" href={`/dashboard?company=${company.id}&section=team`}>Team</a>
                            <button type="button" className="secondary small" onClick={() => setRenaming({ id: company.id, name: company.name })}>Rename</button>
                            <button type="button" className="secondary small" disabled={busy} onClick={() => {
                                const next = company.status === "active" ? "suspended" : "active";
                                if (next === "suspended" && !window.confirm(`Suspend ${company.name}? Its staff are signed out of it and its chat widgets stop working.`)) return;
                                run(() => api("/api/admin/" + company.id, { status: next }));
                            }}>{company.status === "active" ? "Suspend" : "Activate"}</button>
                        </div></td>
                    </tr>)}</tbody>
                </table></div>}
            </section>
        </main>
    </div>;
}

export default function AdminPage() {
    const { session, error, logout } = useSession();
    if (error) return <p className="startup-error" role="alert">{error}</p>;
    if (!session) return <div className="page-loading" role="status">Loading…</div>;
    return <Admin session={session} onLogout={logout} />;
}
