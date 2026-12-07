package pl.backend.spodek.service;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import pl.backend.spodek.security.SsrfGuard;

import javax.net.ssl.HandshakeCompletedListener;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSession;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.Socket;
import java.net.SocketAddress;
import java.net.SocketException;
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
        HttpsURLConnection connection = (HttpsURLConnection) uri.toURL().openConnection(Proxy.NO_PROXY);
        connection.setSSLSocketFactory(new PinnedAddressSSLSocketFactory(uri.getHost(), pinnedAddress));
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(TIMEOUT_MS);
        connection.setReadTimeout(TIMEOUT_MS);
        connection.setRequestMethod("GET");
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

    /**
     * Wiąże połączenie TLS bezpośrednio ze wcześniej zwalidowanym adresem IP, eliminując DNS rebinding (TOCTOU).
     */
    private static final class PinnedAddressSSLSocketFactory extends SSLSocketFactory {

        private final SSLSocketFactory delegate = (SSLSocketFactory) SSLSocketFactory.getDefault();
        private final String expectedHost;
        private final InetAddress pinnedAddress;

        private PinnedAddressSSLSocketFactory(String expectedHost, InetAddress pinnedAddress) {
            this.expectedHost = expectedHost;
            this.pinnedAddress = pinnedAddress;
        }

        @Override
        public String[] getDefaultCipherSuites() {
            return delegate.getDefaultCipherSuites();
        }

        @Override
        public String[] getSupportedCipherSuites() {
            return delegate.getSupportedCipherSuites();
        }

        @Override
        public Socket createSocket() throws IOException {
            return new PinnedSSLSocket((SSLSocket) delegate.createSocket(), expectedHost, pinnedAddress);
        }

        @Override
        public Socket createSocket(Socket s, String host, int port, boolean autoClose) throws IOException {
            assertSameHost(host);
            return delegate.createSocket(s, host, port, autoClose);
        }

        @Override
        public Socket createSocket(String host, int port) throws IOException {
            assertSameHost(host);
            Socket plain = new Socket();
            plain.connect(new InetSocketAddress(pinnedAddress, port), TIMEOUT_MS);
            return delegate.createSocket(plain, host, port, true);
        }

        @Override
        public Socket createSocket(String host, int port, InetAddress localHost, int localPort) throws IOException {
            assertSameHost(host);
            Socket plain = new Socket();
            plain.bind(new InetSocketAddress(localHost, localPort));
            plain.connect(new InetSocketAddress(pinnedAddress, port), TIMEOUT_MS);
            return delegate.createSocket(plain, host, port, true);
        }

        @Override
        public Socket createSocket(InetAddress host, int port) throws IOException {
            return delegate.createSocket(pinnedAddress, port);
        }

        @Override
        public Socket createSocket(InetAddress address, int port, InetAddress localAddress, int localPort) throws IOException {
            return delegate.createSocket(pinnedAddress, port, localAddress, localPort);
        }

        private void assertSameHost(String host) throws IOException {
            if (host == null || !host.equalsIgnoreCase(expectedHost)) {
                throw new IOException("Niespójny host połączenia TLS");
            }
        }
    }

    private static final class PinnedSSLSocket extends SSLSocket {

        private final SSLSocket delegate;
        private final String expectedHost;
        private final InetAddress pinnedAddress;

        private PinnedSSLSocket(SSLSocket delegate, String expectedHost, InetAddress pinnedAddress) {
            this.delegate = delegate;
            this.expectedHost = expectedHost;
            this.pinnedAddress = pinnedAddress;
        }

        @Override
        public void connect(SocketAddress endpoint) throws IOException {
            connect(endpoint, 0);
        }

        @Override
        public void connect(SocketAddress endpoint, int timeout) throws IOException {
            if (!(endpoint instanceof InetSocketAddress isa)) {
                throw new IOException("Nieobsługiwany typ adresu docelowego");
            }
            if (isa.getHostString() != null && !isa.getHostString().equalsIgnoreCase(expectedHost)) {
                throw new IOException("Niespójny host połączenia");
            }
            delegate.connect(new InetSocketAddress(pinnedAddress, isa.getPort()), timeout);
        }

        @Override public void bind(SocketAddress bindpoint) throws IOException { delegate.bind(bindpoint); }
        @Override public InetAddress getInetAddress() { return delegate.getInetAddress(); }
        @Override public InetAddress getLocalAddress() { return delegate.getLocalAddress(); }
        @Override public int getPort() { return delegate.getPort(); }
        @Override public int getLocalPort() { return delegate.getLocalPort(); }
        @Override public SocketAddress getRemoteSocketAddress() { return delegate.getRemoteSocketAddress(); }
        @Override public SocketAddress getLocalSocketAddress() { return delegate.getLocalSocketAddress(); }
        @Override public java.io.InputStream getInputStream() throws IOException { return delegate.getInputStream(); }
        @Override public java.io.OutputStream getOutputStream() throws IOException { return delegate.getOutputStream(); }
        @Override public void setSoTimeout(int timeout) throws SocketException { delegate.setSoTimeout(timeout); }
        @Override public int getSoTimeout() throws SocketException { return delegate.getSoTimeout(); }
        @Override public void setTcpNoDelay(boolean on) throws SocketException { delegate.setTcpNoDelay(on); }
        @Override public boolean getTcpNoDelay() throws SocketException { return delegate.getTcpNoDelay(); }
        @Override public synchronized void close() throws IOException { delegate.close(); }
        @Override public boolean isConnected() { return delegate.isConnected(); }
        @Override public boolean isBound() { return delegate.isBound(); }
        @Override public boolean isClosed() { return delegate.isClosed(); }
        @Override public SSLParameters getSSLParameters() { return delegate.getSSLParameters(); }
        @Override public void setSSLParameters(SSLParameters params) { delegate.setSSLParameters(params); }
        @Override public String[] getSupportedCipherSuites() { return delegate.getSupportedCipherSuites(); }
        @Override public String[] getEnabledCipherSuites() { return delegate.getEnabledCipherSuites(); }
        @Override public void setEnabledCipherSuites(String[] suites) { delegate.setEnabledCipherSuites(suites); }
        @Override public String[] getSupportedProtocols() { return delegate.getSupportedProtocols(); }
        @Override public String[] getEnabledProtocols() { return delegate.getEnabledProtocols(); }
        @Override public void setEnabledProtocols(String[] protocols) { delegate.setEnabledProtocols(protocols); }
        @Override public SSLSession getSession() { return delegate.getSession(); }
        @Override public SSLSession getHandshakeSession() { return delegate.getHandshakeSession(); }
        @Override public void addHandshakeCompletedListener(HandshakeCompletedListener l) { delegate.addHandshakeCompletedListener(l); }
        @Override public void removeHandshakeCompletedListener(HandshakeCompletedListener l) { delegate.removeHandshakeCompletedListener(l); }
        @Override public void startHandshake() throws IOException { delegate.startHandshake(); }
        @Override public void setUseClientMode(boolean mode) { delegate.setUseClientMode(mode); }
        @Override public boolean getUseClientMode() { return delegate.getUseClientMode(); }
        @Override public void setNeedClientAuth(boolean need) { delegate.setNeedClientAuth(need); }
        @Override public boolean getNeedClientAuth() { return delegate.getNeedClientAuth(); }
        @Override public void setWantClientAuth(boolean want) { delegate.setWantClientAuth(want); }
        @Override public boolean getWantClientAuth() { return delegate.getWantClientAuth(); }
        @Override public void setEnableSessionCreation(boolean flag) { delegate.setEnableSessionCreation(flag); }
        @Override public boolean getEnableSessionCreation() { return delegate.getEnableSessionCreation(); }
    }
}
