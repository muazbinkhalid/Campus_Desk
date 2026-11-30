import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { inspectorEnabled } from "@/server/inspector";
import { InspectorPanel } from "@/components/inspector/inspector-panel";

export const metadata: Metadata = { title: "Developer inspector", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Developer/demo inspector — deliberately absent from student navigation. */
export default function InspectorPage() {
  if (!inspectorEnabled()) notFound();
  return <InspectorPanel />;
}
