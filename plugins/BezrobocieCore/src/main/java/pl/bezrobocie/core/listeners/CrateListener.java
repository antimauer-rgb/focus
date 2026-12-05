package pl.bezrobocie.core.listeners;

import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.Action;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.inventory.ItemStack;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

public final class CrateListener implements Listener {
    private final BezrobocieCore plugin;

    public CrateListener(BezrobocieCore plugin) { this.plugin = plugin; }

    @EventHandler(priority = EventPriority.HIGH)
    public void onInteract(PlayerInteractEvent e) {
        if (e.getClickedBlock() == null || e.getHand() != EquipmentSlot.HAND) return;
        var crate = plugin.crates().at(e.getClickedBlock());
        if (crate == null) return;
        e.setCancelled(true);
        var p = e.getPlayer();
        if (e.getAction() == Action.LEFT_CLICK_BLOCK) {
            if (p.isSneaking() && p.hasPermission("bezrobocie.crate.admin")) { e.setCancelled(false); return; }
            plugin.crates().preview(p, crate);
            return;
        }
        if (e.getAction() != Action.RIGHT_CLICK_BLOCK) return;
        ItemStack hand = p.getInventory().getItemInMainHand();
        if (!crate.id().equals(plugin.crates().keyId(hand))) {
            Msg.send(p, "crates.no-key", "crate", Msg.plain(Msg.parse(crate.display())));
            p.playSound(p.getLocation(), org.bukkit.Sound.ENTITY_VILLAGER_NO, 0.8f, 1f);
            return;
        }
        hand.setAmount(hand.getAmount() - 1);
        plugin.crates().open(p, crate);
    }

    @EventHandler(ignoreCancelled = true)
    public void onBreak(BlockBreakEvent e) {
        if (plugin.crates().at(e.getBlock()) == null) return;
        if (e.getPlayer().isSneaking() && e.getPlayer().hasPermission("bezrobocie.crate.admin")) {
            plugin.crates().removeBlock(e.getBlock());
            Msg.send(e.getPlayer(), "crates.removed");
        } else e.setCancelled(true);
    }

    @EventHandler(ignoreCancelled = true)
    public void onPlace(BlockPlaceEvent e) {
        // keys must never be placed (tripwire hooks are placeable)
        if (plugin.crates().keyId(e.getItemInHand()) != null) e.setCancelled(true);
    }
}
