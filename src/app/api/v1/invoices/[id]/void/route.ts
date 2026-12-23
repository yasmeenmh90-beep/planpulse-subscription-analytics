import { route } from "@/server/http/route";
import { voidInvoice } from "@/server/services/subscriptions";

export const POST = route({ access: "invoices:write" }, ({ ctx, params }) => voidInvoice(ctx, params.id!));
