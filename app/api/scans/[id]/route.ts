import { loadStoredScan } from "@/core/scan-history";

export const runtime = "nodejs";

interface ScanRouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: ScanRouteContext): Promise<Response> {
  const { id } = await context.params;
  const record = await loadStoredScan(id);
  if (!record) return Response.json({ error: "Scan not found" }, { status: 404 });
  return Response.json(record);
}
