import { eventQuery } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { listEvents } from "@/server/services/activity";

export const GET = route({ access: "invoices:read", query: eventQuery }, ({ query }) => listEvents(query));
