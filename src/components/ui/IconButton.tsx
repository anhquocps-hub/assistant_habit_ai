"use client";
import type { LucideIcon } from "lucide-react";

/** Round icon button (fix-ui-plan A1): Lucide icon, solid background, never wraps alone. */
export function IconButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  variant = "default",
  size = "md",
  className = "",
  onPointerDown,
}: {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  variant?: "default" | "danger" | "solid";
  size?: "sm" | "md";
  className?: string;
  onPointerDown?: (e: React.PointerEvent) => void;
}) {
  return (
    <button
      type="button"
      className={`icon-btn ${variant} ${size} ${className}`}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={onPointerDown}
    >
      <Icon size={size === "sm" ? 14 : 18} strokeWidth={2.6} aria-hidden="true" />
    </button>
  );
}
