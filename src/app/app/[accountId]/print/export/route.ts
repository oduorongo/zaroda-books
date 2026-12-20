import { printPackDocs } from "@/server/print-runs";

const list = (v: string | null) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 24);

export async function GET(request: Request, { params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  const q = new URL(request.url).searchParams;
  return Response.json(await printPackDocs(accountId, list(q.get("months")), list(q.get("parts"))));
}
