package pl.backend.spodek.config;

import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.cache.CacheManager;
import org.springframework.cache.caffeine.CaffeineCache;
import org.springframework.cache.support.SimpleCacheManager;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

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
                buildCache("liveResponse", 30, TimeUnit.MINUTES, 200),
                buildCache("stats", 30, TimeUnit.MINUTES, 500),
                buildCache("teamStats", 30, TimeUnit.MINUTES, 500),
                buildCache("leagueTeamAliases", 30, TimeUnit.MINUTES, 500),
                buildCache("leaguePlayerAliases", 30, TimeUnit.MINUTES, 500),
                buildCache("leagueGlobalTable", 30, TimeUnit.MINUTES, 500),
                buildCache("playerProfileStats", 30, TimeUnit.MINUTES, 1000),
                buildCache("playerCareerStats", 15, TimeUnit.MINUTES, 1000),
                buildCache("userDetailsCache", 2, TimeUnit.MINUTES, 1000),
                buildCache("appSettings", 10, TimeUnit.MINUTES, 10)
        ));
        return manager;
    }

    private CaffeineCache buildCache(String name, long duration, TimeUnit unit, long maxSize) {
        return new CaffeineCache(name, Caffeine.newBuilder()
                .expireAfterWrite(duration, unit)
                .maximumSize(maxSize)
                .build());
    }
}
