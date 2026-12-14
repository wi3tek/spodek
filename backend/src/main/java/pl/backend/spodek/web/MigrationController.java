package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import pl.backend.spodek.migration.MigrationService;
import pl.backend.spodek.migration.dto.LeagueMigrationDto;
import pl.backend.spodek.security.SsrfGuard;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import javax.net.ssl.HttpsURLConnection;
import java.awt.image.BufferedImage;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.regex.Pattern;

@Slf4j
@RestController
@RequestMapping("/api/migration")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class MigrationController {

    private static final Pattern SAFE_ASSET_ID = Pattern.compile("^[a-zA-Z0-9_-]{1,64}$");
    private static final int MAX_FLAG_CSV_LINES = 5_000;

    private final MigrationService migrationService;
    private final ObjectMapper objectMapper;

    @Value("${app.migration.logos-dir:}")
    private String configuredLogosDir;

    @PostMapping(value = "/run", consumes = "multipart/form-data")
    public ResponseEntity<String> runMigration(
            @RequestParam("matches") MultipartFile matchesFile,
            @RequestParam("teams") MultipartFile teamsFile,
            @RequestParam("league") String leagueJson,
            @RequestParam(value = "cleanupPrevious", defaultValue = "false") boolean cleanupPrevious) {
        try {
            LeagueMigrationDto leagueDto = objectMapper.readValue(leagueJson, LeagueMigrationDto.class);
            migrationService.runMigration(matchesFile, teamsFile, leagueDto, cleanupPrevious);
            return ResponseEntity.ok("Migracja została zakończona sukcesem!");
        } catch (Exception e) {
            log.error("Błąd podczas migracji", e);
            return ResponseEntity.status(500).body("Błąd podczas migracji");
        }
    }

    @PostMapping(value = "/update-flags", consumes = "multipart/form-data")
    public ResponseEntity<String> updateTeamFlags(@RequestParam("file") MultipartFile file) {
        if (configuredLogosDir == null || configuredLogosDir.isBlank()) {
            return ResponseEntity.badRequest().body("Brak konfiguracji ścieżki app.migration.logos-dir.");
        }
        Path targetDir = Paths.get(configuredLogosDir).toAbsolutePath().normalize();

        try {
            if (!Files.exists(targetDir) || !Files.isDirectory(targetDir)) {
                return ResponseEntity.badRequest().body("Ścieżka docelowa nie istnieje.");
            }

            try (BufferedReader reader = new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                boolean isFirstLine = true;
                int lineCounter = 0;
                int successCount = 0;
                int errorCount = 0;

                while ((line = reader.readLine()) != null) {
                    lineCounter++;
                    if (lineCounter > MAX_FLAG_CSV_LINES) {
                        return ResponseEntity.badRequest().body("Plik CSV przekracza limit " + MAX_FLAG_CSV_LINES + " wierszy.");
                    }
                    if (isFirstLine) {
                        isFirstLine = false;
                        continue;
                    }

                    String[] columns = line.split(";");
                    if (columns.length < 3) continue;

                    String country = columns[0].trim();
                    String flagUrl = columns[1].trim();
                    String assetId = columns[2].trim();

                    if (!SAFE_ASSET_ID.matcher(assetId).matches()) {
                        log.warn("Pominięto nieprawidłowy assetId: {}", assetId);
                        errorCount++;
                        continue;
                    }

                    try {
                        URI uri = SsrfGuard.validateExternalHttpsUri(flagUrl);
                        InetAddress[] addresses = SsrfGuard.resolveAndValidateAddresses(uri.getHost());

                        Path currentImgPath = targetDir.resolve(assetId + ".png").normalize();
                        Path backupImgPath = targetDir.resolve(assetId + "_notFlag.png").normalize();
                        if (!currentImgPath.startsWith(targetDir) || !backupImgPath.startsWith(targetDir)) {
                            errorCount++;
                            continue;
                        }

                        if (Files.exists(currentImgPath)) {
                            Files.move(currentImgPath, backupImgPath, StandardCopyOption.REPLACE_EXISTING);
                        }

                        HttpsURLConnection connection = null;
                        try {
                            connection = SsrfGuard.openPinnedHttpsConnection(uri, addresses[0], 5000);
                            connection.setRequestProperty("User-Agent", "SpodaFC-FlagUpdater/1.0");
                            try (InputStream in = connection.getInputStream()) {
                                BufferedImage image = ImageIO.read(in);
                                if (image != null) {
                                    ImageIO.write(image, "png", currentImgPath.toFile());
                                    log.info("Zapisano nową flagę dla: {} (Asset: {})", country, assetId);
                                    successCount++;
                                } else {
                                    errorCount++;
                                }
                            }
                        } finally {
                            if (connection != null) {
                                connection.disconnect();
                            }
                        }
                    } catch (Exception e) {
                        log.error("Błąd przetwarzania flagi dla kraju: {} (Asset: {}) - {}", country, assetId, e.getMessage());
                        errorCount++;
                    }
                }

                return ResponseEntity.ok(String.format("Proces zakończony! Zaktualizowano pomyślnie: %d. Błędy: %d.", successCount, errorCount));
            }
        } catch (Exception e) {
            log.error("Błąd krytyczny skryptu aktualizacji flag", e);
            return ResponseEntity.status(500).body("Wystąpił błąd podczas aktualizacji flag");
        }
    }
}
