import { route } from "@/server/http/route";
import { accountsAtRisk } from "@/server/services/analytics";
import { billingNow } from "@/server/services/clock";

export const GET = route({ access: "analytics:read" }, async () => accountsAtRisk(await billingNow()));
