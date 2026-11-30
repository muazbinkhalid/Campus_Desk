import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import { SidebarNav } from "./sidebar-nav";

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-[var(--topbar-height)] items-center px-5">
        <Link href="/" onClick={onNavigate} className="rounded-md focus-visible:outline-sidebar-ring" aria-label="CampusDesk home">
          <Logo />
        </Link>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pt-4">
        <p className="px-3 pb-2 text-[11px] font-medium tracking-[0.08em] text-sidebar-foreground/45 uppercase">Workspace</p>
        <SidebarNav onNavigate={onNavigate} />
      </div>

      <div className="space-y-3 p-3">
        <div className="rounded-xl border border-sidebar-border bg-white/[0.03] p-3.5">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-white">
            <FlaskConical className="size-3.5 text-sidebar-primary" aria-hidden />
            Simulated inventory
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-sidebar-foreground/60">
            Rooms and availability in this prototype are simulated for demonstration.
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-[#6d84ff] to-[#2c3a5c] text-[12px] font-semibold text-white" aria-hidden>
            DS
          </span>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[13px] font-medium text-white">Demo Student</p>
            <p className="truncate text-[12px] text-sidebar-foreground/55">Undergraduate · Year 3</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Sidebar({ className }: { className?: string }) {
  return (
    <aside
      className={cn("fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-width)] border-r border-sidebar-border lg:block", className)}
    >
      <SidebarContent />
    </aside>
  );
}
