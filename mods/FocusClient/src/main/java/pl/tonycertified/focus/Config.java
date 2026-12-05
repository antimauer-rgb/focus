package pl.tonycertified.focus;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.loader.api.FabricLoader;
import pl.tonycertified.focus.module.Module;
import pl.tonycertified.focus.module.Modules;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/** Persists every module to config/focus-client.json. */
public final class Config {
    private Config() {}

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static long dirtyAt = 0;
    /** Extra non-module data (e.g. custom main menu buttons). */
    public static JsonObject extra = new JsonObject();

    public static Path file() {
        return FabricLoader.getInstance().getConfigDir().resolve("focus-client.json");
    }

    public static void load() {
        try {
            Path f = file();
            if (!Files.exists(f)) return;
            JsonObject root = JsonParser.parseString(Files.readString(f, StandardCharsets.UTF_8)).getAsJsonObject();
            JsonObject mods = root.has("modules") ? root.getAsJsonObject("modules") : new JsonObject();
            for (Module m : Modules.ALL) {
                if (mods.has(m.id)) {
                    try { m.load(mods.getAsJsonObject(m.id)); } catch (Exception e) { FocusClient.LOG.warn("Bad config for {}", m.id); }
                }
            }
            if (root.has("extra")) extra = root.getAsJsonObject("extra");
        } catch (Exception e) {
            FocusClient.LOG.error("Failed to load Focus config", e);
        }
    }

    public static void save() {
        try {
            JsonObject root = new JsonObject();
            root.addProperty("version", 1);
            JsonObject mods = new JsonObject();
            for (Module m : Modules.ALL) mods.add(m.id, m.save());
            root.add("modules", mods);
            root.add("extra", extra);
            Path f = file();
            Files.createDirectories(f.getParent());
            Path tmp = f.resolveSibling("focus-client.json.tmp");
            Files.writeString(tmp, GSON.toJson(root), StandardCharsets.UTF_8);
            Files.move(tmp, f, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            dirtyAt = 0;
        } catch (Exception e) {
            FocusClient.LOG.error("Failed to save Focus config", e);
        }
    }

    /** Marks the config changed; it is written a moment later from the tick loop. */
    public static void markDirty() {
        if (dirtyAt == 0) dirtyAt = System.currentTimeMillis();
    }

    public static void tick() {
        if (dirtyAt != 0 && System.currentTimeMillis() - dirtyAt > 1500) save();
    }
}
