package com.shadowronin.duel;

import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Zero-dependency LAN TCP multiplayer plugin for Redshift.
 * Works completely offline over same Wi-Fi or Android Mobile Hotspot
 * without WebView mixed-content restrictions or external Maven libraries.
 */
@CapacitorPlugin(name = "LanMultiplayer")
public class LanMultiplayerPlugin extends Plugin {
    private static final String TAG = "LanMultiplayer";
    private static final int DEFAULT_PORT = 18888;

    private volatile ServerSocket serverSocket;
    private volatile Socket activeSocket;
    private volatile BufferedWriter activeWriter;
    private volatile boolean running = false;
    private ExecutorService acceptExecutor;
    private ExecutorService ioExecutor;
    private ExecutorService sendExecutor;

    @PluginMethod
    public void getLocalInfo(PluginCall call) {
        List<String> ips = discoverLocalIpv4Addresses();
        String primary = ips.isEmpty() ? "" : ips.get(0);
        JSArray arr = new JSArray();
        for (String ip : ips) {
            arr.put(ip);
        }
        JSObject ret = new JSObject();
        ret.put("ip", primary);
        ret.put("allIps", arr);
        ret.put("port", DEFAULT_PORT);
        call.resolve(ret);
    }

    @PluginMethod
    public void host(PluginCall call) {
        int port = call.getInt("port", DEFAULT_PORT);
        cleanupSockets();

        List<String> ips = discoverLocalIpv4Addresses();
        String primary = ips.isEmpty() ? "192.168.43.1" : ips.get(0);
        JSArray arr = new JSArray();
        for (String ip : ips) {
            arr.put(ip);
        }

        try {
            ServerSocket ss = new ServerSocket();
            ss.setReuseAddress(true);
            ss.bind(new InetSocketAddress(port));
            serverSocket = ss;
            running = true;

            ensureExecutors();
            acceptExecutor.execute(() -> {
                while (running && serverSocket != null && !serverSocket.isClosed()) {
                    try {
                        Socket client = serverSocket.accept();
                        if (!running) {
                            client.close();
                            break;
                        }
                        configureSocket(client);
                        // Replace previous guest cleanly if a reconnect happens
                        closeActiveSocket();
                        activeSocket = client;
                        activeWriter = new BufferedWriter(
                            new OutputStreamWriter(client.getOutputStream(), StandardCharsets.UTF_8)
                        );
                        String remoteIp = client.getInetAddress() != null
                            ? client.getInetAddress().getHostAddress()
                            : "peer";
                        JSObject ev = new JSObject();
                        ev.put("type", "peerConnected");
                        ev.put("host", remoteIp);
                        notifyListeners("lanEvent", ev);

                        startReaderLoop(client, "peerDisconnected");
                    } catch (IOException e) {
                        if (running) {
                            Log.w(TAG, "Accept error: " + e.getMessage());
                        }
                        break;
                    }
                }
            });

            JSObject ret = new JSObject();
            ret.put("ip", primary);
            ret.put("allIps", arr);
            ret.put("port", port);
            call.resolve(ret);
        } catch (IOException e) {
            cleanupSockets();
            call.reject("Could not start LAN host: " + e.getMessage());
        }
    }

    @PluginMethod
    public void connect(PluginCall call) {
        String host = call.getString("host", "").trim();
        int port = call.getInt("port", DEFAULT_PORT);
        int timeoutMs = call.getInt("timeoutMs", 5000);

        if (host.isEmpty()) {
            call.reject("Invalid host address");
            return;
        }

        cleanupSockets();
        ensureExecutors();
        running = true;

        ioExecutor.execute(() -> {
            try {
                Socket socket = new Socket();
                socket.connect(new InetSocketAddress(host, port), timeoutMs);
                configureSocket(socket);
                activeSocket = socket;
                activeWriter = new BufferedWriter(
                    new OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8)
                );

                JSObject connectedEv = new JSObject();
                connectedEv.put("type", "connected");
                connectedEv.put("host", host);
                connectedEv.put("port", port);
                notifyListeners("lanEvent", connectedEv);

                JSObject ret = new JSObject();
                ret.put("connected", true);
                ret.put("host", host);
                ret.put("port", port);
                call.resolve(ret);

                startReaderLoop(socket, "disconnected");
            } catch (IOException e) {
                running = false;
                cleanupSockets();
                call.reject("Connection failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void send(PluginCall call) {
        String payload = call.getString("payload", "");
        BufferedWriter writer = activeWriter;
        if (writer == null || payload.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("sent", false);
            call.resolve(ret);
            return;
        }
        ensureExecutors();
        sendExecutor.execute(() -> {
            try {
                synchronized (this) {
                    if (activeWriter != null) {
                        activeWriter.write(payload);
                        activeWriter.newLine();
                        activeWriter.flush();
                    }
                }
            } catch (IOException e) {
                Log.w(TAG, "Send failed: " + e.getMessage());
                closeActiveSocket();
                JSObject ev = new JSObject();
                ev.put("type", "disconnected");
                notifyListeners("lanEvent", ev);
            }
        });
        JSObject ret = new JSObject();
        ret.put("sent", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        cleanupSockets();
        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @Override
    protected void handleOnDestroy() {
        cleanupSockets();
        if (acceptExecutor != null) acceptExecutor.shutdownNow();
        if (ioExecutor != null) ioExecutor.shutdownNow();
        if (sendExecutor != null) sendExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    private void startReaderLoop(Socket socket, String disconnectEventType) {
        ensureExecutors();
        ioExecutor.execute(() -> {
            try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8)
            )) {
                String line;
                while (running && !socket.isClosed() && (line = reader.readLine()) != null) {
                    if (!line.isEmpty()) {
                        JSObject ev = new JSObject();
                        ev.put("type", "message");
                        ev.put("data", line);
                        notifyListeners("lanEvent", ev);
                    }
                }
            } catch (IOException ignored) {
                // Socket closed or peer left
            } finally {
                if (activeSocket == socket) {
                    closeActiveSocket();
                    JSObject ev = new JSObject();
                    ev.put("type", disconnectEventType);
                    notifyListeners("lanEvent", ev);
                }
            }
        });
    }

    private void configureSocket(Socket socket) throws IOException {
        socket.setTcpNoDelay(true);
        socket.setKeepAlive(true);
        socket.setSoTimeout(0);
    }

    private synchronized void ensureExecutors() {
        if (acceptExecutor == null || acceptExecutor.isShutdown()) {
            acceptExecutor = Executors.newSingleThreadExecutor();
        }
        if (ioExecutor == null || ioExecutor.isShutdown()) {
            ioExecutor = Executors.newCachedThreadPool();
        }
        if (sendExecutor == null || sendExecutor.isShutdown()) {
            sendExecutor = Executors.newSingleThreadExecutor();
        }
    }

    private synchronized void closeActiveSocket() {
        if (activeWriter != null) {
            try {
                activeWriter.close();
            } catch (IOException ignored) {}
            activeWriter = null;
        }
        if (activeSocket != null) {
            try {
                activeSocket.close();
            } catch (IOException ignored) {}
            activeSocket = null;
        }
    }

    private synchronized void cleanupSockets() {
        running = false;
        closeActiveSocket();
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (IOException ignored) {}
            serverSocket = null;
        }
    }

    private List<String> discoverLocalIpv4Addresses() {
        List<IpCandidate> candidates = new ArrayList<>();
        try {
            for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!nif.isUp() || nif.isLoopback() || nif.isVirtual()) {
                    continue;
                }
                String name = nif.getName().toLowerCase();
                for (InetAddress addr : Collections.list(nif.getInetAddresses())) {
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                        String ip = addr.getHostAddress();
                        if (ip == null || ip.startsWith("169.254.")) continue;
                        int score = scoreInterface(name, ip);
                        if (score > 0) {
                            candidates.add(new IpCandidate(ip, score));
                        }
                    }
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "IP discovery error: " + e.getMessage());
        }

        candidates.sort(Comparator.comparingInt((IpCandidate c) -> c.score).reversed());
        List<String> result = new ArrayList<>();
        for (IpCandidate c : candidates) {
            if (!result.contains(c.ip)) {
                result.add(c.ip);
            }
        }
        return result;
    }

    private int scoreInterface(String name, String ip) {
        if (!isPrivateIpv4(ip)) return 0;
        int score = 10;
        // Prefer Android mobile hotspot & Wi-Fi tethering subnets
        if (name.contains("ap") || name.contains("swlan") || name.contains("softap") || name.contains("tether")) {
            score += 60;
        } else if (name.equals("wlan1") || name.startsWith("rndis")) {
            score += 55;
        } else if (name.startsWith("wlan") || name.startsWith("wifi")) {
            score += 40;
        } else if (name.startsWith("eth")) {
            score += 25;
        }
        if (ip.startsWith("192.168.43.") || ip.startsWith("192.168.137.") || ip.startsWith("192.168.234.")) {
            score += 30;
        } else if (ip.startsWith("192.168.")) {
            score += 15;
        } else if (ip.startsWith("10.")) {
            score += 8;
        }
        return score;
    }

    private boolean isPrivateIpv4(String ip) {
        return ip.startsWith("192.168.") || ip.startsWith("10.") || ip.matches("^172\\.(1[6-9]|2[0-9]|3[0-1])\\..*");
    }

    private static class IpCandidate {
        final String ip;
        final int score;
        IpCandidate(String ip, int score) {
            this.ip = ip;
            this.score = score;
        }
    }
}
