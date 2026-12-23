import { clockAdvance } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { advanceClock } from "@/server/services/billing-run";
import { clockStatus } from "@/server/services/clock";

export const GET = route({ access: "signed-in" }, () => clockStatus());
export const POST = route({ access: "billing:run", body: clockAdvance }, ({ ctx, body }) => advanceClock(ctx, body.days));
