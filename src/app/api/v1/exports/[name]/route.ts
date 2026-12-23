import { exportName } from "@/lib/schemas";
import { audit } from "@/server/audit";
import { getDb } from "@/server/db";
import { notFound } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { buildExport } from "@/server/services/exports";

export const GET = route({ access: "exports:read" }, async ({ params, ctx }) => {
  const name = exportName.safeParse(params.name);
  if (!name.success) throw notFound("Export");
  const { csv, rows } = await buildExport(name.data);
  await audit(getDb(), ctx, { action: "export.downloaded", entityType: "export", entityId: name.data, summary: `Exported ${rows} rows of ${name.data}` });
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="planpulse-${name.data}.csv"` } });
});
