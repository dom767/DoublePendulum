#!/usr/bin/env node
// @ts-check
/**
 * Run Local — serve the working tree (mainline source, no packaging) on this machine.
 * Starts StartServer.cmd outside the dashboard's process tree and returns once ready.
 * Agents use StartServer.cmd directly with their assigned PORT instead of this action.
 *
 * If this app is already serving on the port, report that and open the URL instead of
 * starting a second server.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { root } from "./lib/build.mjs";
import { localServerStatus, openInBrowser, resolvePort } from "../scripts/local-port.mjs";

const port = resolvePort();
const url = `http://127.0.0.1:${port}/`;

if (!fs.existsSync(path.join(root, "StartServer.cmd"))) {
  console.error("Run Local: no StartServer.cmd at the repo root (see guidelines/start-scripts.md).");
  process.exit(1);
}

const status = await localServerStatus(port);
if (status === "ours") {
  console.log(`Run Local: this app is already running at ${url}`);
  console.log("Use the browser tab that just opened. The existing server is unchanged.");
  openInBrowser(url);
  process.exit(0);
}
if (status === "other") {
  console.error(
    `Run Local: port ${port} is in use by something else. Close that process, or set PORT to a free port.`,
  );
  process.exit(1);
}

try {
  // detached/unref and cmd /c start still inherit an AgentController Windows job.
  // The CIM service creates the server independently, outside that job, so action
  // cleanup cannot terminate it. Pass PORT explicitly: CIM does not inherit our env.
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  const command = `cmd.exe /d /c set "PORT=${port}" & set "AC_NO_PAUSE=1" & call "${path.join(root, "StartServer.cmd")}"`;
  const literal = (/** @type {string} */ value) => `'${value.replaceAll("'", "''")}'`;
  const script = `$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; $result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ${literal(command)}; CurrentDirectory = ${literal(root)} }; if ($result.ReturnValue -ne 0) { throw "Server launch failed: $($result.ReturnValue)" }; $result.ProcessId`;
  const pid = Number(execFileSync("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64"),
  ], { encoding: "utf8", windowsHide: true, timeout: 15000 }).trim());
  if (!Number.isInteger(pid) || pid <= 0) throw new Error("Server launcher returned no process ID.");
  console.log(`Run Local: independent server process ${pid}. Stop it with: taskkill /PID ${pid} /T /F`);
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await localServerStatus(port) === "ours") {
      console.log(`Serving on ${url} — the server stays running after this action finishes.`);
      process.exit(0);
    }
    await setTimeout(200);
  }
  throw new Error(`Server did not become ready at ${url}. Run StartServer.cmd directly to diagnose startup.`);
} catch (err) {
  console.error(`Run Local failed: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
}
