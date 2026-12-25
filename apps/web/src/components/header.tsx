import { Link } from "@tanstack/react-router";

import { ModeToggle } from "./mode-toggle";

const LINKS = [
  { to: "/", label: "Dashboard" },
  { to: "/arena", label: "Blind Arena" },
  { to: "/bugs", label: "Bug Cards" },
  { to: "/methodology", label: "Methodology" },
] as const;

export default function Header() {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
        <div className="flex items-center gap-5">
          <Link to="/" className="text-sm font-semibold tracking-tight">
            Bulbul Arena
          </Link>
          <nav className="flex flex-wrap items-center gap-1 text-sm">
            {LINKS.map(({ to, label }) => (
              <Link
                key={to}
                to={to}
                className="rounded-md px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                activeProps={{ className: "rounded-md px-2 py-1 bg-muted text-foreground font-medium" }}
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="https://github.com/KartikLabhshetwar/bulbul-arena"
            target="_blank"
            rel="noreferrer"
            className="hidden text-xs text-muted-foreground hover:text-foreground sm:inline"
          >
            GitHub ↗
          </a>
          <ModeToggle />
        </div>
      </div>
    </header>
  );
}
