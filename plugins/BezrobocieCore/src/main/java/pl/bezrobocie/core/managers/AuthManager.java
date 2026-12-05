package pl.bezrobocie.core.managers;

import net.kyori.adventure.title.Title;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.entity.Player;
import org.bukkit.potion.PotionEffect;
import org.bukkit.potion.PotionEffectType;
import org.bukkit.scheduler.BukkitTask;
import org.mindrot.jbcrypt.BCrypt;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.models.UserData;
import pl.bezrobocie.core.utils.Msg;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;

/** Registration, login, IP sessions, session lock and the /premium opt-in. */
public final class AuthManager {
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    private final BezrobocieCore plugin;
    private final Map<String, UserData> users = new ConcurrentHashMap<>();
    private final Set<UUID> loggedIn = ConcurrentHashMap.newKeySet();
    private final Map<UUID, Integer> attempts = new ConcurrentHashMap<>();
    private final Map<UUID, BukkitTask> reminders = new ConcurrentHashMap<>();
    private final Map<UUID, Location> hiddenLocation = new ConcurrentHashMap<>();
    private final Map<UUID, Long> premiumConfirm = new ConcurrentHashMap<>();
    private final Set<UUID> busy = ConcurrentHashMap.newKeySet();
    /** Lower-case names with premium enabled (read from the netty thread). */
    private final Set<String> premiumNames = ConcurrentHashMap.newKeySet();
    /** Lower-case names that passed the premium handshake and are about to join. */
    private final Set<String> premiumVerified = ConcurrentHashMap.newKeySet();

    public AuthManager(BezrobocieCore plugin) {
        this.plugin = plugin;
        plugin.db().query("SELECT name_lower FROM users WHERE premium = 1", rs -> {
            while (rs.next()) premiumNames.add(rs.getString(1));
            return null;
        });
    }

    private ConfigurationSection cfg() { return plugin.getConfig().getConfigurationSection("auth"); }

    // ------------------------------------------------------------ data
    private static UserData read(java.sql.ResultSet rs, String name) throws java.sql.SQLException {
        UserData u = new UserData(name);
        if (rs.next()) {
            u.name = rs.getString("name");
            u.uuid = rs.getString("uuid");
            u.passwordHash = rs.getString("password");
            u.premium = rs.getInt("premium") == 1;
            u.lastIp = rs.getString("last_ip");
            u.registered = rs.getLong("registered");
            u.lastLogin = rs.getLong("last_login");
            u.kills = rs.getInt("kills");
            u.deaths = rs.getInt("deaths");
        }
        return u;
    }

    /** Blocking load — only call off the main thread (e.g. AsyncPlayerPreLoginEvent). */
    public UserData loadSync(String name) {
        UserData u = plugin.db().querySync("SELECT * FROM users WHERE name_lower = ?", rs -> read(rs, name), name.toLowerCase());
        users.put(u.nameLower, u);
        return u;
    }

    public CompletableFuture<UserData> lookup(String name) {
        UserData cached = users.get(name.toLowerCase());
        if (cached != null) return CompletableFuture.completedFuture(cached);
        return plugin.db().query("SELECT * FROM users WHERE name_lower = ?", rs -> read(rs, name), name.toLowerCase());
    }

    public UserData user(Player p) {
        return users.computeIfAbsent(p.getName().toLowerCase(), k -> new UserData(p.getName()));
    }

    public UserData cached(String name) { return users.get(name.toLowerCase()); }

    public boolean isLoggedIn(Player p) { return loggedIn.contains(p.getUniqueId()); }

    public boolean isPremiumName(String name) { return premiumNames.contains(name.toLowerCase()); }

    public void markPremiumVerified(String name) { premiumVerified.add(name.toLowerCase()); }

    // ------------------------------------------------------------ join / quit
    public void onJoin(Player p) {
        UserData u = user(p);
        String ip = p.getAddress() != null ? p.getAddress().getAddress().getHostAddress() : "";
        if (u.premium && premiumVerified.remove(u.nameLower)) {
            login(p, "auth.premium-login");
            return;
        }
        long sessionMs = cfg().getLong("session-minutes", 30) * 60_000L;
        if (u.registered() && sessionMs > 0 && ip.equals(u.lastIp) && System.currentTimeMillis() - u.lastLogin < sessionMs && !u.premium) {
            login(p, "auth.session-login");
            return;
        }
        startAuth(p, u.registered());
    }

    private void startAuth(Player p, boolean registered) {
        loggedIn.remove(p.getUniqueId());
        attempts.remove(p.getUniqueId());
        if (cfg().getBoolean("blind-unauthenticated", true)) {
            p.addPotionEffect(new PotionEffect(PotionEffectType.BLINDNESS, PotionEffect.INFINITE_DURATION, 1, false, false, false));
            p.addPotionEffect(new PotionEffect(PotionEffectType.SLOWNESS, PotionEffect.INFINITE_DURATION, 5, false, false, false));
        }
        if (cfg().getBoolean("teleport-unauthenticated-to-spawn", true)) {
            Location spawn = plugin.locations().spawn();
            if (spawn != null) {
                hiddenLocation.put(p.getUniqueId(), p.getLocation());
                p.teleportAsync(spawn);
            }
        }
        String title = registered ? "auth.login-title" : "auth.register-title";
        String sub = registered ? "auth.login-subtitle" : "auth.register-subtitle";
        String reminder = registered ? "auth.login-reminder" : "auth.register-reminder";
        int timeout = cfg().getInt("timeout", 60);
        long start = System.currentTimeMillis();
        BukkitTask old = reminders.put(p.getUniqueId(), Bukkit.getScheduler().runTaskTimer(plugin, () -> {
            if (!p.isOnline() || isLoggedIn(p)) { cancelReminder(p.getUniqueId()); return; }
            long left = timeout - (System.currentTimeMillis() - start) / 1000;
            if (left <= 0) {
                cancelReminder(p.getUniqueId());
                p.kick(Msg.get("auth.timeout"));
                return;
            }
            p.showTitle(Title.title(Msg.get(title), Msg.get(sub), Title.Times.times(Duration.ZERO, Duration.ofSeconds(3), Duration.ofMillis(500))));
            Msg.send(p, reminder);
            p.sendActionBar(Msg.parse("<gray>Pozostało <white>" + left + "s"));
        }, 10L, 100L));
        if (old != null) old.cancel();
    }

    private void cancelReminder(UUID id) {
        BukkitTask t = reminders.remove(id);
        if (t != null) t.cancel();
    }

    public void login(Player p, String messagePath) {
        UUID id = p.getUniqueId();
        loggedIn.add(id);
        attempts.remove(id);
        cancelReminder(id);
        p.removePotionEffect(PotionEffectType.BLINDNESS);
        p.removePotionEffect(PotionEffectType.SLOWNESS);
        p.clearTitle();
        Location back = hiddenLocation.remove(id);
        if (back != null) p.teleportAsync(back);
        UserData u = user(p);
        u.lastIp = p.getAddress() != null ? p.getAddress().getAddress().getHostAddress() : "";
        u.lastLogin = System.currentTimeMillis();
        u.uuid = id.toString();
        u.name = p.getName();
        if (u.registered()) {
            plugin.db().update("UPDATE users SET last_ip = ?, last_login = ?, uuid = ?, name = ? WHERE name_lower = ?", u.lastIp, u.lastLogin, u.uuid, u.name, u.nameLower);
        }
        if (messagePath != null) Msg.send(p, messagePath);
        plugin.market().notifyPayouts(p);
        plugin.crates().notifyPending(p);
    }

    public void forceLogin(Player p, boolean message) {
        if (!users.containsKey(p.getName().toLowerCase())) {
            lookup(p.getName()).thenAccept(u -> {
                users.put(u.nameLower, u);
                plugin.sync(() -> login(p, message ? "auth.logged-in" : null));
            });
        } else login(p, message ? "auth.logged-in" : null);
    }

    public void onQuit(Player p) {
        UUID id = p.getUniqueId();
        cancelReminder(id);
        Location back = hiddenLocation.remove(id);
        if (back != null && !isLoggedIn(p)) p.teleport(back); // never save the spawn position for unauthenticated players
        if (isLoggedIn(p)) {
            UserData u = user(p);
            u.lastLogin = System.currentTimeMillis();
            if (u.registered()) plugin.db().update("UPDATE users SET last_login = ? WHERE name_lower = ?", u.lastLogin, u.nameLower);
        }
        loggedIn.remove(id);
        attempts.remove(id);
        premiumConfirm.remove(id);
    }

    // ------------------------------------------------------------ commands
    private boolean validLength(Player p, String pass) {
        int min = cfg().getInt("min-password-length", 6), max = cfg().getInt("max-password-length", 64);
        if (pass.length() < min || pass.length() > max) {
            Msg.send(p, "auth.password-length", "min", String.valueOf(min), "max", String.valueOf(max));
            return false;
        }
        return true;
    }

    public void register(Player p, String pass, String repeat) {
        if (isLoggedIn(p)) { Msg.send(p, "auth.already-logged"); return; }
        UserData u = user(p);
        if (u.registered()) { Msg.send(p, "auth.already-registered"); return; }
        if (!pass.equals(repeat)) { Msg.send(p, "auth.passwords-differ"); return; }
        if (!validLength(p, pass)) return;
        if (!busy.add(p.getUniqueId())) return;
        int rounds = cfg().getInt("bcrypt-rounds", 10);
        String ip = p.getAddress() != null ? p.getAddress().getAddress().getHostAddress() : "";
        plugin.db().async(() -> {
            String hash = BCrypt.hashpw(pass, BCrypt.gensalt(rounds));
            long now = System.currentTimeMillis();
            plugin.db().updateSync("REPLACE INTO users (name_lower, name, uuid, password, premium, last_ip, registered, last_login, kills, deaths) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?)",
                    u.nameLower, p.getName(), p.getUniqueId().toString(), hash, ip, now, now, u.kills, u.deaths);
            return hash;
        }).whenComplete((hash, err) -> plugin.sync(() -> {
            busy.remove(p.getUniqueId());
            if (!p.isOnline()) return;
            if (err != null) { Msg.send(p, "general.database-error"); return; }
            u.passwordHash = hash;
            u.registered = System.currentTimeMillis();
            login(p, "auth.registered");
        }));
    }

    public void login(Player p, String pass, boolean command) {
        if (isLoggedIn(p)) { Msg.send(p, "auth.already-logged"); return; }
        UserData u = user(p);
        if (!u.registered()) { Msg.send(p, "auth.not-registered"); return; }
        if (!busy.add(p.getUniqueId())) return;
        String hash = u.passwordHash;
        plugin.db().async(() -> BCrypt.checkpw(pass, hash)).whenComplete((ok, err) -> plugin.sync(() -> {
            busy.remove(p.getUniqueId());
            if (!p.isOnline()) return;
            if (err == null && Boolean.TRUE.equals(ok)) {
                login(p, "auth.logged-in");
                return;
            }
            int max = cfg().getInt("max-attempts", 5);
            int n = attempts.merge(p.getUniqueId(), 1, Integer::sum);
            if (n >= max) p.kick(Msg.get("auth.too-many-attempts"));
            else Msg.send(p, "auth.wrong-password", "left", String.valueOf(max - n));
        }));
    }

    public void changePassword(Player p, String old, String neu) {
        if (!isLoggedIn(p)) { Msg.send(p, "auth.must-login"); return; }
        UserData u = user(p);
        if (!u.registered()) { Msg.send(p, "auth.not-registered"); return; }
        if (!validLength(p, neu)) return;
        if (!busy.add(p.getUniqueId())) return;
        int rounds = cfg().getInt("bcrypt-rounds", 10);
        String hash = u.passwordHash;
        plugin.db().async(() -> {
            if (!BCrypt.checkpw(old, hash)) return null;
            String h = BCrypt.hashpw(neu, BCrypt.gensalt(rounds));
            plugin.db().updateSync("UPDATE users SET password = ? WHERE name_lower = ?", h, u.nameLower);
            return h;
        }).whenComplete((h, err) -> plugin.sync(() -> {
            busy.remove(p.getUniqueId());
            if (err != null) { Msg.send(p, "general.database-error"); return; }
            if (h == null) { Msg.send(p, "auth.wrong-password", "left", "∞"); return; }
            u.passwordHash = h;
            Msg.send(p, "auth.password-changed");
        }));
    }

    public void premium(Player p) {
        if (!isLoggedIn(p)) { Msg.send(p, "auth.must-login"); return; }
        if (plugin.premium() == null) { Msg.sendRaw(p, "{prefix}<red>Serwer nie obsługuje teraz trybu premium."); return; }
        UserData u = user(p);
        if (!u.registered()) { Msg.send(p, "auth.not-registered"); return; }
        if (u.premium) { Msg.send(p, "auth.premium-already"); return; }
        int seconds = cfg().getInt("premium-confirm-seconds", 15);
        Long first = premiumConfirm.get(p.getUniqueId());
        if (first == null || System.currentTimeMillis() - first > seconds * 1000L) {
            premiumConfirm.put(p.getUniqueId(), System.currentTimeMillis());
            Msg.send(p, "auth.premium-confirm", "seconds", String.valueOf(seconds));
            return;
        }
        premiumConfirm.remove(p.getUniqueId());
        String name = p.getName();
        HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.mojang.com/users/profiles/minecraft/" + name)).timeout(Duration.ofSeconds(8)).GET().build();
        HTTP.sendAsync(req, HttpResponse.BodyHandlers.ofString()).whenComplete((res, err) -> {
            boolean ok = false;
            if (err == null && res.statusCode() == 200) {
                try {
                    String real = com.google.gson.JsonParser.parseString(res.body()).getAsJsonObject().get("name").getAsString();
                    ok = real.equals(name); // exact case, otherwise the handshake would not match the stored nick
                } catch (Exception ignored) {}
            }
            if (!ok) {
                plugin.sync(() -> Msg.send(p, "auth.premium-not-mojang", "player", name));
                return;
            }
            plugin.db().update("UPDATE users SET premium = 1 WHERE name_lower = ?", u.nameLower).whenComplete((n, e2) -> plugin.sync(() -> {
                if (e2 != null) { Msg.send(p, "general.database-error"); return; }
                u.premium = true;
                premiumNames.add(u.nameLower);
                Msg.send(p, "auth.premium-enabled");
            }));
        });
    }

    // ------------------------------------------------------------ admin
    public CompletableFuture<Boolean> adminUnregister(String name) {
        String n = name.toLowerCase();
        return plugin.db().update("DELETE FROM users WHERE name_lower = ?", n).thenApply(c -> {
            users.remove(n);
            premiumNames.remove(n);
            return c > 0;
        });
    }

    public CompletableFuture<Boolean> adminPassword(String name, String pass) {
        String n = name.toLowerCase();
        int rounds = cfg().getInt("bcrypt-rounds", 10);
        return plugin.db().async(() -> {
            String h = BCrypt.hashpw(pass, BCrypt.gensalt(rounds));
            int c = plugin.db().updateSync("UPDATE users SET password = ? WHERE name_lower = ?", h, n);
            UserData u = users.get(n);
            if (u != null && c > 0) u.passwordHash = h;
            return c > 0;
        });
    }

    public CompletableFuture<Boolean> adminUnpremium(String name) {
        String n = name.toLowerCase();
        return plugin.db().update("UPDATE users SET premium = 0 WHERE name_lower = ?", n).thenApply(c -> {
            premiumNames.remove(n);
            UserData u = users.get(n);
            if (u != null) u.premium = false;
            return c > 0;
        });
    }

    public void addStat(Player p, boolean kill) {
        UserData u = user(p);
        if (kill) u.kills++;
        else u.deaths++;
        if (u.registered()) plugin.db().update("UPDATE users SET " + (kill ? "kills = kills + 1" : "deaths = deaths + 1") + " WHERE name_lower = ?", u.nameLower);
    }

    public void forget(String nameLower) { users.remove(nameLower); }
}
