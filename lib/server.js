import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const visitorKey = value => createHash("sha256").update(value).digest("hex");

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

export async function readJson(request) {
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") fail(415, "Expected JSON.");
    const reader = request.body?.getReader();
    if (!reader) fail(400, "Expected a JSON object.");
    const chunks = [];
    let bytes = 0;
    while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 16384) {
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

export function checkSameOrigin(request) {
    if (request.headers.get("origin") !== originOf(request)) fail(403, "Open this action from the support dashboard.");
}

export function isStaff(email) {
    return Boolean(email) && (process.env.SUPPORT_AGENT_EMAILS || "").split(",")
        .some(item => item.trim().toLowerCase() === email.toLowerCase());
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
    if (error || !data?.user) fail(401, "Sign in to the support inbox.");
    if (!isStaff(data.user.email)) fail(403, "This account cannot access the support inbox.");
    return data.user;
}

export function database() {
    return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
    });
}

export async function chatAction(action, args) {
    const { data, error } = await database().rpc("support_chat", { action, ...args });
    if (error) throw error;
    if (data.error === "not_found") fail(404, "Conversation not found.");
    if (data.error === "ai_busy") fail(409, "The assistant is still replying. Try again in a moment.");
    if (data.error === "join_first") fail(409, "Join the conversation before replying.");
    return data;
}
