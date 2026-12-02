"use client";

import { useEffect, useRef, useState } from "react";
import { IconButton } from "./client";
import { Headshot } from "./headshot";
import { ProactiveEditor, QuickReplyEditor, SavedAnswers } from "./message-editors";
import { Card, Counter, SWATCHES, Switch } from "./settings-kit";

// What the form holds, without fields the server changes on every save, to tell whether anything is unsaved.
function snapshot(bot, origins) {
    const { revision, generated, ...fields } = bot;
    return JSON.stringify({ ...fields, origins });
}

export default function BotSettings({ id, section, api, onSaved, onDeleted }) {
    const [bot, setBot] = useState(null);
    const [origins, setOrigins] = useState("");
    const [confirm, setConfirm] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [script, setScript] = useState("");
    const [answers, setAnswers] = useState(null);
    const [saved, setSaved] = useState("");
    const [showToken, setShowToken] = useState([]);
    const [dataTest, setDataTest] = useState(null);
    const deleteDialog = useRef(null);
    const path = "/api/bots/" + id;

    useEffect(() => {
        let active = true;
        setScript(`<script src="${location.origin}/chatbot.js?id=${id}" async></script>`);
        api(path).then(data => {
            if (!active) return;
            setBot(data);
            setOrigins(data.origins.join("\n"));
            setSaved(snapshot(data, data.origins.join("\n")));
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

    const dirty = Boolean(bot) && snapshot(bot, origins) !== saved;
    const activeHook = bot?.webhooks.find(hook => hook.id === bot.active_webhook);

    if (!bot) return <section className="thread bot-settings"><p role="status">{error || "Loading chatbot settings…"}</p></section>;
    return <section className="thread bot-settings">
        {["widget", "ai"].includes(section) && <form className="settings-form" onInvalidCapture={event => event.target.closest("details")?.setAttribute("open", "")} onSubmit={event => {
            event.preventDefault();
            run(async () => {
                const updated = await api(path, { ...bot, origins: origins.split(/\r?\n/).map(line => line.trim()).filter(Boolean) });
                update(updated);
                setOrigins(updated.origins.join("\n"));
                setSaved(snapshot(updated, updated.origins.join("\n")));
                onSaved(updated);
                if (section === "ai") setAnswers((await api(path + "/cache")).answers);
                setNotice(updated.generated ? "Settings saved. Proactive messages were written from your AI instructions."
                    : "Settings saved.");
            });
        }}>
            <fieldset disabled={busy}>
                {section === "widget" && <>
                <Card title="Identity" description="How the assistant introduces itself and looks on your website.">
                    <label htmlFor="bot-name">Chatbot name</label>
                    <input id="bot-name" value={bot.name} maxLength={80} required onChange={event => update({ name: event.target.value })} />
                    <div className="media-row">
                        <Headshot id="ai-headshot" label="Assistant photo" avatar={bot.avatar} name={bot.name}
                            disabled={busy} run={run} onChange={avatar => update({ avatar })} />
                        <Headshot id="launcher-icon" label="Chat button icon" avatar={bot.launcher_icon} fit="contain" placeholder="💬"
                            disabled={busy} run={run} onChange={launcher_icon => update({ launcher_icon })} />
                    </div>
                    <p className="hint">A transparent PNG or WebP button icon shows without the round background. Leave it empty for the default button.</p>
                    <label htmlFor="bot-color">Brand color</label>
                    <div className="color-row">
                        {SWATCHES.map(color => <button key={color} type="button" className="swatch" style={{ background: color }}
                            aria-label={"Use " + color} aria-pressed={bot.color.toLowerCase() === color} onClick={() => update({ color })} />)}
                        <input id="bot-color" type="color" value={bot.color} aria-label="Custom color" onChange={event => update({ color: event.target.value })} />
                        <code>{bot.color}</code>
                    </div>
                </Card>
                <Card title="Welcome & behavior" description="What visitors see first and when the chat opens.">
                    <label htmlFor="bot-greeting">Welcome message <Counter value={bot.greeting} max={500} /></label>
                    <textarea id="bot-greeting" rows={2} value={bot.greeting} maxLength={500} required onChange={event => update({ greeting: event.target.value })} />
                    <p className="hint">Shown when there are no proactive messages. {"{agent}"} is replaced with the chatbot name.</p>
                    <Switch id="auto-open" checked={bot.auto_open} onChange={auto_open => update({ auto_open })}
                        label="Open the chat on every page load" description="When off, the chat opens by itself only on a visitor's first visit." />
                </Card>
                <ProactiveEditor bot={bot} busy={busy} onChange={nudges => update({ nudges })} onGenerate={() => run(async () => {
                    const { nudges } = await api(path + "/nudges", {});
                    update({ nudges });
                    setNotice("Messages written from your saved AI instructions. Review them, then save.");
                })} />
                <Card title="Websites" description="The chat only works on these addresses. Add each one on its own line, like https://example.com.">
                    <label htmlFor="bot-origins" className="sr-only">Website origins</label>
                    <textarea id="bot-origins" rows={3} value={origins} placeholder="https://example.com" onChange={event => setOrigins(event.target.value)} />
                </Card>
                </>}
                {section === "ai" && <>
                <Card title="AI instructions" description="Tell the assistant who it is and what it knows: your services, prices, contact details and anything it must never say.">
                    <label htmlFor="bot-prompt">Instructions <Counter value={bot.prompt} max={4000} /></label>
                    <textarea id="bot-prompt" className="prompt-box" rows={14} value={bot.prompt} maxLength={4000}
                        placeholder={"You are Sam, the assistant for …\n\nServices:\n- …\n\nContact: …"} onChange={event => update({ prompt: event.target.value })} />
                </Card>
                <Card title="AI connection" description="The n8n webhook that writes the AI replies. Choose which one is in use, or turn the AI off."
                    actions={<button type="button" className="secondary small" disabled={bot.webhooks.length >= 10} onClick={() => {
                        const id = crypto.randomUUID();
                        update({ webhooks: [...bot.webhooks, { id, name: "", url: "" }], active_webhook: bot.active_webhook || id });
                    }}>+ Add webhook</button>}>
                    <p className={"ai-status" + (activeHook ? " on" : "")} role="status">
                        {activeHook ? <>AI is on · using <strong>{activeHook.name || "new webhook"}</strong></> : "AI is off. Visitors wait for a support agent."}</p>
                    <div className="webhook-list">
                        {bot.webhooks.map(hook => <div key={hook.id} className={"webhook-card" + (bot.active_webhook === hook.id ? " active" : "")}>
                            <div className="webhook-head">
                                <label className="radio-label"><input type="radio" name="active-webhook" checked={bot.active_webhook === hook.id}
                                    onChange={() => update({ active_webhook: hook.id })} /> Use this webhook</label>
                                {bot.active_webhook === hook.id && <span className="badge">Active</span>}
                                <IconButton icon="trash" label="Remove webhook" danger onClick={() => update({
                                    webhooks: bot.webhooks.filter(item => item.id !== hook.id),
                                    active_webhook: bot.active_webhook === hook.id ? null : bot.active_webhook
                                })} />
                            </div>
                            <div className="field-grid">
                                <div>
                                    <label htmlFor={hook.id + "-name"}>Name</label>
                                    <input id={hook.id + "-name"} value={hook.name} maxLength={80} required placeholder="Main AI"
                                        onChange={event => changeWebhook(hook.id, { name: event.target.value })} />
                                </div>
                                <div>
                                    <label htmlFor={hook.id + "-url"}>Production webhook URL</label>
                                    <input id={hook.id + "-url"} type="url" value={hook.url} required placeholder="https://…/webhook/…"
                                        onChange={event => changeWebhook(hook.id, { url: event.target.value })} />
                                </div>
                            </div>
                            {showToken.includes(hook.id) || hook.token ? <>
                                <label htmlFor={hook.id + "-token"}>Bearer token</label>
                                <input id={hook.id + "-token"} type="password" autoComplete="new-password" value={hook.token || ""}
                                    placeholder={hook.hasToken ? "Saved token" : "Optional"} disabled={hook.clearToken}
                                    onChange={event => changeWebhook(hook.id, { token: event.target.value })} />
                                {hook.hasToken && <label className="inline-field"><input type="checkbox" checked={Boolean(hook.clearToken)}
                                    onChange={event => changeWebhook(hook.id, { clearToken: event.target.checked })} /> Remove saved token</label>}
                            </> : <button type="button" className="link-button token-toggle" onClick={() => setShowToken(list => [...list, hook.id])}>
                                {hook.hasToken ? "🔒 Token saved · change" : "+ Add a bearer token (optional)"}</button>}
                        </div>)}
                        <label className={"webhook-card off-card" + (bot.active_webhook ? "" : " active")}>
                            <input type="radio" name="active-webhook" checked={!bot.active_webhook} onChange={() => update({ active_webhook: null })} />
                            <span><strong>AI off</strong><small className="muted">Every message waits for a person in the inbox. Quick replies still answer.</small></span>
                        </label>
                    </div>
                </Card>
                <Card title="Live website data" description="A JSON address with your services, products, prices or posts. The AI reads it through the n8n Get Site Data tool whenever a visitor asks about them, so answers stay up to date.">
                    <label htmlFor="data-api">Data API URL</label>
                    <div className="input-action">
                        <input id="data-api" type="url" value={bot.data_api_url} placeholder="https://example.com/api/services.json"
                            onChange={event => { update({ data_api_url: event.target.value }); setDataTest(null); }} />
                        <button type="button" className="secondary" disabled={busy || !bot.data_api_url} onClick={() => run(async () => {
                            setDataTest(await api(path + "/data-test", { url: bot.data_api_url }));
                        })}>Test</button>
                    </div>
                    {dataTest && <div className={"test-result" + (dataTest.ok ? " ok" : " bad")} role="status">
                        <strong>{dataTest.ok ? "✓ " : "✕ "}{dataTest.message}</strong>
                        {dataTest.sample && <details><summary>Preview the data</summary><pre>{dataTest.sample}</pre></details>}
                    </div>}
                    <p className="hint">Leave empty if you have no data API; the AI then answers only from its instructions. With live data, saved AI answers are reused for one day instead of 30.</p>
                </Card>
                <Card title="Save on AI costs">
                    <Switch id="cache-replies" checked={bot.cache_replies} onChange={cache_replies => update({ cache_replies })}
                        label="Reuse AI answers for repeated questions"
                        description="When someone asks what an earlier visitor asked, they get the saved answer without calling the AI. Answers expire after 30 days and reset when the instructions change." />
                </Card>
                <QuickReplyEditor replies={bot.quick_replies} busy={busy} onChange={quick_replies => update({ quick_replies })}
                    canGenerate={Boolean(bot.prompt && bot.active_webhook)} onGenerate={() => run(async () => {
                        const { replies } = await api(path + "/quick-replies", {});
                        update({ quick_replies: [...bot.quick_replies, ...replies] });
                        setNotice(`The AI wrote ${replies.length} quick ${replies.length === 1 ? "reply" : "replies"}. Review them, then save.`);
                    })} />
                </>}
                <div className={"save-bar" + (dirty ? " dirty" : "")}>
                    <span role="status">{busy ? "Saving…" : dirty ? "You have unsaved changes" : "All changes saved"}</span>
                    <button type="submit" disabled={!dirty}>Save settings</button>
                </div>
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
        {section === "widget" && <Card title="Add the chat to your website" description="Paste this before the closing </body> tag on every page, or into a Google Tag Manager Custom HTML tag. Make sure the website is listed above."
            actions={<button type="button" className="secondary small" onClick={() => run(async () => {
                await navigator.clipboard.writeText(script);
                setNotice("Embed code copied.");
            })}>Copy code</button>}>
            <textarea id="embed-code" className="code-box" aria-label="Embed code" readOnly rows={2} value={script} onFocus={event => event.target.select()} />
        </Card>}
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
                    setSaved(snapshot(updated, origins));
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
