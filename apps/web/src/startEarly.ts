import { startFirstLoad } from "./data.tsx";
import { connectRequestId } from "./lib/connections.ts";
import { isOauthReturn } from "./lib/plaidLinkStash.ts";

// main.tsx imports this first, so the first read leaves while the rest of the app is still being
// evaluated, not after it. Connect and OAuth pages read nothing at start.
const path = window.location.pathname;
if (!isOauthReturn(path) && !connectRequestId(path)) startFirstLoad();
