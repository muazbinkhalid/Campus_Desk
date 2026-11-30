import {
  Accessibility,
  MonitorSmartphone,
  PanelTop,
  Plug,
  Sun,
  Video,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
import { FEATURE_LABELS, type RoomFeature } from "@/lib/rooms";
import { cn } from "@/lib/utils";

export const FEATURE_ICONS: Record<RoomFeature, LucideIcon> = {
  whiteboard: PanelTop,
  display: MonitorSmartphone,
  power: Plug,
  quiet: VolumeX,
  "natural-light": Sun,
  accessible: Accessibility,
  "video-conf": Video,
};

export const FEATURE_SHORT: Record<RoomFeature, string> = {
  whiteboard: "Whiteboard",
  display: "Display",
  power: "Power",
  quiet: "Quiet",
  "natural-light": "Daylight",
  accessible: "Step-free",
  "video-conf": "Video",
};

export function FeatureChip({ feature, className }: { feature: RoomFeature; className?: string }) {
  const Icon = FEATURE_ICONS[feature];
  return (
    <span
      title={FEATURE_LABELS[feature]}
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full border border-border bg-paper-50 px-2 text-[11.5px] font-medium text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {FEATURE_SHORT[feature]}
    </span>
  );
}
