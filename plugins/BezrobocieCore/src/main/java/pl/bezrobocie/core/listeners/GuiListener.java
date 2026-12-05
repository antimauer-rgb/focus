package pl.bezrobocie.core.listeners;

import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryCloseEvent;
import org.bukkit.event.inventory.InventoryDragEvent;
import pl.bezrobocie.core.gui.MenuAccess;

public final class GuiListener implements Listener {
    @EventHandler
    public void onClick(InventoryClickEvent e) {
        if (!MenuAccess.isMenu(e.getView().getTopInventory())) return;
        e.setCancelled(true);
        if (e.getRawSlot() < e.getView().getTopInventory().getSize()) MenuAccess.click(e);
    }

    @EventHandler
    public void onDrag(InventoryDragEvent e) {
        if (MenuAccess.isMenu(e.getView().getTopInventory())) e.setCancelled(true);
    }

    @EventHandler
    public void onClose(InventoryCloseEvent e) {
        if (e.getPlayer() instanceof Player p) MenuAccess.close(e.getInventory(), p);
    }
}
