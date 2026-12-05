package pl.tonycertified.bezrobocie;

import net.kyori.adventure.text.format.TextColor;
import org.bukkit.Material;
import org.bukkit.Sound;

/** Tiery dropu — kolory jak w skrzynkach CS:GO. */
enum Tier {
    SZARY("Szary", "szary", TextColor.color(0xB0C3D9), Material.GRAY_STAINED_GLASS_PANE, Sound.BLOCK_NOTE_BLOCK_BASS),
    NIEBIESKI("Niebieski", "niebieski", TextColor.color(0x4B69FF), Material.BLUE_STAINED_GLASS_PANE, Sound.BLOCK_NOTE_BLOCK_CHIME),
    FIOLETOWY("Fioletowy", "fioletowy", TextColor.color(0x8847FF), Material.PURPLE_STAINED_GLASS_PANE, Sound.ENTITY_PLAYER_LEVELUP),
    CZERWONY("Czerwony", "czerwony", TextColor.color(0xEB4B4B), Material.RED_STAINED_GLASS_PANE, Sound.UI_TOAST_CHALLENGE_COMPLETE),
    ZLOTY("Złoty", "zloty", TextColor.color(0xE4AE39), Material.YELLOW_STAINED_GLASS_PANE, Sound.UI_TOAST_CHALLENGE_COMPLETE);

    final String label;
    final String configKey;
    final TextColor color;
    final Material pane;
    final Sound winSound;

    Tier(String label, String configKey, TextColor color, Material pane, Sound winSound) {
        this.label = label;
        this.configKey = configKey;
        this.color = color;
        this.pane = pane;
        this.winSound = winSound;
    }

    boolean rare() {
        return this == CZERWONY || this == ZLOTY;
    }
}
