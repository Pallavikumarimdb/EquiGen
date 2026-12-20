import { NextRequest, NextResponse } from "next/server";
import { handleMcpRequest, MCP_TOOLS_MANIFEST, McpJsonRpcRequest } from "@/lib/mcp/server";
import { authenticateTenantApiKey } from "@/lib/auth/tenant-api-key";
import { requireTenantSession, isTenantFailure } from "@/lib/utils/tenant";

export const dynamic = "force-dynamic";

/**
 * GET /api/mcp
 * Returns tool manifest & server capabilities for service discovery.
 */
export async function GET() {
  return NextResponse.json({
    status: "online",
    name: "equigen-mcp-server",
    protocol: "mcp",
    version: "1.0.0",
    description: "EquiGen Model Context Protocol server exposing deterministic financial models, variance checks, and SEBI compliance rules.",
    tools: MCP_TOOLS_MANIFEST,
  });
}

function isLocalDesktopLoopback(req: NextRequest): boolean {
  if (process.env.EQUIGEN_RUNTIME !== "desktop") return false;
  const host = (req.headers.get("host") || "").split(":")[0].toLowerCase();
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}

/**
 * POST /api/mcp
 * JSON-RPC 2.0 endpoint for MCP clients (Cursor, Claude Desktop, Windsurf, external agents).
 */
export async function POST(req: NextRequest) {
  // Authenticate via Tenant API Key (x-api-key / Authorization: Bearer), session cookie,
  // or local loopback in Desktop runtime.
  let isAuthorized = isLocalDesktopLoopback(req);
  let orgId: string | undefined;

  if (!isAuthorized) {
    const apiKeyAuth = await authenticateTenantApiKey(req, "mcp");
    if (apiKeyAuth.authenticated) {
      isAuthorized = true;
      orgId = apiKeyAuth.tenantId;
    } else if (apiKeyAuth.status === 429) {
      return NextResponse.json(
        { jsonrpc: "2.0", id: null, error: { code: -32029, message: apiKeyAuth.error } },
        { status: 429 }
      );
    } else {
      // Check UI session
      const sessionRes = await requireTenantSession(req);
      if (!isTenantFailure(sessionRes)) {
        isAuthorized = true;
        orgId = sessionRes.orgId;
      }
    }
  }

  if (!isAuthorized) {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32001, message: "Unauthorized: Valid 'x-api-key', 'Authorization: Bearer <key>', or session token required." },
      },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as McpJsonRpcRequest;
    const response = await handleMcpRequest(body, { orgId });

    // JSON-RPC notifications (no id or notifications/*) expect 202 Accepted per MCP Streamable HTTP spec.
    if (body.id === undefined || body.method?.startsWith("notifications/")) {
      return new NextResponse(null, { status: 202 });
    }

    return NextResponse.json(response);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: `Parse error: ${msg}` },
      },
      { status: 400 }
    );
  }
}
