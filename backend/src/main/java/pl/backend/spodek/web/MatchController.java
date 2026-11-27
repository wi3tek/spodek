package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.MatchCommentRequest;
import pl.backend.spodek.dto.MatchDTO;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.MatchService;

import java.util.List;
import java.util.NoSuchElementException;

@Slf4j
@RestController
@RequestMapping("/api/matches")
@RequiredArgsConstructor
public class MatchController {

    private final MatchService matchService;
    private final MatchRepository matchRepository;
    private final LeagueAccessService accessService;

    @GetMapping("/season/{seasonId}")
    public ResponseEntity<List<MatchDTO>> getMatchesBySeason(@PathVariable String seasonId) {
        accessService.assertCanViewSeason(seasonId);
        List<MatchDTO> matches = matchService.getMatchesBySeason(seasonId);
        return ResponseEntity.ok(matches);
    }

    @PostMapping
    public ResponseEntity<Match> createMatch(@RequestBody Match match) {
        accessService.assertCanEditSeasonMatches(match.getSeasonId());
        Match savedMatch = matchService.createMatch(match);
        return ResponseEntity.ok(savedMatch);
    }

    @PutMapping("/{id}")
    public ResponseEntity<Match> updateMatch(@PathVariable String id, @RequestBody Match matchDetails) {
        Match existing = matchRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Mecz nie istnieje: " + id));
        accessService.assertCanEditSeasonMatches(existing.getSeasonId());
        return ResponseEntity.ok(matchService.updateMatch(id, matchDetails));
    }

    @PostMapping("/{id}/comments")
    public ResponseEntity<Match> addComment(
            @PathVariable String id,
            @Valid @RequestBody MatchCommentRequest request
    ) {
        Match existing = matchRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Mecz nie istnieje: " + id));
        accessService.assertCanCommentInSeason(existing.getSeasonId());
        AppUser user = accessService.getCurrentUser();
        String authorAlias = accessService.resolveDisplayAlias(existing.getLeagueId(), user);
        String formatted = authorAlias + ": " + request.comment().trim();
        return ResponseEntity.ok(matchService.addComment(id, formatted));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteMatch(@PathVariable String id) {
        Match existing = matchRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Mecz nie istnieje: " + id));
        accessService.assertCanEditSeasonMatches(existing.getSeasonId());
        matchService.deleteMatch(id);
        return ResponseEntity.noContent().build();
    }
}
