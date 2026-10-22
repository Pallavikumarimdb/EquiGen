import { NextResponse } from "next/server";
import { northStarService } from "@/lib/metrics/north-star-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const snapshot = northStarService.getMetricSnapshot();
  return NextResponse.json(snapshot);
}
