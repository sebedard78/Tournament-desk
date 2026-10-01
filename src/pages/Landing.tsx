import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { Link, useNavigate } from "react-router";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { EventBrowser } from "@/components/EventBrowser";
import { DEFAULT_EVENT_ID } from "@/lib/eshoe";

const rise = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
};

const STEPS = [
  {
    number: "01",
    title: "Choose an event",
    body: "Type an event id, or pick one from the list. Every event on eShoe is one tap away.",
  },
  {
    number: "02",
    title: "Select a class",
    body: "Switch between classes and games without losing the feed — the board keeps refreshing itself.",
  },
  {
    number: "03",
    title: "Pop out a game",
    body: "Click any match to bring it up large, then keep an eye on every other court at the same time.",
  },
];

export default function Landing() {
  const navigate = useNavigate();
  const [eventId, setEventId] = useState(String(DEFAULT_EVENT_ID));

  const jumpToScoreboard = (event: FormEvent) => {
    event.preventDefault();
    const parsed = Number.parseInt(eventId.trim(), 10);
    navigate(
      Number.isFinite(parsed) && parsed > 0
        ? `/scoreboard?event=${parsed}`
        : "/scoreboard",
    );
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/70">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-5 sm:px-8">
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
            <Link
              to="/auth"
              className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground"
            >
              Sign in
            </Link>
            <Link
              to="/scoreboard"
              className="bg-foreground px-4 py-2 text-[11px] uppercase tracking-[0.16em] text-background transition-opacity hover:opacity-80"
            >
              Open scoreboard
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-5 pt-20 pb-16 sm:px-8 sm:pt-28 sm:pb-20">
          <motion.p
            {...rise}
            transition={{ duration: 0.5 }}
            className="text-[11px] uppercase tracking-[0.24em] text-muted-foreground"
          >
            NHPA eShoe · Scores as they happen
          </motion.p>

          <motion.h1
            {...rise}
            transition={{ duration: 0.5, delay: 0.06 }}
            className="mt-6 max-w-3xl text-4xl leading-[1.05] font-light tracking-tight text-foreground sm:text-6xl"
          >
            Every game, on one quiet board.
          </motion.h1>

          <motion.p
            {...rise}
            transition={{ duration: 0.5, delay: 0.12 }}
            className="mt-7 max-w-xl text-[15px] leading-7 text-muted-foreground"
          >
            Pick an event, choose a class, and watch the scores update on their
            own. Built for players and families who just want to know what is
            happening on the court.
          </motion.p>

          <motion.div
            {...rise}
            transition={{ duration: 0.5, delay: 0.18 }}
            className="mt-10 flex flex-wrap items-center gap-4"
          >
            <Link
              to="/scoreboard"
              className="group flex items-center gap-2 bg-foreground px-5 py-3 text-[11px] uppercase tracking-[0.18em] text-background transition-opacity hover:opacity-80"
            >
              Open the scoreboard
              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
            </Link>
            <a
              href="#events"
              className="border border-border/70 px-5 py-3 text-[11px] uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
            >
              Browse events
            </a>
          </motion.div>

          <motion.form
            {...rise}
            transition={{ duration: 0.5, delay: 0.24 }}
            onSubmit={jumpToScoreboard}
            className="mt-12 flex flex-wrap items-end gap-x-8 gap-y-4 border-t border-border/70 pt-8"
          >
            <label className="block">
              <span className="block text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                Event id
              </span>
              <input
                value={eventId}
                onChange={(event) => setEventId(event.target.value)}
                inputMode="numeric"
                className="mt-3 w-40 border-b border-border/70 bg-transparent pb-1.5 text-lg text-foreground outline-none tabular-nums transition-colors focus:border-foreground"
              />
            </label>
            <button
              type="submit"
              className="pb-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:text-foreground"
            >
              View scores
            </button>
            <p className="pb-2 text-[11px] text-muted-foreground/80">
              Change it any time — the id is in the address bar.
            </p>
          </motion.form>
        </section>

        {/* How it works */}
        <section className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="grid divide-y divide-border/70 border-y border-border/70 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {STEPS.map((step) => (
              <div key={step.number} className="px-0 py-8 sm:px-8 sm:first:pl-0 sm:last:pr-0">
                <p className="text-[11px] tracking-[0.18em] text-muted-foreground tabular-nums">
                  {step.number}
                </p>
                <h2 className="mt-4 text-base font-normal text-foreground">
                  {step.title}
                </h2>
                <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
                  {step.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Events */}
        <section id="events" className="mx-auto max-w-6xl px-5 pt-20 pb-24 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/70 pb-5">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                Events
              </p>
              <h2 className="mt-3 text-2xl font-light tracking-tight text-foreground sm:text-3xl">
                Find a tournament
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-6 text-muted-foreground">
              Search by name, city or charter, then open the event to see every
              class and game in progress.
            </p>
          </div>

          <EventBrowser
            onSelect={(id) => navigate(`/scoreboard?event=${id}`)}
            className="mt-6"
          />
        </section>
      </main>

      <footer className="border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-[11px] uppercase tracking-[0.18em] text-muted-foreground sm:px-8">
          <span>Ringer · Live horseshoe scoreboard</span>
          <a
            href="https://www.nhpa-eshoe.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 transition-colors hover:text-foreground"
          >
            Scores from NHPA eShoe
            <ArrowUpRight className="size-3" />
          </a>
        </div>
      </footer>
    </div>
  );
}
