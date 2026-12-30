import { MatchResult, MatchResultHelper } from "../network/client/matchresult"
import { ScoreReporter } from "../network/client/scorereporter"
import { Rakkit } from "./bridge"

/**
 * Hands a finished game's result to the Rakkit page the game runs in,
 * instead of uploading it to the original game's scoreboard.
 */
export class RakkitScoreReporter extends ScoreReporter {
  override async submitMatchResult(result: MatchResult): Promise<void> {
    if (Rakkit.match()) {
      // Both players report a match themselves when the game ends (see End).
      return
    }
    Rakkit.post({
      type: "result",
      result: {
        winner: result.winner,
        loser: result.loser,
        winnerScore: result.winnerScore,
        loserScore: result.loserScore,
        ruleType: result.ruleType,
        bot: result.bot === true,
        won: MatchResultHelper.isWinner(result),
      },
    })
  }

  override async submitTournamentResult(): Promise<void> {
    // Rakkit runs its own tournaments; nothing is uploaded from the game.
  }
}
