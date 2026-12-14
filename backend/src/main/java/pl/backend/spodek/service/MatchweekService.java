package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.Matchweek;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.List;
import java.util.NoSuchElementException;

@Service
@RequiredArgsConstructor
@Slf4j
public class MatchweekService {

    private final MatchweekRepository matchweekRepository;
    private final SeasonRepository seasonRepository;
    private final LeagueAccessService accessService;

    // Pobiera istniejącą sesję lub tworzy nową (pustą), jeśli to pierwsza interakcja
    public Matchweek getOrCreateMatchweek(String seasonId, int matchweekNumber) {
        if (matchweekNumber < 1 || matchweekNumber > 999) {
            throw new IllegalArgumentException("Numer kolejki musi mieścić się w zakresie 1–999.");
        }
        return matchweekRepository.findBySeasonIdAndMatchweek(seasonId, matchweekNumber)
                .orElseGet(() -> {
                    log.info("Tworzę nową sesję dla sezonu {} i kolejki {}", seasonId, matchweekNumber);
                    Matchweek newMatchweek = new Matchweek();
                    newMatchweek.setSeasonId(seasonId);
                    newMatchweek.setMatchweek(matchweekNumber);
                    return matchweekRepository.save(newMatchweek);
                });
    }

    // Aktualizuje listę obecności wysłaną z modala w Angularze
    @CacheEvict(value = { "stats", "liveResponse" }, allEntries = true)
    public Matchweek updateAttendance(String seasonId, int matchweekNumber, List<String> presentPlayerIds) {
        Matchweek matchweek = getOrCreateMatchweek(seasonId, matchweekNumber);

        if (matchweek.isFinished()) {
            throw new IllegalStateException("Nie można zmieniać obecności w zamkniętej kolejce!");
        }

        List<String> sanitizedIds = presentPlayerIds == null
                ? List.of()
                : presentPlayerIds.stream()
                        .filter(id -> id != null && !id.isBlank())
                        .map(String::trim)
                        .distinct()
                        .limit(50)
                        .toList();

        if (!sanitizedIds.isEmpty()) {
            Season season = seasonRepository.findById(seasonId)
                    .orElseThrow(() -> new NoSuchElementException("Sezon nie istnieje: " + seasonId));
            accessService.validateLeaguePlayerIds(season.getLeagueId(), sanitizedIds);
        }

        matchweek.setPresentPlayerIds(sanitizedIds);

        log.info("Zaktualizowano listę obecności dla sezonu {}, kolejki {}. Zaznaczono {} graczy.",
                seasonId, matchweekNumber, sanitizedIds.size());

        return matchweekRepository.save(matchweek);
    }
}