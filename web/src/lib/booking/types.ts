import type { RoomFeature } from "@/lib/rooms";
import type { RequestDraft, RequiredField } from "@/lib/assistant/schema";

/** Shapes returned by the booking engine (backend/app/models.py), shared by server and browser. */

export interface EngineRoomRef {
  id: string;
  name: string;
  building: string;
  floor: string;
  capacity: number;
  features: RoomFeature[];
}

export interface RequestEvaluation {
  request: RequestDraft;
  version: number;
  superseded: boolean;
  missing: RequiredField[];
  issues: string[];
  status: "clarifying" | "suggestions" | "no_match";
  candidates: EngineRoomRef[];
}

/** The exact reviewed offer. Not a booking. */
export interface Offer {
  id: string;
  request_version: number;
  room: EngineRoomRef;
  date: string;
  start_time: string;
  end_time: string;
  attendees: number;
  expires_at: string;
}

/** Issued only after the booking was committed and read back. */
export interface Receipt {
  booking_id: string;
  code: string;
  room: EngineRoomRef;
  date: string;
  start_time: string;
  end_time: string;
  attendees: number;
  booked_at: string;
}

export interface ConfirmResult {
  receipt: Receipt;
  replayed: boolean;
}

/** Confirmation failures that mean "nothing was booked; review again". */
export const STALE_CODES = ["offer_superseded", "offer_expired", "slot_taken", "room_changed", "already_confirmed"] as const;
