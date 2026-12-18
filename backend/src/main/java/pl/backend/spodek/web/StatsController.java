package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.StatsDto;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.stats.StatsService;

@RestController
@RequestMapping("/api/stats")
@RequiredArgsConstructor
public class StatsController {

    private final StatsService statsService;
    private final LeagueAccessService accessService;

    @GetMapping("/{leagueId}")
    public ResponseEntity<StatsDto.Response> getStats(
            @PathVariable String leagueId,
            @RequestParam(required = false) String seasonId,
            @RequestParam(defaultValue = "SEASON") String scope,
            @RequestParam(defaultValue = "ALL") String competitionType,
            @RequestParam(defaultValue = "ALL") String matchFormat
    ) {
        accessService.assertCanViewLeague(leagueId);
        if (seasonId != null && !seasonId.isBlank()) {
            Season season = accessService.getSeasonOrThrow(seasonId);
            if (!leagueId.equals(season.getLeagueId())) {
                throw new AccessDeniedException("Wskazany sezon nie należy do tej ligi");
            }
        }
        String normalizedScope = "ALL_TIME".equalsIgnoreCase(scope) ? "ALL_TIME" : "SEASON";
        String normalizedCompetitionType = normalizeCompetitionType(competitionType);
        String normalizedMatchFormat = normalizeMatchFormat(matchFormat);
        return ResponseEntity.ok(statsService.generateFullStats(leagueId, seasonId, normalizedScope, normalizedCompetitionType, normalizedMatchFormat));
    }

    private String normalizeMatchFormat(String matchFormat) {
        if ("ONE_VS_ONE".equalsIgnoreCase(matchFormat) || "1V1".equalsIgnoreCase(matchFormat)) {
            return "ONE_VS_ONE";
        }
        if ("TWO_VS_TWO".equalsIgnoreCase(matchFormat) || "2V2".equalsIgnoreCase(matchFormat)) {
            return "TWO_VS_TWO";
        }
        return "ALL";
    }

    private String normalizeCompetitionType(String competitionType) {
        if (Season.COMPETITION_TYPE_CUP.equalsIgnoreCase(competitionType)) {
            return Season.COMPETITION_TYPE_CUP;
        }
        if (Season.COMPETITION_TYPE_SEASON.equalsIgnoreCase(competitionType)) {
            return Season.COMPETITION_TYPE_SEASON;
        }
        return "ALL";
    }

    @GetMapping("/{leagueId}/players/{playerId}")
    public ResponseEntity<StatsDto.PlayerProfileStatsResponse> getPlayerProfileStats(
            @PathVariable String leagueId,
            @PathVariable String playerId
    ) {
        AppUser currentUser = accessService.getCurrentUser();
        accessService.assertCanViewLeague(leagueId);
        return ResponseEntity.ok(statsService.generatePlayerProfileStats(leagueId, playerId, currentUser));
    }

    @GetMapping("/player/{playerId}/career")
    public ResponseEntity<StatsDto.PlayerCareerStatsResponse> getPlayerCareerStats(
            @PathVariable String playerId
    ) {
        AppUser currentUser = accessService.getCurrentUser();
        return ResponseEntity.ok(statsService.generatePlayerCareerStats(playerId, currentUser));
    }

    @GetMapping("/league/{leagueId}/milestones")
    public ResponseEntity<StatsDto.LeagueMilestonesResponse> getLeagueMilestones(
            @PathVariable String leagueId,
            @RequestParam(required = false) String seasonId
    ) {
        accessService.assertCanViewLeague(leagueId);
        if (seasonId != null && !seasonId.isBlank()) {
            Season season = accessService.getSeasonOrThrow(seasonId);
            if (!leagueId.equals(season.getLeagueId())) {
                throw new AccessDeniedException("Wskazany sezon nie należy do tej ligi");
            }
        }
        return ResponseEntity.ok(statsService.generateLeagueMilestones(leagueId, seasonId));
    }

    @GetMapping("/{leagueId}/elo-timeline")
    public StatsDto.EloTimelineResponse getEloTimeline(
            @PathVariable String leagueId,
            @RequestParam(defaultValue = "SEASON") String competitionType,
            @RequestParam(defaultValue = "TWO_VS_TWO") String matchFormat
    ) {
        return statsService.generateEloTimeline(leagueId, competitionType, matchFormat);
    }
}
