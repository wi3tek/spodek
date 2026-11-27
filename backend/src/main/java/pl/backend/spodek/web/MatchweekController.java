package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.model.Matchweek;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.MatchweekService;

import java.util.List;

@RestController
@RequestMapping("/api/matchweeks")
@RequiredArgsConstructor
public class MatchweekController {

    private final MatchweekService matchweekService;
    private final LeagueAccessService accessService;

    @GetMapping("/{seasonId}/{matchweek}")
    public ResponseEntity<Matchweek> getMatchweek(@PathVariable String seasonId, @PathVariable int matchweek) {
        accessService.assertCanViewSeason(seasonId);
        return ResponseEntity.ok(matchweekService.getOrCreateMatchweek(seasonId, matchweek));
    }

    @PutMapping("/{seasonId}/{matchweek}/attendance")
    public ResponseEntity<Matchweek> updateAttendance(
            @PathVariable String seasonId,
            @PathVariable int matchweek,
            @RequestBody List<String> presentPlayerIds) {
        accessService.assertCanEditSeasonMatches(seasonId);
        Matchweek updated = matchweekService.updateAttendance(seasonId, matchweek, presentPlayerIds);
        return ResponseEntity.ok(updated);
    }
}
