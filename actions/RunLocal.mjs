#!/usr/bin/env node
// @ts-check
/**
 * Run Local — serve the working tree (mainline source, no packaging) on this machine.
 * Starts StartServer.cmd in an independent visible console and returns once ready.
 * Closing that console stops the server.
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
  console.log("Close the existing server window to stop it. No second server was started.");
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
  const command = `cmd.exe /d /k title DoublePendulum local server (${port}) & set "PORT=${port}" & set "AC_NO_PAUSE=" & call "${path.join(root, "StartServer.cmd")}"`;
  const literal = (/** @type {string} */ value) => `'${value.replaceAll("'", "''")}'`;
  // CREATE_NEW_CONSOLE (0x10) with SW_SHOWNORMAL (1) explicitly requests a
  // visible console on the user's desktop, rather than a background CIM process.
  const script = `$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; $startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ CreateFlags = [uint32]16; ShowWindow = [uint16]1; WinstationDesktop = 'WinSta0\\Default' }; $result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ${literal(command)}; CurrentDirectory = ${literal(root)}; ProcessStartupInformation = $startup }; if ($result.ReturnValue -ne 0) { throw "Server launch failed: $($result.ReturnValue)" }; $result.ProcessId`;
  const pid = Number(execFileSync("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64"),
  ], { encoding: "utf8", windowsHide: true, timeout: 15000 }).trim());
  if (!Number.isInteger(pid) || pid <= 0) throw new Error("Server launcher returned no process ID.");
  console.log(`Run Local: server window process ${pid}. Close its window to stop the server.`);
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await localServerStatus(port) === "ours") {
      console.log(`Serving on ${url} — close the DoublePendulum local server (${port}) window to stop it.`);
      process.exit(0);
    }
    await setTimeout(200);
  }
  throw new Error(`Server did not become ready at ${url}. Run StartServer.cmd directly to diagnose startup.`);
} catch (err) {
  console.error(`Run Local failed: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
}
