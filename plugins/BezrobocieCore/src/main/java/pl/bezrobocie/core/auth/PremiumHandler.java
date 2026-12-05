package pl.bezrobocie.core.auth;

import com.github.retrooper.packetevents.PacketEvents;
import com.github.retrooper.packetevents.event.PacketListenerAbstract;
import com.github.retrooper.packetevents.event.PacketListenerCommon;
import com.github.retrooper.packetevents.event.PacketListenerPriority;
import com.github.retrooper.packetevents.event.PacketReceiveEvent;
import com.github.retrooper.packetevents.protocol.packettype.PacketType;
import com.github.retrooper.packetevents.protocol.player.User;
import com.github.retrooper.packetevents.wrapper.login.client.WrapperLoginClientEncryptionResponse;
import com.github.retrooper.packetevents.wrapper.login.client.WrapperLoginClientLoginStart;
import com.github.retrooper.packetevents.wrapper.login.server.WrapperLoginServerDisconnect;
import com.github.retrooper.packetevents.wrapper.login.server.WrapperLoginServerEncryptionRequest;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import io.netty.channel.Channel;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.IvParameterSpec;
import java.lang.reflect.Method;
import java.math.BigInteger;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Arrays;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.logging.Level;

/**
 * Online-mode verification for players who enabled /premium on an offline-mode server.
 * <p>
 * Flow: intercept LoginStart → send our own EncryptionRequest → on EncryptionResponse verify the
 * session with Mojang (hasJoined) → enable encryption on the connection → replay the original
 * LoginStart so the server continues its normal (offline) login. Players that are not premium are
 * not touched at all.
 */
public final class PremiumHandler extends PacketListenerAbstract {
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    private final BezrobocieCore plugin;
    private final KeyPair keys;
    private final SecureRandom random = new SecureRandom();
    private final Map<User, Pending> pending = new ConcurrentHashMap<>();
    private PacketListenerCommon registered;

    private static final class Pending {
        final String name;
        final UUID uuid;
        final byte[] token;
        volatile boolean replaying;
        Pending(String name, UUID uuid, byte[] token) { this.name = name; this.uuid = uuid; this.token = token; }
    }

    public PremiumHandler(BezrobocieCore plugin) throws Exception {
        super(PacketListenerPriority.LOWEST);
        this.plugin = plugin;
        KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA");
        gen.initialize(1024);
        keys = gen.generateKeyPair();
    }

    public void register() { registered = PacketEvents.getAPI().getEventManager().registerListener(this); }

    public void unregister() {
        if (registered != null) PacketEvents.getAPI().getEventManager().unregisterListener(registered);
    }

    @Override
    public void onPacketReceive(PacketReceiveEvent e) {
        if (e.getPacketType() == PacketType.Login.Client.LOGIN_START) onLoginStart(e);
        else if (e.getPacketType() == PacketType.Login.Client.ENCRYPTION_RESPONSE) onEncryptionResponse(e);
    }

    private void onLoginStart(PacketReceiveEvent e) {
        User user = e.getUser();
        Pending existing = pending.get(user);
        if (existing != null && existing.replaying) {
            pending.remove(user); // our own replay, let it through
            return;
        }
        WrapperLoginClientLoginStart start = new WrapperLoginClientLoginStart(e);
        String name = start.getUsername();
        if (!plugin.auth().isPremiumName(name)) return;
        e.setCancelled(true);
        byte[] token = new byte[4];
        random.nextBytes(token);
        pending.put(user, new Pending(name, start.getPlayerUUID().orElse(null), token));
        user.sendPacket(new WrapperLoginServerEncryptionRequest("", keys.getPublic(), token, true));
    }

    private void onEncryptionResponse(PacketReceiveEvent e) {
        User user = e.getUser();
        Pending p = pending.get(user);
        if (p == null) return; // not ours — vanilla handles it (online-mode servers)
        e.setCancelled(true);
        WrapperLoginClientEncryptionResponse res = new WrapperLoginClientEncryptionResponse(e);
        SecretKey secret;
        try {
            Cipher rsa = Cipher.getInstance("RSA/ECB/PKCS1Padding");
            rsa.init(Cipher.DECRYPT_MODE, keys.getPrivate());
            byte[] token = res.getEncryptedVerifyToken().map(t -> {
                try { return rsa.doFinal(t); } catch (Exception ex) { return null; }
            }).orElse(null);
            if (token == null || !Arrays.equals(token, p.token)) {
                fail(user, null);
                return;
            }
            secret = res.getSecretKey(keys.getPrivate());
        } catch (Exception ex) {
            fail(user, null);
            return;
        }
        String serverHash;
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-1");
            sha.update("".getBytes(StandardCharsets.ISO_8859_1));
            sha.update(secret.getEncoded());
            sha.update(keys.getPublic().getEncoded());
            serverHash = new BigInteger(sha.digest()).toString(16);
        } catch (Exception ex) {
            fail(user, secret);
            return;
        }
        String url = "https://sessionserver.mojang.com/session/minecraft/hasJoined?username=" + URLEncoder.encode(p.name, StandardCharsets.UTF_8) + "&serverId=" + serverHash;
        HttpRequest req = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(10)).GET().build();
        HTTP.sendAsync(req, HttpResponse.BodyHandlers.ofString()).whenComplete((r, err) -> {
            boolean ok = false;
            if (err == null && r.statusCode() == 200 && !r.body().isBlank()) {
                try {
                    JsonObject o = JsonParser.parseString(r.body()).getAsJsonObject();
                    ok = o.get("name").getAsString().equalsIgnoreCase(p.name);
                } catch (Exception ignored) {}
            }
            Channel ch = (Channel) user.getChannel();
            boolean verified = ok;
            ch.eventLoop().execute(() -> {
                if (!ch.isActive()) { pending.remove(user); return; }
                if (!verified) { fail(user, secret); return; }
                try {
                    enableEncryption(ch, secret);
                } catch (Exception ex) {
                    plugin.getLogger().log(Level.WARNING, "Nie udało się włączyć szyfrowania dla " + p.name, ex);
                    pending.remove(user);
                    user.closeConnection();
                    return;
                }
                plugin.auth().markPremiumVerified(p.name);
                p.replaying = true;
                user.receivePacketSilently(new WrapperLoginClientLoginStart(user.getClientVersion(), p.name, null, p.uuid));
            });
        });
    }

    private void fail(User user, SecretKey secret) {
        pending.remove(user);
        try {
            Channel ch = (Channel) user.getChannel();
            if (secret != null) enableEncryption(ch, secret);
            user.sendPacket(new WrapperLoginServerDisconnect(Msg.get("auth.premium-failed")));
        } catch (Exception ignored) {}
        user.closeConnection();
    }

    /** Calls Connection#setupEncryption (Paper) or Connection#setEncryptionKey (vanilla) reflectively. */
    private static void enableEncryption(Channel ch, SecretKey key) throws Exception {
        Object connection = ch.pipeline().get("packet_handler");
        if (connection == null) throw new IllegalStateException("packet_handler not found");
        Class<?> c = connection.getClass();
        for (Method m : c.getMethods()) {
            if (m.getName().equals("setupEncryption") && m.getParameterCount() == 1 && m.getParameterTypes()[0] == SecretKey.class) {
                m.invoke(connection, key);
                return;
            }
        }
        Method m = c.getMethod("setEncryptionKey", Cipher.class, Cipher.class);
        Cipher dec = Cipher.getInstance("AES/CFB8/NoPadding");
        dec.init(Cipher.DECRYPT_MODE, key, new IvParameterSpec(key.getEncoded()));
        Cipher enc = Cipher.getInstance("AES/CFB8/NoPadding");
        enc.init(Cipher.ENCRYPT_MODE, key, new IvParameterSpec(key.getEncoded()));
        m.invoke(connection, dec, enc);
    }
}
