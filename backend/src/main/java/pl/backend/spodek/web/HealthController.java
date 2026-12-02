package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.boot.info.BuildProperties;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/public")
@RequiredArgsConstructor
public class HealthController {

    private final Optional<BuildProperties> buildProperties;

    @GetMapping("/health")
    public ResponseEntity<Map<String, String>> health() {
        String version = buildProperties.map(BuildProperties::getVersion).orElse("dev");
        return ResponseEntity.ok(Map.of(
                "status", "UP",
                "version", version
        ));
    }
}
