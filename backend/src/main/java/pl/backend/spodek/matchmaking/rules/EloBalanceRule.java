package pl.backend.spodek.matchmaking.rules;

import org.springframework.stereotype.Component;
import pl.backend.spodek.matchmaking.MatchmakingProperties;
import pl.backend.spodek.matchmaking.model.MatchContext;
import pl.backend.spodek.matchmaking.model.RuleResult;
import pl.backend.spodek.model.Season;

/**
 * Reguła balansu sił drużyn 2v2:
 * porównuje sumy efektywnego ELO (uwzględniającego formę i wygaszanie nieaktywnego rankingu)
 * z wagą dopasowaną do wybranego trybu sezonu.
 */
@Component
public class EloBalanceRule implements MatchScoringRule {
    @Override
    public RuleResult evaluate(MatchContext ctx, MatchmakingProperties properties) {
        String mode = ctx.getEffectiveMode();
        if (Season.MATCHMAKING_ROTATION_ONLY.equals(mode)) {
            return new RuleResult(0, null);
        }

        double homeElo = ctx.home1().getElo().doubleValue()
                + (ctx.home2() != null ? ctx.home2().getElo().doubleValue() : 0.0);
        double awayElo = ctx.away1().getElo().doubleValue()
                + (ctx.away2() != null ? ctx.away2().getElo().doubleValue() : 0.0);
        double eloDiff = Math.abs(homeElo - awayElo);

        // W trybie FAIR_MIX obowiązuje strefa tolerancji ELO (np. 150 pkt), by nie blokować silnych duetów
        double tolerance = (mode == null || Season.MATCHMAKING_FAIR_MIX.equals(mode))
                ? Math.max(0.0, properties.getWeights().getElo().getFairMixTolerance())
                : 0.0;
        double effectiveDiff = Math.max(0.0, eloDiff - tolerance);

        // W domyślnym FAIR_MIX / SEASON_RESET waga ELO jest łagodna, by nigdy nie blokować rotacji par
        double modeMultiplier = switch (mode) {
            case Season.MATCHMAKING_BALANCED_ELO -> 1.0;
            case Season.MATCHMAKING_SEASON_RESET -> 0.30;
            default -> 0.25;
        };

        double penalty = effectiveDiff * properties.getWeights().getElo().getDifferenceWeight() * modeMultiplier;
        return new RuleResult(penalty, eloDiff < 50 ? "Dobry balans sił" : null);
    }
}