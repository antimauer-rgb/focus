package pl.tonycertified.bezrobocie;

import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Material;
import org.bukkit.block.Block;
import org.bukkit.block.CreatureSpawner;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabCompleter;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.Player;

import java.util.List;

/** /metro — ustawianie strefy Opuszczone Metro (admin). */
final class MetroCommand implements CommandExecutor, TabCompleter {
    private static final List<String> SUBS = List.of("pos1", "pos2", "wyjscie", "spawner", "info", "wyczysc");
    private final BezrobocieZima plugin;

    MetroCommand(BezrobocieZima plugin) {
        this.plugin = plugin;
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!sender.hasPermission("bezrobocie.admin")) {
            sender.sendMessage(Text.msg("Brak uprawnień.", NamedTextColor.RED));
            return true;
        }
        String sub = args.length > 0 ? args[0].toLowerCase() : "info";
        if (sub.equals("info")) {
            sender.sendMessage(Text.msg(plugin.metro().describe(), NamedTextColor.GRAY));
            return true;
        }
        if (sub.equals("wyczysc")) {
            plugin.metro().clear();
            sender.sendMessage(Text.msg("Strefa metra usunięta.", NamedTextColor.YELLOW));
            return true;
        }
        if (!(sender instanceof Player p)) {
            sender.sendMessage("Tylko dla graczy.");
            return true;
        }
        switch (sub) {
            case "pos1", "pos2" -> {
                plugin.metro().setPos(sub.equals("pos1") ? 1 : 2, p.getLocation());
                p.sendMessage(Text.msg("Ustawiono " + sub + ". " + plugin.metro().describe(), NamedTextColor.GREEN));
            }
            case "wyjscie" -> {
                plugin.metro().setExit(p.getLocation());
                p.sendMessage(Text.msg("Ustawiono punkt przed bramkami (tu lądują gracze bez ważnej karty).", NamedTextColor.GREEN));
            }
            case "spawner" -> {
                Block b = p.getTargetBlockExact(6);
                if (b == null) {
                    p.sendMessage(Text.msg("Patrz na blok (max 6 kratek).", NamedTextColor.RED));
                    return true;
                }
                b.setType(Material.SPAWNER);
                if (b.getState() instanceof CreatureSpawner cs) {
                    cs.setSpawnedType(EntityType.ZOMBIE);
                    cs.update();
                }
                p.sendMessage(Text.msg("Spawner zombie postawiony — expiarka rośnie.", NamedTextColor.GREEN));
            }
            default -> p.sendMessage(Text.msg("Użycie: /metro <pos1|pos2|wyjscie|spawner|info|wyczysc>", NamedTextColor.GRAY));
        }
        return true;
    }

    @Override
    public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
        if (args.length != 1) return List.of();
        return SUBS.stream().filter(s -> s.startsWith(args[0].toLowerCase())).toList();
    }
}
