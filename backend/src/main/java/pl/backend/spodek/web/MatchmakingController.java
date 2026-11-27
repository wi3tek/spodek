package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.MatchmakingDto;
import pl.backend.spodek.matchmaking.MatchmakingService;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.List;

@RestController
@RequestMapping("/api/matchmaking")
@RequiredArgsConstructor
public class MatchmakingController {

    private final MatchmakingService matchmakingService;
    private final LeagueAccessService accessService;

    @PostMapping("/suggest")
    public ResponseEntity<List<MatchmakingDto.Suggestion>> suggestMatches(@Valid @RequestBody MatchmakingDto.Request request) {
        accessService.assertCanEditSeasonMatches(request.seasonId());
        List<MatchmakingDto.Suggestion> suggestions = matchmakingService.generateSuggestions(request);
        return ResponseEntity.ok(suggestions);
    }
}
