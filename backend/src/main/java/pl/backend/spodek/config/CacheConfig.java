package pl.backend.spodek.config;

import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.cache.CacheManager;
import org.springframework.cache.caffeine.CaffeineCache;
import org.springframework.cache.support.SimpleCacheManager;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import pl.backend.spodek.service.LogoProxyService;

import java.util.List;
import java.util.concurrent.TimeUnit;

@Configuration
public class CacheConfig {

    @Bean
    public CacheManager cacheManager() {
        SimpleCacheManager manager = new SimpleCacheManager();
        manager.setCaches(List.of(
                buildCache("playersCache", 30, TimeUnit.MINUTES, 100),
                buildCache("teamsCache", 30, TimeUnit.MINUTES, 100),
                buildCache("leagueIdBySeason", 60, TimeUnit.MINUTES, 500),
                buildCache("seasonById", 30, TimeUnit.MINUTES, 500),
                buildCache("seasonByCode", 30, TimeUnit.MINUTES, 500),
                buildCache("seasonTable", 30, TimeUnit.MINUTES, 500),
                buildCache("matchesBySeason", 30, TimeUnit.MINUTES, 500),
                buildCache("leagueMatchNumbers", 30, TimeUnit.MINUTES, 300),
                buildCache("liveResponse", 30, TimeUnit.MINUTES, 200),
                buildCache("stats", 30, TimeUnit.MINUTES, 500),
                buildCache("teamStats", 30, TimeUnit.MINUTES, 500),
                buildCache("leagueTeamAliases", 30, TimeUnit.MINUTES, 500),
                buildCache("leaguePlayerAliases", 30, TimeUnit.MINUTES, 500),
                buildCache("leagueGlobalTable", 30, TimeUnit.MINUTES, 500),
                buildCache("playerProfileStats", 30, TimeUnit.MINUTES, 1000),
                buildCache("playerCareerStats", 15, TimeUnit.MINUTES, 1000),
                buildCache("userDetailsCache", 2, TimeUnit.MINUTES, 1000),
                buildCache("appSettings", 10, TimeUnit.MINUTES, 10),
                buildCache("knownMediaUrls", 10, TimeUnit.MINUTES, 1000),
                buildWeightedMediaCache("mediaProxyBytes", 24, TimeUnit.HOURS, 15L * 1024 * 1024)
        ));
        return manager;
    }

    private CaffeineCache buildWeightedMediaCache(String name, long duration, TimeUnit unit, long maxBytes) {
        return new CaffeineCache(name, Caffeine.newBuilder()
                .expireAfterWrite(duration, unit)
                .maximumWeight(maxBytes)
                .weigher((Object key, Object value) -> value instanceof LogoProxyService.ProxiedImage img
                        ? Math.max(1024, img.bytes().length)
                        : 1024)
                .build());
    }

    private CaffeineCache buildCache(String name, long duration, TimeUnit unit, long maxSize) {
        return new CaffeineCache(name, Caffeine.newBuilder()
                .expireAfterWrite(duration, unit)
                .maximumSize(maxSize)
                .build());
    }
}
