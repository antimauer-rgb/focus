package pl.tonycertified.focus.feature;

import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.util.Util;
import org.lwjgl.glfw.GLFW;
import org.lwjgl.glfw.GLFWImage;
import org.lwjgl.system.MemoryStack;
import org.lwjgl.system.MemoryUtil;
import pl.tonycertified.focus.FocusClient;

import java.io.InputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;

public final class WindowIcon {
    private WindowIcon() {}

    private static final int[] SIZES = {16, 32, 48, 128, 256};

    /** Returns true when our icon was applied (so vanilla's must be skipped). */
    public static boolean apply(long handle) {
        if (Util.getPlatform() == Util.OS.OSX) return false;
        List<ByteBuffer> buffers = new ArrayList<>();
        try (MemoryStack stack = MemoryStack.stackPush()) {
            GLFWImage.Buffer images = GLFWImage.malloc(SIZES.length, stack);
            for (int i = 0; i < SIZES.length; i++) {
                try (InputStream in = WindowIcon.class.getResourceAsStream("/assets/focus/textures/logo_" + SIZES[i] + ".png")) {
                    if (in == null) return false;
                    try (NativeImage img = NativeImage.read(in)) {
                        ByteBuffer bb = MemoryUtil.memAlloc(img.getWidth() * img.getHeight() * 4);
                        buffers.add(bb);
                        bb.asIntBuffer().put(img.getPixelsABGR());
                        images.position(i);
                        images.width(img.getWidth());
                        images.height(img.getHeight());
                        images.pixels(bb);
                    }
                }
            }
            images.position(0);
            GLFW.glfwSetWindowIcon(handle, images);
            return true;
        } catch (Exception e) {
            FocusClient.LOG.warn("Could not set Focus window icon", e);
            return false;
        } finally {
            buffers.forEach(MemoryUtil::memFree);
        }
    }
}
