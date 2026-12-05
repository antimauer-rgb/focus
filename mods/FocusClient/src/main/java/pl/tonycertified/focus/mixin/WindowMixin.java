package pl.tonycertified.focus.mixin;

import com.mojang.blaze3d.platform.IconSet;
import com.mojang.blaze3d.platform.Window;
import net.minecraft.server.packs.PackResources;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.tonycertified.focus.feature.WindowIcon;

@Mixin(Window.class)
public abstract class WindowMixin {
    @Inject(method = "setIcon", at = @At("HEAD"), cancellable = true)
    private void focus$icon(PackResources pack, IconSet set, CallbackInfo ci) {
        if (WindowIcon.apply(((Window) (Object) this).handle())) ci.cancel();
    }
}
