package pl.backend.spodek.matchmaking.rules;

import org.springframework.stereotype.Component;
import pl.backend.spodek.matchmaking.MatchmakingProperties;
import pl.backend.spodek.matchmaking.model.MatchContext;
import pl.backend.spodek.matchmaking.model.PlayerContext;
import pl.backend.spodek.matchmaking.model.RuleResult;

@Component
public class StreakRule implements MatchScoringRule {
    @Override
    public RuleResult evaluate(MatchContext context, MatchmakingProperties properties) {
        double penalty = 0.0;
        StringBuilder reasons = null;
        MatchmakingProperties.Streaks s = properties.getStreaks();

        for (int i = 0; i < 4; i++) {
            PlayerContext p = switch (i) {
                case 0 -> context.home1();
                case 1 -> context.home2();
                case 2 -> context.away1();
                default -> context.away2();
            };
            if (p == null) {
                continue;
            }
            int played = p.getConsecutivePlayed();
            if (played == 1) penalty += s.getPlayedConsecutive().getLevel1();
            else if (played == 2) penalty += s.getPlayedConsecutive().getLevel2();
            else if (played == 3) penalty += s.getPlayedConsecutive().getLevel3();
            else if (played >= 4) {
                penalty += s.getPlayedConsecutive().getLevel4();
                reasons = appendReason(reasons, p.getAlias() + " jest zamęczony");
            }

            int benched = p.getConsecutiveBenched();
            if (benched == 1) penalty += s.getBenchedConsecutive().getLevel1();
            else if (benched >= 2) {
                penalty += s.getBenchedConsecutive().getLevel2();
                reasons = appendReason(reasons, p.getAlias() + " musi wejść (głód gry)");
            }
        }
        return new RuleResult(penalty, reasons == null ? null : reasons.toString());
    }

    private static StringBuilder appendReason(StringBuilder sb, String part) {
        if (sb == null) {
            return new StringBuilder(part);
        }
        return sb.append(", ").append(part);
    }
}