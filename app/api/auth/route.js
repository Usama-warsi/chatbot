import { authClient, canSignIn, checkSameOrigin, emailAddress, errorResponse, fail, json, originOf, publicSession, readJson, requireStaff } from "../../../lib/server";

export async function GET(request) {
    try {
        return json(publicSession(await requireStaff(request)));
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request) {
    try {
        checkSameOrigin(request);
        const body = await readJson(request);
        const supabase = await authClient(request);
        if (body.action === "logout") {
            const { error } = await supabase.auth.signOut({ scope: "local" });
            if (error) throw error;
            return json({ ok: true });
        }
        if (body.action === "session") {
            if (typeof body.access_token !== "string" || typeof body.refresh_token !== "string") fail(400, "This sign-in link is invalid.");
            const { data, error } = await supabase.auth.setSession({ access_token: body.access_token, refresh_token: body.refresh_token });
            if (error?.status >= 500) throw error;
            if (error || !data?.user?.email) fail(400, "This sign-in link is invalid or expired. Request a new code.");
            if (!await canSignIn(data.user.email.toLowerCase())) {
                await supabase.auth.signOut({ scope: "local" });
                fail(403, "This account has no active company access.");
            }
            return json({ ok: true });
        }
        const email = emailAddress(body.email);
        const allowed = await canSignIn(email);
        if (body.action === "send") {
            if (allowed) {
                const { error } = await supabase.auth.signInWithOtp({
                    email,
                    options: { shouldCreateUser: true, emailRedirectTo: originOf(request) + "/auth/callback" }
                });
                if (error?.status === 429) fail(429, "Wait a minute before requesting another code.");
                if (error && !["otp_disabled", "user_not_found", "signup_disabled"].includes(error.code)) throw error;
            }
            return json({ ok: true });
        }
        if (body.action === "verify") {
            if (!allowed || typeof body.token !== "string" || !/^\d{6,10}$/.test(body.token)) {
                fail(400, "Enter a valid email code.");
            }
            const { error } = await supabase.auth.verifyOtp({ email, token: body.token, type: "email" });
            if (error?.status === 429) fail(429, "Too many attempts. Try again later.");
            if (error?.status >= 500) throw error;
            if (error) fail(400, "This code is invalid or expired. Request a new code.");
            return json({ ok: true });
        }
        fail(400, "Unknown login action.");
    } catch (error) {
        return errorResponse(error);
    }
}
