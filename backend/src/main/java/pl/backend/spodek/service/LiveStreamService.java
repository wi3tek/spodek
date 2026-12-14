package pl.backend.spodek.service;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import pl.backend.spodek.dto.LiveResponse;

import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

@Slf4j
@Service
public class LiveStreamService {

    private static final long SSE_TIMEOUT_MS = 30 * 60 * 1000L;
    private static final int MAX_EMITTERS_PER_SEASON = 500;
    private static final int MAX_TOTAL_EMITTERS = 2000;

    private final Map<String, Set<SseEmitter>> emittersMap = new ConcurrentHashMap<>();
    private final AtomicInteger totalEmitters = new AtomicInteger(0);
    private final ExecutorService broadcastExecutor = Executors.newVirtualThreadPerTaskExecutor();

    @PreDestroy
    void shutdown() {
        broadcastExecutor.shutdown();
    }

    public SseEmitter subscribe(String seasonCode) {
        if (totalEmitters.get() >= MAX_TOTAL_EMITTERS) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Osiągnięto globalny limit aktywnych widzów na żywo.");
        }

        Set<SseEmitter> seasonEmitters = emittersMap.computeIfAbsent(seasonCode, k -> ConcurrentHashMap.newKeySet());
        if (seasonEmitters.size() >= MAX_EMITTERS_PER_SEASON) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Osiągnięto limit aktywnych widzów na żywo dla tego sezonu.");
        }

        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        if (seasonEmitters.add(emitter)) {
            totalEmitters.incrementAndGet();
        }

        Runnable cleanup = () -> removeEmitter(seasonCode, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(e -> cleanup.run());

        try {
            emitter.send(SseEmitter.event().name("INIT").data("Connected to Kanapa Live!"));
        } catch (IOException e) {
            removeEmitter(seasonCode, emitter);
        }
        return emitter;
    }

    private void removeEmitter(String seasonCode, SseEmitter emitter) {
        Set<SseEmitter> set = emittersMap.get(seasonCode);
        if (set != null) {
            if (set.remove(emitter)) {
                totalEmitters.updateAndGet(c -> Math.max(0, c - 1));
            }
            if (set.isEmpty()) {
                emittersMap.remove(seasonCode, set);
            }
        }
    }

    public boolean hasActiveSubscribers(String seasonCode) {
        if (seasonCode == null || seasonCode.isBlank()) {
            return false;
        }
        Set<SseEmitter> emitters = emittersMap.get(seasonCode);
        return emitters != null && !emitters.isEmpty();
    }

    public void broadcastUpdate(String seasonCode, LiveResponse liveResponse) {
        Set<SseEmitter> emitters = emittersMap.get(seasonCode);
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
