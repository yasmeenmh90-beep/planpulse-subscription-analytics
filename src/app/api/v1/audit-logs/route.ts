import { auditQuery } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { listAudit } from "@/server/services/activity";

export const GET = route({ access: "audit:read", query: auditQuery }, ({ query }) => listAudit(query));
