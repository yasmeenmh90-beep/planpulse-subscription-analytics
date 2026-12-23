import { route } from "@/server/http/route";
import { payInvoice } from "@/server/services/subscriptions";

/** Returns 200 with the invoice either way; `status` tells you whether the charge went through. */
export const POST = route({ access: "invoices:write" }, ({ ctx, params }) => payInvoice(ctx, params.id!));
