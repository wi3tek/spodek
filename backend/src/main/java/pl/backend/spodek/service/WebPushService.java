package pl.backend.spodek.service;

import tools.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import org.apache.http.HttpResponse;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.SocialDtos.NotificationItem;
import pl.backend.spodek.model.PushSubscription;
import pl.backend.spodek.repository.PushSubscriptionRepository;

import java.net.InetAddress;
import java.net.URI;
import java.security.Security;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Slf4j
@Service
@RequiredArgsConstructor
public class WebPushService {

    private final PushSubscriptionRepository subscriptionRepository;
    private final ObjectMapper objectMapper;

    @Value("${app.webpush.public-key:}")
    private String publicKey;

    @Value("${app.webpush.private-key:}")
    private String privateKey;

    @Value("${app.webpush.subject:mailto:admin@spoda.top}")
    private String subject;

    private PushService pushService;

    @PostConstruct
    void init() {
        if (publicKey == null || publicKey.isBlank() || privateKey == null || privateKey.isBlank()) {
            log.info("🔕 Web Push wyłączony (brak kluczy VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY).");
            return;
        }
        try {
            if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) {
                Security.addProvider(new BouncyCastleProvider());
            }
            this.pushService = new PushService(publicKey.trim(), privateKey.trim(), subject.trim());
            log.info("📲 Web Push (VAPID) aktywny.");
        } catch (Exception ex) {
            log.warn("⚠️ Nie udało się zainicjalizować Web Push (VAPID): {}", ex.getMessage());
            this.pushService = null;
        }
    }

    public boolean isEnabled() {
        return pushService != null;
    }

    public String getPublicKey() {
        return isEnabled() ? publicKey.trim() : null;
    }

    public void saveSubscription(String userId, String endpoint, String p256dh, String auth) {
        if (userId == null || endpoint == null || endpoint.isBlank()) {
            return;
        }
        String validatedEndpoint = validatePushEndpoint(endpoint).toString();
        LocalDateTime now = LocalDateTime.now();
        PushSubscription existing = subscriptionRepository.findByEndpoint(validatedEndpoint).orElse(null);
        if (existing != null && existing.getUserId() != null && !userId.equals(existing.getUserId())) {
            throw new IllegalArgumentException("Subskrypcja należy już do innego użytkownika");
        }
        PushSubscription sub = existing != null
                ? existing
                : PushSubscription.builder().createdAt(now).build();
        sub.setUserId(userId);
        sub.setEndpoint(validatedEndpoint);
        sub.setP256dh(p256dh);
        sub.setAuth(auth);
        sub.setUpdatedAt(now);
        subscriptionRepository.save(sub);
    }

    private URI validatePushEndpoint(String rawEndpoint) {
        URI uri;
        try {
            uri = URI.create(rawEndpoint.trim());
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Nieprawidłowy adres subskrypcji Push");
        }
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
        if (!"https".equals(scheme)) {
            throw new IllegalArgumentException("Adres subskrypcji Push musi używać protokołu HTTPS");
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new IllegalArgumentException("Nieprawidłowy host subskrypcji Push");
        }
        try {
            InetAddress[] addresses = InetAddress.getAllByName(host);
            if (addresses.length == 0) {
                throw new IllegalArgumentException("Nie można rozwiązać hosta subskrypcji Push");
            }
            for (InetAddress address : addresses) {
                if (isBlockedAddress(address)) {
                    throw new IllegalArgumentException("Niedozwolony adres subskrypcji Push");
                }
            }
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalArgumentException("Nie udało się zweryfikować hosta subskrypcji Push");
        }
        return uri;
    }

    private boolean isBlockedAddress(InetAddress address) {
        if (address.isAnyLocalAddress()
                || address.isLoopbackAddress()
                || address.isLinkLocalAddress()
                || address.isSiteLocalAddress()
                || address.isMulticastAddress()) {
            return true;
        }
        byte[] bytes = address.getAddress();
        if (bytes.length == 4) {
            int first = bytes[0] & 0xFF;
            int second = bytes[1] & 0xFF;
            return first == 100 && second >= 64 && second <= 127;
        }
        if (bytes.length == 16) {
            return (bytes[0] & 0xFE) == 0xFC;
        }
        return false;
    }

    public void removeSubscription(String userId, String endpoint) {
        if (userId == null || endpoint == null || endpoint.isBlank()) {
            return;
        }
        subscriptionRepository.deleteByUserIdAndEndpoint(userId, endpoint.trim());
    }

    public void sendToUserAsync(String userId, NotificationItem item) {
        if (!isEnabled() || userId == null || item == null) {
            return;
        }
        List<PushSubscription> subscriptions = subscriptionRepository.findByUserId(userId);
        if (subscriptions.isEmpty()) {
            return;
        }
        Thread.startVirtualThread(() -> {
            try {
                String payloadJson = buildNgswPayload(item);
                for (PushSubscription sub : subscriptions) {
                    sendSingle(sub, payloadJson);
                }
            } catch (Exception ex) {
                log.debug("Błąd przygotowania Web Push dla {}: {}", userId, ex.getMessage());
            }
        });
    }

    private void sendSingle(PushSubscription sub, String payloadJson) {
        try {
            Notification notification = new Notification(
                    sub.getEndpoint(),
                    sub.getP256dh(),
                    sub.getAuth(),
                    payloadJson
            );
            HttpResponse response = pushService.send(notification);
            int status = response.getStatusLine().getStatusCode();
            if (status == 404 || status == 410) {
                subscriptionRepository.deleteByEndpoint(sub.getEndpoint());
            }
        } catch (Exception ex) {
            log.debug("Nie udało się wysłać Web Push na endpoint: {}", ex.getMessage());
        }
    }

    private String buildNgswPayload(NotificationItem item) throws Exception {
        String targetUrl = (item.link() != null && !item.link().isBlank()) ? item.link() : "/dashboard";
        Map<String, Object> body = Map.of(
                "notification", Map.of(
                        "title", item.title() != null ? item.title() : "ŚPODA•FC",
                        "body", item.message() != null ? item.message() : "",
                        "icon", "/icons/android/launchericon-192x192.png",
                        "badge", "/icons/android/launchericon-96x96.png",
                        "data", Map.of(
                                "onActionClick", Map.of(
                                        "default", Map.of(
                                                "operation", "navigateLastFocusedOrOpen",
                                                "url", targetUrl
                                        )
                                )
                        )
                )
        );
        return objectMapper.writeValueAsString(body);
    }
}
