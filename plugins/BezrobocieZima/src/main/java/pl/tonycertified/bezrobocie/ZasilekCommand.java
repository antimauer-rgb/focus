package pl.tonycertified.bezrobocie;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.OfflinePlayer;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.TabCompleter;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.Villager;
import org.bukkit.persistence.PersistentDataType;

import java.util.List;
import java.util.function.Consumer;

/** /zasilek — odbiór zasiłku + komendy admina (npc, reset, karta). */
final class ZasilekCommand implements CommandExecutor, TabCompleter {
    private final BezrobocieZima plugin;

    ZasilekCommand(BezrobocieZima plugin) {
        this.plugin = plugin;
    }

    /** Wspólne wejście dla komendy i kliknięcia w NPC. */
    void claim(Player p) {
        if (!p.hasPermission("bezrobocie.zasilek")) {
            p.sendMessage(Text.msg("Nie masz uprawnień do zasiłku.", NamedTextColor.RED));
            return;
        }
        if (RollGui.isRolling(p)) {
            p.sendMessage(Text.msg("Spokojnie, losowanie już trwa!", NamedTextColor.YELLOW));
            return;
        }
        long left = plugin.cooldowns().remaining(p.getUniqueId());
        if (left > 0) {
            p.sendMessage(Text.msg("Urząd nieczynny. Następny zasiłek za ", NamedTextColor.GRAY)
                    .append(Component.text(Text.duration(left), NamedTextColor.GOLD)));
            return;
        }
        plugin.cooldowns().mark(p.getUniqueId());
        RollGui.open(plugin, p);
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        String sub = args.length > 0 ? args[0].toLowerCase() : "";
        boolean admin = sender.hasPermission("bezrobocie.admin");
        switch (sub) {
            case "" -> {
                if (sender instanceof Player p) claim(p);
                else sender.sendMessage("Tylko dla graczy.");
            }
            case "info" -> info(sender);
            case "npc" -> {
                if (!admin || !(sender instanceof Player p)) return deny(sender);
                spawnNpc(p);
            }
            case "usunnpc" -> {
                if (!admin || !(sender instanceof Player p)) return deny(sender);
                int n = 0;
                for (Entity e : p.getNearbyEntities(6, 4, 6)) {
                    if (e.getPersistentDataContainer().has(plugin.npcKey(), PersistentDataType.BYTE)) {
                        e.remove();
                        n++;
                    }
                }
                sender.sendMessage(Text.msg("Usunięto urzędników: " + n, NamedTextColor.GRAY));
            }
            case "reset" -> {
                if (!admin) return deny(sender);
                if (args.length < 2) {
                    sender.sendMessage(Text.msg("Użycie: /zasilek reset <gracz>", NamedTextColor.GRAY));
                    return true;
                }
                OfflinePlayer t = Bukkit.getOfflinePlayer(args[1]);
                plugin.cooldowns().reset(t.getUniqueId());
                sender.sendMessage(Text.msg("Zresetowano cooldown gracza " + args[1] + ".", NamedTextColor.GREEN));
            }
            case "karta" -> {
                if (!admin) return deny(sender);
                Player t = args.length > 1 ? Bukkit.getPlayerExact(args[1]) : (sender instanceof Player p ? p : null);
                if (t == null) {
                    sender.sendMessage(Text.msg("Gracz offline.", NamedTextColor.RED));
                    return true;
                }
                double h = MultiSportCard.validityHours(plugin);
                if (args.length > 2) {
                    try {
                        h = Double.parseDouble(args[2]);
                    } catch (NumberFormatException ignored) {
                    }
                }
                t.getInventory().addItem(MultiSportCard.create(plugin, h)).values()
                        .forEach(l -> t.getWorld().dropItemNaturally(t.getLocation(), l));
                sender.sendMessage(Text.msg("Wydano Kartę MultiSport (" + h + "h) dla " + t.getName() + ".", NamedTextColor.GREEN));
            }
            default -> sender.sendMessage(Text.msg("Użycie: /zasilek [info|npc|usunnpc|reset <gracz>|karta [gracz] [godziny]]", NamedTextColor.GRAY));
        }
        return true;
    }

    private void info(CommandSender s) {
        s.sendMessage(Text.msg("Szanse w zasiłku:", NamedTextColor.GRAY));
        for (Tier t : Tier.values()) {
            double w = plugin.getConfig().getDouble("szanse." + t.configKey, Loot.defaultWeight(t));
            s.sendMessage(Component.text("  ■ ", t.color).append(Component.text(t.label + " — " + w + "%", NamedTextColor.WHITE)));
        }
        s.sendMessage(Component.text("  Cooldown: " + plugin.getConfig().getDouble("cooldown-godziny", 24) + "h · Karta MultiSport: "
                + MultiSportCard.validityHours(plugin) + "h", NamedTextColor.DARK_GRAY));
    }

    private void spawnNpc(Player p) {
        Consumer<Villager> setup = v -> {
            v.customName(Text.bold("Urzędnik Pośredniaka", MultiSportCard.GOLD));
            v.setCustomNameVisible(true);
            v.setAI(false);
            v.setInvulnerable(true);
            v.setSilent(true);
            v.setPersistent(true);
            v.setRemoveWhenFarAway(false);
            v.setProfession(Villager.Profession.LIBRARIAN);
            v.getPersistentDataContainer().set(plugin.npcKey(), PersistentDataType.BYTE, (byte) 1);
        };
        p.getWorld().spawn(p.getLocation(), Villager.class, setup);
        p.sendMessage(Text.msg("Urzędnik postawiony. Kliknij go PPM, żeby odebrać zasiłek.", NamedTextColor.GREEN));
    }

    private boolean deny(CommandSender s) {
        s.sendMessage(Text.msg("Brak uprawnień (bezrobocie.admin) albo komenda tylko dla graczy.", NamedTextColor.RED));
        return true;
    }

    @Override
    public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
        if (args.length == 1) {
            List<String> base = sender.hasPermission("bezrobocie.admin") ? List.of("info", "npc", "usunnpc", "reset", "karta") : List.of("info");
            return base.stream().filter(s -> s.startsWith(args[0].toLowerCase())).toList();
        }
        if (args.length == 2 && (args[0].equalsIgnoreCase("reset") || args[0].equalsIgnoreCase("karta"))) {
            return Bukkit.getOnlinePlayers().stream().map(Player::getName).filter(n -> n.toLowerCase().startsWith(args[1].toLowerCase())).toList();
        }
        return List.of();
    }
}
