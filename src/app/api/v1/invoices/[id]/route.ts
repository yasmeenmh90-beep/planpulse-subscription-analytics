import { route } from "@/server/http/route";
import { getInvoice } from "@/server/services/activity";

export const GET = route({ access: "invoices:read" }, ({ params }) => getInvoice(params.id!));
