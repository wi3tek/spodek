package pl.backend.spodek.event;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import pl.backend.spodek.dto.LiveResponse;
import pl.backend.spodek.service.LiveService;
import pl.backend.spodek.service.LiveStreamService;

@Component
@RequiredArgsConstructor
public class LiveUpdateListener {

    private final LiveService liveService;
    private final LiveStreamService liveStreamService;
    private final CacheManager cacheManager;

    @EventListener
    public void onMatchUpdate(LiveMatchUpdatedEvent event) {
        // 1. Najpierw synchronicznie unieważniamy powiązane cache'e (bez wyścigu z klientami SSE)
        liveService.clearLiveCache(event.seasonCode());
        evictStatsCaches(event.leagueId(), event.seasonId());

        // 2. Pobieramy świeży LiveResponse (od razu trafia ponownie do cache liveResponse)
        LiveResponse freshData = liveService.getLiveResults(event.seasonCode());

        // 3. Asynchronicznie rozsyłamy aktualizację do wszystkich podłączonych klientów SSE
        liveStreamService.broadcastUpdate(event.seasonCode(), freshData);
    }

    private void evictStatsCaches(String leagueId, String seasonId) {
        if (leagueId == null) return;

        Cache statsCache = cacheManager.getCache("stats");
        if (statsCache != null) {
            if (seasonId != null) {
                statsCache.evict(leagueId + "-" + seasonId + "-SEASON");
                statsCache.evict(leagueId + "-" + seasonId + "-ALL_TIME");
            } else {
                statsCache.clear();
            }
        }

        Cache teamStatsCache = cacheManager.getCache("teamStats");
        if (teamStatsCache != null) {
            teamStatsCache.evict(leagueId);
        }
    }
}
