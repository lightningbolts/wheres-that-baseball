"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { WtbbMark } from "@/components/brand/WtbbMark";
import { SearchCommand } from "@/components/features/search/SearchCommand";
import { useTheme } from "@/components/providers/ThemeProvider";
import { Tooltip } from "@/components/ui/Tooltip";
import { DONATE_URL, SITE_NAME, SITE_NAME_SHORT } from "@/lib/site";
import type { Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

interface NavLeaf {
  href: string;
  label: string;
  shortLabel: string;
  description: string;
  also?: readonly string[];
}

interface NavGroup {
  id: string;
  label: string;
  description: string;
  items: readonly NavLeaf[];
}

const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: "games",
    label: "Games",
    description: "Live scoreboard, season history, and postseason brackets.",
    items: [
      {
        href: "/",
        label: "Live",
        shortLabel: "Live",
        description: "Today's live MLB scoreboard and at-bat predictions.",
      },
      {
        href: "/games",
        label: "Season History",
        shortLabel: "History",
        description: "Browse completed games, box scores, and pitch logs.",
      },
      {
        href: "/postseason",
        label: "Postseason",
        shortLabel: "Playoffs",
        description: "Playoff series matchups, brackets, and results.",
      },
    ],
  },
  {
    id: "stats",
    label: "Stats",
    description: "Player profiles, ballpark spray charts, and nerd standings.",
    items: [
      {
        href: "/players",
        label: "Players",
        shortLabel: "Players",
        description: "Player pages, Statcast percentiles, and rolling form.",
      },
      {
        href: "/ballparks",
        label: "Ballpark Hits",
        shortLabel: "Parks",
        description: "Interactive ballpark hit-spray and fence comparison.",
      },
      {
        href: "/nerd",
        label: "Nerd Standings",
        shortLabel: "Nerd",
        description: "Model-driven standings and team quality rankings.",
      },
    ],
  },
  {
    id: "analytics",
    label: "Analytics",
    description: "Projections, Respect+, and SofaScore-style 0–100 ratings.",
    items: [
      {
        href: "/performance",
        label: "Ratings & Performance",
        shortLabel: "Ratings",
        description: "0–100 player & team ratings, rolling trends, and play impact.",
      },
      {
        href: "/projections",
        label: "Projections",
        shortLabel: "Projections",
        description: "2027 Monte Carlo season, playoff, and player projections.",
        also: ["/breakouts"],
      },
      {
        href: "/respect",
        label: "Respect+",
        shortLabel: "Respect+",
        description: "Pitcher and hitter respect index leaderboards.",
      },
    ],
  },
] as const;

const DIRECT_LINKS: readonly NavLeaf[] = [
  {
    href: "/play",
    label: "Play Ball",
    shortLabel: "Play",
    description: "Launch the 3D baseball simulator and franchise mode.",
  },
  {
    href: "/about",
    label: "About",
    shortLabel: "About",
    description: "Methodology, models, and project information.",
  },
] as const;

function isLeafActive(pathname: string, item: NavLeaf): boolean {
  if (item.href === "/") {
    return pathname === "/" || pathname.startsWith("/live/");
  }
  const paths = [item.href, ...(item.also ?? [])];
  return paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function ChevronDownIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn("transition-transform", open && "rotate-180")}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

function CoffeeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 2v2M14 2v2M6 8h12l-1 10H7L6 8z" />
      <path d="M6 8V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2M18 10h1a2 2 0 0 1 0 4h-1" />
    </svg>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return open ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const nextTheme: Theme = theme === "dark" ? "light" : "dark";

  return (
    <Tooltip label={`Switch to ${nextTheme} mode`} side="bottom">
      <button
        type="button"
        onClick={() => setTheme(nextTheme)}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border px-2 text-xs text-secondary transition-colors hover:bg-hover hover:text-foreground sm:px-2.5"
        aria-label={`Switch to ${nextTheme} mode`}
      >
        {theme === "dark" ? (
          <>
            <SunIcon />
            <span className="hidden sm:inline">Light</span>
          </>
        ) : (
          <>
            <MoonIcon />
            <span className="hidden sm:inline">Dark</span>
          </>
        )}
      </button>
    </Tooltip>
  );
}

function DonateButton() {
  return (
    <Tooltip label="Support the project" description="Buy us a coffee to help cover hosting." side="bottom">
      <a
        href={DONATE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="flex h-8 shrink-0 items-center gap-1 rounded-md border border-transparent bg-amber-400 px-2.5 text-xs font-medium text-amber-950 transition-colors hover:bg-amber-300 sm:gap-1.5 sm:px-3"
      >
        <CoffeeIcon />
        <span>Donate</span>
      </a>
    </Tooltip>
  );
}

function DesktopGroupDropdown({
  group,
  pathname,
  open,
  onOpen,
  onClose,
}: {
  group: NavGroup;
  pathname: string;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const activeItem = group.items.find((item) => isLeafActive(pathname, item));
  const isActive = Boolean(activeItem);

  return (
    <div
      className="relative"
      onMouseEnter={onOpen}
      onMouseLeave={onClose}
    >
      <button
        type="button"
        onClick={open ? onClose : onOpen}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "flex shrink-0 items-center gap-1 rounded-md px-3 py-1.5 text-sm transition-colors",
          isActive || open
            ? "bg-surface-elevated text-foreground"
            : "text-secondary hover:bg-hover hover:text-foreground",
        )}
      >
        <span>{group.label}</span>
        {activeItem ? (
          <span className="rounded bg-hover px-1.5 py-0.5 text-[10px] font-medium text-foreground/80">
            {activeItem.shortLabel}
          </span>
        ) : null}
        <ChevronDownIcon open={open} />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label={group.label}
          className="absolute left-0 top-full z-50 w-64 pt-1.5"
        >
          <div className="rounded-lg border border-border bg-surface-elevated p-1.5 shadow-xl">
            {group.items.map((item) => {
              const active = isLeafActive(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  role="menuitem"
                  onClick={onClose}
                  className={cn(
                    "block rounded-md px-3 py-2 transition-colors",
                    active
                      ? "bg-hover text-foreground"
                      : "text-secondary hover:bg-hover hover:text-foreground",
                  )}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{item.label}</span>
                    {active ? (
                      <span className="text-[10px] font-semibold text-emerald-800 dark:text-emerald-400">
                        Active
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-secondary">
                    {item.description}
                  </p>
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AppNav({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();
  const isGamePage = pathname.startsWith("/live/");
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setOpenGroup(null);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setOpenGroup(null);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenGroup(null);
        setMobileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <header
      ref={headerRef}
      className={cn(
        "relative z-40 shrink-0 border-b border-border bg-surface",
        compact || isGamePage ? "py-1.5 sm:py-2.5" : "py-2 sm:py-2.5",
      )}
    >
      <div className={cn("mx-auto w-full max-w-6xl", compact || isGamePage ? "px-2 sm:px-4" : "px-4")}>
        {/* Desktop navigation */}
        <div className="hidden items-center justify-between gap-4 lg:flex">
          <div className="flex min-w-0 items-center gap-5">
            <Tooltip label={SITE_NAME} description="Return to live scoreboard." side="bottom">
              <Link
                href="/"
                className="flex shrink-0 items-center gap-2 text-sm font-medium text-foreground"
              >
                <WtbbMark className="size-10 text-foreground" />
                <span>{SITE_NAME}</span>
              </Link>
            </Tooltip>

            <nav className="flex items-center gap-1" aria-label="Main">
              {NAV_GROUPS.map((group) => (
                <DesktopGroupDropdown
                  key={group.id}
                  group={group}
                  pathname={pathname}
                  open={openGroup === group.id}
                  onOpen={() => setOpenGroup(group.id)}
                  onClose={() => setOpenGroup(null)}
                />
              ))}

              <span className="mx-1 h-4 w-px bg-border" aria-hidden />

              {DIRECT_LINKS.map((item) => {
                const active = isLeafActive(pathname, item);
                return (
                  <Tooltip key={item.href} label={item.label} description={item.description} side="bottom">
                    <Link
                      href={item.href}
                      className={cn(
                        "shrink-0 rounded-md px-3 py-1.5 text-sm transition-colors",
                        active
                          ? "bg-surface-elevated text-foreground"
                          : "text-secondary hover:bg-hover hover:text-foreground",
                      )}
                    >
                      {item.label}
                    </Link>
                  </Tooltip>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <SearchCommand />
            <DonateButton />
            <ThemeToggle />
          </div>
        </div>

        {/* Mobile / tablet navigation */}
        <div className="flex flex-col gap-2 lg:hidden">
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/"
              className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-foreground"
            >
              <WtbbMark className="size-9 text-foreground" />
              <span>{SITE_NAME_SHORT}</span>
            </Link>
            <div className="flex shrink-0 items-center gap-1.5">
              <SearchCommand />
              {!isGamePage ? <DonateButton /> : null}
              <ThemeToggle />
              {!isGamePage ? (
                <button
                  type="button"
                  onClick={() => setMobileOpen((prev) => !prev)}
                  aria-expanded={mobileOpen}
                  aria-label="Toggle navigation menu"
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-secondary transition-colors hover:bg-hover hover:text-foreground"
                >
                  <MenuIcon open={mobileOpen} />
                </button>
              ) : null}
            </div>
          </div>

          {!isGamePage && mobileOpen ? (
            <nav
              aria-label="Mobile"
              className="grid gap-3 rounded-lg border border-border bg-surface-elevated p-3 sm:grid-cols-2"
            >
              {NAV_GROUPS.map((group) => (
                <div key={group.id}>
                  <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    {group.label}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {group.items.map((item) => {
                      const active = isLeafActive(pathname, item);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          className={cn(
                            "rounded-md px-2 py-1.5 text-xs transition-colors",
                            active
                              ? "bg-hover font-semibold text-foreground"
                              : "text-secondary hover:bg-hover hover:text-foreground",
                          )}
                        >
                          <span>{item.label}</span>
                          <span className="ml-1.5 text-[10px] text-muted">{item.shortLabel !== item.label ? `(${item.shortLabel})` : ""}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div>
                <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
                  More
                </div>
                <div className="flex flex-col gap-0.5">
                  {DIRECT_LINKS.map((item) => {
                    const active = isLeafActive(pathname, item);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          "rounded-md px-2 py-1.5 text-xs transition-colors",
                          active
                            ? "bg-hover font-semibold text-foreground"
                            : "text-secondary hover:bg-hover hover:text-foreground",
                        )}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </nav>
          ) : null}
        </div>
      </div>
    </header>
  );
}
