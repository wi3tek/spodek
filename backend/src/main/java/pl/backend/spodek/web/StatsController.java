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
            @RequestParam String seasonId,
            @RequestParam(defaultValue = "SEASON") String scope
    ) {
        accessService.assertCanViewLeague(leagueId);
        Season season = accessService.getSeasonOrThrow(seasonId);
        if (!leagueId.equals(season.getLeagueId())) {
            throw new AccessDeniedException("Wskazany sezon nie należy do tej ligi");
        }
        String normalizedScope = "ALL_TIME".equalsIgnoreCase(scope) ? "ALL_TIME" : "SEASON";
        return ResponseEntity.ok(statsService.generateFullStats(leagueId, seasonId, normalizedScope));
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
}
