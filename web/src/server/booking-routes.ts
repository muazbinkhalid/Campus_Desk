import "server-only";
import { z } from "zod";
import { engine, engineErrorResponse } from "./engine-client";
import { ensureSession, forbidden, sameOrigin } from "./session";

/**
 * Review and confirmation routes. The browser can only *ask* for a review of
 * a room and *confirm* a specific reviewed offer; every rule is enforced by the
 * booking engine. No model is involved in either route.
 */

const ReviewBody = z.object({ roomId: z.string().min(1).max(64) });
const ConfirmBody = z.object({
  offerId: z.string().regex(/^of_[A-Za-z0-9_-]{8,64}$/),
  idempotencyKey: z.string().min(8).max(100),
});

function bad(message: string) {
  return Response.json({ error: { code: "invalid_request", message } }, { status: 400 });
}

export async function reviewRoute(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return forbidden();
  const parsed = ReviewBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("A room id is required.");
  try {
    const session = await ensureSession();
    return Response.json(await engine.createOffer(session.id, parsed.data.roomId), { status: 201 });
  } catch (err) {
    return engineErrorResponse(err);
  }
}

export async function confirmRoute(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return forbidden();
  const parsed = ConfirmBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("A reviewed offer and confirmation key are required.");
  try {
    const session = await ensureSession();
    const result = await engine.confirm(parsed.data.offerId, session.id, parsed.data.idempotencyKey);
    console.info(JSON.stringify({ event: "booking.confirmed", booking: result.receipt.booking_id, replayed: result.replayed }));
    return Response.json(result);
  } catch (err) {
    return engineErrorResponse(err);
  }
}
