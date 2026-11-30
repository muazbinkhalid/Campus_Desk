"use client";

import { Component, type ReactNode } from "react";

/** Catches WebGL/scene failures so a broken 3D layer never breaks the page. */
export class SceneBoundary extends Component<
  { fallback?: ReactNode; onError?: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("[3d] scene failed, falling back to illustration", error);
    this.props.onError?.();
  }
  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
