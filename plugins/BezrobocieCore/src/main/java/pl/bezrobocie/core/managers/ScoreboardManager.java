package pl.bezrobocie.core.managers;

import io.papermc.paper.scoreboard.numbers.NumberFormat;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.minimessage.tag.resolver.TagResolver;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.scheduler.BukkitTask;
import org.bukkit.scoreboard.Criteria;
import org.bukkit.scoreboard.DisplaySlot;
import org.bukkit.scoreboard.Objective;
import org.bukkit.scoreboard.Scoreboard;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.models.UserData;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Animated sidebar and tab list header/footer. */
public final class ScoreboardManager {
    private final BezrobocieCore plugin;
    private final Map<UUID, Scoreboard> boards = new ConcurrentHashMap<>();
    private BukkitTask task;
    private int frame = 0;

    public ScoreboardManager(BezrobocieCore plugin) {
        this.plugin = plugin;
        reload();
    }

    public void reload() {
        if (task != null) task.cancel();
        long ticks = Math.max(5, plugin.cfg("scoreboard.yml").getLong("update-ticks", 20));
        task = Bukkit.getScheduler().runTaskTimer(plugin, this::tick, 20L, ticks);
    }

    private String[] vars(Player p) {
        UserData u = plugin.auth().user(p);
        var l = p.getLocation();
        int homes = plugin.locations().homes(p).getNow(Map.of()).size();
        return new String[]{
                "player", p.getName(), "online", String.valueOf(Bukkit.getOnlinePlayers().size()), "max", String.valueOf(Bukkit.getMaxPlayers()),
                "ping", String.valueOf(p.getPing()), "world", p.getWorld().getName(), "x", String.valueOf(l.getBlockX()), "y", String.valueOf(l.getBlockY()),
                "z", String.valueOf(l.getBlockZ()), "kills", String.valueOf(u.kills), "deaths", String.valueOf(u.deaths), "homes", String.valueOf(homes),
                "listings", String.valueOf(plugin.market().countListings(p.getUniqueId())), "time", LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))
        };
    }

    private Component line(Player p, String raw, String[] vars) {
        return plugin.chat().render(p, raw, TagResolver.empty(), vars);
    }

    private void tick() {
        frame++;
        var cfg = plugin.cfg("scoreboard.yml");
        boolean sidebar = plugin.getConfig().getBoolean("scoreboard.enabled", true);
        boolean tab = plugin.getConfig().getBoolean("tablist.enabled", true);
        List<String> titles = cfg.getStringList("title-frames");
        List<String> lines = cfg.getStringList("lines");
        List<String> headers = cfg.getStringList("tablist.header-frames");
        String footer = cfg.getString("tablist.footer", "");
        String nameFormat = cfg.getString("tablist.name-format", "{prefix}<white>{player}");
        for (Player p : Bukkit.getOnlinePlayers()) {
            if (!plugin.auth().isLoggedIn(p)) continue;
            String[] v = vars(p);
            if (sidebar) updateSidebar(p, titles.isEmpty() ? "" : titles.get(frame % titles.size()), lines, v);
            if (tab) {
                Component header = headers.isEmpty() ? Component.empty() : line(p, headers.get(frame % headers.size()), v);
                p.sendPlayerListHeaderAndFooter(header, line(p, footer, v));
                p.playerListName(line(p, nameFormat, v));
            }
        }
    }

    private void updateSidebar(Player p, String title, List<String> lines, String[] v) {
        Scoreboard sb = boards.computeIfAbsent(p.getUniqueId(), k -> {
            Scoreboard s = Bukkit.getScoreboardManager().getNewScoreboard();
            Objective o = s.registerNewObjective("bezrobocie", Criteria.DUMMY, Component.empty());
            o.setDisplaySlot(DisplaySlot.SIDEBAR);
            o.numberFormat(NumberFormat.blank());
            p.setScoreboard(s);
            return s;
        });
        if (p.getScoreboard() != sb) p.setScoreboard(sb);
        Objective o = sb.getObjective("bezrobocie");
        if (o == null) return;
        o.displayName(line(p, title, v));
        int n = Math.min(15, lines.size());
        for (int i = 0; i < 15; i++) {
            String entry = "l" + i;
            if (i < n) {
                var score = o.getScore(entry);
                score.setScore(n - i);
                score.customName(line(p, lines.get(i), v));
            } else sb.resetScores(entry);
        }
    }

    public void remove(Player p) { boards.remove(p.getUniqueId()); }

    public void shutdown() {
        if (task != null) task.cancel();
        for (UUID id : boards.keySet()) {
            Player p = Bukkit.getPlayer(id);
            if (p != null) p.setScoreboard(Bukkit.getScoreboardManager().getMainScoreboard());
        }
        boards.clear();
    }
}
