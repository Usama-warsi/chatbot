import { NextResponse } from "next/server";
import { authClient, canSignIn, originOf } from "../../../lib/server";

// Sign-in links from Supabase emails land here. PKCE links carry `code`; links built from
// `{{ .TokenHash }}` carry `token_hash`. Implicit-flow links keep their #access_token
// fragment through the redirect and are finished by the login page.
export async function GET(request) {
    const url = new URL(request.url);
    const origin = originOf(request);
    const code = url.searchParams.get("code");
    const tokenHash = url.searchParams.get("token_hash");
    const supabase = await authClient(request);
    let failed = !code && !tokenHash;
    if (code) failed = Boolean((await supabase.auth.exchangeCodeForSession(code)).error);
    else if (tokenHash) {
        const type = ["email", "magiclink", "signup", "invite"].includes(url.searchParams.get("type")) ? url.searchParams.get("type") : "email";
        failed = Boolean((await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error);
    }
    if (!failed) {
        const { data } = await supabase.auth.getUser();
        if (data?.user?.email && await canSignIn(data.user.email.toLowerCase())) return NextResponse.redirect(origin + "/dashboard");
        await supabase.auth.signOut({ scope: "local" });
    }
    return NextResponse.redirect(origin + "/?login=link-failed");
}
