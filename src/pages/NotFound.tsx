import { motion } from "framer-motion";
import { Link } from "react-router";

export default function NotFound() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      className="flex min-h-screen flex-col bg-background text-foreground"
    >
      <header className="border-b border-border/70">
        <div className="mx-auto flex max-w-6xl items-center px-5 py-4 sm:px-8">
          <Link
            to="/"
            className="text-[13px] font-medium uppercase tracking-[0.34em] text-foreground"
          >
            Ringer
          </Link>
          <span className="ml-auto text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            Live horseshoe scoreboard
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-20 sm:px-8">
        <p className="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">
          Error 404
        </p>
        <h1 className="mt-5 max-w-2xl text-4xl leading-[1.05] font-light tracking-tight text-foreground sm:text-6xl">
          There is no board here.
        </h1>
        <p className="mt-6 max-w-md text-[15px] leading-7 text-muted-foreground">
          The page you asked for does not exist. The live scores are one click
          away.
        </p>

        <div className="mt-10 flex flex-wrap gap-4">
          <Link
            to="/scoreboard"
            className="bg-foreground px-5 py-3 text-[11px] uppercase tracking-[0.18em] text-background transition-opacity hover:opacity-80"
          >
            Open the scoreboard
          </Link>
          <Link
            to="/"
            className="border border-border/70 px-5 py-3 text-[11px] uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
          >
            Back to home
          </Link>
        </div>
      </main>
    </motion.div>
  );
}
