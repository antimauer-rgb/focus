package pl.bezrobocie.core.managers;

import me.clip.placeholderapi.PlaceholderAPI;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.minimessage.tag.resolver.Placeholder;
import net.kyori.adventure.text.minimessage.tag.resolver.TagResolver;
import net.luckperms.api.LuckPermsProvider;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Chat format, LuckPerms prefixes and PlaceholderAPI bridging. */
public final class ChatManager {
    private static final Pattern PAPI = Pattern.compile("%([^%\\s]+)%");
    private final BezrobocieCore plugin;
    private final boolean luckperms, papi;

    public ChatManager(BezrobocieCore plugin) {
        this.plugin = plugin;
        this.luckperms = Bukkit.getPluginManager().getPlugin("LuckPerms") != null;
        this.papi = Bukkit.getPluginManager().getPlugin("PlaceholderAPI") != null;
    }

    private String lp(Player p, boolean prefix) {
        if (!luckperms) return "";
        try {
            var user = LuckPermsProvider.get().getUserManager().getUser(p.getUniqueId());
            if (user == null) return "";
            var meta = user.getCachedData().getMetaData();
            String s = prefix ? meta.getPrefix() : meta.getSuffix();
            return s == null ? "" : s;
        } catch (Throwable t) {
            return "";
        }
    }

    /** LuckPerms prefix as a component (supports &-codes and MiniMessage). */
    public Component prefix(Player p) { return colored(lp(p, true)); }

    public Component suffix(Player p) { return colored(lp(p, false)); }

    public static Component colored(String s) {
        if (s == null || s.isEmpty()) return Component.empty();
        if (s.indexOf('&') >= 0 || s.indexOf('§') >= 0) return Msg.LEGACY.deserialize(s.replace('§', '&'));
        return Msg.MM.deserialize(s);
    }

    /**
     * Parses a template with {placeholders}, our own component tags and %papi% placeholders.
     * PAPI results are injected as components so legacy colors and MiniMessage never mix.
     */
    public Component render(Player p, String template, TagResolver extra, String... kv) {
        List<TagResolver> resolvers = new ArrayList<>();
        resolvers.add(extra);
        if (p != null) {
            resolvers.add(Placeholder.component("lp_prefix", prefix(p)));
            resolvers.add(Placeholder.component("lp_suffix", suffix(p)));
        }
        String t = template.replace("{prefix}", "<lp_prefix>").replace("{suffix}", "<lp_suffix>");
        if (papi && p != null && t.indexOf('%') >= 0) {
            Matcher m = PAPI.matcher(t);
            StringBuilder sb = new StringBuilder();
            int i = 0;
            while (m.find()) {
                String value = PlaceholderAPI.setPlaceholders(p, m.group());
                String tag = "papi" + (i++);
                resolvers.add(Placeholder.component(tag, colored(value)));
                m.appendReplacement(sb, "<" + tag + ">");
            }
            m.appendTail(sb);
            t = sb.toString();
        }
        return Msg.parse(t, TagResolver.resolver(resolvers), kv);
    }
}
