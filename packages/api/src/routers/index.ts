import { publicProcedure, router } from "../index";
import { arenaRouter } from "./arena";

export const appRouter = router({
  healthCheck: publicProcedure.query(() => {
    return "OK";
  }),
  arena: arenaRouter,
});
export type AppRouter = typeof appRouter;
