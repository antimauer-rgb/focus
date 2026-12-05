package pl.tonycertified.focus.feature;

import net.minecraft.client.Minecraft;
import pl.tonycertified.focus.module.Modules;

public final class Zoom {
    private Zoom() {}

    private static boolean held;
    private static double level = 4;
    private static float current = 1f;
    private static long lastNanos = System.nanoTime();
    private static boolean savedSmooth;
    private static boolean cinematicOn;

    public static boolean active() { return held; }

    public static void tick(boolean keyDown) {
        Minecraft mc = Minecraft.getInstance();
        boolean want = Modules.ZOOM.enabled && keyDown && mc.screen == null && mc.player != null;
        if (want && !held) level = Modules.ZOOM_LEVEL.get();
        held = want;
        if (held && Modules.ZOOM_CINEMATIC.on() && !cinematicOn) {
            savedSmooth = mc.options.smoothCamera;
            mc.options.smoothCamera = true;
            cinematicOn = true;
        } else if (!held && cinematicOn) {
            mc.options.smoothCamera = savedSmooth;
            cinematicOn = false;
        }
    }

    /** FOV multiplier, evaluated every frame. */
    public static float fovMultiplier() {
        long now = System.nanoTime();
        float dt = Math.min(0.1f, (now - lastNanos) / 1e9f);
        lastNanos = now;
        float target = held ? (float) (1.0 / level) : 1f;
        if (Modules.ZOOM_SMOOTH.on()) current += (target - current) * Math.min(1f, dt * 14f);
        else current = target;
        if (Math.abs(current - target) < 0.0005f) current = target;
        return current;
    }

    /** Returns true when the scroll was consumed by zoom. */
    public static boolean scroll(double dy) {
        if (!held || !Modules.ZOOM_SCROLL.on() || dy == 0) return false;
        level = Math.max(1.5, Math.min(50, level * (dy > 0 ? 1.25 : 0.8)));
        return true;
    }

    /** Lowers mouse sensitivity proportionally to the zoom so aiming stays natural. */
    public static double sensitivity(double s) {
        if (current >= 0.999f) return s;
        double d = s * 0.6 + 0.2;
        d *= Math.cbrt(current);
        return (d - 0.2) / 0.6;
    }
}
