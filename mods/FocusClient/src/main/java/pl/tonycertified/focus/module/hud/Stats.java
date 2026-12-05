package pl.tonycertified.focus.module.hud;

import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

import java.util.ArrayDeque;
import java.util.Deque;

/** Live counters fed by mixins/events: CPS, reach, combo. */
public final class Stats {
    private Stats() {}

    @SuppressWarnings("unchecked")
    private static final Deque<Long>[] CLICKS = new Deque[]{new ArrayDeque<Long>(), new ArrayDeque<Long>()};
    public static double lastReach = 0;
    private static int combo = 0;
    private static long lastHit = 0;
    private static int lastHurtTime = 0;

    public static synchronized void click(int button) {
        if (button < 0 || button > 1) return;
        CLICKS[button].addLast(System.currentTimeMillis());
    }

    public static synchronized int cps(int button) {
        Deque<Long> d = CLICKS[button];
        long now = System.currentTimeMillis();
        while (!d.isEmpty() && now - d.peekFirst() > 1000) d.pollFirst();
        return d.size();
    }

    public static int combo() { return combo; }

    public static void onAttack(Entity target) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.player == null) return;
        Vec3 eye = mc.player.getEyePosition();
        AABB b = target.getBoundingBox();
        double cx = Math.max(b.minX, Math.min(eye.x, b.maxX));
        double cy = Math.max(b.minY, Math.min(eye.y, b.maxY));
        double cz = Math.max(b.minZ, Math.min(eye.z, b.maxZ));
        lastReach = eye.distanceTo(new Vec3(cx, cy, cz));
        long now = System.currentTimeMillis();
        combo = now - lastHit > 2500 ? 1 : combo + 1;
        lastHit = now;
    }

    public static void tick() {
        Minecraft mc = Minecraft.getInstance();
        if (mc.player == null) { combo = 0; return; }
        int ht = mc.player.hurtTime;
        if (ht > lastHurtTime) combo = 0; // we took a hit
        lastHurtTime = ht;
        if (System.currentTimeMillis() - lastHit > 2500) combo = 0;
    }
}
