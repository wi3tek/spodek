package pl.backend.spodek.service;

import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import pl.backend.spodek.dto.SocialDtos.NotificationItem;
import pl.backend.spodek.dto.SocialDtos.NotificationListResponse;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.repository.AppNotificationRepository;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationService {

    private static final long SSE_TIMEOUT_MS = 30 * 60 * 1000L;
    private static final int MAX_EMITTERS_PER_USER = 10;
    private static final int MAX_TOTAL_EMITTERS = 5000;

    private final AppNotificationRepository notificationRepository;
    private final WebPushService webPushService;
    private final Map<String, CopyOnWriteArrayList<SseEmitter>> emittersByUser = new ConcurrentHashMap<>();
    private final AtomicInteger totalEmitters = new AtomicInteger(0);
    private final ExecutorService pushExecutor = Executors.newVirtualThreadPerTaskExecutor();

    @PreDestroy
    void shutdown() {
        pushExecutor.shutdown();
    }

    public SseEmitter subscribe(String userId) {
        if (totalEmitters.get() >= MAX_TOTAL_EMITTERS) {
            throw new IllegalStateException("Osiągnięto globalny limit aktywnych połączeń powiadomień.");
        }

        CopyOnWriteArrayList<SseEmitter> userEmitters =
                emittersByUser.computeIfAbsent(userId, k -> new CopyOnWriteArrayList<>());
        while (userEmitters.size() >= MAX_EMITTERS_PER_USER) {
            SseEmitter oldest;
            try {
                oldest = userEmitters.getFirst();
            } catch (NoSuchElementException ex) {
                break;
            }
            removeEmitter(userId, oldest);
            try {
                oldest.complete();
            } catch (Exception ignored) {
                // Już zamknięty
            }
        }

        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        userEmitters.add(emitter);
        totalEmitters.incrementAndGet();

        Runnable cleanup = () -> removeEmitter(userId, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(ex -> cleanup.run());

        try {
            emitter.send(SseEmitter.event().name("message").data(Map.of("event", "connected")));
        } catch (Exception ex) {
            removeEmitter(userId, emitter);
        }
        return emitter;
    }

    public NotificationItem createAndPush(
            String recipientUserId,
            String type,
            String title,
            String message,
            String leagueId,
            String seasonId,
            String link
    ) {
        if (recipientUserId == null || recipientUserId.isBlank()) {
            return null;
        }

        AppNotification entity = AppNotification.builder()
                .userId(recipientUserId)
                .type(type)
                .title(title)
                .message(message)
                .leagueId(leagueId)
                .seasonId(seasonId)
                .link(link != null && !link.isBlank() ? link : "/dashboard")
                .read(false)
                .createdAt(LocalDateTime.now())
                .build();

        AppNotification saved = notificationRepository.save(entity);
        NotificationItem item = toItem(saved);
        pushToUser(recipientUserId, item);
        webPushService.sendToUserAsync(recipientUserId, item);
        return item;
    }

    public NotificationListResponse getForUser(String userId) {
        List<NotificationItem> items = notificationRepository.findTop50ByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(this::toItem)
                .toList();
        long unreadCount = notificationRepository.countByUserIdAndReadFalse(userId);
        return new NotificationListResponse(unreadCount, items);
    }

    public void markAsRead(String userId, String notificationId) {
        AppNotification notif = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new NoSuchElementException("Powiadomienie nie istnieje"));
        if (!userId.equals(notif.getUserId())) {
            throw new AccessDeniedException("Brak dostępu do tego powiadomienia");
        }
        if (!notif.isRead()) {
            notif.setRead(true);
            notificationRepository.save(notif);
        }
    }

    public void markAllAsRead(String userId) {
        List<AppNotification> unread = notificationRepository.findByUserIdAndReadFalse(userId);
        if (unread.isEmpty()) {
            return;
        }
        unread.forEach(n -> n.setRead(true));
        notificationRepository.saveAll(unread);
    }

    public void deleteNotification(String userId, String notificationId) {
        AppNotification notif = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new NoSuchElementException("Powiadomienie nie istnieje"));
        if (!userId.equals(notif.getUserId())) {
            throw new AccessDeniedException("Brak dostępu do tego powiadomienia");
        }
        notificationRepository.delete(notif);
    }

    public void deleteAll(String userId) {
        notificationRepository.deleteByUserId(userId);
    }

    private void pushToUser(String userId, NotificationItem item) {
        List<SseEmitter> userEmitters = emittersByUser.get(userId);
        if (userEmitters == null || userEmitters.isEmpty()) {
            return;
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("event", "notification");
        payload.put("id", item.id());
        payload.put("type", item.type());
        payload.put("title", item.title());
        payload.put("message", item.message());
        payload.put("leagueId", item.leagueId());
        payload.put("seasonId", item.seasonId());
        payload.put("link", item.link());
        payload.put("createdAt", item.createdAt() != null ? item.createdAt().toString() : null);

        for (SseEmitter emitter : userEmitters) {
            pushExecutor.execute(() -> {
                try {
                    emitter.send(SseEmitter.event().name("message").data(payload));
                } catch (Exception ex) {
                    log.debug("Błąd wysyłki powiadomienia SSE do usera {}: {}", userId, ex.getMessage());
                    removeEmitter(userId, emitter);
                }
            });
        }
    }

    private void removeEmitter(String userId, SseEmitter emitter) {
        CopyOnWriteArrayList<SseEmitter> list = emittersByUser.get(userId);
        if (list != null) {
            if (list.remove(emitter)) {
                totalEmitters.updateAndGet(c -> Math.max(0, c - 1));
            }
            if (list.isEmpty()) {
                emittersByUser.remove(userId, list);
            }
        }
    }

    private NotificationItem toItem(AppNotification n) {
        return new NotificationItem(
                n.getId(),
                n.getType(),
                n.getTitle(),
                n.getMessage(),
                n.getLeagueId(),
                n.getSeasonId(),
                n.getLink(),
                n.isRead(),
                n.getCreatedAt()
        );
    }
}
