import "server-only";
import { z } from "zod";
import { engine, engineErrorResponse } from "./engine-client";
import { forbidden, sameOrigin } from "./session";

/** Developer/demo inspector. Disabled unless INSPECTOR_ENABLED=1. Never linked from student pages. */
export function inspectorEnabled() {
  return process.env.INSPECTOR_ENABLED === "1";
}

const notFound = () => Response.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });

function guarded(handler: (req: Request) => Promise<Response>, mutating: boolean) {
  return async (req: Request) => {
    if (!inspectorEnabled()) return notFound();
    if (mutating && !sameOrigin(req)) return forbidden();
    try {
      return await handler(req);
    } catch (err) {
      if (err instanceof z.ZodError || err instanceof SyntaxError) {
        return Response.json({ error: { code: "invalid_request", message: "Invalid request body." } }, { status: 400 });
      }
      return engineErrorResponse(err);
    }
  };
}

export const inspectorRoutes = {
  state: guarded(async (req) => {
    const day = new URL(req.url).searchParams.get("day") ?? undefined;
    return Response.json(await engine.inspector.state(day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined));
  }, false),
  policy: guarded(async (req) => {
    const body = z.object({ policy: z.string().min(1).max(40) }).parse(await req.json());
    return Response.json(await engine.inspector.setPolicy(body.policy));
  }, true),
  simulateConflict: guarded(async (req) => {
    const body = z.object({ offerId: z.string().min(1).max(80) }).parse(await req.json());
    return Response.json(await engine.inspector.simulateConflict(body.offerId));
  }, true),
  reset: guarded(async () => Response.json(await engine.inspector.reset()), true),
};
