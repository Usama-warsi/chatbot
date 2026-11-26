"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "./ui/client";
import Login from "./ui/login";

export default function Home() {
    const router = useRouter();
    const [ready, setReady] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        api("/api/auth").then(() => router.replace("/dashboard")).catch(problem => {
            if (!active) return;
            if (![401, 403].includes(problem.status)) setError(problem.message);
            setReady(true);
        });
        return () => { active = false; };
    }, [router]);

    if (!ready) return <div className="page-loading" role="status">Loading…</div>;
    return <>
        {error && <p className="startup-error" role="alert">{error}</p>}
        <Login onLogin={session => router.replace(session.superAdmin && !session.companies.length ? "/admin" : "/dashboard")} />
    </>;
}
