package pl.tonycertified.bezrobocie;

import org.bukkit.configuration.file.YamlConfiguration;

import java.io.File;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Cooldown zasiłku per UUID gracza, trwały (data.yml). */
final class Cooldowns {
    private final BezrobocieZima plugin;
    private final File file;
    private final Map<UUID, Long> last = new HashMap<>();

    Cooldowns(BezrobocieZima plugin) {
        this.plugin = plugin;
        this.file = new File(plugin.getDataFolder(), "data.yml");
        YamlConfiguration y = YamlConfiguration.loadConfiguration(file);
        var sec = y.getConfigurationSection("zasilek");
        if (sec != null) {
            for (String k : sec.getKeys(false)) {
                try {
                    last.put(UUID.fromString(k), sec.getLong(k));
                } catch (IllegalArgumentException ignored) {
                }
            }
        }
    }

    long cooldownMs() {
        return (long) (plugin.getConfig().getDouble("cooldown-godziny", 24) * 3_600_000L);
    }

    /** Ile jeszcze trzeba czekać (0 = można odebrać). */
    long remaining(UUID id) {
        Long t = last.get(id);
        if (t == null) return 0;
        return Math.max(0, t + cooldownMs() - System.currentTimeMillis());
    }

    void mark(UUID id) {
        last.put(id, System.currentTimeMillis());
        save();
    }

    void reset(UUID id) {
        last.remove(id);
        save();
    }

    void save() {
        YamlConfiguration y = new YamlConfiguration();
        last.forEach((k, v) -> y.set("zasilek." + k, v));
        try {
            plugin.getDataFolder().mkdirs();
            y.save(file);
        } catch (IOException e) {
            plugin.getLogger().warning("Nie udało się zapisać data.yml: " + e.getMessage());
        }
    }
}
