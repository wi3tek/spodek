package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.AppSettings;
import pl.backend.spodek.repository.AppSettingsRepository;

@Service
@RequiredArgsConstructor
public class AppSettingsService {

    private final AppSettingsRepository appSettingsRepository;

    @Cacheable(value = "appSettings", key = "'teamShield'")
    public boolean isUseTeamShield() {
        return appSettingsRepository.findById(AppSettings.GLOBAL_ID)
                .map(AppSettings::isUseTeamShield)
                .orElse(false);
    }

    @Cacheable(value = "appSettings", key = "'playerAvatarShape'")
    public String getPlayerAvatarShape() {
        return appSettingsRepository.findById(AppSettings.GLOBAL_ID)
                .map(AppSettings::getPlayerAvatarShape)
                .map(AppSettings::normalizeAvatarShapeOrDefault)
                .orElse(AppSettings.DEFAULT_PLAYER_AVATAR_SHAPE);
    }

    @CacheEvict(value = "appSettings", allEntries = true)
    public boolean updateUseTeamShield(boolean useTeamShield) {
        AppSettings settings = appSettingsRepository.findById(AppSettings.GLOBAL_ID)
                .orElseGet(AppSettings::new);
        settings.setId(AppSettings.GLOBAL_ID);
        settings.setUseTeamShield(useTeamShield);
        return appSettingsRepository.save(settings).isUseTeamShield();
    }

    @CacheEvict(value = "appSettings", allEntries = true)
    public String updatePlayerAvatarShape(String rawShape) {
        String validShape = AppSettings.requireValidAvatarShape(rawShape);
        AppSettings settings = appSettingsRepository.findById(AppSettings.GLOBAL_ID)
                .orElseGet(AppSettings::new);
        settings.setId(AppSettings.GLOBAL_ID);
        settings.setPlayerAvatarShape(validShape);
        return AppSettings.normalizeAvatarShapeOrDefault(appSettingsRepository.save(settings).getPlayerAvatarShape());
    }
}
