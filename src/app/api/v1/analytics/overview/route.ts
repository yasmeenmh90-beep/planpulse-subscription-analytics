import { rangeQuery } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { overview } from "@/server/services/analytics";
import { billingNow } from "@/server/services/clock";

export const GET = route({ access: "analytics:read", query: rangeQuery }, async ({ query }) => overview(await billingNow(), query.months));
