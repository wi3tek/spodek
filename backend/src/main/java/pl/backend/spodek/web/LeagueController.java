package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.LeaguePlayerDtos.LeaguePlayerEntry;
import pl.backend.spodek.dto.LeaguePlayerDtos.PagedResponse;
import pl.backend.spodek.dto.LeagueViewResponse;
import pl.backend.spodek.model.League;
import pl.backend.spodek.service.LeagueService;

import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/api/leagues")
@RequiredArgsConstructor
public class LeagueController {

    private final LeagueService leagueService;

    @GetMapping
    public List<LeagueViewResponse> getAllLeagues() {
        return leagueService.getVisibleLeagues();
    }

    @PostMapping
    public LeagueViewResponse createLeague(@RequestBody League league) {
        return leagueService.createLeague(league);
    }

    @PutMapping("/{leagueId}")
    public LeagueViewResponse updateLeague(@PathVariable String leagueId, @RequestBody League league) {
        return leagueService.updateLeague(leagueId, league);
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
            @RequestParam(defaultValue = "10") int size
    ) {
        return leagueService.getLeaguePlayers(leagueId, page, size);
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
}