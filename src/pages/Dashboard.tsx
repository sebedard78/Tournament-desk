import { useAuth } from "@/hooks/use-auth";
import { ArrowRight, LogOut } from "lucide-react";
import { Link, useNavigate } from "react-router";

/**
 * Where sign-in lands. Scores are public, so this page deliberately adds no
 * features — it just confirms who is signed in and points back at the board.
 */
export default function Dashboard() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  const identity = user?.name || user?.email || "Signed in";

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border/70">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-4 sm:px-8">
          <Link
            to="/"
            className="text-[13px] font-medium uppercase tracking-[0.34em] text-foreground"
          >
            Ringer
          </Link>
          <span className="hidden text-[11px] uppercase tracking-[0.18em] text-muted-foreground md:inline">
            Live horseshoe scoreboard
          </span>
          <div className="ml-auto flex items-center gap-5">
            <span className="max-w-[14rem] truncate text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              {identity}
            </span>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground"
            >
              <LogOut className="size-3" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5 pt-16 sm:px-8 sm:pt-24">
        <p className="text-[11px] uppercase tracking-[0.18em] text-warm">
          Account
        </p>
        <h1 className="mt-4 text-3xl font-light tracking-tight text-foreground sm:text-5xl">
          Welcome{user?.name ? `, ${user.name}` : ""}.
        </h1>
        <p className="mt-6 max-w-xl text-[15px] leading-7 text-muted-foreground">
          Every scoreboard here is open to anyone — nothing is gated behind your
          account. Pick an event and the scores keep themselves up to date.
        </p>

        <div className="mt-10 flex flex-wrap gap-4">
          <Link
            to="/courts"
            className="group flex items-center gap-2 bg-warm px-5 py-3 text-[11px] uppercase tracking-[0.18em] text-background transition-opacity hover:opacity-80"
          >
            Court assignments
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
          </Link>
          <Link
            to="/scoreboard"
            className="group flex items-center gap-2 border border-border/70 px-5 py-3 text-[11px] uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
          >
            Open the scoreboard
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
          </Link>
          <Link
            to="/"
            className="border border-border/70 px-5 py-3 text-[11px] uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
          >
            Back to home
          </Link>
        </div>
      </main>

      <footer className="mt-auto border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-[11px] uppercase tracking-[0.18em] text-muted-foreground sm:px-8">
          <span>Ringer · Live horseshoe scoreboard</span>
          <a
            href="https://www.nhpa-eshoe.com"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-foreground"
          >
            Scores from NHPA eShoe
          </a>
        </div>
      </footer>
    </div>
  );
}
