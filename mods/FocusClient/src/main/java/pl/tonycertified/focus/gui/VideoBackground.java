package pl.tonycertified.focus.gui;

import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.textures.FilterMode;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;
import org.lwjgl.system.MemoryUtil;
import pl.tonycertified.focus.FocusClient;
import pl.tonycertified.focus.render.Draw;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.InputStream;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;

/**
 * Looping main-menu video. Frames are pre-blurred JPEGs packed in assets/focus/video/menu.fvid
 * (header "FVID", count, width, height, fps, then [len, jpeg bytes] per frame). A daemon thread
 * decodes ahead into a tiny queue; the render thread copies the due frame into one DynamicTexture.
 * Playback time only advances while the menu is actually rendered, so minimising / playing
 * never makes the video "catch up" or jump.
 */
public final class VideoBackground {
    public static final Identifier ID = Draw.id("dynamic/menu_video");

    private record Frame(long seq, int[] abgr) {}

    private static boolean started, failed;
    private static volatile boolean ready;
    private static int w, h, fps, count;
    private static byte[] data;
    private static int[] offsets;
    private static final BlockingQueue<Frame> QUEUE = new ArrayBlockingQueue<>(4);

    private static DynamicTexture texture;
    private static double playTime;
    private static long shownSeq = -1;
    private static Frame pending;

    private VideoBackground() {}

    public static int width() { return w; }
    public static int height() { return h; }

    /** Advances playback by dt seconds and uploads the due frame. Returns false until a frame is shown. */
    public static boolean update(float dt) {
        if (failed) return false;
        if (!started) start();
        if (!ready) return false;
        if (texture == null) {
            texture = new DynamicTexture(() -> "focus menu video", w, h, true) {
                { this.sampler = RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR); }
            };
            Minecraft.getInstance().getTextureManager().register(ID, texture);
        }
        playTime += Math.max(0, Math.min(dt, 0.1f));
        long target = (long) (playTime * fps);
        Frame latest = null;
        while (true) {
            Frame f = pending != null ? pending : QUEUE.poll();
            pending = null;
            if (f == null) break;
            if (f.seq > target) { pending = f; break; }
            latest = f;
        }
        if (latest != null && latest.seq != shownSeq) {
            MemoryUtil.memIntBuffer(texture.getPixels().getPointer(), w * h).put(0, latest.abgr);
            texture.upload();
            shownSeq = latest.seq;
        }
        return shownSeq >= 0;
    }

    private static void start() {
        started = true;
        try (InputStream raw = VideoBackground.class.getResourceAsStream("/assets/focus/video/menu.fvid")) {
            if (raw == null) throw new IllegalStateException("menu.fvid missing");
            DataInputStream in = new DataInputStream(raw);
            if (in.readInt() != 0x46564944) throw new IllegalStateException("bad header"); // "FVID"
            count = in.readInt(); w = in.readInt(); h = in.readInt(); fps = in.readInt();
            data = in.readAllBytes();
            offsets = new int[count];
            int p = 0;
            for (int i = 0; i < count; i++) {
                offsets[i] = p;
                int len = ((data[p] & 0xFF) << 24) | ((data[p + 1] & 0xFF) << 16) | ((data[p + 2] & 0xFF) << 8) | (data[p + 3] & 0xFF);
                p += 4 + len;
            }
        } catch (Exception e) {
            failed = true;
            FocusClient.LOG.warn("Menu video unavailable, using static background", e);
            return;
        }
        ImageIO.setUseCache(false);
        Thread t = new Thread(VideoBackground::decodeLoop, "Focus menu video");
        t.setDaemon(true);
        t.setPriority(Thread.MIN_PRIORITY + 1);
        t.start();
    }

    private static void decodeLoop() {
        long seq = 0;
        int[] argb = new int[w * h];
        try {
            while (true) {
                int idx = (int) (seq % count);
                int off = offsets[idx];
                int len = ((data[off] & 0xFF) << 24) | ((data[off + 1] & 0xFF) << 16) | ((data[off + 2] & 0xFF) << 8) | (data[off + 3] & 0xFF);
                BufferedImage img = ImageIO.read(new ByteArrayInputStream(data, off + 4, len));
                if (img == null || img.getWidth() != w || img.getHeight() != h) throw new IllegalStateException("bad frame " + idx);
                img.getRGB(0, 0, w, h, argb, 0, w);
                int[] abgr = new int[w * h];
                for (int i = 0; i < abgr.length; i++) {
                    int c = argb[i];
                    abgr[i] = 0xFF000000 | (c & 0x0000FF00) | ((c >> 16) & 0xFF) | ((c & 0xFF) << 16);
                }
                QUEUE.put(new Frame(seq++, abgr)); // blocks while the menu is not being shown
                ready = true;
            }
        } catch (InterruptedException ignored) {
        } catch (Throwable e) {
            failed = true;
            FocusClient.LOG.warn("Menu video decoder stopped", e);
        }
    }
}
