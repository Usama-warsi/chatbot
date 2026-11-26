"use client";

import Workspace from "../ui/workspace";
import { useSession } from "../ui/session";

export default function Dashboard() {
    const { session, error, logout } = useSession();
    if (error) return <p className="startup-error" role="alert">{error}</p>;
    if (!session) return <div className="page-loading" role="status">Loading your workspace…</div>;
    return <Workspace session={session} onLogout={logout} />;
}
