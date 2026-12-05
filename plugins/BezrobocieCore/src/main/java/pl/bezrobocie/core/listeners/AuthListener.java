package pl.bezrobocie.core.listeners;

import io.papermc.paper.event.player.AsyncChatEvent;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.event.Cancellable;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.entity.EntityPickupItemEvent;
import org.bukkit.event.entity.FoodLevelChangeEvent;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryOpenEvent;
import org.bukkit.event.player.*;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.models.UserData;
import pl.bezrobocie.core.utils.Msg;

import java.util.List;

/** Keeps unauthenticated players frozen and handles the pre-login checks. */
public final class AuthListener implements Listener {
    private final BezrobocieCore plugin;

    public AuthListener(BezrobocieCore plugin) { this.plugin = plugin; }

    private boolean blocked(Player p) { return !plugin.auth().isLoggedIn(p); }

    private void deny(Player p, Cancellable e) {
        if (blocked(p)) e.setCancelled(true);
    }

    @EventHandler(priority = EventPriority.HIGHEST)
    public void onPreLogin(AsyncPlayerPreLoginEvent e) {
        if (e.getLoginResult() != AsyncPlayerPreLoginEvent.Result.ALLOWED) return;
        String name = e.getName();
        // session lock: never kick an online player because someone joined with their nick
        if (plugin.getConfig().getBoolean("auth.session-lock", true)) {
            Player online = Bukkit.getPlayerExact(name);
            if (online != null) {
                e.disallow(AsyncPlayerPreLoginEvent.Result.KICK_OTHER, Msg.get("auth.already-online"));
                return;
            }
        }
        if (!name.matches("[A-Za-z0-9_]{3,16}")) {
            e.disallow(AsyncPlayerPreLoginEvent.Result.KICK_OTHER, Msg.parse("<red>Niepoprawny nick. Dozwolone: litery, cyfry i _ (3-16 znaków)."));
            return;
        }
        try {
            UserData u = plugin.auth().loadSync(name);
            if (u.registered() && !u.name.equals(name)) {
                e.disallow(AsyncPlayerPreLoginEvent.Result.KICK_OTHER, Msg.parse("<red>Wejdź z poprawnym nickiem: <white>" + Msg.MM.escapeTags(u.name)));
                return;
            }
            var ban = plugin.punishments().activeBanSync(name);
            if (ban != null) e.disallow(AsyncPlayerPreLoginEvent.Result.KICK_BANNED, plugin.punishments().banScreen(ban));
            else plugin.punishments().loadMuteSync(name, e.getUniqueId());
        } catch (Exception ex) {
            e.disallow(AsyncPlayerPreLoginEvent.Result.KICK_OTHER, Msg.parse("<red>Błąd bazy danych. Spróbuj za chwilę."));
        }
    }

    @EventHandler(priority = EventPriority.LOWEST)
    public void onJoin(PlayerJoinEvent e) {
        plugin.auth().onJoin(e.getPlayer());
    }

    @EventHandler(priority = EventPriority.MONITOR)
    public void onQuit(PlayerQuitEvent e) {
        plugin.auth().onQuit(e.getPlayer());
    }

    @EventHandler(priority = EventPriority.LOWEST, ignoreCancelled = true)
    public void onMove(PlayerMoveEvent e) {
        if (!blocked(e.getPlayer())) return;
        var f = e.getFrom();
        var t = e.getTo();
        if (f.getX() != t.getX() || f.getZ() != t.getZ() || t.getY() > f.getY()) {
            e.setTo(f.clone().setDirection(t.getDirection()));
        }
    }

    @EventHandler(priority = EventPriority.LOWEST)
    public void onChat(AsyncChatEvent e) {
        if (blocked(e.getPlayer())) {
            e.setCancelled(true);
            Msg.send(e.getPlayer(), "auth.must-login");
        }
    }

    @EventHandler(priority = EventPriority.LOWEST)
    public void onCommand(PlayerCommandPreprocessEvent e) {
        if (!blocked(e.getPlayer())) return;
        String cmd = e.getMessage().substring(1).split(" ")[0].toLowerCase();
        if (cmd.contains(":")) cmd = cmd.substring(cmd.indexOf(':') + 1);
        List<String> allowed = plugin.getConfig().getStringList("auth.allowed-commands");
        if (!allowed.contains(cmd)) {
            e.setCancelled(true);
            Msg.send(e.getPlayer(), "auth.must-login");
        }
    }

    @EventHandler(priority = EventPriority.LOWEST) public void onInteract(PlayerInteractEvent e) { deny(e.getPlayer(), e); }
    @EventHandler(priority = EventPriority.LOWEST) public void onInteractEntity(PlayerInteractEntityEvent e) { deny(e.getPlayer(), e); }
    @EventHandler(priority = EventPriority.LOWEST) public void onDrop(PlayerDropItemEvent e) { deny(e.getPlayer(), e); }
    @EventHandler(priority = EventPriority.LOWEST) public void onSwap(PlayerSwapHandItemsEvent e) { deny(e.getPlayer(), e); }
    @EventHandler(priority = EventPriority.LOWEST) public void onConsume(PlayerItemConsumeEvent e) { deny(e.getPlayer(), e); }
    @EventHandler(priority = EventPriority.LOWEST) public void onBreak(BlockBreakEvent e) { deny(e.getPlayer(), e); }
    @EventHandler(priority = EventPriority.LOWEST) public void onPlace(BlockPlaceEvent e) { deny(e.getPlayer(), e); }

    @EventHandler(priority = EventPriority.LOWEST)
    public void onPickup(EntityPickupItemEvent e) {
        if (e.getEntity() instanceof Player p) deny(p, e);
    }

    @EventHandler(priority = EventPriority.LOWEST)
    public void onInvClick(InventoryClickEvent e) {
        if (e.getWhoClicked() instanceof Player p) deny(p, e);
    }

    @EventHandler(priority = EventPriority.LOWEST)
    public void onInvOpen(InventoryOpenEvent e) {
        if (e.getPlayer() instanceof Player p) deny(p, e);
    }

    @EventHandler(priority = EventPriority.LOWEST)
    public void onDamage(EntityDamageEvent e) {
        if (e.getEntity() instanceof Player p) deny(p, e);
        if (e instanceof EntityDamageByEntityEvent d && d.getDamager() instanceof Player p) deny(p, e);
    }

    @EventHandler(priority = EventPriority.LOWEST)
    public void onFood(FoodLevelChangeEvent e) {
        if (e.getEntity() instanceof Player p) deny(p, e);
    }
}
