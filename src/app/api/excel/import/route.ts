import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { parseAndValidateExcelDrivers } from "@/lib/excel/excel-importer";
import { assertSafeXlsxBuffer } from "@/lib/excel/zip-slip-guard";
import { requireTenantSession, isTenantFailure } from "@/lib/utils/tenant";
import { authenticateTenantApiKey } from "@/lib/auth/tenant-api-key";
import { ThreeStatementDrivers } from "@/lib/financial-modeling/three-statement-engine";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  // Authentication: Allow either UI session or tenant API key
  let tenantId: string | null = null;

  const apiKeyAuth = await authenticateTenantApiKey(req, "valuation");
  if (apiKeyAuth.authenticated) {
    tenantId = apiKeyAuth.tenantId;
  } else {
    const sessionRes = await requireTenantSession(req);
    if (!isTenantFailure(sessionRes)) {
      tenantId = sessionRes.orgId;
    }
  }

  if (!tenantId) {
    return NextResponse.json(
      { error: "Authentication required. Provide valid session cookie or 'x-api-key'." },
      { status: 401 }
    );
  }

  try {
    let fileBuffer: Buffer | null = null;
    let reportId: string | null = null;
    let sector: "industrial" | "banking" | "nbfc" = "industrial";

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      reportId = formData.get("reportId") as string | null;
      const sectorField = formData.get("sector") as string | null;
      if (sectorField === "banking" || sectorField === "nbfc") {
        sector = sectorField;
      }

      if (!file) {
        return NextResponse.json(
          { error: "No Excel file provided in 'file' form field." },
          { status: 400 }
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      fileBuffer = Buffer.from(arrayBuffer);
    } else if (contentType.includes("application/json")) {
      const json = await req.json();
      reportId = json.reportId || null;
      if (json.sector === "banking" || json.sector === "nbfc") {
        sector = json.sector;
      }

      if (json.base64) {
        fileBuffer = Buffer.from(json.base64, "base64");
      } else {
        return NextResponse.json(
          { error: "Missing 'base64' string in JSON body." },
          { status: 400 }
        );
      }
    } else {
      return NextResponse.json(
        { error: "Unsupported Content-Type. Use multipart/form-data or application/json." },
        { status: 415 }
      );
    }

    // If reportId provided, fetch baseline drivers
    let originalDrivers: ThreeStatementDrivers | undefined = undefined;
    if (reportId) {
      const report = await prisma.reportHistory.findUnique({
        where: { id: reportId },
      });

      if (report && report.orgId === tenantId && report.reportData) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const rData = report.reportData as any;
        if (rData.modelingData?.assumptions) {
          originalDrivers = rData.modelingData.assumptions;
        }
      }
    }

    assertSafeXlsxBuffer(fileBuffer);
    const result = await parseAndValidateExcelDrivers(fileBuffer, originalDrivers, sector);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Excel model validation failed.",
          validationErrors: result.validationErrors,
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Excel drivers successfully extracted and validated.",
      diffs: result.diffs,
      updatedDrivers: result.updatedDrivers,
      valuationImpact: result.valuationImpact,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[ExcelImport] Processing error:", msg);
    return NextResponse.json(
      { error: "Failed to parse Excel workbook.", details: msg },
      { status: 500 }
    );
  }
}
