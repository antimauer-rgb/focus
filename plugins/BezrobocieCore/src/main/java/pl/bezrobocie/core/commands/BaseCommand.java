package pl.bezrobocie.core.commands;

import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabExecutor;
import org.bukkit.entity.Player;
import org.jetbrains.annotations.NotNull;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public abstract class BaseCommand implements TabExecutor {
    protected final BezrobocieCore plugin;

    protected BaseCommand(BezrobocieCore plugin) { this.plugin = plugin; }

    @Override
    public final boolean onCommand(@NotNull CommandSender sender, @NotNull Command command, @NotNull String label, @NotNull String[] args) {
        execute(sender, command.getName().toLowerCase(Locale.ROOT), label, args);
        return true;
    }

    protected abstract void execute(CommandSender sender, String cmd, String label, String[] args);

    @Override
    public List<String> onTabComplete(@NotNull CommandSender sender, @NotNull Command command, @NotNull String label, @NotNull String[] args) {
        List<String> out = complete(sender, command.getName().toLowerCase(Locale.ROOT), args);
        if (out == null) return List.of();
        String last = args.length == 0 ? "" : args[args.length - 1].toLowerCase(Locale.ROOT);
        List<String> filtered = new ArrayList<>();
        for (String s : out) if (s.toLowerCase(Locale.ROOT).startsWith(last)) filtered.add(s);
        return filtered;
    }

    protected List<String> complete(CommandSender sender, String cmd, String[] args) {
        return args.length == 1 ? players() : List.of();
    }

    protected static List<String> players() {
        List<String> l = new ArrayList<>();
        for (Player p : Bukkit.getOnlinePlayers()) l.add(p.getName());
        return l;
    }

    protected Player player(CommandSender s) {
        if (s instanceof Player p) return p;
        Msg.send(s, "general.player-only");
        return null;
    }

    protected boolean perm(CommandSender s, String perm) {
        if (s.hasPermission(perm)) return true;
        Msg.send(s, "general.no-permission");
        return false;
    }

    protected Player online(CommandSender s, String name) {
        Player p = Bukkit.getPlayerExact(name);
        if (p == null) Msg.send(s, "general.player-not-found", "player", name);
        return p;
    }

    protected void usage(CommandSender s, String usage) {
        Msg.send(s, "general.usage", "usage", usage);
    }

    protected static String join(String[] args, int from) {
        StringBuilder b = new StringBuilder();
        for (int i = from; i < args.length; i++) {
            if (i > from) b.append(' ');
            b.append(args[i]);
        }
        return b.toString();
    }
}
