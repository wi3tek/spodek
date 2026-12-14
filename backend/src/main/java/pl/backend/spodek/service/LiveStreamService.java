package pl.backend.spodek.service;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import pl.backend.spodek.dto.LiveResponse;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@Slf4j
@Service
public class LiveStreamService {

    private static final int MAX_EMITTERS_PER_SEASON = 1000;

    private final Map<String, List<SseEmitter>> emittersMap = new ConcurrentHashMap<>();
    private final ExecutorService broadcastExecutor = Executors.newVirtualThreadPerTaskExecutor();

    @PreDestroy
    void shutdown() {
        broadcastExecutor.shutdown();
    }

    public SseEmitter subscribe(String seasonCode) {
        List<SseEmitter> seasonEmitters = emittersMap.computeIfAbsent(seasonCode, k -> new CopyOnWriteArrayList<>());
        if (seasonEmitters.size() >= MAX_EMITTERS_PER_SEASON) {
            throw new IllegalStateException("Osiągnięto limit aktywnych widzów na żywo dla tego sezonu.");
        }

        SseEmitter emitter = new SseEmitter(0L);
        seasonEmitters.add(emitter);

        emitter.onCompletion(() -> removeEmitter(seasonCode, emitter));
        emitter.onTimeout(() -> removeEmitter(seasonCode, emitter));
        emitter.onError(e -> removeEmitter(seasonCode, emitter));

        try {
            emitter.send(SseEmitter.event().name("INIT").data("Connected to Kanapa Live!"));
        } catch (IOException e) {
            removeEmitter(seasonCode, emitter);
        }
        return emitter;
    }

    private void removeEmitter(String seasonCode, SseEmitter emitter) {
        List<SseEmitter> list = emittersMap.get(seasonCode);
        if (list != null) {
            list.remove(emitter);
            if (list.isEmpty()) {
                emittersMap.remove(seasonCode, list);
            }
        }
    }

    public boolean hasActiveSubscribers(String seasonCode) {
        if (seasonCode == null || seasonCode.isBlank()) {
            return false;
        }
        List<SseEmitter> emitters = emittersMap.get(seasonCode);
        return emitters != null && !emitters.isEmpty();
    }

    public void broadcastUpdate(String seasonCode, LiveResponse liveResponse) {
        List<SseEmitter> emitters = emittersMap.get(seasonCode);
        if (emitters == null || emitters.isEmpty()) {
            return;
        }

        for (SseEmitter emitter : emitters) {
            broadcastExecutor.execute(() -> sendEvent(seasonCode, emitter, "UPDATE", liveResponse));
        }
    }

    @Scheduled(fixedRate = 15000)
    public void sendHeartbeat() {
        emittersMap.forEach((seasonCode, emitters) -> {
            for (SseEmitter emitter : emitters) {
                broadcastExecutor.execute(() -> sendEvent(seasonCode, emitter, "PING", "keep-alive"));
            }
        });
    }

    private void sendEvent(String seasonCode, SseEmitter emitter, String eventName, Object payload) {
        try {
            emitter.send(SseEmitter.event().name(eventName).data(payload));
        } catch (IOException | IllegalStateException e) {
            removeEmitter(seasonCode, emitter);
        }
    }
}
