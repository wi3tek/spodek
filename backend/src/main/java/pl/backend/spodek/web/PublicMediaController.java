package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pl.backend.spodek.service.LogoProxyService;
import pl.backend.spodek.service.PublicMediaService;

import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api/public/media")
@RequiredArgsConstructor
public class PublicMediaController {

    private final PublicMediaService publicMediaService;

    @GetMapping("/image")
    public ResponseEntity<byte[]> getImage(@RequestParam String url) {
        LogoProxyService.ProxiedImage image = publicMediaService.fetchAllowedImage(url);
        return ResponseEntity.ok()
                .contentType(image.contentType())
                .header("X-Content-Type-Options", "nosniff")
                .header("Content-Security-Policy", "default-src 'none'; sandbox")
                .cacheControl(CacheControl.maxAge(24, TimeUnit.HOURS).cachePublic())
                .body(image.bytes());
    }
}
