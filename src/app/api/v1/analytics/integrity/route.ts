import { route } from "@/server/http/route";
import { integrity } from "@/server/services/analytics";

export const GET = route({ access: "billing:run" }, () => integrity());
