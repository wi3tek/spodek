package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.TeamStatsDto;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.TeamStatsService;

@RestController
@RequestMapping("/api/team-stats")
@RequiredArgsConstructor
public class TeamStatsController {

    private final TeamStatsService teamStatsService;
    private final LeagueAccessService accessService;

    @GetMapping("/{leagueId}")
    public ResponseEntity<TeamStatsDto.Response> getTeamStats(
            @PathVariable String leagueId,
            @RequestParam String seasonId
    ) {
        accessService.assertCanViewLeague(leagueId);
        Season season = accessService.getSeasonOrThrow(seasonId);
        if (!leagueId.equals(season.getLeagueId())) {
            throw new AccessDeniedException("Wskazany sezon nie należy do tej ligi");
        }
        return ResponseEntity.ok(teamStatsService.generateTeamStats(leagueId, seasonId));
    }
}
