import { invoiceQuery } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { listInvoices } from "@/server/services/activity";

export const GET = route({ access: "invoices:read", query: invoiceQuery }, ({ query }) => listInvoices(query));
