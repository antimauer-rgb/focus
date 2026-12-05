package pl.tonycertified.focus.feature;

import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import pl.tonycertified.focus.module.Modules;

public final class Freelook {
    private Freelook() {}

    private static boolean active;
    private static boolean lastKey;
    private static float yaw, pitch;
    private static CameraType previous = CameraType.FIRST_PERSON;

    public static boolean active() { return active; }
    public static float yaw() { return yaw; }
    public static float pitch() { return pitch; }

    public static void tick(boolean keyDown) {
        Minecraft mc = Minecraft.getInstance();
        boolean want;
        if (!Modules.FREELOOK.enabled || mc.player == null) want = false;
        else if (Modules.FREELOOK_TOGGLE.on()) {
            want = active;
            if (keyDown && !lastKey && mc.screen == null) want = !active;
        } else want = keyDown && mc.screen == null;
        lastKey = keyDown;
        if (want && !active) {
            yaw = mc.player.getYRot();
            pitch = mc.player.getXRot();
            previous = mc.options.getCameraType();
            if (previous.isFirstPerson()) mc.options.setCameraType(CameraType.THIRD_PERSON_BACK);
            active = true;
        } else if (!want && active) {
            active = false;
            mc.options.setCameraType(previous);
        }
    }

    /** Called instead of Entity.turn while freelook is held. */
    public static void turn(double dYaw, double dPitch) {
        yaw += (float) dYaw * 0.15f;
        float dp = (float) dPitch * 0.15f * (Modules.FREELOOK_INVERT.on() ? -1 : 1);
        pitch = Math.max(-90f, Math.min(90f, pitch + dp));
    }
}
