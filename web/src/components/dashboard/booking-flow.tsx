import { CheckCheck, ClipboardList, MessageCircleQuestion, ReceiptText, SendHorizontal } from "lucide-react";

const STEPS = [
  { icon: SendHorizontal, title: "Request", text: "Describe the room you need in your own words." },
  { icon: MessageCircleQuestion, title: "Clarify", text: "The assistant asks about anything missing — it never guesses." },
  { icon: ClipboardList, title: "Exact review", text: "You see the specific room, date and time on offer." },
  { icon: CheckCheck, title: "Confirm", text: "Only your explicit confirmation of that review books it." },
  { icon: ReceiptText, title: "Receipt", text: "Issued once the booking is saved and verified." },
];

export function BookingFlow() {
  return (
    <section aria-labelledby="flow-title" className="rounded-2xl border border-border bg-card p-5 shadow-card">
      <h2 id="flow-title" className="text-[15px] font-semibold tracking-tight">
        How booking works
      </h2>
      <p className="mt-1 text-[13px] text-muted-foreground">A suggestion is never a booking.</p>
      <ol className="mt-5 space-y-0">
        {STEPS.map(({ icon: Icon, title, text }, i) => (
          <li key={title} className="relative flex gap-3.5 pb-4 last:pb-0">
            {i < STEPS.length - 1 && <span aria-hidden className="absolute top-8 bottom-0 left-[15px] w-px bg-border" />}
            <span className="relative grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-paper-50 text-ink-700">
              <Icon className="size-4" aria-hidden />
            </span>
            <div className="pt-1">
              <p className="text-[13.5px] font-medium">
                <span className="mr-1.5 font-mono text-[11px] text-subtle-foreground">0{i + 1}</span>
                {title}
              </p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
