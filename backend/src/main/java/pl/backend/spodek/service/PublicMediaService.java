package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.Team;

import static org.springframework.http.HttpStatus.NOT_FOUND;

@Service
@RequiredArgsConstructor
public class PublicMediaService {

    private final MongoTemplate mongoTemplate;
    private final LogoProxyService logoProxyService;
    private final CacheManager cacheManager;

    public LogoProxyService.ProxiedImage fetchAllowedImage(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new ResponseStatusException(NOT_FOUND, "Brak URL obrazka");
        }
        String trimmed = rawUrl.trim();
        if (!isKnownMediaUrl(trimmed)) {
            throw new ResponseStatusException(NOT_FOUND, "Nieznany adres obrazka");
        }

        Cache bytesCache = cacheManager.getCache("mediaProxyBytes");
        if (bytesCache != null) {
            LogoProxyService.ProxiedImage cached = bytesCache.get(trimmed, LogoProxyService.ProxiedImage.class);
            if (cached != null) {
                return cached;
            }
        }

        LogoProxyService.ProxiedImage fetched = logoProxyService.fetchImage(trimmed);
        if (bytesCache != null && fetched != null) {
            bytesCache.put(trimmed, fetched);
        }
        return fetched;
    }

    private boolean isKnownMediaUrl(String url) {
        Cache urlCache = cacheManager.getCache("knownMediaUrls");
        if (urlCache != null) {
            Boolean cached = urlCache.get(url, Boolean.class);
            if (cached != null) {
                return cached;
            }
        }

        boolean exists = mongoTemplate.exists(new Query(Criteria.where("imageUrl").is(url)), Player.class)
                || mongoTemplate.exists(new Query(Criteria.where("avatarUrl").is(url)), AppUser.class)
                || mongoTemplate.exists(new Query(new Criteria().orOperator(
                        Criteria.where("logoUrl").is(url),
                        Criteria.where("image").is(url)
                )), Season.class)
                || mongoTemplate.exists(new Query(Criteria.where("logoUrl").is(url)), League.class)
                || mongoTemplate.exists(new Query(Criteria.where("logoUrl").is(url)), Team.class);

        if (urlCache != null && exists) {
            urlCache.put(url, true);
        }
        return exists;
    }
}
