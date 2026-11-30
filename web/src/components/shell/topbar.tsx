"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarDays, Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { LogoMark } from "@/components/brand/logo";
import { SidebarContent } from "./sidebar";
import { titleFor } from "./nav-items";

const subscribeNoop = () => () => {};

/** Today's date, rendered only on the client to avoid hydration mismatch. */
function useToday() {
  return useSyncExternalStore(
    subscribeNoop,
    () => new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }),
    () => null,
  );
}

export function Topbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const today = useToday();

  // ⌘K / Ctrl+K focuses room search.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function onSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = new FormData(e.currentTarget).get("q")?.toString().trim() ?? "";
    router.push(q ? `/rooms?q=${encodeURIComponent(q)}` : "/rooms");
  }

  return (
    <header className="sticky top-0 z-20 flex h-[var(--topbar-height)] items-center gap-3 border-b border-border/70 bg-background/85 px-4 backdrop-blur-md sm:px-6">
      <div className="flex items-center gap-2 lg:hidden">
        <Button variant="ghost" size="icon" aria-label="Open navigation" onClick={() => setMenuOpen(true)}>
          <Menu className="size-5" />
        </Button>
        <Link href="/" aria-label="CampusDesk home" className="rounded-md">
          <LogoMark className="size-7" />
        </Link>
      </div>

      <h1 className="hidden text-[15px] font-semibold tracking-tight lg:block">{titleFor(pathname)}</h1>

      <form role="search" onSubmit={onSearch} className="ml-auto w-full max-w-[22rem] lg:ml-8">
        <label htmlFor="global-search" className="sr-only">
          Search rooms
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
          <input
            ref={searchRef}
            id="global-search"
            name="q"
            type="search"
            autoComplete="off"
            placeholder="Search rooms, buildings, features"
            className="h-9 w-full rounded-lg border border-border bg-card pr-12 pl-9 text-[13.5px] shadow-xs transition-colors outline-none placeholder:text-subtle-foreground focus-visible:border-electric focus-visible:ring-3 focus-visible:ring-electric/15 focus-visible:outline-none"
          />
          <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-border bg-paper-100 px-1.5 font-mono text-[10.5px] text-subtle-foreground sm:block">
            ⌘K
          </kbd>
        </div>
      </form>

      <div className="flex items-center gap-3 lg:ml-auto">
        {today && (
          <span className="hidden items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12.5px] font-medium text-muted-foreground shadow-xs md:inline-flex">
            <CalendarDays className="size-3.5" aria-hidden />
            <span>{today}</span>
          </span>
        )}
        <span
          className="grid size-8 shrink-0 place-items-center rounded-full bg-ink-800 text-[12px] font-semibold text-white"
          role="img"
          aria-label="Signed in as Demo Student"
        >
          DS
        </span>
      </div>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-[18rem] border-none p-0 sm:max-w-[18rem] [&>button]:text-white">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Primary CampusDesk navigation</SheetDescription>
          <SidebarContent onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>
    </header>
  );
}
