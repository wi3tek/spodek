package pl.backend.spodek.web;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.CommentaryInsightsResponse;
import pl.backend.spodek.dto.MatchCommentRequest;
import pl.backend.spodek.dto.MatchDTO;
import pl.backend.spodek.dto.RestDtos.MatchResponse;
import pl.backend.spodek.dto.RestDtos.MatchUpsertRequest;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.CommentaryInsightsService;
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
    private final RestEntityMapper mapper;
    private final CommentaryInsightsService commentaryInsightsService;

    @GetMapping("/season/{seasonId}")
    public ResponseEntity<List<MatchDTO>> getMatchesBySeason(@PathVariable String seasonId) {
        accessService.assertCanViewSeason(seasonId);
        List<MatchDTO> matches = matchService.getMatchesBySeason(seasonId);
        return ResponseEntity.ok(matches);
    }

    @PostMapping
    public ResponseEntity<MatchResponse> createMatch(@Valid @RequestBody MatchUpsertRequest request) {
        accessService.assertCanEditSeasonMatches(request.seasonId());
        MatchService.MatchSaveResult result = matchService.createMatchWithMilestones(mapper.toMatch(request));
        return ResponseEntity.ok(mapper.toMatchResponse(result.match(), result.milestones()));
    }

    @PutMapping("/{id}")
    public ResponseEntity<MatchResponse> updateMatch(@PathVariable String id, @Valid @RequestBody MatchUpsertRequest request) {
        Match existing = matchRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Mecz nie istnieje: " + id));
        accessService.assertCanEditSeasonMatches(existing.getSeasonId());
        Match mapped = mapper.toMatch(request);
        mapped.setSeasonId(existing.getSeasonId());
        MatchService.MatchSaveResult result = matchService.updateMatchWithMilestones(id, mapped);
        return ResponseEntity.ok(mapper.toMatchResponse(result.match(), result.milestones()));
    }

    @PostMapping("/{id}/comments")
    public ResponseEntity<MatchResponse> addComment(
            @PathVariable String id,
            @Valid @RequestBody MatchCommentRequest request
    ) {
        Match existing = matchRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Mecz nie istnieje: " + id));
        accessService.assertCanCommentInSeason(existing.getSeasonId());
        AppUser user = accessService.getCurrentUser();
        String authorAlias = accessService.resolveDisplayAlias(existing.getLeagueId(), user);
        String formatted = authorAlias + ": " + request.comment().trim();
        return ResponseEntity.ok(mapper.toMatchResponse(matchService.addComment(id, formatted)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteMatch(@PathVariable String id) {
        Match existing = matchRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Mecz nie istnieje: " + id));
        accessService.assertCanDeleteMatch(existing);
        matchService.deleteMatch(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/commentary-insights")
    public ResponseEntity<CommentaryInsightsResponse> getCommentaryInsights(
            @RequestParam @NotBlank String leagueId,
            @RequestParam List<String> homePlayerIds,
            @RequestParam List<String> awayPlayerIds
    ) {
        return ResponseEntity.ok(
                commentaryInsightsService.getCommentaryInsights(leagueId, homePlayerIds, awayPlayerIds)
        );
    }
}
