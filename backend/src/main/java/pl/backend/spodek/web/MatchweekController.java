package pl.backend.spodek.web;

import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.RestDtos.MatchweekResponse;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.model.Matchweek;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.MatchweekService;

import java.util.List;

@RestController
@RequestMapping("/api/matchweeks")
@Validated
@RequiredArgsConstructor
public class MatchweekController {

    private final MatchweekService matchweekService;
    private final LeagueAccessService accessService;
    private final RestEntityMapper mapper;

    @GetMapping("/{seasonId}/{matchweek}")
    public ResponseEntity<MatchweekResponse> getMatchweek(@PathVariable String seasonId, @PathVariable int matchweek) {
        accessService.assertCanViewSeason(seasonId);
        return ResponseEntity.ok(mapper.toMatchweekResponse(matchweekService.getOrCreateMatchweek(seasonId, matchweek)));
    }

    @PutMapping("/{seasonId}/{matchweek}/attendance")
    public ResponseEntity<MatchweekResponse> updateAttendance(
            @PathVariable String seasonId,
            @PathVariable int matchweek,
            @RequestBody @Size(max = 100) List<String> presentPlayerIds) {
        accessService.assertCanEditSeasonMatches(seasonId);
        Matchweek updated = matchweekService.updateAttendance(seasonId, matchweek, presentPlayerIds);
        return ResponseEntity.ok(mapper.toMatchweekResponse(updated));
    }
}
