"use client";

import { useEffect, useState } from "react";

export default function BotSettings({ id, admin, api, onSaved }) {
    const [bot, setBot] = useState(null);
    const [origins, setOrigins] = useState("");
    const [email, setEmail] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [script, setScript] = useState("");
    const path = "/api/bots/" + id;

    useEffect(() => {
        let active = true;
        setScript(`<script src="${location.origin}/chatbot.js" data-chatbot-id="${id}"></script>`);
        api(path).then(data => {
            if (!active) return;
            setBot(data);
            setOrigins(data.origins.join("\n"));
        }).catch(problem => { if (active) setError(problem.message); });
        return () => { active = false; };
    }, [api, id, path]);

    function update(fields) { setBot(current => ({ ...current, ...fields })); }
    function changeWebhook(key, fields) {
        update({ webhooks: bot.webhooks.map(hook => hook.id === key ? { ...hook, ...fields } : hook) });
    }

    async function run(action) {
        if (busy) return;
        setBusy(true); setNotice(""); setError("");
        try { await action(); }
        catch (problem) { setError(problem.message); }
        finally { setBusy(false); }
    }

    if (!bot) return <section className="thread bot-settings"><p role="status">{error || "Loading chatbot settings…"}</p></section>;
    return <section className="thread bot-settings">
        <h2>Widget and AI settings</h2>
        <form onSubmit={event => {
            event.preventDefault();
            run(async () => {
                const updated = await api(path, { ...bot, origins: origins.split(/\r?\n/).map(line => line.trim()).filter(Boolean) });
                update(updated);
                onSaved(updated);
                setNotice("Settings saved.");
            });
        }}>
            <fieldset disabled={busy}>
                <label htmlFor="bot-name">Chatbot name</label>
                <input id="bot-name" value={bot.name} maxLength={80} required onChange={event => update({ name: event.target.value })} />
                <label htmlFor="bot-color">Widget color</label>
                <input id="bot-color" type="color" value={bot.color} onChange={event => update({ color: event.target.value })} />
                <label htmlFor="bot-greeting">Welcome message</label>
                <textarea id="bot-greeting" value={bot.greeting} maxLength={500} required onChange={event => update({ greeting: event.target.value })} />
                <label htmlFor="bot-origins">Website origins, one per line</label>
                <textarea id="bot-origins" value={origins} placeholder="https://example.com" onChange={event => setOrigins(event.target.value)} />
                <label htmlFor="bot-prompt">AI instructions</label>
                <textarea id="bot-prompt" rows={4} value={bot.prompt} maxLength={4000} onChange={event => update({ prompt: event.target.value })} />
                <h3>n8n webhooks</h3>
                {bot.webhooks.map(hook => <fieldset key={hook.id} className="hook">
                    <label htmlFor={hook.id + "-name"}>Webhook name</label>
                    <input id={hook.id + "-name"} value={hook.name} maxLength={80} required onChange={event => changeWebhook(hook.id, { name: event.target.value })} />
                    <label htmlFor={hook.id + "-url"}>Production webhook URL</label>
                    <input id={hook.id + "-url"} type="url" value={hook.url} required onChange={event => changeWebhook(hook.id, { url: event.target.value })} />
                    <label htmlFor={hook.id + "-token"}>Bearer token</label>
                    <input id={hook.id + "-token"} type="password" autoComplete="new-password" value={hook.token || ""}
                        placeholder={hook.hasToken ? "Saved token" : "Optional"} disabled={hook.clearToken}
                        onChange={event => changeWebhook(hook.id, { token: event.target.value })} />
                    {hook.hasToken && <label className="inline-field"><input type="checkbox" checked={Boolean(hook.clearToken)}
                        onChange={event => changeWebhook(hook.id, { clearToken: event.target.checked })} /> Remove saved token</label>}
                    <button type="button" className="secondary" onClick={() => update({
                        webhooks: bot.webhooks.filter(item => item.id !== hook.id),
                        active_webhook: bot.active_webhook === hook.id ? null : bot.active_webhook
                    })}>Remove webhook</button>
                </fieldset>)}
                <button type="button" className="secondary" disabled={bot.webhooks.length >= 10} onClick={() => {
                    const id = crypto.randomUUID();
                    update({ webhooks: [...bot.webhooks, { id, name: "", url: "" }], active_webhook: bot.active_webhook || id });
                }}>Add webhook</button>
                <label htmlFor="active-hook">Active webhook</label>
                <select id="active-hook" value={bot.active_webhook || ""} onChange={event => update({ active_webhook: event.target.value || null })}>
                    <option value="">AI disabled</option>
                    {bot.webhooks.map(hook => <option key={hook.id} value={hook.id}>{hook.name || "New webhook"}</option>)}
                </select>
                <button type="submit">Save settings</button>
            </fieldset>
        </form>
        <h3>Embed on your website</h3>
        <label htmlFor="embed-code">Embed code</label>
        <textarea id="embed-code" readOnly rows={3} value={script} onFocus={event => event.target.select()} />
        <a href={`/?bot=${id}`} target="_blank" rel="noopener">Open visitor preview</a>
        {admin && <div className="member-settings">
            <h3>Team access</h3>
            <form className="invite-form" onSubmit={event => {
                event.preventDefault();
                run(async () => {
                    const result = await api(path + "/invite", { email });
                    update({ members: [...new Set([...(bot.members || []), result.email])].sort() });
                    setEmail("");
                    setNotice(result.sent ? "Invitation code sent." : "Access was granted. The email failed to send. Retry the invitation or have the user request a code from the login page.");
                });
            }}>
                <label htmlFor="invite-email">Invite email</label>
                <input id="invite-email" type="email" required value={email} onChange={event => setEmail(event.target.value)} />
                <button type="submit" disabled={busy}>Send invitation</button>
            </form>
            {(bot.members || []).map(member => <div className="member-row" key={member}>
                <span>{member}</span><button type="button" disabled={busy} className="secondary" onClick={() => run(async () => {
                    await api(path + "/revoke", { email: member });
                    update({ members: bot.members.filter(email => email !== member) });
                    setNotice("Chatbot access revoked.");
                })}>Revoke access</button>
            </div>)}
        </div>}
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
    </section>;
}
