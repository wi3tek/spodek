package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.LeaguePlayerDtos.LeaguePlayerEntry;
import pl.backend.spodek.dto.LeaguePlayerDtos.PagedResponse;
import pl.backend.spodek.dto.LeagueViewResponse;
import pl.backend.spodek.dto.RestDtos.LeagueUpsertRequest;
import pl.backend.spodek.dto.RestDtos.TeamAliasRequest;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.LeagueService;
import pl.backend.spodek.service.LeagueTeamAliasService;

import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/leagues")
@RequiredArgsConstructor
public class LeagueController {

    private final LeagueService leagueService;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final LeagueAccessService accessService;
    private final RestEntityMapper mapper;

    @GetMapping
    public List<LeagueViewResponse> getAllLeagues() {
        return leagueService.getVisibleLeagues();
    }

    @PostMapping
    public LeagueViewResponse createLeague(@Valid @RequestBody LeagueUpsertRequest request) {
        return leagueService.createLeague(mapper.toLeague(request));
    }

    @PutMapping("/{leagueId}")
    public LeagueViewResponse updateLeague(@PathVariable String leagueId, @Valid @RequestBody LeagueUpsertRequest request) {
        return leagueService.updateLeague(leagueId, mapper.toLeague(request));
    }

    @DeleteMapping("/{leagueId}")
    public ResponseEntity<Void> deleteLeague(@PathVariable String leagueId) {
        leagueService.deleteLeague(leagueId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{leagueId}")
    public LeagueViewResponse getLeagueById(@PathVariable String leagueId) {
        return leagueService.getLeagueById(leagueId);
    }

    @GetMapping("/{leagueId}/players")
    public PagedResponse<LeaguePlayerEntry> getLeaguePlayers(
            @PathVariable String leagueId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(defaultValue = "LAST_MATCH") String sort
    ) {
        return leagueService.getLeaguePlayers(leagueId, page, size, sort);
    }

    @PostMapping("/share/{shareCode}/watch")
    public LeagueViewResponse followLeagueByCode(@PathVariable String shareCode) {
        return leagueService.followLeagueByShareCode(shareCode);
    }

    @PostMapping("/{leagueId}/share-code/regenerate")
    public LeagueViewResponse regenerateShareCode(@PathVariable String leagueId) {
        return leagueService.regenerateShareCode(leagueId);
    }

    @PostMapping("/{leagueId}/watch")
    public Set<String> watchLeague(@PathVariable String leagueId) {
        return leagueService.watchLeague(leagueId);
    }

    @DeleteMapping("/{leagueId}/watch")
    public Set<String> unwatchLeague(@PathVariable String leagueId) {
        return leagueService.unwatchLeague(leagueId);
    }

    @GetMapping("/{leagueId}/team-aliases")
    public Map<String, String> getLeagueTeamAliases(@PathVariable String leagueId) {
        accessService.assertCanViewLeague(leagueId);
        return leagueTeamAliasService.getAliasMap(leagueId);
    }

    @PutMapping("/{leagueId}/team-aliases/{teamId}")
    public Map<String, String> setLeagueTeamAlias(
            @PathVariable String leagueId,
            @PathVariable String teamId,
            @Valid @RequestBody TeamAliasRequest request
    ) {
        return leagueTeamAliasService.setTeamAlias(leagueId, teamId, request.alias());
    }
}