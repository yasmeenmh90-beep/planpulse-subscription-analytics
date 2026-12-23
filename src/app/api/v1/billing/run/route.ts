import { route } from "@/server/http/route";
import { runNow } from "@/server/services/billing-run";

export const POST = route({ access: "billing:run", allowCron: true }, ({ ctx }) => runNow(ctx));
