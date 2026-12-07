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

    @Cacheable(value = "appSettings", key = "'global'")
    public boolean isUseTeamShield() {
        return appSettingsRepository.findById(AppSettings.GLOBAL_ID)
                .map(AppSettings::isUseTeamShield)
                .orElse(false);
    }

    @CacheEvict(value = "appSettings", allEntries = true)
    public boolean updateUseTeamShield(boolean useTeamShield) {
        AppSettings settings = appSettingsRepository.findById(AppSettings.GLOBAL_ID)
                .orElseGet(AppSettings::new);
        settings.setId(AppSettings.GLOBAL_ID);
        settings.setUseTeamShield(useTeamShield);
        return appSettingsRepository.save(settings).isUseTeamShield();
    }
}
