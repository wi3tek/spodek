package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import pl.backend.spodek.dto.CupBracketDtos.CupBracketResponse;
import pl.backend.spodek.dto.CupDrawDtos.CupDrawStateDto;
import pl.backend.spodek.dto.CupScheduleDtos.CupScheduleResponse;
import pl.backend.spodek.dto.CupStandingsDtos.CupStandingsResponse;
import pl.backend.spodek.dto.LiveResponse;
import pl.backend.spodek.dto.StatsDto;
import pl.backend.spodek.dto.TeamStatsDto;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.security.InputSanitizer;
import pl.backend.spodek.service.CupBracketService;
import pl.backend.spodek.service.CupDrawService;
import pl.backend.spodek.service.CupScheduleService;
import pl.backend.spodek.service.CupStandingsService;
import pl.backend.spodek.service.LiveService;
import pl.backend.spodek.service.LiveStreamService;
import pl.backend.spodek.service.SeasonService;
import pl.backend.spodek.service.TeamStatsService;
import pl.backend.spodek.service.stats.StatsService;

import java.time.LocalDateTime;
import java.util.NoSuchElementException;

@RequestMapping("/api/public/live")
@RestController
@RequiredArgsConstructor
public class LiveController {

    private static final CacheControl LIVE_NO_STORE = CacheControl.noStore().mustRevalidate();

    private final LiveService liveService;
    private final LiveStreamService liveStreamService;
    private final SeasonService seasonService;
    private final CupStandingsService cupStandingsService;
    private final CupBracketService cupBracketService;
    private final CupScheduleService cupScheduleService;
    private final CupDrawService cupDrawService;
    private final TeamStatsService teamStatsService;
    private final StatsService statsService;

    @GetMapping(value = "/stream/{seasonCode}", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public ResponseEntity<SseEmitter> streamLiveResults(@PathVariable String seasonCode) {
        resolveSeasonOrNotFound(seasonCode);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noCache())
                .header("X-Accel-Buffering", "no")
                .body(liveStreamService.subscribe(seasonCode.trim()));
    }

    @GetMapping("/{seasonCode}")
    public ResponseEntity<LiveResponse> getSeasonsByLeague(@PathVariable String seasonCode) {
        if (!InputSanitizer.isValidCodeFormat(seasonCode)) {
            return ResponseEntity.notFound().build();
        }
        try {
            LiveResponse response = liveService.getLiveResults(seasonCode.trim())
                    .withFreshMilestonesOnly(LocalDateTime.now().minusMinutes(5));
            return okNoStore(response);
        } catch (IllegalArgumentException | NoSuchElementException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(null);
        }
    }

    @GetMapping("/team-stats/code/{seasonCode}")
    public ResponseEntity<TeamStatsDto.Response> getTeamStatsByCode(@PathVariable String seasonCode) {
        Season season = resolveSeasonOrNotFound(seasonCode);
        return okNoStore(teamStatsService.generateTeamStats(season.getLeagueId(), season.getId()));
    }

    @GetMapping("/stats/code/{seasonCode}")
    public ResponseEntity<StatsDto.Response> getStatsByCode(
            @PathVariable String seasonCode,
            @RequestParam(defaultValue = "SEASON") String scope
    ) {
        Season season = resolveSeasonOrNotFound(seasonCode);
        String normalizedScope = "ALL_TIME".equalsIgnoreCase(scope) ? "ALL_TIME" : "SEASON";
        return okNoStore(statsService.generateFullStats(season.getLeagueId(), season.getId(), normalizedScope));
    }

    @GetMapping("/milestones/code/{seasonCode}")
    public ResponseEntity<StatsDto.LeagueMilestonesResponse> getMilestonesByCode(@PathVariable String seasonCode) {
        Season season = resolveSeasonOrNotFound(seasonCode);
        return okNoStore(statsService.generateLeagueMilestones(season.getLeagueId(), season.getId()));
    }

    @GetMapping("/cup-standings/code/{seasonCode}")
    public ResponseEntity<CupStandingsResponse> getCupStandingsByCode(
            @PathVariable String seasonCode,
            @RequestParam(required = false) String tieBreaker,
            @RequestParam(required = false) String crossGroupMethod
    ) {
        Season season = resolveSeasonOrNotFound(seasonCode);
        return okNoStore(cupStandingsService.computeStandings(season, tieBreaker, crossGroupMethod));
    }

    @GetMapping("/cup-bracket/code/{seasonCode}")
    public ResponseEntity<CupBracketResponse> getCupBracketByCode(@PathVariable String seasonCode) {
        Season season = resolveSeasonOrNotFound(seasonCode);
        return okNoStore(cupBracketService.getBracket(season));
    }

    @GetMapping("/cup-schedule/code/{seasonCode}")
    public ResponseEntity<CupScheduleResponse> getCupScheduleByCode(@PathVariable String seasonCode) {
        Season season = resolveSeasonOrNotFound(seasonCode);
        return okNoStore(cupScheduleService.getSchedule(season));
    }

    @GetMapping("/cup-draw/code/{seasonCode}")
    public ResponseEntity<CupDrawStateDto> getCupDrawByCode(@PathVariable String seasonCode) {
        Season season = resolveSeasonOrNotFound(seasonCode);
        return okNoStore(cupDrawService.buildDrawState(season));
    }

    private <T> ResponseEntity<T> okNoStore(T body) {
        return ResponseEntity.ok()
                .cacheControl(LIVE_NO_STORE)
                .header("Pragma", "no-cache")
                .body(body);
    }

    private Season resolveSeasonOrNotFound(String seasonCode) {
        if (!InputSanitizer.isValidCodeFormat(seasonCode)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Nie znaleziono sezonu");
        }
        try {
            return seasonService.getBySeasonCode(seasonCode.trim());
        } catch (IllegalArgumentException | NoSuchElementException ex) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Nie znaleziono sezonu", ex);
        }
    }
}
