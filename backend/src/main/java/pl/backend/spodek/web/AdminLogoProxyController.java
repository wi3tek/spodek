package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pl.backend.spodek.service.LogoProxyService;

import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api/admin/logo-proxy")
@RequiredArgsConstructor
public class AdminLogoProxyController {

    private final LogoProxyService logoProxyService;

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<byte[]> proxyImage(@RequestParam String url) {
        LogoProxyService.ProxiedImage image = logoProxyService.fetchImage(url);
        return ResponseEntity.ok()
                .contentType(image.contentType())
                .header("X-Content-Type-Options", "nosniff")
                .header("Content-Security-Policy", "default-src 'none'; sandbox")
                .cacheControl(CacheControl.maxAge(10, TimeUnit.MINUTES).cachePrivate())
                .body(image.bytes());
    }
}
