package pl.bezrobocie.core.managers;

import net.kyori.adventure.text.Component;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.models.Punishment;
import pl.bezrobocie.core.utils.Msg;
import pl.bezrobocie.core.utils.TimeUtil;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;

/** Bans, mutes and kicks stored in the punishments table. */
public final class PunishmentManager {
    private final BezrobocieCore plugin;
    private final Map<UUID, Punishment> mutes = new ConcurrentHashMap<>();

    public PunishmentManager(BezrobocieCore plugin) { this.plugin = plugin; }

    private static Punishment row(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new Punishment(rs.getLong("id"), rs.getString("type"), rs.getString("target_name"), rs.getString("reason"), rs.getString("actor"), rs.getLong("created"), rs.getLong("expires"));
    }

    private Punishment active(String type, String name) {
        return plugin.db().querySync("SELECT * FROM punishments WHERE type = ? AND target_name = ? AND active = 1 AND (expires <= 0 OR expires > ?) ORDER BY id DESC LIMIT 1",
                rs -> rs.next() ? row(rs) : null, type, name.toLowerCase(), System.currentTimeMillis());
    }

    public Punishment activeBanSync(String name) { return active("BAN", name); }

    public void loadMuteSync(String name, UUID id) {
        Punishment m = active("MUTE", name);
        if (m != null) mutes.put(id, m);
        else mutes.remove(id);
    }

    public String until(Punishment p) {
        return p.permanent() ? Msg.rawString("moderation.permanent") : Msg.fill(Msg.rawString("moderation.until-format"), "date", TimeUtil.date(p.expires()));
    }

    public Component banScreen(Punishment p) {
        return Msg.get("moderation.ban-screen", "until", Msg.raw(until(p)), "reason", p.reason(), "actor", p.actor());
    }

    public boolean isMuted(Player p) {
        Punishment m = mutes.get(p.getUniqueId());
        if (m == null) return false;
        if (m.expired()) { mutes.remove(p.getUniqueId()); return false; }
        return true;
    }

    public void sendMuted(Player p) {
        Punishment m = mutes.get(p.getUniqueId());
        if (m != null) Msg.send(p, "moderation.muted", "until", Msg.raw(until(m)), "reason", m.reason());
    }

    private String reasonOrDefault(String r) {
        return r == null || r.isBlank() ? Msg.plain(Msg.get("moderation.default-reason")) : r;
    }

    public CompletableFuture<Punishment> punish(String type, String targetName, UUID targetId, String reason, String actor, long durationMs) {
        long now = System.currentTimeMillis();
        long expires = durationMs > 0 ? now + durationMs : 0;
        String r = reasonOrDefault(reason);
        String lower = targetName.toLowerCase();
        return plugin.db().async(() -> {
            if (!type.equals("KICK")) plugin.db().updateSync("UPDATE punishments SET active = 0 WHERE type = ? AND target_name = ? AND active = 1", type, lower);
            return null;
        }).thenCompose(v -> plugin.db().insert("INSERT INTO punishments (type, target_name, target_uuid, reason, actor, created, expires, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                type, lower, targetId == null ? null : targetId.toString(), r, actor, now, expires, type.equals("KICK") ? 0 : 1)
        ).thenApply(id -> new Punishment(id, type, lower, r, actor, now, expires));
    }

    public void applyMute(UUID id, Punishment p) { mutes.put(id, p); }

    public CompletableFuture<Boolean> revoke(String type, String name) {
        return plugin.db().update("UPDATE punishments SET active = 0 WHERE type = ? AND target_name = ? AND active = 1", type, name.toLowerCase()).thenApply(n -> {
            if (type.equals("MUTE")) {
                Player p = Bukkit.getPlayerExact(name);
                if (p != null) mutes.remove(p.getUniqueId());
            }
            return n > 0;
        });
    }

    public void unload(Player p) { mutes.remove(p.getUniqueId()); }
}
