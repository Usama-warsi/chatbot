import { sendInvite } from "./companies";
import { database, emailAddress, fail, isMainAdmin } from "./server";

const staffRoles = ["admin", "moderator"];

function mainAdmins() {
    return [...new Set((process.env.SUPPORT_ADMIN_EMAILS || "").split(",")
        .map(item => item.trim().toLowerCase()).filter(Boolean))];
}

export async function listStaff() {
    const { data, error } = await database().from("support_platform_staff")
        .select("email,role,added_by,created_at").order("created_at");
    if (error) throw error;
    const main = mainAdmins();
    return [
        ...main.map(email => ({ email, role: "owner", added_by: null, created_at: null, locked: true })),
        ...data.filter(item => !main.includes(item.email))
    ];
}

function staffRole(value) {
    if (!staffRoles.includes(value)) fail(400, "Choose admin or moderator.");
    return value;
}

export async function addStaff(actor, body, origin) {
    const email = emailAddress(body.email);
    const role = staffRole(body.role || "moderator");
    if (isMainAdmin(email)) fail(409, "This email is already a main administrator.");
    const { error } = await database().from("support_platform_staff").insert({ email, role, added_by: actor.email });
    if (error?.code === "23505") fail(409, "This email is already platform staff.");
    if (error) throw error;
    return { email, role, sent: await sendInvite(email, origin) };
}

export async function updateStaff(actor, body) {
    const email = emailAddress(body.email);
    if (isMainAdmin(email)) fail(403, "Main administrators are set on the server and can't be changed here.");
    if (email === actor.email) fail(409, "You can't change your own platform access.");
    const db = database();
    if (body.remove === true) {
        const { data, error } = await db.from("support_platform_staff").delete().eq("email", email).select("email");
        if (error) throw error;
        if (!data.length) fail(404, "Staff member not found.");
        return { removed: true };
    }
    const { data, error } = await db.from("support_platform_staff").update({ role: staffRole(body.role) })
        .eq("email", email).select("email,role").maybeSingle();
    if (error) throw error;
    if (!data) fail(404, "Staff member not found.");
    return data;
}

// Every person with access anywhere: platform staff plus company members, grouped by email.
export async function listUsers() {
    const db = database();
    const [{ data: members, error }, staff] = await Promise.all([
        db.from("support_company_members").select("email,role,created_at,company:support_companies(id,name,status)"),
        listStaff()
    ]);
    if (error) throw error;
    const users = new Map();
    const entry = email => {
        if (!users.has(email)) users.set(email, { email, platform: null, companies: [], since: null });
        return users.get(email);
    };
    for (const item of staff) {
        const user = entry(item.email);
        user.platform = item.role;
        user.since = item.created_at;
    }
    for (const member of members) {
        if (!member.company) continue;
        const user = entry(member.email);
        user.companies.push({ id: member.company.id, name: member.company.name, status: member.company.status, role: member.role });
        if (!user.since || member.created_at < user.since) user.since = member.created_at;
    }
    return [...users.values()].sort((a, b) => a.email.localeCompare(b.email));
}
