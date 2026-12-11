package pl.backend.spodek.dto;

import java.util.List;

public record CommentaryInsightsResponse(
        String leagueId,
        String format,
        HeadToHeadSummaryDto headToHead,
        List<CommentaryInsightDto> insights
) {
    public record HeadToHeadSummaryDto(
            String homeLabel,
            String awayLabel,
            int matches,
            int homeWins,
            int draws,
            int awayWins,
            int homeGoals,
            int awayGoals
    ) {}

    public record CommentaryInsightDto(
            String category,
            String badge,
            String headline,
            String text,
            String tone
    ) {}
}