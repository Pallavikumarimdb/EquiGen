import { NextResponse } from "next/server";
import { EQUIGEN_OPENAPI_SPEC } from "@/lib/docs/openapi-spec";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(EQUIGEN_OPENAPI_SPEC, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
