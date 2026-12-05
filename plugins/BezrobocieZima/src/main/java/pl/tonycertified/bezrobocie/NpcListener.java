package pl.tonycertified.bezrobocie;

import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.player.PlayerInteractEntityEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.persistence.PersistentDataType;

/** Klik PPM w Urzędnika = /zasilek. Urzędnik nie handluje i nie da się go zabić. */
final class NpcListener implements Listener {
    private final BezrobocieZima plugin;
    private final ZasilekCommand cmd;

    NpcListener(BezrobocieZima plugin, ZasilekCommand cmd) {
        this.plugin = plugin;
        this.cmd = cmd;
    }

    @EventHandler
    public void onInteract(PlayerInteractEntityEvent e) {
        if (!e.getRightClicked().getPersistentDataContainer().has(plugin.npcKey(), PersistentDataType.BYTE)) return;
        e.setCancelled(true);
        if (e.getHand() != EquipmentSlot.HAND) return;
        cmd.claim(e.getPlayer());
    }

    @EventHandler
    public void onDamage(EntityDamageEvent e) {
        if (e.getEntity().getPersistentDataContainer().has(plugin.npcKey(), PersistentDataType.BYTE)) e.setCancelled(true);
    }
}
