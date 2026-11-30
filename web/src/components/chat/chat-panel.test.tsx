import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EMPTY_REQUEST, type AssistantTurn } from "@/lib/assistant/schema";
import type { ConfirmResult, Offer } from "@/lib/booking/types";
import { ChatPanel, SUGGESTED_PROMPTS } from "./chat-panel";
import { AssistantRequestError, AssistantUnavailableError, BookingRequestError, type ChatTransport } from "./types";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const complete = { ...EMPTY_REQUEST, date: "2026-12-01", start_time: "14:00", duration_minutes: 60, attendees: 4 };
const room = { id: "hl-310", name: "Collaboration Studio 310", building: "Halden Library", floor: "Level 3", capacity: 6, features: ["whiteboard" as const] };

function turn(over: Partial<AssistantTurn> = {}): AssistantTurn {
  return {
    reply: "How many people?",
    status: "clarifying",
    request: { ...EMPTY_REQUEST },
    version: 1,
    missing: ["attendees"],
    issues: [],
    suggestions: [],
    superseded: false,
    confirmUnavailable: false,
    ...over,
  };
}
const suggestionTurn = (over: Partial<AssistantTurn> = {}) =>
  turn({ reply: "Four people tomorrow 14:00–15:00.", status: "suggestions", request: complete, missing: [], suggestions: [room], ...over });

const offer: Offer = {
  id: "of_testoffer1",
  request_version: 1,
  room,
  date: "2026-12-01",
  start_time: "14:00",
  end_time: "15:00",
  attendees: 4,
  expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
};
const confirmResult: ConfirmResult = {
  replayed: false,
  receipt: { booking_id: "bk_1", code: "CD-261201-ABC123", room, date: "2026-12-01", start_time: "14:00", end_time: "15:00", attendees: 4, booked_at: "2026-11-30T09:00:00+00:00" },
};

function transport(over: Partial<ChatTransport> = {}): ChatTransport {
  return {
    send: vi.fn(async () => turn()),
    review: vi.fn(async () => offer),
    confirm: vi.fn(async () => confirmResult),
    ...over,
  };
}

function renderPanel(props: Parameters<typeof ChatPanel>[0] = {}) {
  return render(
    <TooltipProvider>
      <ChatPanel probe={false} transport={transport()} {...props} />
    </TooltipProvider>,
  );
}

const input = () => screen.getByLabelText("Message the booking assistant");

async function reachReview(user: ReturnType<typeof userEvent.setup>, t: ChatTransport) {
  renderPanel({ transport: t });
  await user.type(input(), "Four people tomorrow 2pm for an hour{Enter}");
  await user.click(await screen.findByRole("button", { name: "Review Collaboration Studio 310" }));
  return screen.findByRole("region", { name: "Review: Collaboration Studio 310" });
}

describe("ChatPanel — conversation", () => {
  it("shows the empty state with suggestions and a disabled send button", () => {
    renderPanel();
    expect(screen.getByText("What do you need a room for?")).toBeInTheDocument();
    for (const p of SUGGESTED_PROMPTS) expect(screen.getByRole("button", { name: p })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  });

  it("fills the composer when a suggestion is chosen, without sending", async () => {
    const user = userEvent.setup();
    const t = transport();
    renderPanel({ transport: t });
    await user.click(screen.getByRole("button", { name: SUGGESTED_PROMPTS[0] }));
    expect(input()).toHaveValue(SUGGESTED_PROMPTS[0]);
    expect(t.send).not.toHaveBeenCalled();
  });

  it("shows the reply and the details still needed", async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.type(input(), "Room tomorrow{Enter}");
    expect(await screen.findByText("How many people?")).toBeInTheDocument();
    expect(screen.getByText("Number of people")).toBeInTheDocument();
  });

  it("sends only the transcript — request state lives on the server", async () => {
    const user = userEvent.setup();
    const t = transport();
    renderPanel({ transport: t });
    await user.type(input(), "Two of us{Enter}");
    await screen.findByText("How many people?");
    const [history] = (t.send as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(history).toHaveLength(1);
  });

  it("marks earlier suggestions superseded after a correction", async () => {
    const user = userEvent.setup();
    const t = transport({
      send: vi
        .fn<ChatTransport["send"]>()
        .mockResolvedValueOnce(suggestionTurn())
        .mockResolvedValueOnce(turn({ reply: "Updated.", status: "no_match", request: { ...complete, attendees: 30 }, version: 2, missing: [], superseded: true })),
    });
    renderPanel({ transport: t });
    await user.type(input(), "Four people{Enter}");
    await screen.findByRole("region", { name: "Rooms that meet your requirements" });
    await user.type(input(), "Actually 30{Enter}");
    expect(await screen.findByText("Request updated — earlier suggestions no longer apply.")).toBeInTheDocument();
    const stale = screen.getByRole("region", { name: "Earlier suggestions (superseded)" });
    expect(within(stale).queryByRole("button", { name: /review/i })).not.toBeInTheDocument();
  });

  it("explains that chat cannot book", async () => {
    const user = userEvent.setup();
    renderPanel({ transport: transport({ send: async () => turn({ confirmUnavailable: true }) }) });
    await user.type(input(), "Book it{Enter}");
    expect(await screen.findByText(/I can’t book from chat/)).toBeInTheDocument();
  });

  it("shows a configuration notice when the server has no API key", async () => {
    const user = userEvent.setup();
    renderPanel({
      transport: transport({
        send: async () => {
          throw new AssistantUnavailableError();
        },
      }),
    });
    await user.type(input(), "Room for 4 at 2pm{Enter}");
    expect(await screen.findByText("Assistant not configured")).toBeInTheDocument();
    expect(screen.getByText("Not configured")).toBeInTheDocument();
  });

  it("shows a typing indicator and blocks duplicate submissions while pending", async () => {
    const user = userEvent.setup();
    let resolve!: (v: AssistantTurn) => void;
    const send = vi.fn(() => new Promise<AssistantTurn>((r) => (resolve = r)));
    renderPanel({ transport: transport({ send }) });
    await user.type(input(), "First{Enter}");
    expect(screen.getByText("Assistant is responding…")).toBeInTheDocument();
    await user.type(input(), "Second{Enter}");
    expect(send).toHaveBeenCalledTimes(1);
    resolve(turn());
    expect(await screen.findByText("How many people?")).toBeInTheDocument();
  });

  it("retries retryable errors and hides retry for non-retryable ones", async () => {
    const user = userEvent.setup();
    const send = vi
      .fn<ChatTransport["send"]>()
      .mockRejectedValueOnce(new AssistantRequestError("upstream_unavailable", "The assistant is busy.", true))
      .mockResolvedValueOnce(turn({ reply: "Recovered" }));
    const { unmount } = renderPanel({ transport: transport({ send }) });
    await user.type(input(), "Hello{Enter}");
    await user.click(await screen.findByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Recovered")).toBeInTheDocument();
    expect(screen.getAllByText("Hello")).toHaveLength(1);
    unmount();

    renderPanel({
      transport: transport({
        send: async () => {
          throw new AssistantRequestError("assistant_refused", "Try rephrasing your request.", false);
        },
      }),
    });
    await user.type(input(), "Hello{Enter}");
    expect(await screen.findByText("Try rephrasing your request.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
  });

  it("prefills the composer from an initial draft", () => {
    renderPanel({ initialDraft: "I'm interested in Room 204. " });
    expect(input()).toHaveValue("I'm interested in Room 204. ");
  });
});

describe("ChatPanel — review, confirmation, receipt", () => {
  it("shows an exact review that is clearly not a booking", async () => {
    const user = userEvent.setup();
    const t = transport({ send: async () => suggestionTurn() });
    const card = await reachReview(user, t);
    expect(t.review).toHaveBeenCalledWith("hl-310");
    expect(within(card).getByText("Review — not booked yet")).toBeInTheDocument();
    expect(within(card).getByText(/Tue 1 Dec · 14:00–15:00/)).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: /confirm booking/i })).toBeEnabled();
    expect(t.confirm).not.toHaveBeenCalled();
    expect(screen.queryByText("Booking confirmed")).not.toBeInTheDocument();
  });

  it("books only on explicit confirmation and shows the receipt", async () => {
    const user = userEvent.setup();
    const t = transport({ send: async () => suggestionTurn() });
    const card = await reachReview(user, t);
    await user.click(within(card).getByRole("button", { name: /confirm booking/i }));
    const receipt = await screen.findByRole("article", { name: "Booking receipt CD-261201-ABC123" });
    expect(within(receipt).getByText("Booking confirmed")).toBeInTheDocument();
    expect(t.confirm).toHaveBeenCalledTimes(1);
    expect((t.confirm as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe("of_testoffer1");
    expect(within(card).getByText(/Confirmed — see receipt below/)).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("sends a single confirmation even on rapid double clicks", async () => {
    const user = userEvent.setup();
    let resolve!: (v: ConfirmResult) => void;
    const t = transport({ send: async () => suggestionTurn(), confirm: vi.fn(() => new Promise<ConfirmResult>((r) => (resolve = r))) });
    const card = await reachReview(user, t);
    const button = within(card).getByRole("button", { name: /confirm booking/i });
    await user.dblClick(button);
    await user.click(button);
    expect(t.confirm).toHaveBeenCalledTimes(1);
    resolve(confirmResult);
    await screen.findByText("Booking confirmed");
  });

  it("shows a stale confirmation as 'nothing was booked' and disables the card", async () => {
    const user = userEvent.setup();
    const t = transport({
      send: async () => suggestionTurn(),
      confirm: async () => {
        throw new BookingRequestError("slot_taken", "That room was just booked by someone else, so nothing was booked.", 409);
      },
    });
    const card = await reachReview(user, t);
    await user.click(within(card).getByRole("button", { name: /confirm booking/i }));
    expect(await within(card).findByText(/nothing was booked/)).toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: /confirm/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Booking confirmed")).not.toBeInTheDocument();
  });

  it("retries transient failures with the same idempotency key", async () => {
    const user = userEvent.setup();
    const confirm = vi
      .fn<ChatTransport["confirm"]>()
      .mockRejectedValueOnce(new BookingRequestError("engine_unavailable", "The booking engine is unavailable. Nothing was booked.", 503))
      .mockResolvedValueOnce(confirmResult);
    const card = await reachReview(user, transport({ send: async () => suggestionTurn(), confirm }));
    await user.click(within(card).getByRole("button", { name: /confirm booking/i }));
    await user.click(await within(card).findByRole("button", { name: /try confirming again/i }));
    await screen.findByText("Booking confirmed");
    expect(confirm.mock.calls[0][1]).toBe(confirm.mock.calls[1][1]);
  });

  it("invalidates the review when the request changes", async () => {
    const user = userEvent.setup();
    const send = vi
      .fn<ChatTransport["send"]>()
      .mockResolvedValueOnce(suggestionTurn())
      .mockResolvedValueOnce(suggestionTurn({ reply: "Now five people.", version: 2, superseded: true, request: { ...complete, attendees: 5 } }));
    const card = await reachReview(user, transport({ send }));
    await user.type(input(), "Actually five of us{Enter}");
    expect(await within(card).findByText(/Your request changed/)).toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: /confirm/i })).not.toBeInTheDocument();
  });

  it("reports when a room can no longer be reviewed", async () => {
    const user = userEvent.setup();
    const t = transport({
      send: async () => suggestionTurn(),
      review: async () => {
        throw new BookingRequestError("room_unavailable", "That room isn’t available for this request any more.", 409);
      },
    });
    renderPanel({ transport: t });
    await user.type(input(), "Four people{Enter}");
    await user.click(await screen.findByRole("button", { name: "Review Collaboration Studio 310" }));
    expect(await screen.findByText("Couldn’t review that room")).toBeInTheDocument();
  });
});

describe("ChatPanel — text-to-speech", () => {
  const speak = vi.fn();
  const cancel = vi.fn();

  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { speak, cancel, getVoices: () => [] } });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: class {
        text: string;
        lang = "";
        rate = 1;
        pitch = 1;
        voice = null;
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      },
    });
  });
  afterEach(() => {
    // @ts-expect-error test cleanup of browser globals
    delete window.speechSynthesis;
    // @ts-expect-error test cleanup of browser globals
    delete window.SpeechSynthesisUtterance;
    speak.mockReset();
  });

  it("reads a reply aloud on request, including the room options", async () => {
    const user = userEvent.setup();
    renderPanel({ transport: transport({ send: async () => suggestionTurn() }) });
    await user.type(input(), "Four people{Enter}");
    await screen.findByText(/Four people tomorrow/);
    await user.click(screen.getAllByRole("button", { name: "Read aloud" })[0]);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0].text).toMatch(/Options: Collaboration Studio 310, 6 seats/);
  });

  it("auto-reads new replies when enabled and remembers the choice", async () => {
    const user = userEvent.setup();
    renderPanel();
    const toggle = screen.getByRole("button", { name: "Read replies aloud" });
    await user.click(toggle);
    expect(window.localStorage.getItem("campusdesk.autoSpeak")).toBe("1");
    await user.type(input(), "Hello{Enter}");
    await screen.findByText("How many people?");
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0].text).toBe("How many people?");
  });

  it("hides speech controls when the browser has no speech synthesis", () => {
    // @ts-expect-error simulate an unsupported browser
    delete window.speechSynthesis;
    renderPanel();
    expect(screen.queryByRole("button", { name: "Read replies aloud" })).not.toBeInTheDocument();
  });
});

describe("ChatPanel — voice input", () => {
  const stopTrack = vi.fn();
  let getUserMedia: ReturnType<typeof vi.fn>;
  let fetchMock: ReturnType<typeof vi.fn>;
  let clock = 0;

  class FakeRecorder {
    static isTypeSupported = () => true;
    state: "inactive" | "recording" = "inactive";
    mimeType = "audio/webm";
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["voice"], { type: "audio/webm" }) });
      this.onstop?.();
    }
  }

  beforeEach(() => {
    clock = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => (clock += 1000));
    Object.defineProperty(window, "MediaRecorder", { configurable: true, value: FakeRecorder });
    getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] }));
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    fetchMock = vi.fn(async () => Response.json({ text: "Room for two tomorrow at ten" }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    // @ts-expect-error test cleanup of browser globals
    delete window.MediaRecorder;
    stopTrack.mockReset();
  });

  it("hides the mic when the browser can't record or recognise speech", () => {
    // @ts-expect-error simulate an unsupported browser
    delete window.MediaRecorder;
    renderPanel();
    expect(screen.queryByRole("button", { name: "Speak your request" })).not.toBeInTheDocument();
  });

  it("records, transcribes on the server and sends the transcript as a voice message", async () => {
    const user = userEvent.setup();
    const t = transport();
    renderPanel({ transport: t });
    await user.click(await screen.findByRole("button", { name: "Speak your request" }));
    expect(await screen.findByText("Listening")).toBeInTheDocument();
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Stop recording and send" }));
    expect(await screen.findByText("How many people?")).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/transcribe");
    expect((init as RequestInit).body).toBeInstanceOf(FormData);
    const [history] = (t.send as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(history.at(-1)).toMatchObject({ role: "user", text: "Room for two tomorrow at ten", voice: true });
    expect(screen.getByText("You (by voice):")).toBeInTheDocument();
    expect(stopTrack).toHaveBeenCalled(); // microphone released
  });

  it("cancels without uploading or sending anything", async () => {
    const user = userEvent.setup();
    const t = transport();
    renderPanel({ transport: t });
    await user.click(await screen.findByRole("button", { name: "Speak your request" }));
    await user.click(await screen.findByRole("button", { name: "Cancel recording" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(t.send).not.toHaveBeenCalled();
    expect(stopTrack).toHaveBeenCalled();
  });

  it("explains a blocked microphone", async () => {
    const user = userEvent.setup();
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
    renderPanel();
    await user.click(await screen.findByRole("button", { name: "Speak your request" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Microphone access is blocked/);
  });

  it("shows the server's message when nothing was understood, and sends nothing", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(Response.json({ error: { code: "no_speech", message: "I didn’t catch that — please try again." } }, { status: 422 }));
    const t = transport();
    renderPanel({ transport: t });
    await user.click(await screen.findByRole("button", { name: "Speak your request" }));
    await user.click(await screen.findByRole("button", { name: "Stop recording and send" }));
    expect(await screen.findByText("I didn’t catch that — please try again.")).toBeInTheDocument();
    expect(t.send).not.toHaveBeenCalled();
  });
});
