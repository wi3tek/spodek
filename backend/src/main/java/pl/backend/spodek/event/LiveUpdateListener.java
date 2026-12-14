package pl.backend.spodek.event;

import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import pl.backend.spodek.dto.LiveResponse;
import pl.backend.spodek.service.CacheEvictionService;
import pl.backend.spodek.service.LiveService;
import pl.backend.spodek.service.LiveStreamService;

@Component
@RequiredArgsConstructor
public class LiveUpdateListener {

    private final LiveService liveService;
    private final LiveStreamService liveStreamService;
    private final CacheEvictionService cacheEvictionService;

    @EventListener
    public void onMatchUpdate(LiveMatchUpdatedEvent event) {
        // 1. Najpierw synchronicznie i celowanie unieważniamy powiązane cache'e (bez wyścigu z klientami SSE)
        cacheEvictionService.evictForLiveMatchUpdateEvent(event.seasonCode(), event.leagueId(), event.seasonId());

        // 2. Leniwe odświeżanie: jeśli nikt nie słucha SSE dla tego sezonu, nie przeliczamy LiveResponse
        if (!liveStreamService.hasActiveSubscribers(event.seasonCode())) {
            return;
        }

        // 3. Pobieramy świeży LiveResponse (od razu trafia ponownie do cache liveResponse) i rozsyłamy po SSE
        LiveResponse freshData = liveService.getLiveResults(event.seasonCode());
        liveStreamService.broadcastUpdate(event.seasonCode(), freshData);
    }
}
