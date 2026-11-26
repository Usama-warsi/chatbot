import { createClient } from "@supabase/supabase-js";
import { database, emailAddress, fail, roles, text, uuid } from "./server";

export function companyName(value) {
    return text(value, 80, "Company name", true);
}

export function memberRole(value) {
    if (!roles.includes(value)) fail(400, "Choose owner, admin or agent.");
    return value;
}

// Sends a one-time sign-in code. Invited staff enter it on the login page.
export async function sendInvite(email, origin) {
    const auth = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
    });
    const { error } = await auth.auth.signInWithOtp({
        email, options: { shouldCreateUser: true, emailRedirectTo: origin + "/auth/callback" }
    });
    if (error) console.error("Invite delivery failed:", error.code || error.status);
    return !error;
}

export async function listMembers(companyId) {
    const db = database();
    const [{ data: members, error }, { data: bots, error: botError }] = await Promise.all([
        db.from("support_company_members").select("email,role,created_at").eq("company_id", companyId).order("email"),
        db.from("support_bots").select("id, support_bot_members(email)").eq("company_id", companyId)
    ]);
    if (error) throw error;
    if (botError) throw botError;
    return members.map(member => ({
        ...member,
        bots: bots.filter(bot => bot.support_bot_members.some(item => item.email === member.email)).map(bot => bot.id)
    }));
}

async function owners(companyId) {
    const { data, error } = await database().from("support_company_members").select("email")
        .eq("company_id", companyId).eq("role", "owner");
    if (error) throw error;
    return data.map(item => item.email);
}

// Admins manage admins and agents; only owners (and platform admins) touch owner accounts.
function checkAuthority(actor, currentRole, nextRole) {
    if (actor.role !== "owner" && (currentRole === "owner" || nextRole === "owner")) {
        fail(403, "Only owners can manage owner accounts.");
    }
}

export async function inviteMember(actor, companyId, body, origin) {
    const email = emailAddress(body.email);
    const role = memberRole(body.role || "agent");
    checkAuthority(actor, null, role);
    const db = database();
    const { data: existing, error: readError } = await db.from("support_company_members").select("role")
        .eq("company_id", companyId).eq("email", email).maybeSingle();
    if (readError) throw readError;
    if (existing) fail(409, "This email is already on the team.");
    const { error } = await db.from("support_company_members").insert({ company_id: companyId, email, role });
    if (error) throw error;
    await assignBots(companyId, email, body.bots);
    return { email, role, sent: await sendInvite(email, origin) };
}

export async function assignBots(companyId, email, botIds) {
    if (botIds === undefined) return;
    if (!Array.isArray(botIds) || botIds.some(id => !uuid.test(id))) fail(400, "Choose valid chatbots.");
    const db = database();
    const { data: bots, error } = await db.from("support_bots").select("id").eq("company_id", companyId);
    if (error) throw error;
    const all = bots.map(bot => bot.id);
    const wanted = botIds.filter(id => all.includes(id));
    if (all.length) {
        const { error: removeError } = await db.from("support_bot_members").delete().eq("email", email).in("bot_id", all);
        if (removeError) throw removeError;
    }
    if (wanted.length) {
        const { error: addError } = await db.from("support_bot_members").insert(wanted.map(bot_id => ({ bot_id, email })));
        if (addError) throw addError;
    }
}

export async function updateMember(actor, companyId, body) {
    const email = emailAddress(body.email);
    const db = database();
    const { data: member, error } = await db.from("support_company_members").select("role")
        .eq("company_id", companyId).eq("email", email).maybeSingle();
    if (error) throw error;
    if (!member) fail(404, "Team member not found.");
    if (body.remove === true) {
        checkAuthority(actor, member.role, null);
        if (member.role === "owner" && (await owners(companyId)).length < 2) fail(409, "A company needs at least one owner.");
        await assignBots(companyId, email, []);
        const { error: removeError } = await db.from("support_company_members").delete()
            .eq("company_id", companyId).eq("email", email);
        if (removeError) throw removeError;
        return { removed: true };
    }
    if (body.role !== undefined && body.role !== member.role) {
        const role = memberRole(body.role);
        checkAuthority(actor, member.role, role);
        if (member.role === "owner" && (await owners(companyId)).length < 2) fail(409, "A company needs at least one owner.");
        const { error: roleError } = await db.from("support_company_members").update({ role })
            .eq("company_id", companyId).eq("email", email);
        if (roleError) throw roleError;
    }
    await assignBots(companyId, email, body.bots);
    return { ok: true };
}

export async function listCanned(companyId) {
    const { data, error } = await database().from("support_canned_replies").select("id,shortcut,body")
        .eq("company_id", companyId).order("shortcut");
    if (error) throw error;
    return data;
}

export async function saveCanned(companyId, body) {
    const db = database();
    if (body.remove === true) {
        if (!uuid.test(body.id || "")) fail(404, "Reply not found.");
        const { error } = await db.from("support_canned_replies").delete().eq("company_id", companyId).eq("id", body.id);
        if (error) throw error;
        return { removed: true };
    }
    const shortcut = text(body.shortcut, 40, "Shortcut", true).toLowerCase().replace(/^\/+/, "");
    if (!/^[a-z0-9_-]+$/.test(shortcut)) fail(400, "Use letters, numbers, dashes or underscores in the shortcut.");
    const row = { company_id: companyId, shortcut, body: text(body.body, 4000, "Reply text", true) };
    const query = uuid.test(body.id || "")
        ? db.from("support_canned_replies").update(row).eq("company_id", companyId).eq("id", body.id)
        : db.from("support_canned_replies").insert(row);
    const { data, error } = await query.select("id,shortcut,body").maybeSingle();
    if (error?.code === "23505") fail(409, "That shortcut is already used.");
    if (error) throw error;
    if (!data) fail(404, "Reply not found.");
    return data;
}

async function count(query) {
    const { count: total, error } = await query;
    if (error) throw error;
    return total || 0;
}

export async function companyStats(botIds) {
    if (!botIds.length) return { open: 0, today: 0, human: 0, online: 0, closed: 0, rating: null, ratings: 0 };
    const db = database();
    const conversations = () => db.from("support_conversations").select("id", { count: "exact", head: true }).in("bot_id", botIds);
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const [open, today, human, closed, online, rated] = await Promise.all([
        count(conversations().eq("status", "open")),
        count(conversations().gte("created_at", midnight.toISOString())),
        count(conversations().eq("status", "open").eq("mode", "human")),
        count(conversations().eq("status", "closed")),
        count(db.from("support_visitors").select("visitor_key", { count: "exact", head: true })
            .in("bot_id", botIds).gte("last_seen", new Date(Date.now() - 90000).toISOString())),
        db.from("support_conversations").select("rating").in("bot_id", botIds).not("rating", "is", null).limit(1000)
    ]);
    if (rated.error) throw rated.error;
    const ratings = rated.data.map(item => item.rating);
    const rating = ratings.length ? Math.round(ratings.reduce((sum, value) => sum + value, 0) / ratings.length * 10) / 10 : null;
    return { open, today, human, closed, online, rating, ratings: ratings.length };
}
