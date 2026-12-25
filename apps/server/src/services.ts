import { createDb } from "@bulbul-arena/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);
