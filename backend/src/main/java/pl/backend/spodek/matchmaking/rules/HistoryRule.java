package pl.backend.spodek.matchmaking.rules;

import org.springframework.stereotype.Component;
import pl.backend.spodek.matchmaking.MatchmakingProperties;
import pl.backend.spodek.matchmaking.model.MatchContext;
import pl.backend.spodek.matchmaking.model.RuleResult;

/**
 * Reguła różnorodności par i rywali:
 * nakłada pełną karę za powtórki w bieżącej kolejce oraz łagodniejszą wagę
 * za powtarzanie tych samych składów w poprzednich kolejkach tego samego sezonu.
 */
@Component
public class HistoryRule implements MatchScoringRule {

    @Override
    public RuleResult evaluate(MatchContext ctx, MatchmakingProperties properties) {
        double penalty = 0.0;
        MatchmakingProperties.Weights.History hProps = properties.getWeights().getHistory();

        int todayTeammateRepeats = 0;
        if (ctx.home2() != null) {
            todayTeammateRepeats += ctx.home1().getPlayedWith().getOrDefault(ctx.home2().getId(), 0);
        }
        if (ctx.away2() != null) {
            todayTeammateRepeats += ctx.away1().getPlayedWith().getOrDefault(ctx.away2().getId(), 0);
        }

        int todayOpponentRepeats = ctx.home1().getPlayedAgainst().getOrDefault(ctx.away1().getId(), 0);
        if (ctx.away2() != null) {
            todayOpponentRepeats += ctx.home1().getPlayedAgainst().getOrDefault(ctx.away2().getId(), 0);
        }
        if (ctx.home2() != null) {
            todayOpponentRepeats += ctx.home2().getPlayedAgainst().getOrDefault(ctx.away1().getId(), 0);
            if (ctx.away2() != null) {
                todayOpponentRepeats += ctx.home2().getPlayedAgainst().getOrDefault(ctx.away2().getId(), 0);
            }
        }

        penalty += todayTeammateRepeats * hProps.getSameTeamPenalty();
        penalty += todayOpponentRepeats * hProps.getSameOpponentPenalty();

        double seasonWeight = hProps.getSeasonHistoryWeight();
        if (seasonWeight > 0) {
            int seasonTeammateRepeats = 0;
            if (ctx.home2() != null) {
                seasonTeammateRepeats += ctx.home1().getSeasonPlayedWith().getOrDefault(ctx.home2().getId(), 0);
            }
            if (ctx.away2() != null) {
                seasonTeammateRepeats += ctx.away1().getSeasonPlayedWith().getOrDefault(ctx.away2().getId(), 0);
            }

            int seasonOpponentRepeats = ctx.home1().getSeasonPlayedAgainst().getOrDefault(ctx.away1().getId(), 0);
            if (ctx.away2() != null) {
                seasonOpponentRepeats += ctx.home1().getSeasonPlayedAgainst().getOrDefault(ctx.away2().getId(), 0);
            }
            if (ctx.home2() != null) {
                seasonOpponentRepeats += ctx.home2().getSeasonPlayedAgainst().getOrDefault(ctx.away1().getId(), 0);
                if (ctx.away2() != null) {
                    seasonOpponentRepeats += ctx.home2().getSeasonPlayedAgainst().getOrDefault(ctx.away2().getId(), 0);
                }
            }

            penalty += seasonTeammateRepeats * hProps.getSameTeamPenalty() * seasonWeight;
            penalty += seasonOpponentRepeats * hProps.getSameOpponentPenalty() * seasonWeight;
        }

        return new RuleResult(penalty, todayTeammateRepeats + todayOpponentRepeats > 0 ? "Powtórki składów" : null);
    }
}