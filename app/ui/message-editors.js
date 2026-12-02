"use client";

import { useState } from "react";
import { IconButton } from "./client";

const GAPS = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300];

function clock(seconds) {
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function gapLabel(seconds) {
    return seconds < 60 ? seconds + " sec" : seconds % 60 ? clock(seconds) + " min" : seconds / 60 + " min";
}

function move(list, index, step) {
    const next = [...list];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    return next;
}

const TEMPLATE = name => [
    [0, "Hi there! 👋 How can we help you today?"],
    [10, "Welcome to " + name + "! We'd love to tell you what we do."],
    [10, "Here's what we offer: [list your services]."],
    [20, "Which service are you interested in? Ask me anything about it."],
    [20, "🎉 Special offer: [describe your current offer]. Reply to claim it!"]
].map(([delay, text]) => ({ id: crypto.randomUUID(), delay, text }));

// Messages the chat sends by itself, shown as a timeline: the first on page load, then each after a wait.
export function ProactiveEditor({ bot, onChange, onGenerate, busy }) {
    const nudges = bot.nudges;
    const canGenerate = Boolean(bot.prompt && bot.active_webhook);
    const change = (id, fields) => onChange(nudges.map(nudge => nudge.id === id ? { ...nudge, ...fields, auto: false } : nudge));
    let at = 0;
    return <section className="editor-card">
        <header className="editor-head">
            <div>
                <h3>Proactive messages</h3>
                <p className="hint">The chat starts the conversation. The first message shows when the page opens, the rest follow one by one until the visitor replies. They replace the welcome message and never use the AI.</p>
            </div>
            {nudges.length > 0 && <div className="editor-tools">
                <button type="button" className="secondary small" disabled={busy || !canGenerate} onClick={onGenerate}
                    title={canGenerate ? "Rewrite these messages from your AI instructions" : "Save AI instructions and an active webhook first"}>✨ Write with AI</button>
                <button type="button" className="secondary small" disabled={nudges.length >= 10}
                    onClick={() => onChange([...nudges, { id: crypto.randomUUID(), delay: 10, text: "" }])}>+ Add message</button>
            </div>}
        </header>
        {!nudges.length ? <div className="empty-box">
            <p>No proactive messages yet. Visitors only see your welcome message.</p>
            <div className="editor-tools">
                <button type="button" className="small" disabled={busy || !canGenerate} onClick={onGenerate}>✨ Write with AI</button>
                <button type="button" className="secondary small" onClick={() => onChange(TEMPLATE(bot.name))}>Use a template</button>
                <button type="button" className="secondary small" onClick={() => onChange([{ id: crypto.randomUUID(), delay: 0, text: "" }])}>Start empty</button>
            </div>
            {!canGenerate && <p className="hint">Writing with AI needs saved AI instructions and an active webhook (AI & webhooks tab).</p>}
        </div> : <ol className="timeline">
            {nudges.map((nudge, index) => {
                if (index) at += Number(nudge.delay) || 0;
                const options = GAPS.includes(nudge.delay) ? GAPS : [...GAPS, nudge.delay].sort((a, b) => a - b);
                return <li key={nudge.id} className="timeline-item">
                    <div className="timeline-time">
                        {index ? <select aria-label={`Wait before message ${index + 1}`} value={nudge.delay}
                            onChange={event => change(nudge.id, { delay: Number(event.target.value) })}>
                            {options.map(value => <option key={value} value={value}>+ {gapLabel(value)}</option>)}
                        </select> : <span className="time-chip">On page load</span>}
                    </div>
                    <div className="timeline-body">
                        <textarea aria-label={`Message ${index + 1}`} rows={2} maxLength={500} required value={nudge.text}
                            placeholder="Write what the chat says…" onChange={event => change(nudge.id, { text: event.target.value })} />
                        <div className="timeline-meta">
                            <span>Shows at {clock(at)}</span>
                            {nudge.auto && <span className="badge">Written by AI</span>}
                            <span className="counter">{nudge.text.length}/500</span>
                        </div>
                    </div>
                    <div className="timeline-actions">
                        <IconButton icon="up" label="Move up" disabled={!index} onClick={() => onChange(move(nudges, index, -1))} />
                        <IconButton icon="down" label="Move down" disabled={index === nudges.length - 1} onClick={() => onChange(move(nudges, index, 1))} />
                        <IconButton icon="trash" label="Remove message" danger onClick={() => onChange(nudges.filter(item => item.id !== nudge.id))} />
                    </div>
                </li>;
            })}
        </ol>}
    </section>;
}

function keywordList(value) {
    return Array.isArray(value) ? value : String(value || "").split(",").map(word => word.trim()).filter(Boolean);
}

// Keywords as removable tags: type a word and press Enter or a comma.
function KeywordInput({ id, value, onChange }) {
    const [draft, setDraft] = useState("");
    const words = keywordList(value);
    function add(text) {
        const fresh = text.split(",").map(word => word.trim().toLowerCase()).filter(word => word && !words.includes(word));
        if (fresh.length) onChange([...words, ...fresh].slice(0, 20));
        setDraft("");
    }
    return <div className="tag-input">
        {words.map(word => <span key={word} className="tag">{word}
            <button type="button" aria-label={"Remove keyword " + word} onClick={() => onChange(words.filter(item => item !== word))}>×</button>
        </span>)}
        <input id={id} value={draft} placeholder={words.length ? "Add another…" : "e.g. price, cost, rates"}
            onChange={event => event.target.value.includes(",") ? add(event.target.value) : setDraft(event.target.value)}
            onKeyDown={event => {
                if (event.key === "Enter") { event.preventDefault(); add(draft); }
                if (event.key === "Backspace" && !draft && words.length) onChange(words.slice(0, -1));
            }}
            onBlur={() => draft && add(draft)} />
    </div>;
}

// Buttons with ready answers: each reply folds into one line until it is opened for editing.
export function QuickReplyEditor({ replies, onChange }) {
    const [fresh, setFresh] = useState([]);
    const change = (id, fields) => onChange(replies.map(reply => reply.id === id ? { ...reply, ...fields } : reply));
    return <section className="editor-card">
        <header className="editor-head">
            <div>
                <h3>Quick replies</h3>
                <p className="hint">Buttons visitors tap for an instant answer. Typing one of the keywords gets the same answer. Answers come from here, free, without the AI.</p>
            </div>
            <div className="editor-tools">
                <button type="button" className="secondary small" disabled={replies.length >= 30} onClick={() => {
                    const id = crypto.randomUUID();
                    setFresh(list => [...list, id]);
                    onChange([...replies, { id, label: "", keywords: [], answer: "" }]);
                }}>+ Add quick reply</button>
            </div>
        </header>
        {replies.some(reply => reply.label) && <div className="chip-preview" aria-label="Buttons as visitors see them">
            <small className="muted">Visitors see:</small>
            {replies.filter(reply => reply.label).map(reply => <span key={reply.id} className="preview-chip">{reply.label}</span>)}
        </div>}
        {!replies.length && <div className="empty-box"><p>No quick replies yet. Add common questions like Services, Pricing or Contact.</p></div>}
        <div className="reply-list">
            {replies.map(reply => <details key={reply.id} className="reply-item" open={fresh.includes(reply.id) || undefined}>
                <summary>
                    <span className="preview-chip">{reply.label || "New button"}</span>
                    <span className="reply-summary">{reply.answer ? reply.answer.slice(0, 90) : <em>No answer yet</em>}</span>
                    <small className="muted">{keywordList(reply.keywords).length} keywords</small>
                    <IconButton icon="trash" label="Remove quick reply" danger onClick={event => {
                        event.preventDefault();
                        onChange(replies.filter(item => item.id !== reply.id));
                    }} />
                </summary>
                <div className="reply-fields">
                    <label htmlFor={reply.id + "-label"}>Button text</label>
                    <input id={reply.id + "-label"} value={reply.label} maxLength={60} required placeholder="e.g. Pricing"
                        onChange={event => change(reply.id, { label: event.target.value })} />
                    <label htmlFor={reply.id + "-keywords"}>Also answer when visitors type</label>
                    <KeywordInput id={reply.id + "-keywords"} value={reply.keywords} onChange={keywords => change(reply.id, { keywords })} />
                    <label htmlFor={reply.id + "-answer"}>Answer</label>
                    <textarea id={reply.id + "-answer"} rows={4} value={reply.answer} maxLength={4000} required
                        placeholder="The reply visitors get" onChange={event => change(reply.id, { answer: event.target.value })} />
                </div>
            </details>)}
        </div>
    </section>;
}
