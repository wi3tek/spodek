package pl.backend.spodek.matchmaking.rules;

import org.springframework.stereotype.Component;
import pl.backend.spodek.matchmaking.MatchmakingProperties;
import pl.backend.spodek.matchmaking.model.MatchContext;
import pl.backend.spodek.matchmaking.model.PlayerContext;
import pl.backend.spodek.matchmaking.model.RuleResult;

import java.util.List;
import java.util.Map;

@Component
public class FairnessRule implements MatchScoringRule {
    @Override
    public RuleResult evaluate(MatchContext context, MatchmakingProperties properties) {
        PlayerContext h1 = context.home1();
        PlayerContext h2 = context.home2();
        PlayerContext a1 = context.away1();
        PlayerContext a2 = context.away2();
        int maxPitchPlayed = Math.max(h1.getTotalPlayed(), a1.getTotalPlayed());
        if (h2 != null) maxPitchPlayed = Math.max(maxPitchPlayed, h2.getTotalPlayed());
        if (a2 != null) maxPitchPlayed = Math.max(maxPitchPlayed, a2.getTotalPlayed());

        List<String> benchIds = context.benchIds();
        if (benchIds.isEmpty()) {
            return new RuleResult(0, null);
        }

        int minBenchPlayed = Integer.MAX_VALUE;
        Map<String, PlayerContext> contextMap = context.contextMap();
        for (int i = 0; i < benchIds.size(); i++) {
            int played = contextMap.get(benchIds.get(i)).getTotalPlayed();
            if (played < minBenchPlayed) {
                minBenchPlayed = played;
            }
        }

        if (maxPitchPlayed > minBenchPlayed) {
            double penalty = (maxPitchPlayed - minBenchPlayed) * properties.getWeights().getGlobalMatchDifferencePenalty();
            return new RuleResult(penalty, "Wymagana rotacja z ławką!");
        }
        return new RuleResult(0, null);
    }
}