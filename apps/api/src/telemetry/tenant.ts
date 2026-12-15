import { SINGLE_TENANT, type TenantKey } from "@finances/core";
import type { Context } from "hono";

export const tenantFor = (_c: Context): TenantKey => SINGLE_TENANT;
