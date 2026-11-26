import { redirect } from "next/navigation";

// Older invitation emails and bookmarks pointed at /support.
export default function LegacySupport() {
    redirect("/");
}
