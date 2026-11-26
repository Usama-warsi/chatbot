import { execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

const port = Number(process.argv[2] ?? 3004);

function output(program, args) {
    try {
        return execFileSync(program, args, {
            encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000, windowsHide: true
        });
    } catch {
        return "";
    }
}

function listeners() {
    const suffix = ":" + port;
    if (process.platform === "win32") {
        return output("netstat.exe", ["-ano"]).split(/\r?\n/)
            .map(line => line.trim().split(/\s+/))
            .filter(row => row[0] === "TCP" && row[1].endsWith(suffix) && row[2].endsWith(":0"))
            .map(row => row[4]);
    }
    const lsof = output("lsof", ["-nP", "-t", "-iTCP:" + port, "-sTCP:LISTEN"]).trim();
    if (lsof) return lsof.split(/\s+/);
    const ss = output("ss", ["-ltnpH", "sport", "=", suffix]);
    if (ss) return [...ss.matchAll(/pid=(\d+)/g)].map(match => match[1]);
    return output("netstat", ["-ltnp"]).split("\n")
        .map(line => line.trim().split(/\s+/))
        .filter(row => /^tcp6?$/.test(row[0]) && row[3]?.endsWith(suffix) && row[5] === "LISTEN")
        .map(row => row[6]?.match(/^(\d+)\//)?.[1]);
}

function canBind(host) {
    return new Promise((resolve, reject) => {
        const probe = createServer();
        probe.once("error", error => {
            if (error.code === "EADDRINUSE") resolve(false);
            else if (host === "::" && ["EAFNOSUPPORT", "EADDRNOTAVAIL"].includes(error.code)) resolve(true);
            else reject(error);
        });
        probe.listen({ port, host, ipv6Only: host === "::", exclusive: true },
            () => probe.close(error => error ? reject(error) : resolve(true)));
    });
}

async function isFree() {
    return await canBind("0.0.0.0") && await canBind("::");
}

async function freePort() {
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Enter a TCP port between 1 and 65535.");
    if (process.platform !== "win32" && await isFree()) return;
    const pids = new Set(listeners().filter(pid => /^\d+$/.test(pid ?? "")).map(Number));
    if (!pids.size && await isFree()) return;
    for (const pid of pids) {
        if (pid < 2 || pid === process.pid || pid === process.ppid) continue;
        try {
            process.kill(pid, "SIGTERM");
            console.log(`Stopping PID ${pid} on port ${port}.`);
        } catch (error) {
            if (error.code !== "ESRCH") console.error(`Could not stop PID ${pid}: ${error.message}`);
        }
    }
    for (let attempt = 0; attempt < 20; attempt++) {
        if (await isFree()) return;
        await delay(250);
    }
    throw new Error(`Port ${port} is still in use. Check its listener and permissions before restarting.`);
}

try {
    await freePort();
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
