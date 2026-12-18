"use client";

import { useId, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export type TooltipSide = "top" | "bottom" | "left" | "right";

interface TooltipProps {
  label: string;
  description?: string;
  side?: TooltipSide;
  className?: string;
  children: ReactNode;
}

const SIDE_CLASSES: Record<TooltipSide, string> = {
  top: "bottom-full left-1/2 mb-2 -translate-x-1/2",
  bottom: "top-full left-1/2 mt-2 -translate-x-1/2",
  left: "right-full top-1/2 mr-2 -translate-y-1/2",
  right: "left-full top-1/2 ml-2 -translate-y-1/2",
};

/**
 * Lightweight hover-only tooltip with zero external dependencies.
 * Dismisses immediately on click so it never overlaps open menus.
 */
export function Tooltip({
  label,
  description,
  side = "bottom",
  className,
  children,
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    <span
      className={cn("relative inline-flex", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onClick={() => setOpen(false)}
    >
      <span aria-describedby={open ? id : undefined} className="inline-flex">
        {children}
      </span>
      {open ? (
        <span
          id={id}
          role="tooltip"
          className={cn(
            "pointer-events-none absolute z-50 w-max max-w-[220px] rounded-md border border-border bg-surface-elevated px-2.5 py-1.5 text-left shadow-lg",
            SIDE_CLASSES[side],
          )}
        >
          <span className="block text-[11px] font-semibold leading-tight text-foreground">
            {label}
          </span>
          {description ? (
            <span className="mt-0.5 block text-[10px] leading-snug text-secondary">
              {description}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
