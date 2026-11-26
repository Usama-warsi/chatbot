import { companyName, inviteMember, listMembers, updateMember } from "../../../../lib/companies";
import { addStaff, listStaff, listUsers, updateStaff } from "../../../../lib/platform";
import {
    checkSameOrigin, database, errorResponse, fail, json, originOf, readJson, requirePlatformStaff, requireStaff,
    requireSuperAdmin, uuid
} from "../../../../lib/server";

// Platform admins act as owners inside every company.
const platformOwner = { role: "owner" };

async function overview() {
    const db = database();
    const [companies, members, bots, conversations, online] = await Promise.all([
        db.from("support_companies").select("id,name,status,created_at").order("created_at"),
        db.from("support_company_members").select("company_id,email,role"),
        db.from("support_bots").select("id,company_id"),
        db.from("support_conversations").select("id", { count: "exact", head: true }),
        db.from("support_visitors").select("visitor_key", { count: "exact", head: true })
            .gte("last_seen", new Date(Date.now() - 90000).toISOString())
    ]);
    for (const result of [companies, members, bots, conversations, online]) if (result.error) throw result.error;
    return {
        totals: {
            companies: companies.data.length, staff: new Set(members.data.map(item => item.email)).size,
            bots: bots.data.length, conversations: conversations.count || 0, online: online.count || 0
        },
        companies: companies.data.map(company => ({
            ...company,
            owners: members.data.filter(item => item.company_id === company.id && item.role === "owner").map(item => item.email),
            staff: members.data.filter(item => item.company_id === company.id).length,
            bots: bots.data.filter(item => item.company_id === company.id).length
        }))
    };
}

async function findCompany(id) {
    if (!uuid.test(id || "")) fail(404, "Company not found.");
    const { data, error } = await database().from("support_companies").select("id,name,status,created_at").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) fail(404, "Company not found.");
    return data;
}

export async function GET(request, { params }) {
    try {
        const user = await requireStaff(request);
        requirePlatformStaff(user);
        const { parts = [] } = await params;
        const path = parts.join("/");
        if (!parts.length) return json({ ...await overview(), role: user.platform });
        if (path === "users") return json({ users: await listUsers(), staff: await listStaff() });
        if (parts[0] === "companies" && parts.length === 2) {
            const company = await findCompany(parts[1]);
            const { data: bots, error } = await database().from("support_bots").select("id,name").eq("company_id", company.id).order("name");
            if (error) throw error;
            return json({ company, bots, members: await listMembers(company.id) });
        }
        fail(404, "Not found.");
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request, { params }) {
    try {
        checkSameOrigin(request);
        const user = await requireStaff(request);
        requirePlatformStaff(user);
        const { parts = [] } = await params;
        const body = await readJson(request);
        const origin = originOf(request);

        // Moderators may only create companies.
        if (parts.length === 1 && parts[0] === "companies") {
            const { data, error } = await database().from("support_companies").insert({ name: companyName(body.name) })
                .select("id,name,status,created_at").single();
            if (error) throw error;
            const invite = body.ownerEmail ? await inviteMember(platformOwner, data.id, { email: body.ownerEmail, role: "owner" }, origin) : null;
            return json({ ...data, invite }, 201);
        }

        requireSuperAdmin(user);
        const path = parts.join("/");
        if (path === "staff") return json(await addStaff(user, body, origin), 201);
        if (path === "staff/update") return json(await updateStaff(user, body));
        if (parts[0] !== "companies") fail(404, "Not found.");
        const company = await findCompany(parts[1]);
        const action = parts.slice(2).join("/");
        if (action === "members") return json(await inviteMember(platformOwner, company.id, body, origin), 201);
        if (action === "members/update") return json(await updateMember(platformOwner, company.id, body));
        if (action) fail(404, "Not found.");
        const changes = {};
        if (body.name !== undefined) changes.name = companyName(body.name);
        if (body.status !== undefined) {
            if (!["active", "suspended"].includes(body.status)) fail(400, "Choose active or suspended.");
            changes.status = body.status;
        }
        if (!Object.keys(changes).length) fail(400, "Nothing to update.");
        const { data, error } = await database().from("support_companies").update(changes).eq("id", company.id)
            .select("id,name,status,created_at").single();
        if (error) throw error;
        return json(data);
    } catch (error) {
        return errorResponse(error);
    }
}
