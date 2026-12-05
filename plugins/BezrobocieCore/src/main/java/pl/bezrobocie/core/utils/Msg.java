package pl.bezrobocie.core.utils;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.text.minimessage.MiniMessage;
import net.kyori.adventure.text.minimessage.tag.resolver.TagResolver;
import net.kyori.adventure.text.serializer.legacy.LegacyComponentSerializer;
import org.bukkit.command.CommandSender;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Player;

import java.util.List;

/** messages.yml + MiniMessage with {placeholders}. Values are tag-escaped unless passed through {@link #raw}. */
public final class Msg {
    public static final MiniMessage MM = MiniMessage.miniMessage();
    public static final LegacyComponentSerializer LEGACY = LegacyComponentSerializer.legacyAmpersand();
    public static final LegacyComponentSerializer SECTION = LegacyComponentSerializer.legacySection();

    private static YamlConfiguration messages = new YamlConfiguration();
    private static String prefix = "";

    private Msg() {}

    public static void load(YamlConfiguration yml) {
        messages = yml;
        prefix = yml.getString("prefix", "<bold><gradient:#38bdf8:#818cf8>Bezrobocie.pl</gradient></bold> <dark_gray>»</dark_gray> <gray>");
    }

    public static String prefix() { return prefix; }

    /** Marks a placeholder value as trusted MiniMessage (not escaped). */
    public static String raw(String s) { return "\u0000RAW" + s; }

    public static String rawString(String path) {
        return messages.getString(path, "<red>[brak wiadomości: " + path + "]");
    }

    public static String fill(String raw, String... kv) {
        String s = raw.replace("{prefix}", prefix);
        for (int i = 0; i + 1 < kv.length; i += 2) {
            String v = kv[i + 1] == null ? "" : kv[i + 1];
            v = v.startsWith("\u0000RAW") ? v.substring(4) : MM.escapeTags(v);
            s = s.replace("{" + kv[i] + "}", v);
        }
        return s;
    }

    public static Component parse(String raw, String... kv) {
        return MM.deserialize(fill(raw, kv));
    }

    public static Component parse(String raw, TagResolver resolver, String... kv) {
        return MM.deserialize(fill(raw, kv), resolver);
    }

    /** Parses for item names/lore: no default italics. */
    public static Component item(String raw, String... kv) {
        return parse(raw, kv).decorationIfAbsent(TextDecoration.ITALIC, TextDecoration.State.FALSE);
    }

    public static Component get(String path, String... kv) {
        return parse(rawString(path), kv);
    }

    public static void send(CommandSender to, String path, String... kv) {
        String raw = rawString(path);
        if (raw.isEmpty()) return;
        to.sendMessage(parse(raw, kv));
    }

    public static void sendRaw(CommandSender to, String raw, String... kv) {
        to.sendMessage(parse(raw, kv));
    }

    public static void actionBar(Player p, String path, String... kv) {
        p.sendActionBar(get(path, kv));
    }

    public static String plain(Component c) {
        return net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer.plainText().serialize(c);
    }

    public static List<String> list(String path) {
        return messages.getStringList(path);
    }
}
