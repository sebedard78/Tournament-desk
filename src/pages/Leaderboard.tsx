import { Link, useParams } from "react-router";
import { LeaderboardBoard } from "@/components/tournament/LeaderboardBoard";
import { Button } from "@/components/ui/button";
import { useDeskTheme } from "@/hooks/use-desk-theme";
import { useTournament } from "@/lib/tournamentStore";

/**
 * The leaderboard in its own window, for a screen joined to the computer
 * running the desk. It reads the same tournament book from this browser.
 */
export default function Leaderboard() {
  const { id } = useParams<{ id: string }>();
  useDeskTheme();
  const tournament = useTournament(id);

  if (!tournament) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <p className="text-sm text-muted-foreground">
          That tournament is not in this browser. Open the desk on the computer
          that holds the tournament book, then open the leaderboard again.
        </p>
        <Button asChild variant="outline">
          <Link to="/tournaments">Back to the tournament desk</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="lb-standalone-page">
      <LeaderboardBoard tournament={tournament} standalone />
    </div>
  );
}
