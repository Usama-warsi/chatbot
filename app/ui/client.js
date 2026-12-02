"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";

export async function api(path, data) {
    const response = await fetch(path, {
        method: data ? "POST" : "GET",
        headers: data ? { "Content-Type": "application/json" } : {},
        body: data ? JSON.stringify(data) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(15000)
    });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || "Request failed."), { status: response.status });
    return result;
}

let realtimeClient;
function realtime(config) {
    realtimeClient ||= createClient(config.url, config.key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    return realtimeClient;
}

// Subscribes to a public broadcast topic. Events only signal a change; callers reload through the API.
export function useChannel(config, topic, onEvent, onStatus) {
    const handler = useRef(onEvent);
    const status = useRef(onStatus);
    handler.current = onEvent;
    status.current = onStatus;
    const ref = useRef(null);
    useEffect(() => {
        if (!config || !topic) return;
        const channel = realtime(config).channel(topic, { config: { broadcast: { self: false } } })
            .on("broadcast", { event: "*" }, message => handler.current?.(message.event, message.payload || {}))
            .subscribe(state => status.current?.(state === "SUBSCRIBED"));
        ref.current = channel;
        return () => {
            ref.current = null;
            realtime(config).removeChannel(channel);
        };
    }, [config, topic]);
    return ref;
}

let audio;
const tones = {
    message: [[880, 0, .12], [1175, .13, .16]],
    new: [[660, 0, .14], [880, .15, .14], [1320, .3, .22]],
    visitor: [[520, 0, .18]]
};

export function playSound(kind) {
    try {
        audio ||= new AudioContext();
        if (audio.state === "suspended") audio.resume();
        for (const [frequency, start, length] of tones[kind] || tones.message) {
            const oscillator = audio.createOscillator();
            const gain = audio.createGain();
            const at = audio.currentTime + start;
            oscillator.type = "sine";
            oscillator.frequency.value = frequency;
            gain.gain.setValueAtTime(.0001, at);
            gain.gain.exponentialRampToValueAtTime(.18, at + .02);
            gain.gain.exponentialRampToValueAtTime(.0001, at + length);
            oscillator.connect(gain).connect(audio.destination);
            oscillator.start(at);
            oscillator.stop(at + length + .05);
        }
    } catch {}
}

export function notify(title, body, onClick) {
    if (typeof Notification === "undefined" || Notification.permission !== "granted" || !document.hidden) return;
    try {
        const note = new Notification(title, { body, icon: "/favicon-c.png", tag: title });
        note.onclick = () => { window.focus(); onClick?.(); note.close(); };
    } catch {}
}

export function readSetting(name, fallback) {
    try {
        const value = localStorage.getItem("cynn:" + name);
        return value === null ? fallback : JSON.parse(value);
    } catch {
        return fallback;
    }
}

export function writeSetting(name, value) {
    try { localStorage.setItem("cynn:" + name, JSON.stringify(value)); } catch {}
}

export const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
export const timeOnly = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

export function ago(value) {
    const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
    if (seconds < 60) return "just now";
    if (seconds < 3600) return Math.floor(seconds / 60) + "m ago";
    if (seconds < 86400) return Math.floor(seconds / 3600) + "h ago";
    return Math.floor(seconds / 86400) + "d ago";
}

// Flag images instead of emoji: Windows browsers render flag emoji as plain letters.
export function Flag({ code, size = 20 }) {
    if (!/^[A-Z]{2}$/i.test(code || "")) return null;
    const country = code.toLowerCase();
    return <img className="flag" src={`https://flagcdn.com/w40/${country}.png`} alt={code.toUpperCase()} title={code.toUpperCase()}
        width={size} height={Math.round(size * .75)} loading="lazy" />;
}

// Flag plus city (or the country when the city is unknown).
export function Place({ visitor, fallback = "Unknown" }) {
    const name = visitor?.city || visitor?.country;
    if (!name && !visitor?.countryCode) return <span className="muted">{fallback}</span>;
    return <span className="place"><Flag code={visitor.countryCode} />{name && <span>{name}</span>}</span>;
}

export function initials(value) {
    return (value || "?").trim().slice(0, 1).toUpperCase();
}

const icons = {
    trash: "M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3",
    edit: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4",
    download: "M12 3v12m0 0-5-5m5 5 5-5M4 19h16",
    up: "M12 19V5m0 0-6 6m6-6 6 6",
    down: "M12 5v14m0 0-6-6m6 6 6-6",
    sun: "M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    moon: "M20.5 13.5A8.5 8.5 0 1 1 10.5 3.5a6.5 6.5 0 0 0 10 10z",
    monitor: "M3 4h18v12H3zM8 20h8M12 16v4",
    plus: "M12 5v14M5 12h14",
    overview: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z",
    inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z",
    visitors: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    chatbots: "M12 8V4H8M4 8h16v12H4zM2 14h2M20 14h2M15 13v2M9 13v2",
    team: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
    canned: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 9h8M8 13h5",
    profile: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    tutorial: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM10 8l6 4-6 4z",
    shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
    companies: "M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1",
    users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6"
};

// A line icon from the set above, sized to the surrounding text.
export function Icon({ name, size = 18 }) {
    return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>;
}

// One tooltip for every element with data-tip. It sits above the page so no scrolling panel clips it,
// opens above the element or below when there is no room, and stays inside the window.
export function TooltipLayer() {
    const [tip, setTip] = useState(null);
    const box = useRef(null);
    useEffect(() => {
        let target = null;
        const show = event => {
            const element = event.target.closest?.("[data-tip]");
            if (!element || element === target) return;
            target = element;
            setTip({ text: element.dataset.tip, rect: element.getBoundingClientRect() });
        };
        const hide = event => {
            if (!target || (event.relatedTarget && target.contains(event.relatedTarget))) return;
            target = null;
            setTip(null);
        };
        const clear = () => { target = null; setTip(null); };
        const escape = event => event.key === "Escape" && clear();
        document.addEventListener("pointerover", show);
        document.addEventListener("focusin", show);
        document.addEventListener("pointerout", hide);
        document.addEventListener("focusout", hide);
        document.addEventListener("pointerdown", clear, true);
        document.addEventListener("keydown", escape);
        window.addEventListener("scroll", clear, true);
        return () => {
            document.removeEventListener("pointerover", show);
            document.removeEventListener("focusin", show);
            document.removeEventListener("pointerout", hide);
            document.removeEventListener("focusout", hide);
            document.removeEventListener("pointerdown", clear, true);
            document.removeEventListener("keydown", escape);
            window.removeEventListener("scroll", clear, true);
        };
    }, []);
    useLayoutEffect(() => {
        const element = box.current;
        if (!tip || !element) return;
        const { width, height } = element.getBoundingClientRect();
        const gap = 8;
        const above = tip.rect.top - height - gap;
        const below = above < gap;
        element.style.top = (below ? tip.rect.bottom + gap : above) + "px";
        element.style.left = Math.min(Math.max(gap, tip.rect.left + tip.rect.width / 2 - width / 2), window.innerWidth - width - gap) + "px";
        element.dataset.side = below ? "below" : "above";
        element.style.opacity = "1";
    }, [tip]);
    return tip && <div ref={box} className="tooltip" role="tooltip" aria-hidden="true">{tip.text}</div>;
}

// Turns addresses, emails and phone numbers in a message into links (same rules as the widget).
export function linkTokens(text) {
    const parts = [];
    let last = 0;
    const pattern = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)|([\w.%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})|\b((?:[a-z0-9-]+\.)+(?:com|net|org|io|co|pk|dev|app|ai|me|info|biz|us|uk|in|ae|sa|ca|au|store|shop|online|site|tech)\b(?:\/[^\s<>"']*)?)|((?:\+|\b0)\d[\d\s().-]{7,18}\d)/gi;
    for (const match of text.matchAll(pattern)) {
        let [whole, label, markdownUrl, url, email, domain, phone] = match;
        let href;
        if (markdownUrl) href = markdownUrl;
        else if (url || domain) {
            // Keep sentence punctuation after an address out of the link.
            const trail = (url || domain).match(/[.,;:!?)\]]+$/)?.[0] || "";
            label = (url || domain).slice(0, (url || domain).length - trail.length);
            whole = whole.slice(0, whole.length - trail.length);
            href = /^https?:/i.test(label) ? label : "https://" + label;
        } else if (email) {
            label = email;
            href = "mailto:" + email;
        } else if (phone) {
            const digits = phone.replace(/\D/g, "");
            if (digits.length < 10 || digits.length > 15) continue;
            label = phone;
            href = "tel:" + (phone.trim().startsWith("+") ? "+" : "") + digits;
        }
        if (match.index > last) parts.push({ text: text.slice(last, match.index) });
        parts.push({ text: label, href });
        last = match.index + whole.length;
    }
    if (last < text.length) parts.push({ text: text.slice(last) });
    return parts;
}

// Message text with **bold** and links, as elements rather than HTML.
export function RichText({ text }) {
    return (text || "").split(/(\*\*[^*\n]+\*\*)/g).map((part, index) => part.length > 4 && part.startsWith("**") && part.endsWith("**")
        ? <strong key={index}>{part.slice(2, -2)}</strong> : <Linkified key={index} text={part} />);
}

export function Linkified({ text }) {
    return linkTokens(text || "").map((part, index) => part.href
        ? <a key={index} href={part.href} {...(/^https?:/i.test(part.href) && { target: "_blank", rel: "noopener noreferrer" })}>{part.text}</a>
        : part.text);
}

const themes = [["light", "Light theme", "sun"], ["dark", "Dark theme", "moon"], ["system", "Use system theme", "monitor"]];

// Light, dark or the device's setting; remembered in this browser.
export function ThemeSwitch() {
    const [theme, setTheme] = useState("system");
    useEffect(() => {
        try { setTheme(localStorage.getItem("cynn-theme") || "system"); } catch {}
    }, []);
    function choose(value) {
        setTheme(value);
        try {
            if (value === "system") localStorage.removeItem("cynn-theme");
            else localStorage.setItem("cynn-theme", value);
        } catch {}
        if (value === "system") delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = value;
    }
    return <div className="theme-switch" role="group" aria-label="Theme">
        {themes.map(([value, label, icon]) => <IconButton key={value} icon={icon} label={label} aria-pressed={theme === value}
            onClick={() => choose(value)} />)}
    </div>;
}

// Icon-only button: the label shows as a tooltip above it and is read by screen readers.
export function IconButton({ icon, label, danger, className = "", ...props }) {
    return <button type="button" {...props} aria-label={label} data-tip={label}
        className={"icon-button tip" + (danger ? " danger-icon" : "") + (className ? " " + className : "")}>
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
            strokeLinejoin="round" aria-hidden="true"><path d={icons[icon]} /></svg>
    </button>;
}
