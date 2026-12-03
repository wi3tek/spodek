package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import pl.backend.spodek.dto.SocialDtos.NotificationListResponse;
import pl.backend.spodek.dto.SocialDtos.PushConfigResponse;
import pl.backend.spodek.dto.SocialDtos.PushSubscriptionRequest;
import pl.backend.spodek.dto.SocialDtos.PushUnsubscribeRequest;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.NotificationService;
import pl.backend.spodek.service.WebPushService;

@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;
    private final WebPushService webPushService;
    private final LeagueAccessService accessService;

    @GetMapping
    public NotificationListResponse getMyNotifications() {
        AppUser user = accessService.getCurrentUser();
        return notificationService.getForUser(user.getId());
    }

    @GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamNotifications() {
        AppUser user = accessService.getCurrentUser();
        return notificationService.subscribe(user.getId());
    }

    @PostMapping("/{id}/read")
    public ResponseEntity<Void> markAsRead(@PathVariable String id) {
        AppUser user = accessService.getCurrentUser();
        notificationService.markAsRead(user.getId(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/read-all")
    public ResponseEntity<Void> markAllAsRead() {
        AppUser user = accessService.getCurrentUser();
        notificationService.markAllAsRead(user.getId());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteNotification(@PathVariable String id) {
        AppUser user = accessService.getCurrentUser();
        notificationService.deleteNotification(user.getId(), id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping
    public ResponseEntity<Void> deleteAllNotifications() {
        AppUser user = accessService.getCurrentUser();
        notificationService.deleteAll(user.getId());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/push-config")
    public PushConfigResponse getPushConfig() {
        return new PushConfigResponse(webPushService.isEnabled(), webPushService.getPublicKey());
    }

    @PostMapping("/push-subscribe")
    public ResponseEntity<Void> subscribePush(@Valid @RequestBody PushSubscriptionRequest request) {
        AppUser user = accessService.getCurrentUser();
        webPushService.saveSubscription(
                user.getId(),
                request.endpoint(),
                request.keys().p256dh(),
                request.keys().auth()
        );
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/push-unsubscribe")
    public ResponseEntity<Void> unsubscribePush(@Valid @RequestBody PushUnsubscribeRequest request) {
        AppUser user = accessService.getCurrentUser();
        webPushService.removeSubscription(user.getId(), request.endpoint());
        return ResponseEntity.noContent().build();
    }
}
