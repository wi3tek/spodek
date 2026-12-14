package pl.backend.spodek.service;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import pl.backend.spodek.security.SsrfGuard;

import javax.net.ssl.HttpsURLConnection;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

import static org.springframework.http.HttpStatus.BAD_GATEWAY;
import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.CONTENT_TOO_LARGE;

@Service
public class LogoProxyService {

    private static final int MAX_IMAGE_BYTES = 2 * 1024 * 1024;
    private static final int MAX_REDIRECTS = 3;
    private static final int TIMEOUT_MS = 5000;
    private static final Set<String> ALLOWED_IMAGE_SUBTYPES = Set.of(
            "png", "jpeg", "jpg", "webp", "gif", "bmp", "avif", "x-icon", "vnd.microsoft.icon", "svg+xml"
    );
    private static final Pattern UNSAFE_SVG_PATTERN = Pattern.compile(
            "(?i)<\\s*(script|foreignobject)\\b|javascript\\s*:|\\bon[a-z]+\\s*="
    );

    public ProxiedImage fetchImage(String rawUrl) {
        URI uri = SsrfGuard.validateExternalHttpsUri(rawUrl);

        for (int redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
            InetAddress[] addresses = SsrfGuard.resolveAndValidateAddresses(uri.getHost());
            InetAddress pinnedAddress = addresses[0];

            HttpsURLConnection connection = null;
            try {
                connection = openPinnedHttpsConnection(uri, pinnedAddress);
                int status = connection.getResponseCode();

                if (status >= 300 && status < 400) {
                    String location = connection.getHeaderField("Location");
                    if (location == null || location.isBlank() || redirectCount == MAX_REDIRECTS) {
                        throw new ResponseStatusException(BAD_GATEWAY, "Zbyt wiele przekierowań przy pobieraniu obrazka");
                    }
                    uri = SsrfGuard.validateExternalHttpsUri(uri.resolve(location).toString());
                    continue;
                }

                if (status < 200 || status >= 300) {
                    throw new ResponseStatusException(BAD_GATEWAY, "Zdalny serwer zwrócił status " + status);
                }

                long contentLength = connection.getContentLengthLong();
                if (contentLength > MAX_IMAGE_BYTES) {
                    throw new ResponseStatusException(CONTENT_TOO_LARGE, "Obrazek przekracza limit 2 MB");
                }

                MediaType mediaType = parseImageMediaType(connection.getContentType());
                byte[] body = readBoundedBytes(connection.getInputStream());
                if (body.length == 0) {
                    throw new ResponseStatusException(BAD_GATEWAY, "Zdalny serwer zwrócił pusty obrazek");
                }
                if ("svg+xml".equalsIgnoreCase(mediaType.getSubtype())) {
                    validateSafeSvg(body);
                }
                return new ProxiedImage(body, mediaType);
            } catch (ResponseStatusException ex) {
                throw ex;
            } catch (IOException ex) {
                throw new ResponseStatusException(BAD_GATEWAY, "Nie udało się pobrać obrazka ze źródła", ex);
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
            }
        }

        throw new ResponseStatusException(BAD_GATEWAY, "Nie udało się pobrać obrazka");
    }

    private HttpsURLConnection openPinnedHttpsConnection(URI uri, InetAddress pinnedAddress) throws IOException {
        HttpsURLConnection connection = SsrfGuard.openPinnedHttpsConnection(uri, pinnedAddress, TIMEOUT_MS);
        connection.setRequestProperty("User-Agent", "SpodaFC-LogoScanner/1.0");
        connection.setRequestProperty("Accept", "image/*");
        return connection;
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
            String subtype = mediaType.getSubtype().toLowerCase(Locale.ROOT);
            if (!ALLOWED_IMAGE_SUBTYPES.contains(subtype)) {
                throw new ResponseStatusException(BAD_REQUEST, "Nieobsługiwany typ obrazka");
            }
            return new MediaType("image", subtype);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(BAD_REQUEST, "Nieprawidłowy typ Content-Type");
        }
    }

    private void validateSafeSvg(byte[] body) {
        String svgText = new String(body, StandardCharsets.UTF_8);
        if (UNSAFE_SVG_PATTERN.matcher(svgText).find()) {
            throw new ResponseStatusException(BAD_REQUEST, "Plik SVG zawiera niedozwolone elementy aktywne");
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

    public record ProxiedImage(byte[] bytes, MediaType contentType) {}
}
