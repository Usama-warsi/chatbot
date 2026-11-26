import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function GET() {
    const script = await readFile(join(process.cwd(), "chatbot.js"), "utf8");
    return new Response(script, { headers: {
        "Content-Type": "text/javascript; charset=utf-8",
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff"
    } });
}
