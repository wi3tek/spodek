package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.SeasonTableEntryDTO;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.service.SeasonService;

import java.util.Comparator;
import java.util.List;

@RequestMapping("/api/seasons")
@RestController
@RequiredArgsConstructor
public class SeasonController {

    private final SeasonRepository seasonRepository;
    private final SeasonService seasonService;

    @GetMapping("/league/{leagueId}")
    public List<Season> getSeasonsByLeague(@PathVariable String leagueId) {
        return seasonRepository.findByLeagueId( leagueId ).stream()
                .sorted(Comparator.comparing( Season::getCreatedAt ).reversed())
                .toList();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public Season createSeason(@RequestBody Season season) {
        return seasonService.createSeason( season );
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public Season updateSeason(@PathVariable String id, @RequestBody Season season) {
        return seasonService.updateSeason(id, season);
    }

    @GetMapping("/{seasonId}")
    public Season getSeasonsById(@PathVariable String seasonId) {
        return seasonService.getSeasonById( seasonId );
    }

    @GetMapping("/{seasonId}/table")
    public ResponseEntity<List<SeasonTableEntryDTO>> getSeasonTable(@PathVariable String seasonId) {
        return ResponseEntity.ok(seasonService.getSeasonTable(seasonId));
    }
}
