import { CalendarCheck2, DoorOpen, LayoutDashboard, MessageSquareText, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  description: string;
}

/**
 * Student navigation. The developer/demo policy inspector is deliberately
 * not listed here — it will live on a separate, non-student route.
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, description: "Overview and quick start" },
  { href: "/rooms", label: "Find a room", icon: DoorOpen, description: "Browse simulated rooms" },
  { href: "/assistant", label: "Assistant", icon: MessageSquareText, description: "Request a room in plain language" },
  { href: "/bookings", label: "My bookings", icon: CalendarCheck2, description: "Confirmed bookings and receipts" },
];

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function titleFor(pathname: string) {
  return NAV_ITEMS.find((item) => isActive(pathname, item.href))?.label ?? "CampusDesk";
}
