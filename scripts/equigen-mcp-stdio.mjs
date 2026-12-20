#!/usr/bin/env node
/**
 * EquiGen MCP Stdio Bridge
 *
 * Bridges stdio JSON-RPC (used by Claude Desktop, Cursor, Windsurf, etc.)
 * to a running EquiGen MCP HTTP endpoint (/api/mcp).
 *
 * Environment variables:
 *   EQUIGEN_MCP_URL  - Target /api/mcp URL (default: http://127.0.0.1:3000/api/mcp)
 *   EQUIGEN_API_KEY  - Optional Tenant API Key (eq_...) for remote/authenticated servers
 */

import readline from "readline";

const MCP_URL = process.env.EQUIGEN_MCP_URL || "http://127.0.0.1:3000/api/mcp";
const API_KEY = process.env.EQUIGEN_API_KEY || "";

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let reqId = null;
  try {
    const parsed = JSON.parse(trimmed);
    reqId = parsed.id ?? null;

    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (API_KEY) {
      headers["x-api-key"] = API_KEY;
    }

    const res = await fetch(MCP_URL, {
      method: "POST",
      headers,
      body: trimmed,
    });

    if (res.status === 202 || res.status === 204) {
      return;
    }

    const text = await res.text();
    if (text) {
      process.stdout.write(`${text.trim()}\n`);
    }
  } catch (err) {
    if (reqId !== null) {
      const errorPayload = {
        jsonrpc: "2.0",
        id: reqId,
        error: {
          code: -32000,
          message: err instanceof Error ? err.message : String(err),
        },
      };
      process.stdout.write(`${JSON.stringify(errorPayload)}\n`);
    }
  }
});
