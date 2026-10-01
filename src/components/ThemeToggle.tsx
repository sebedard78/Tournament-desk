import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

/**
 * Swaps between the day and night palettes. Every open window follows the
 * change, so a display parked on a second screen updates alongside the one
 * you clicked from.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { mode, toggle } = useTheme();
  const isNight = mode === "night";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isNight ? "Switch to day mode" : "Switch to night mode"}
      title={isNight ? "Day mode" : "Night mode"}
      className={cn(
        "flex size-8 shrink-0 items-center justify-center border border-border/70 text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground",
        className,
      )}
    >
      {isNight ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
    </button>
  );
}
