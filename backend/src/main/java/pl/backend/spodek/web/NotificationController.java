package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import pl.backend.spodek.dto.SocialDtos.NotificationListResponse;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.NotificationService;

@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;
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
}
