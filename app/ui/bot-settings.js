"use client";

import { useEffect, useRef, useState } from "react";
import { IconButton } from "./client";
import { Headshot } from "./headshot";
import { ProactiveEditor, QuickReplyEditor, SavedAnswers } from "./message-editors";

export default function BotSettings({ id, section, api, onSaved, onDeleted }) {
    const [bot, setBot] = useState(null);
    const [origins, setOrigins] = useState("");
    const [confirm, setConfirm] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [script, setScript] = useState("");
    const [answers, setAnswers] = useState(null);
    const deleteDialog = useRef(null);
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

    async function run(action) {
        if (busy) return;
        setBusy(true); setNotice(""); setError("");
        try { await action(); }
        catch (problem) { setError(problem.message); }
        finally { setBusy(false); }
    }

    if (!bot) return <section className="thread bot-settings"><p role="status">{error || "Loading chatbot settings…"}</p></section>;
    return <section className="thread bot-settings">
        {["widget", "ai"].includes(section) && <form onInvalidCapture={event => event.target.closest("details")?.setAttribute("open", "")} onSubmit={event => {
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
                <ProactiveEditor bot={bot} busy={busy} onChange={nudges => update({ nudges })} onGenerate={() => run(async () => {
                    const { nudges } = await api(path + "/nudges", {});
                    update({ nudges });
                    setNotice("Messages written from your saved AI instructions. Review them, then save.");
                })} />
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
                    <IconButton icon="trash" label="Remove webhook" danger onClick={() => update({
                        webhooks: bot.webhooks.filter(item => item.id !== hook.id),
                        active_webhook: bot.active_webhook === hook.id ? null : bot.active_webhook
                    })} />
                </fieldset>)}
                <label className="inline-field"><input type="checkbox" checked={Boolean(bot.cache_replies)}
                    onChange={event => update({ cache_replies: event.target.checked })} /> Save AI answers and reuse them for repeated questions</label>
                <p className="hint">A question that asks the same thing as an earlier one gets the saved answer without calling the webhook. Saved answers expire after 30 days and are cleared when the AI instructions change.</p>
                <label htmlFor="active-hook">Active webhook</label>
                <select id="active-hook" value={bot.active_webhook || ""} onChange={event => update({ active_webhook: event.target.value || null })}>
                    <option value="">AI disabled</option>
                    {bot.webhooks.map(hook => <option key={hook.id} value={hook.id}>{hook.name || "New webhook"}</option>)}
                </select>
                <QuickReplyEditor replies={bot.quick_replies} busy={busy} onChange={quick_replies => update({ quick_replies })}
                    canGenerate={Boolean(bot.prompt && bot.active_webhook)} onGenerate={() => run(async () => {
                        const { replies } = await api(path + "/quick-replies", {});
                        update({ quick_replies: [...bot.quick_replies, ...replies] });
                        setNotice(`The AI wrote ${replies.length} quick ${replies.length === 1 ? "reply" : "replies"}. Review them, then save.`);
                    })} />
                </>}
                <div className="settings-footer"><button type="submit">Save settings</button></div>
            </fieldset>
        </form>}
        {section === "ai" && answers && <SavedAnswers answers={answers} busy={busy}
            onDelete={id => run(async () => setAnswers((await api(path + "/cache", { id })).answers))}
            onClear={() => run(async () => {
                setAnswers((await api(path + "/cache", { id: "all" })).answers);
                setNotice("Saved answers cleared.");
            })}
            onPromote={answer => {
                if (bot.quick_replies.length >= 30) return setError("You already have 30 quick replies.");
                update({ quick_replies: [...bot.quick_replies, {
                    id: crypto.randomUUID(), label: answer.question.slice(0, 60), keywords: [], answer: answer.answer.slice(0, 4000)
                }] });
                setNotice("Added to quick replies above. Shorten its button text, then save settings.");
            }} />}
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
        {section === "data" && <div className="data-settings">
            <h2>Export</h2>
            <p className="hint">Download a copy at any time. Settings and chats are separate files.</p>
            <div className="data-actions">
                <a className="button-link secondary" href={path + "/export?part=settings"} download>Export settings</a>
                <a className="button-link secondary" href={path + "/export?part=chats"} download>Export chats & visitors</a>
            </div>
            <p className="hint">Settings: appearance, welcome and proactive messages, AI instructions, quick replies and icons. Webhook tokens are never included.
                Chats: every conversation with its messages and internal notes, plus visitor details and the pages they opened.</p>
            <h2>Import settings</h2>
            <p className="hint">Copy another chatbot's settings into <strong>{bot.name}</strong>. Its name, website origins and webhooks stay as they are.</p>
            <label htmlFor="import-settings">Settings file (.json)</label>
            <input id="import-settings" type="file" accept="application/json,.json" disabled={busy} onChange={event => {
                const file = event.target.files[0];
                event.target.value = "";
                if (!file) return;
                run(async () => {
                    let data;
                    try { data = JSON.parse(await file.text()); } catch { throw new Error("This file is not valid JSON."); }
                    if (!window.confirm(`Replace the appearance, instructions, quick replies and proactive messages of ${bot.name} with the settings from ${data.chatbot || "this file"}?`)) return;
                    const updated = await api(path + "/import", { revision: bot.revision, file: data });
                    update(updated);
                    onSaved(updated);
                    setNotice("Settings imported from " + (data.chatbot || "the file") + ".");
                });
            }} />
        </div>}
        {section === "delete" && <div className="danger-zone">
            <h2>Delete chatbot</h2>
            <p>This permanently deletes <strong>{bot.name}</strong>, its conversations and visitor history. Websites using its embed code stop showing the chat.</p>
            <div className="settings-footer"><button type="button" className="danger" onClick={() => { setConfirm(""); deleteDialog.current.showModal(); }}>Delete chatbot</button></div>
        </div>}
        <dialog ref={deleteDialog} className="modal" aria-labelledby="delete-title">
            <form method="dialog" onSubmit={event => {
                if (event.nativeEvent.submitter?.value !== "delete") return;
                event.preventDefault();
                run(async () => {
                    await api(path + "/delete", { confirm });
                    deleteDialog.current.close();
                    onDeleted();
                });
            }}>
                <h2 id="delete-title">Delete {bot.name}?</h2>
                <p className="modal-warning">Deleting can't be undone. Every conversation, message, internal note, visitor and setting of this chatbot is erased and cannot be recovered.</p>
                <p>Download what you want to keep first:</p>
                <div className="data-actions">
                    <a className="button-link secondary" href={path + "/export?part=chats"} download>Download chats & visitors</a>
                    <a className="button-link secondary" href={path + "/export?part=settings"} download>Download settings</a>
                </div>
                <label htmlFor="delete-confirm">Type <strong>{bot.name}</strong> to confirm</label>
                <input id="delete-confirm" value={confirm} onChange={event => setConfirm(event.target.value)} autoComplete="off" />
                {error && <p className="form-error" role="alert">{error}</p>}
                <div className="modal-actions">
                    <button type="submit" value="cancel" className="secondary" formNoValidate>Cancel</button>
                    <button type="submit" value="delete" className="danger" disabled={busy || confirm !== bot.name}>Delete permanently</button>
                </div>
            </form>
        </dialog>
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
    </section>;
}
