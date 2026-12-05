package pl.bezrobocie.core.commands;

import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.attribute.Attribute;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.potion.PotionEffect;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.List;

public final class UtilityCommands extends BaseCommand {
    public UtilityCommands(BezrobocieCore plugin) { super(plugin); }

    /** Resolves [player] argument with the ".others" permission check. */
    private Player target(CommandSender s, String[] args, int index, String othersPerm) {
        if (args.length > index) {
            if (!perm(s, othersPerm)) return null;
            return online(s, args[index]);
        }
        return player(s);
    }

    private static GameMode mode(String a) {
        return switch (a.toLowerCase()) {
            case "0", "s", "survival", "przetrwanie" -> GameMode.SURVIVAL;
            case "1", "c", "creative", "kreatywny" -> GameMode.CREATIVE;
            case "2", "a", "adventure", "przygoda" -> GameMode.ADVENTURE;
            case "3", "sp", "spectator", "obserwator" -> GameMode.SPECTATOR;
            default -> null;
        };
    }

    @Override
    protected void execute(CommandSender s, String cmd, String label, String[] args) {
        switch (cmd) {
            case "wb" -> {
                if (!perm(s, "bezrobocie.utility.wb")) return;
                Player p = player(s);
                if (p != null) p.openWorkbench(null, true);
            }
            case "ec" -> {
                if (!perm(s, "bezrobocie.utility.ec")) return;
                Player p = player(s);
                if (p == null) return;
                Player t = args.length > 0 ? (perm(s, "bezrobocie.utility.ec.others") ? online(s, args[0]) : null) : p;
                if (t != null) p.openInventory(t.getEnderChest());
            }
            case "trash" -> {
                if (!perm(s, "bezrobocie.utility.trash")) return;
                Player p = player(s);
                if (p != null) p.openInventory(Bukkit.createInventory(null, 36, Msg.get("utility.trash-title")));
            }
            case "hat" -> {
                if (!perm(s, "bezrobocie.utility.hat")) return;
                Player p = player(s);
                if (p == null) return;
                ItemStack hand = p.getInventory().getItemInMainHand();
                if (hand.getType().isAir()) { Msg.send(p, "utility.hat-empty"); return; }
                ItemStack helmet = p.getInventory().getHelmet();
                p.getInventory().setHelmet(hand);
                p.getInventory().setItemInMainHand(helmet);
                Msg.send(p, "utility.hat");
            }
            case "gm" -> {
                if (!perm(s, "bezrobocie.utility.gm")) return;
                if (args.length < 1) { usage(s, "/gm <0|1|2|3> [gracz]"); return; }
                GameMode m = mode(args[0]);
                if (m == null) { usage(s, "/gm <0|1|2|3> [gracz]"); return; }
                Player t = target(s, args, 1, "bezrobocie.utility.gm.others");
                if (t == null) return;
                t.setGameMode(m);
                String name = switch (m) { case SURVIVAL -> "przetrwanie"; case CREATIVE -> "kreatywny"; case ADVENTURE -> "przygoda"; case SPECTATOR -> "obserwator"; };
                Msg.send(s, "utility.gamemode", "player", t.getName(), "mode", name);
                if (t != s) Msg.send(t, "utility.gamemode", "player", t.getName(), "mode", name);
            }
            case "fly" -> {
                if (!perm(s, "bezrobocie.utility.fly")) return;
                Player t = target(s, args, 0, "bezrobocie.utility.fly.others");
                if (t == null) return;
                if (!t.getAllowFlight() && plugin.combat().isTagged(t)) { Msg.send(s, "combat.blocked-command"); return; }
                boolean on = !t.getAllowFlight();
                t.setAllowFlight(on);
                if (!on) t.setFlying(false);
                Msg.send(s, on ? "utility.fly-on" : "utility.fly-off", "player", t.getName());
                if (t != s) Msg.send(t, on ? "utility.fly-on" : "utility.fly-off", "player", t.getName());
            }
            case "heal" -> {
                if (!perm(s, "bezrobocie.utility.heal")) return;
                Player t = target(s, args, 0, "bezrobocie.utility.heal.others");
                if (t == null) return;
                var max = t.getAttribute(Attribute.MAX_HEALTH);
                t.setHealth(max != null ? max.getValue() : 20.0);
                t.setFoodLevel(20);
                t.setSaturation(20f);
                t.setFireTicks(0);
                for (PotionEffect e : t.getActivePotionEffects()) {
                    if (e.getType().getEffectCategory() == org.bukkit.potion.PotionEffectType.Category.HARMFUL) t.removePotionEffect(e.getType());
                }
                Msg.send(s, "utility.healed", "player", t.getName());
            }
            case "feed" -> {
                if (!perm(s, "bezrobocie.utility.feed")) return;
                Player t = target(s, args, 0, "bezrobocie.utility.feed.others");
                if (t == null) return;
                t.setFoodLevel(20);
                t.setSaturation(20f);
                Msg.send(s, "utility.fed", "player", t.getName());
            }
            default -> {}
        }
    }

    @Override
    protected List<String> complete(CommandSender s, String cmd, String[] args) {
        if (cmd.equals("gm")) {
            if (args.length == 1) return List.of("0", "1", "2", "3");
            if (args.length == 2) return players();
            return List.of();
        }
        if (cmd.equals("wb") || cmd.equals("trash") || cmd.equals("hat")) return List.of();
        return args.length == 1 ? players() : List.of();
    }
}
