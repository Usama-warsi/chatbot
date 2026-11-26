import { isIP } from "node:net";
import { broadcast, companyTopic, database } from "./server";

const geoCache = new Map();

function clientIP(request) {
    const headers = request.headers;
    const candidates = [headers.get("cf-connecting-ip"), headers.get("x-real-ip"),
        headers.get("x-forwarded-for")?.split(",")[0]];
    return candidates.map(value => value?.trim()).find(value => value && isIP(value)) || "";
}

function isPrivate(ip) {
    return !ip || /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|f[cd]|fe80)/i.test(ip);
}

function parseAgent(agent = "") {
    const browser = /Edg\//.test(agent) ? "Edge" : /OPR\//.test(agent) ? "Opera" : /SamsungBrowser/.test(agent) ? "Samsung Internet"
        : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "Other";
    const os = /Windows/.test(agent) ? "Windows" : /Android/.test(agent) ? "Android" : /iPhone|iPad|iPod/.test(agent) ? "iOS"
        : /Mac OS X/.test(agent) ? "macOS" : /Linux/.test(agent) ? "Linux" : "Other";
    const device = /iPad|Tablet/.test(agent) ? "Tablet" : /Mobi|iPhone|Android/.test(agent) ? "Mobile" : "Desktop";
    return { browser, os, device };
}

function clip(value, limit) {
    return typeof value === "string" ? value.slice(0, limit) : "";
}

// The widget sends page details in the X-Chat-Meta header as URI-encoded JSON.
function pageMeta(request) {
    let meta = {};
    try { meta = JSON.parse(decodeURIComponent(request.headers.get("x-chat-meta") || "{}")) || {}; } catch {}
    const page = {};
    for (const [key, limit] of [["url", 1000], ["title", 200], ["referrer", 1000], ["language", 20], ["timezone", 60], ["screen", 20]]) {
        const value = clip(meta[key], limit);
        if (value) page[key] = value;
    }
    for (const key of ["url", "referrer"]) {
        if (page[key] && !/^https?:\/\//i.test(page[key])) delete page[key];
    }
    return page;
}

async function locate(ip) {
    if (isPrivate(ip)) return {};
    if (geoCache.has(ip)) return geoCache.get(ip);
    let place = {};
    try {
        const response = await fetch(`https://get.geojs.io/v1/ip/geo/${encodeURIComponent(ip)}.json`, { signal: AbortSignal.timeout(3000) });
        if (response.ok) {
            const geo = await response.json();
            place = { country: clip(geo.country, 80), countryCode: clip(geo.country_code, 2), city: clip(geo.city, 80), region: clip(geo.region, 80) };
        }
    } catch {}
    if (geoCache.size > 5000) geoCache.delete(geoCache.keys().next().value);
    geoCache.set(ip, place);
    return place;
}

// Runs after the response is sent: stores the visitor's details and announces new arrivals.
export async function recordVisitor(request, bot, key) {
    try {
        const ip = clientIP(request);
        const country = request.headers.get("cf-ipcountry");
        const info = {
            ...pageMeta(request), ...parseAgent(request.headers.get("user-agent") || ""), ip,
            ...(country && country !== "XX" ? { countryCode: country } : {}), ...await locate(ip)
        };
        const { data, error } = await database().rpc("support_visitor_seen", { bot_id: bot.id, visitor_key: key, info });
        if (error) throw error;
        if (data.arrived) {
            await broadcast([{ topic: companyTopic(bot.company.realtime_key), event: "visitor", payload: { bot: bot.id } }]);
        }
    } catch (error) {
        console.error("Visitor tracking failed:", error.code || error.message);
    }
}

export function visitorSummary(visitor, now = Date.now()) {
    if (!visitor) return null;
    const { info = {}, name, email, first_seen, last_seen, visits } = visitor;
    return {
        name, email, visits, firstSeen: first_seen, lastSeen: last_seen,
        online: now - new Date(last_seen).getTime() < 90000,
        ip: info.ip || "", country: info.country || "", countryCode: info.countryCode || "", city: info.city || "",
        region: info.region || "", browser: info.browser || "", os: info.os || "", device: info.device || "",
        url: info.url || "", title: info.title || "", referrer: info.referrer || "",
        language: info.language || "", timezone: info.timezone || "", screen: info.screen || ""
    };
}
