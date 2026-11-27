package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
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

    @PostMapping("/{leagueId}/watch")
    public Set<String> watchLeague(@PathVariable String leagueId) {
        return leagueService.watchLeague(leagueId);
    }

    @DeleteMapping("/{leagueId}/watch")
    public Set<String> unwatchLeague(@PathVariable String leagueId) {
        return leagueService.unwatchLeague(leagueId);
    }
}
