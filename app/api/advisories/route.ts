import { advisoryCacheStatus } from "@/core/advisory-cache";

export const runtime = "nodejs";
export async function GET(): Promise<Response> { return Response.json(await advisoryCacheStatus()); }
