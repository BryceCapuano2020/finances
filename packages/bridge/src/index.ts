import { call } from "./call.ts";
import * as session from "./session.ts";

Object.assign(globalThis, { Finances: { call, ...session } });
