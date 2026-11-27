package pl.backend.spodek.service;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

import static org.springframework.http.HttpStatus.BAD_GATEWAY;
import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.CONTENT_TOO_LARGE;

@Service
public class LogoProxyService {

    private static final int MAX_IMAGE_BYTES = 2 * 1024 * 1024;
    private static final int MAX_REDIRECTS = 3;
    private static final Duration TIMEOUT = Duration.ofSeconds(5);

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    public ProxiedImage fetchImage(String rawUrl) {
        URI uri = parseAndValidateUri(rawUrl);

        for (int redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .timeout(TIMEOUT)
                    .header("User-Agent", "SpodaFC-LogoScanner/1.0")
                    .header("Accept", "image/*")
                    .GET()
                    .build();

            HttpResponse<InputStream> response;
            try {
                response = httpClient.send(request, HttpResponse.BodyHandlers.ofInputStream());
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new ResponseStatusException(BAD_GATEWAY, "Przerwano pobieranie obrazka", ex);
            } catch (IOException ex) {
                throw new ResponseStatusException(BAD_GATEWAY, "Nie udało się pobrać obrazka ze źródła", ex);
            }

            int status = response.statusCode();
            if (status >= 300 && status < 400) {
                closeQuietly(response.body());
                String location = response.headers().firstValue("Location").orElse(null);
                if (location == null || location.isBlank() || redirectCount == MAX_REDIRECTS) {
                    throw new ResponseStatusException(BAD_GATEWAY, "Zbyt wiele przekierowań przy pobieraniu obrazka");
                }
                uri = parseAndValidateUri(uri.resolve(location).toString());
                continue;
            }

            if (status < 200 || status >= 300) {
                closeQuietly(response.body());
                throw new ResponseStatusException(BAD_GATEWAY, "Zdalny serwer zwrócił status " + status);
            }

            String contentTypeHeader = response.headers().firstValue("Content-Type").orElse("");
            MediaType mediaType = parseImageMediaType(contentTypeHeader);
            byte[] body = readBoundedBytes(response.body());
            return new ProxiedImage(body, mediaType);
        }

        throw new ResponseStatusException(BAD_GATEWAY, "Nie udało się pobrać obrazka");
    }

    private URI parseAndValidateUri(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new ResponseStatusException(BAD_REQUEST, "Brak parametru url");
        }

        URI uri;
        try {
            uri = URI.create(rawUrl.trim());
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(BAD_REQUEST, "Nieprawidłowy adres URL");
        }

        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
        if (!"https".equals(scheme) && !"http".equals(scheme)) {
            throw new ResponseStatusException(BAD_REQUEST, "Dozwolone są wyłącznie adresy http/https");
        }

        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new ResponseStatusException(BAD_REQUEST, "Nieprawidłowy host URL");
        }

        try {
            InetAddress[] addresses = InetAddress.getAllByName(host);
            if (addresses.length == 0) {
                throw new ResponseStatusException(BAD_REQUEST, "Nie można rozwiązać hosta");
            }
            for (InetAddress address : addresses) {
                if (isBlockedAddress(address)) {
                    throw new ResponseStatusException(BAD_REQUEST, "Niedozwolony adres docelowy");
                }
            }
        } catch (IOException ex) {
            throw new ResponseStatusException(BAD_GATEWAY, "Błąd rozwiązywania adresu docelowego");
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
            // CGNAT 100.64.0.0/10
            return first == 100 && second >= 64 && second <= 127;
        }
        if (bytes.length == 16) {
            int first = bytes[0] & 0xFF;
            // IPv6 ULA fc00::/7
            return (first & 0xFE) == 0xFC;
        }
        return false;
    }

    private MediaType parseImageMediaType(String contentTypeHeader) {
        if (contentTypeHeader == null || contentTypeHeader.isBlank()) {
            throw new ResponseStatusException(BAD_REQUEST, "Brak nagłówka Content-Type obrazka");
        }
        try {
            MediaType mediaType = MediaType.parseMediaType(contentTypeHeader);
            if (!"image".equalsIgnoreCase(mediaType.getType())) {
                throw new ResponseStatusException(BAD_REQUEST, "Docelowy zasób nie jest obrazkiem");
            }
            return mediaType;
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(BAD_REQUEST, "Nieprawidłowy typ Content-Type");
        }
    }

    private byte[] readBoundedBytes(InputStream inputStream) {
        try (InputStream in = inputStream) {
            byte[] data = in.readNBytes(MAX_IMAGE_BYTES + 1);
            if (data.length > MAX_IMAGE_BYTES) {
                throw new ResponseStatusException(CONTENT_TOO_LARGE, "Obrazek przekracza limit 2 MB");
            }
            return data;
        } catch (IOException ex) {
            throw new ResponseStatusException(BAD_GATEWAY, "Błąd odczytu strumienia obrazka", ex);
        }
    }

    private void closeQuietly(InputStream stream) {
        if (stream == null) {
            return;
        }
        try {
            stream.close();
        } catch (IOException ignored) {
        }
    }

    public record ProxiedImage(byte[] bytes, MediaType contentType) {}
}
