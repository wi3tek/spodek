package pl.backend.spodek.security;

import org.springframework.web.server.ResponseStatusException;

import javax.net.ssl.HandshakeCompletedListener;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSession;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.Socket;
import java.net.SocketAddress;
import java.net.SocketException;
import java.net.URI;
import java.util.Locale;

import static org.springframework.http.HttpStatus.BAD_GATEWAY;
import static org.springframework.http.HttpStatus.BAD_REQUEST;

/**
 * Centralna walidacja URL oraz adresów IP chroniąca przed SSRF (w tym przed DNS rebinding i IPv4-mapped IPv6).
 */
public final class SsrfGuard {

    private SsrfGuard() {}

    public static URI validateExternalHttpsUri(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new ResponseStatusException(BAD_REQUEST, "Brak parametru url");
        }

        URI uri;
        try {
            uri = URI.create(rawUrl.trim());
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(BAD_REQUEST, "Nieprawidłowy adres URL");
        }

        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
        if (!"https".equals(scheme)) {
            throw new ResponseStatusException(BAD_REQUEST, "Dozwolone są wyłącznie bezpieczne adresy HTTPS");
        }

        if (uri.getUserInfo() != null && !uri.getUserInfo().isBlank()) {
            throw new ResponseStatusException(BAD_REQUEST, "URL nie może zawierać poświadczeń");
        }

        int port = uri.getPort();
        if (port != -1 && port != 443) {
            throw new ResponseStatusException(BAD_REQUEST, "Niedozwolony port docelowy");
        }

        String host = uri.getHost();
        if (host == null || host.isBlank() || isForbiddenHostName(host)) {
            throw new ResponseStatusException(BAD_REQUEST, "Nieprawidłowy lub niedozwolony host URL");
        }

        return uri;
    }

    public static InetAddress[] resolveAndValidateAddresses(String host) {
        if (host == null || host.isBlank() || isForbiddenHostName(host)) {
            throw new ResponseStatusException(BAD_REQUEST, "Niedozwolony host docelowy");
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
            return addresses;
        } catch (ResponseStatusException ex) {
            throw ex;
        } catch (IOException ex) {
            throw new ResponseStatusException(BAD_GATEWAY, "Błąd rozwiązywania adresu docelowego");
        }
    }

    public static boolean isForbiddenHostName(String host) {
        String lower = host.trim().toLowerCase(Locale.ROOT);
        while (lower.endsWith(".")) {
            lower = lower.substring(0, lower.length() - 1);
        }
        return lower.isEmpty()
                || "localhost".equals(lower)
                || lower.endsWith(".localhost")
                || lower.endsWith(".local")
                || lower.endsWith(".internal")
                || lower.endsWith(".arpa");
    }

    public static boolean isBlockedAddress(InetAddress address) {
        if (address == null
                || address.isAnyLocalAddress()
                || address.isLoopbackAddress()
                || address.isLinkLocalAddress()
                || address.isSiteLocalAddress()
                || address.isMulticastAddress()) {
            return true;
        }

        byte[] bytes = address.getAddress();
        if (bytes.length == 4) {
            return isBlockedIpv4(bytes);
        }
        if (bytes.length == 16) {
            return isBlockedIpv6(bytes);
        }
        return true;
    }

    private static boolean isBlockedIpv4(byte[] bytes) {
        int b0 = bytes[0] & 0xFF;
        int b1 = bytes[1] & 0xFF;
        int b2 = bytes[2] & 0xFF;

        if (b0 == 0) return true;                                  // 0.0.0.0/8 (this network)
        if (b0 == 10) return true;                                 // 10.0.0.0/8
        if (b0 == 100 && b1 >= 64 && b1 <= 127) return true;       // 100.64.0.0/10 (CGNAT)
        if (b0 == 127) return true;                                // 127.0.0.0/8 (loopback)
        if (b0 == 169 && b1 == 254) return true;                   // 169.254.0.0/16 (link-local / cloud metadata)
        if (b0 == 172 && b1 >= 16 && b1 <= 31) return true;        // 172.16.0.0/12
        if (b0 == 192 && b1 == 0 && b2 == 0) return true;          // 192.0.0.0/24
        if (b0 == 192 && b1 == 0 && b2 == 2) return true;          // 192.0.2.0/24 (TEST-NET-1)
        if (b0 == 192 && b1 == 168) return true;                   // 192.168.0.0/16
        if (b0 == 198 && (b1 == 18 || b1 == 19)) return true;      // 198.18.0.0/15 (benchmarking)
        if (b0 == 198 && b1 == 51 && b2 == 100) return true;       // 198.51.100.0/24 (TEST-NET-2)
        if (b0 == 203 && b1 == 0 && b2 == 113) return true;        // 203.0.113.0/24 (TEST-NET-3)
        return b0 >= 224;                                          // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
    }

    private static boolean isBlockedIpv6(byte[] bytes) {
        int b0 = bytes[0] & 0xFF;
        int b1 = bytes[1] & 0xFF;

        if ((b0 & 0xFE) == 0xFC) return true;                      // fc00::/7 (ULA)
        if (b0 == 0xFE && (b1 & 0xC0) == 0x80) return true;        // fe80::/10 (link-local)
        if (b0 == 0xFE && (b1 & 0xC0) == 0xC0) return true;        // fec0::/10 (site-local)
        if (b0 == 0xFF) return true;                               // ff00::/8 (multicast)

        // Unspecified :: lub Loopback ::1
        boolean first12Zero = true;
        for (int i = 0; i < 12; i++) {
            if (bytes[i] != 0) {
                first12Zero = false;
                break;
            }
        }
        if (first12Zero) {
            // ::/96 (IPv4-compatible / :: / ::1)
            byte[] embeddedIpv4 = new byte[]{bytes[12], bytes[13], bytes[14], bytes[15]};
            if (isBlockedIpv4(embeddedIpv4)) {
                return true;
            }
        }

        // IPv4-mapped IPv6 ::ffff:0:0/96
        boolean isIpv4Mapped = true;
        for (int i = 0; i < 10; i++) {
            if (bytes[i] != 0) {
                isIpv4Mapped = false;
                break;
            }
        }
        if (isIpv4Mapped && (bytes[10] & 0xFF) == 0xFF && (bytes[11] & 0xFF) == 0xFF) {
            byte[] mappedIpv4 = new byte[]{bytes[12], bytes[13], bytes[14], bytes[15]};
            return isBlockedIpv4(mappedIpv4);
        }

        // NAT64 64:ff9b::/96
        if (b0 == 0x00 && b1 == 0x64 && (bytes[2] & 0xFF) == 0xFF && (bytes[3] & 0xFF) == 0x9B) {
            return true;
        }
        // Discard 100::/64
        if (b0 == 0x01 && b1 == 0x00 && bytes[2] == 0 && bytes[3] == 0
                && bytes[4] == 0 && bytes[5] == 0 && bytes[6] == 0 && bytes[7] == 0) {
            return true;
        }
        // Documentation 2001:db8::/32
        return b0 == 0x20 && b1 == 0x01 && (bytes[2] & 0xFF) == 0x0D && (bytes[3] & 0xFF) == 0xB8;
    }

    public static HttpsURLConnection openPinnedHttpsConnection(URI uri, InetAddress pinnedAddress, int timeoutMs) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) uri.toURL().openConnection(Proxy.NO_PROXY);
        connection.setSSLSocketFactory(new PinnedAddressSSLSocketFactory(uri.getHost(), pinnedAddress, timeoutMs));
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(timeoutMs);
        connection.setReadTimeout(timeoutMs);
        connection.setRequestMethod("GET");
        return connection;
    }

    /**
     * Wiąże połączenie TLS bezpośrednio ze wcześniej zwalidowanym adresem IP, eliminując DNS rebinding (TOCTOU).
     */
    private static final class PinnedAddressSSLSocketFactory extends SSLSocketFactory {

        private final SSLSocketFactory delegate = (SSLSocketFactory) SSLSocketFactory.getDefault();
        private final String expectedHost;
        private final InetAddress pinnedAddress;
        private final int timeoutMs;

        private PinnedAddressSSLSocketFactory(String expectedHost, InetAddress pinnedAddress, int timeoutMs) {
            this.expectedHost = expectedHost;
            this.pinnedAddress = pinnedAddress;
            this.timeoutMs = timeoutMs;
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
            plain.connect(new InetSocketAddress(pinnedAddress, port), timeoutMs);
            return delegate.createSocket(plain, host, port, true);
        }

        @Override
        public Socket createSocket(String host, int port, InetAddress localHost, int localPort) throws IOException {
            assertSameHost(host);
            Socket plain = new Socket();
            plain.bind(new InetSocketAddress(localHost, localPort));
            plain.connect(new InetSocketAddress(pinnedAddress, port), timeoutMs);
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
