"use client";

import { useEffect, useState } from "react";
import { Headshot } from "./headshot";

export default function BotSettings({ id, section, api, onSaved, onDeleted }) {
    const [bot, setBot] = useState(null);
    const [origins, setOrigins] = useState("");
    const [confirm, setConfirm] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [script, setScript] = useState("");
    const [answers, setAnswers] = useState(null);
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

    useEffect(() => {
        if (section !== "ai") return;
        let active = true;
        api(path + "/cache").then(data => { if (active) setAnswers(data.answers); })
            .catch(problem => { if (active) setError(problem.message); });
        return () => { active = false; };
    }, [api, path, section]);

    function update(fields) { setBot(current => ({ ...current, ...fields })); }
    function changeWebhook(key, fields) {
        update({ webhooks: bot.webhooks.map(hook => hook.id === key ? { ...hook, ...fields } : hook) });
    }
    function changeNudge(key, fields) {
        update({ nudges: bot.nudges.map(nudge => nudge.id === key ? { ...nudge, ...fields, auto: false } : nudge) });
    }
    function changeReply(key, fields) {
        update({ quick_replies: bot.quick_replies.map(reply => reply.id === key ? { ...reply, ...fields } : reply) });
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
        {["widget", "ai"].includes(section) && <form onSubmit={event => {
            event.preventDefault();
            run(async () => {
                const updated = await api(path, { ...bot, origins: origins.split(/\r?\n/).map(line => line.trim()).filter(Boolean) });
                update(updated);
                onSaved(updated);
                if (section === "ai") setAnswers((await api(path + "/cache")).answers);
                setNotice(updated.generated ? "Settings saved. Proactive messages were written from your AI instructions."
                    : "Settings saved.");
            });
        }}>
            <fieldset disabled={busy}>
                {section === "widget" && <>
                <h2>Appearance</h2>
                <label htmlFor="bot-name">Chatbot name</label>
                <input id="bot-name" value={bot.name} maxLength={80} required onChange={event => update({ name: event.target.value })} />
                <Headshot id="ai-headshot" label="AI assistant headshot" avatar={bot.avatar} name={bot.name}
                    disabled={busy} run={run} onChange={avatar => update({ avatar })} />
                <Headshot id="launcher-icon" label="Chat button icon" avatar={bot.launcher_icon} fit="contain" placeholder="💬"
                    disabled={busy} run={run} onChange={launcher_icon => update({ launcher_icon })} />
                <p className="hint">Optional. A transparent PNG or WebP shows without the round background. Remove it to use the default button.</p>
                <label htmlFor="bot-color">Widget color</label>
                <input id="bot-color" type="color" value={bot.color} onChange={event => update({ color: event.target.value })} />
                <label htmlFor="bot-greeting">Welcome message</label>
                <textarea id="bot-greeting" value={bot.greeting} maxLength={500} required onChange={event => update({ greeting: event.target.value })} />
                <label htmlFor="bot-origins">Website origins, one per line</label>
                <textarea id="bot-origins" value={origins} placeholder="https://example.com" onChange={event => setOrigins(event.target.value)} />
                <label className="inline-field"><input type="checkbox" checked={Boolean(bot.auto_open)}
                    onChange={event => update({ auto_open: event.target.checked })} /> Open the chat automatically on every page load</label>
                <p className="hint">When off, the chat opens by itself only on a visitor's first visit.</p>
                <div className="settings-heading">
                    <h3>Proactive messages</h3>
                    <button type="button" className="secondary" disabled={bot.nudges.length >= 10} onClick={() => update({
                        nudges: [...bot.nudges, { id: crypto.randomUUID(), delay: bot.nudges.length ? 10 : 0, text: "" }]
                    })}>Add message</button>
                </div>
                <div className="settings-heading">
                    <p className="hint">Saving new AI instructions writes these messages for you, unless you have edited them.</p>
                    <button type="button" className="secondary" disabled={!bot.prompt || !bot.active_webhook} onClick={() => run(async () => {
                        const { nudges } = await api(path + "/nudges", {});
                        update({ nudges });
                        setNotice("Messages written from your saved AI instructions. Review them, then save.");
                    })}>Generate from AI instructions</button>
                </div>
                <p className="hint">They replace the welcome message. The first appears as soon as the page loads, and each next one the given seconds after the previous, even while the visitor browses other pages, until they reply. They are saved in the chat with the visitor's first message and do not call the AI.</p>
                {!bot.nudges.length && <button type="button" className="secondary" onClick={() => update({ nudges: [
                    [0, "How can we help you today? 😊"],
                    [10, "Welcome to " + bot.name + "! We'd love to tell you what we do."],
                    [10, "Here's what we offer: [list your services]."],
                    [20, "Which service are you interested in? Ask me anything about it."],
                    [20, "🎉 Special offer: [describe your current offer]. Reply to claim it!"]
                ].map(([delay, text]) => ({ id: crypto.randomUUID(), delay, text })) })}>Add suggested messages</button>}
                {bot.nudges.map((nudge, index) => <fieldset key={nudge.id} className="hook">
                    {index ? <>
                    <label htmlFor={nudge.id + "-delay"}>Seconds after the previous message</label>
                    <input id={nudge.id + "-delay"} type="number" min={0} max={3600} required value={nudge.delay}
                        onChange={event => changeNudge(nudge.id, { delay: event.target.value === "" ? "" : Number(event.target.value) })} />
                    </> : <p className="hint">Shown as soon as the page loads.</p>}
                    <label htmlFor={nudge.id + "-text"}>Message{nudge.auto ? " (written by AI)" : ""}</label>
                    <textarea id={nudge.id + "-text"} rows={3} maxLength={500} required value={nudge.text}
                        onChange={event => changeNudge(nudge.id, { text: event.target.value })} />
                    <button type="button" className="secondary" onClick={() => update({
                        nudges: bot.nudges.filter(item => item.id !== nudge.id)
                    })}>Remove message</button>
                </fieldset>)}
                </>}
                {section === "ai" && <>
                <h2>AI configuration</h2>
                <label htmlFor="bot-prompt">AI instructions</label>
                <textarea id="bot-prompt" rows={4} value={bot.prompt} maxLength={4000} onChange={event => update({ prompt: event.target.value })} />
                <div className="settings-heading">
                    <h3>n8n webhooks</h3>
                    <button type="button" className="secondary" disabled={bot.webhooks.length >= 10} onClick={() => {
                        const id = crypto.randomUUID();
                        update({ webhooks: [...bot.webhooks, { id, name: "", url: "" }], active_webhook: bot.active_webhook || id });
                    }}>Add webhook</button>
                </div>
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
                <label className="inline-field"><input type="checkbox" checked={Boolean(bot.cache_replies)}
                    onChange={event => update({ cache_replies: event.target.checked })} /> Save AI answers and reuse them for repeated questions</label>
                <p className="hint">A question that asks the same thing as an earlier one gets the saved answer without calling the webhook. Saved answers expire after 30 days and are cleared when the AI instructions change.</p>
                <label htmlFor="active-hook">Active webhook</label>
                <select id="active-hook" value={bot.active_webhook || ""} onChange={event => update({ active_webhook: event.target.value || null })}>
                    <option value="">AI disabled</option>
                    {bot.webhooks.map(hook => <option key={hook.id} value={hook.id}>{hook.name || "New webhook"}</option>)}
                </select>
                <div className="settings-heading">
                    <h3>Quick replies</h3>
                    <button type="button" className="secondary" disabled={bot.quick_replies.length >= 30} onClick={() => update({
                        quick_replies: [...bot.quick_replies, { id: crypto.randomUUID(), label: "", keywords: [], answer: "" }]
                    })}>Add quick reply</button>
                </div>
                <p className="hint">Shown as buttons in the chat. A matching button or keyword is answered with your saved text, without calling the AI webhook.</p>
                {bot.quick_replies.map(reply => <fieldset key={reply.id} className="hook">
                    <label htmlFor={reply.id + "-label"}>Button text</label>
                    <input id={reply.id + "-label"} value={reply.label} maxLength={60} required placeholder="Pricing"
                        onChange={event => changeReply(reply.id, { label: event.target.value })} />
                    <label htmlFor={reply.id + "-keywords"}>Keywords, separated by commas</label>
                    <input id={reply.id + "-keywords"} placeholder="price, prices, cost, rates"
                        value={Array.isArray(reply.keywords) ? reply.keywords.join(", ") : reply.keywords}
                        onChange={event => changeReply(reply.id, { keywords: event.target.value })} />
                    <label htmlFor={reply.id + "-answer"}>Answer</label>
                    <textarea id={reply.id + "-answer"} rows={4} value={reply.answer} maxLength={4000} required
                        onChange={event => changeReply(reply.id, { answer: event.target.value })} />
                    <button type="button" className="secondary" onClick={() => update({
                        quick_replies: bot.quick_replies.filter(item => item.id !== reply.id)
                    })}>Remove quick reply</button>
                </fieldset>)}
                </>}
                <div className="settings-footer"><button type="submit">Save settings</button></div>
            </fieldset>
        </form>}
        {section === "ai" && answers && <div className="embed-settings">
            <div className="settings-heading">
                <h2>Saved AI answers</h2>
                {answers.length > 0 && <button type="button" className="secondary" disabled={busy} onClick={() => run(async () => {
                    setAnswers((await api(path + "/cache", { id: "all" })).answers);
                    setNotice("Saved answers cleared.");
                })}>Clear all</button>}
            </div>
            {!answers.length && <p className="hint">No saved answers yet. They appear here after the AI answers visitors' questions.</p>}
            {answers.map(answer => <fieldset key={answer.id} className="hook">
                <p><strong>{answer.question}</strong> · used {answer.hits} {answer.hits === 1 ? "time" : "times"}</p>
                <p className="hint" style={{ whiteSpace: "pre-wrap" }}>{answer.answer.length > 400 ? answer.answer.slice(0, 400) + "…" : answer.answer}</p>
                <button type="button" className="secondary" disabled={busy} onClick={() => run(async () => {
                    setAnswers((await api(path + "/cache", { id: answer.id })).answers);
                })}>Delete</button>
            </fieldset>)}
        </div>}
        {section === "widget" && <div className="embed-settings">
            <div className="settings-heading">
                <h2>Website embed</h2>
                <button type="button" className="secondary" onClick={() => run(async () => {
                    await navigator.clipboard.writeText(script);
                    setNotice("Embed code copied.");
                })}>Copy code</button>
            </div>
            <textarea id="embed-code" aria-label="Embed code" readOnly rows={3} value={script} onFocus={event => event.target.select()} />
            <p className="hint">Paste this before the closing <code>&lt;/body&gt;</code> tag, then add the website origin above.</p>
        </div>}
        {section === "delete" && <form className="danger-zone" onSubmit={event => {
            event.preventDefault();
            run(async () => {
                await api(path + "/delete", { confirm });
                onDeleted();
            });
        }}>
            <h2>Delete chatbot</h2>
            <p>This permanently deletes <strong>{bot.name}</strong>, its conversations and visitor history. Websites using its embed code stop showing the chat.</p>
            <label htmlFor="delete-confirm">Type the chatbot name to confirm</label>
            <input id="delete-confirm" value={confirm} onChange={event => setConfirm(event.target.value)} autoComplete="off" />
            <div className="settings-footer"><button type="submit" className="danger" disabled={busy || confirm !== bot.name}>Delete chatbot</button></div>
        </form>}
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
    </section>;
}
