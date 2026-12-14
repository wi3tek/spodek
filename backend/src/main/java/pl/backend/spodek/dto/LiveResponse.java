package pl.backend.spodek.dto;

import java.time.LocalDateTime;
import java.util.List;

public record LiveResponse(
        RestDtos.SeasonResponse season,
        List<MatchDTO> matches,
        List<SeasonTableEntryDTO> table,
        List<MilestoneEventDto> recentMilestones,
        CupStandingsDtos.CupStandingsResponse cupStandings,
        CupBracketDtos.CupBracketResponse cupBracket,
        CupScheduleDtos.CupScheduleResponse cupSchedule,
        CupDrawDtos.CupDrawStateDto cupDraw
) {
    public LiveResponse {
        recentMilestones = recentMilestones == null ? List.of() : List.copyOf(recentMilestones);
    }

    public LiveResponse withFreshMilestonesOnly(LocalDateTime cutoff) {
        if (recentMilestones.isEmpty() || cutoff == null) {
            return this;
        }
        List<MilestoneEventDto> active = recentMilestones.stream()
                .filter(m -> m.achievedAt() != null && !m.achievedAt().isBefore(cutoff))
                .toList();
        if (active.size() == recentMilestones.size()) {
            return this;
        }
        return new LiveResponse(season, matches, table, active, cupStandings, cupBracket, cupSchedule, cupDraw);
    }
}
