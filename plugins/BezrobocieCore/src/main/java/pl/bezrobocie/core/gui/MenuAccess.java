package pl.bezrobocie.core.gui;

import org.bukkit.entity.Player;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.inventory.Inventory;

/** Bridges package-private Menu callbacks to the listener. */
public final class MenuAccess {
    private MenuAccess() {}

    public static boolean isMenu(Inventory inv) { return inv.getHolder(false) instanceof Menu; }

    public static void click(InventoryClickEvent e) {
        if (e.getView().getTopInventory().getHolder(false) instanceof Menu m) m.click(e);
    }

    public static void close(Inventory inv, Player p) {
        if (inv.getHolder(false) instanceof Menu m) m.close(p);
    }
}
