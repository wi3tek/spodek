package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.MatchmakingDto;
import pl.backend.spodek.matchmaking.MatchmakingService;

import java.util.List;

@RestController
@RequestMapping("/api/matchmaking")
@RequiredArgsConstructor
public class MatchmakingController {

    private final MatchmakingService matchmakingService;

    @PostMapping("/suggest")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<MatchmakingDto.Suggestion>> suggestMatches(@Valid @RequestBody MatchmakingDto.Request request) {
        List<MatchmakingDto.Suggestion> suggestions = matchmakingService.generateSuggestions(request);
        return ResponseEntity.ok(suggestions);
    }
}
