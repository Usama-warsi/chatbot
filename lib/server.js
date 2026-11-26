import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const visitorKey = value => createHash("sha256").update(value).digest("hex");
export const roles = ["owner", "admin", "agent"];

export function originOf(request) {
    return new URL(process.env.APP_ORIGIN || request.url).origin;
}

export function json(body, status = 200, headers = {}) {
    return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export function fail(status, message) {
    throw Object.assign(new Error(message), { responseStatus: status });
}

export function errorResponse(error, headers) {
    if (!error.responseStatus) console.error("Support request failed:", error.code || error.message);
    return json({ error: error.responseStatus ? error.message : "Support is temporarily unavailable." }, error.responseStatus || 500, headers);
}

export async function readJson(request, limit = 16384) {
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") fail(415, "Expected JSON.");
    const reader = request.body?.getReader();
    if (!reader) fail(400, "Expected a JSON object.");
    const chunks = [];
    let bytes = 0;
    while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > limit) {
            await reader.cancel();
            fail(413, "Request too large.");
        }
        chunks.push(value);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch {}
    if (!body || typeof body !== "object" || Array.isArray(body)) fail(400, "Expected a JSON object.");
    return body;
}

export function messageFields(body) {
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 4000) fail(400, "Enter a message of 1 to 4,000 characters.");
    if (typeof body.id !== "string" || !uuid.test(body.id)) fail(400, "Invalid message ID.");
    return { message_id: body.id, content: text };
}

export function text(value, limit, label, required = false) {
    const result = typeof value === "string" ? value.trim() : "";
    if ((required && !result) || result.length > limit) fail(400, label + " is missing or too long.");
    return result;
}

export function checkSameOrigin(request) {
    if (request.headers.get("origin") !== originOf(request)) fail(403, "Open this action from the dashboard.");
}

// Main administrators come from the environment so they can never be locked out by a database change.
export function isMainAdmin(email) {
    return Boolean(email) && (process.env.SUPPORT_ADMIN_EMAILS || "").split(",")
        .some(item => item.trim().toLowerCase() === email.toLowerCase());
}

export function emailAddress(value) {
    const email = typeof value === "string" ? value.trim().toLowerCase() : "";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Enter a valid email address.");
    return email;
}

async function memberships(email) {
    const { data, error } = await database().from("support_company_members")
        .select("role, company:support_companies(id,name,status,realtime_key)").eq("email", email);
    if (error) throw error;
    return data.filter(item => item.company?.status === "active")
        .map(item => ({ ...item.company, role: item.role }));
}

// "owner" for main administrators, then "admin" or "moderator" from the platform staff table.
export async function platformRole(email) {
    if (isMainAdmin(email)) return "owner";
    const { data, error } = await database().from("support_platform_staff").select("role").eq("email", email).maybeSingle();
    // Until 202611290001_platform_staff.sql is applied, only main administrators exist.
    if (error?.code === "PGRST205" || error?.code === "42P01") return null;
    if (error) throw error;
    return data?.role || null;
}

export async function canSignIn(email) {
    return Boolean(await platformRole(email)) || (await memberships(email)).length > 0;
}

export async function authClient(request) {
    const jar = await cookies();
    return createServerClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
        cookieOptions: { httpOnly: true, sameSite: "lax", secure: originOf(request).startsWith("https://") },
        cookies: {
            getAll: () => jar.getAll(),
            setAll: entries => entries.forEach(({ name, value, options }) => jar.set(name, value, options))
        }
    });
}

export async function requireStaff(request) {
    const supabase = await authClient(request);
    const { data, error } = await supabase.auth.getUser();
    if (error?.status >= 500) throw error;
    if (error || !data?.user) fail(401, "Sign in to Cynn Chat.");
    const email = data.user.email.toLowerCase();
    const platform = await platformRole(email);
    const superAdmin = platform === "owner" || platform === "admin";
    let companies = await memberships(email);
    if (superAdmin) {
        const { data: all, error: failure } = await database().from("support_companies")
            .select("id,name,status,realtime_key").order("name");
        if (failure) throw failure;
        const own = new Map(companies.map(company => [company.id, company.role]));
        companies = all.map(company => ({ ...company, role: own.get(company.id) || "owner" }));
    }
    if (!platform && !companies.length) fail(403, "This account has no active company access.");
    return { email, platform, superAdmin, companies };
}

export function requireSuperAdmin(user) {
    if (!user.superAdmin) fail(403, "Only platform administrators can do this.");
}

export function requirePlatformStaff(user) {
    if (!user.platform) fail(403, "Only platform staff can open this page.");
}

// Returns the caller's company entry; `manage` limits the action to owners and admins.
export function requireCompany(user, id, manage = false) {
    const company = user.companies.find(item => item.id === id);
    if (!company) fail(404, "Company not found.");
    if (manage && company.role === "agent") fail(403, "Only company owners and admins can do this.");
    return company;
}

export function publicSession(user) {
    return {
        email: user.email,
        platform: user.platform,
        superAdmin: user.superAdmin,
        companies: user.companies.map(({ id, name, role, status }) => ({ id, name, role, status })),
        realtime: { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY }
    };
}

export function database() {
    const token = process.env.SUPABASE_CHATBOT_JWT?.trim();
    let claims;
    try {
        claims = JSON.parse(Buffer.from(token?.split(".")[1] || "", "base64url").toString("utf8"));
    } catch {}
    if (claims?.role !== "chatbot_api" || token.split(".").length !== 3) {
        throw new Error("Set SUPABASE_CHATBOT_JWT to a signed chatbot_api token.");
    }
    return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
        accessToken: async () => token
    });
}

export async function chatAction(action, args) {
    const { data, error } = await database().rpc("support_chat", { action, ...args });
    if (error) throw error;
    return chatResult(data);
}

export function chatResult(data) {
    if (data.error === "not_found") fail(404, "Conversation not found.");
    if (data.error === "ai_busy") fail(409, "The assistant is still replying. Try again in a moment.");
    if (data.error === "join_first") fail(409, "Join the conversation before replying.");
    return data;
}

// Realtime topics are public broadcast channels named by secrets: a company's key for its staff,
// and a hash of the visitor key for a single conversation. Payloads only say "something changed";
// clients always reload the data through the authenticated API.
export const companyTopic = key => "co:" + key;
export const conversationTopic = key => "cv:" + visitorKey("rt:" + key).slice(0, 40);

export async function broadcast(messages) {
    try {
        const response = await fetch(process.env.SUPABASE_URL + "/realtime/v1/api/broadcast", {
            method: "POST",
            signal: AbortSignal.timeout(5000),
            headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
            body: JSON.stringify({ messages: messages.map(message => ({ ...message, private: false })) })
        });
        if (!response.ok) console.error("Realtime broadcast failed:", response.status);
    } catch (error) {
        console.error("Realtime broadcast failed:", error.code || error.message);
    }
}
