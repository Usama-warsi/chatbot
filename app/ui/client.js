"use client";

import { useEffect, useRef } from "react";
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
