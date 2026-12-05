package pl.tonycertified.focus.mixin;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.PlayerTabOverlay;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.tonycertified.focus.feature.Nick;

@Mixin(PlayerTabOverlay.class)
public abstract class PlayerTabOverlayMixin {
    @Inject(method = "getNameForDisplay", at = @At("RETURN"), cancellable = true)
    private void focus$nick(PlayerInfo info, CallbackInfoReturnable<Component> cir) {
        var p = Minecraft.getInstance().player;
        if (p != null && info.getProfile().id().equals(p.getUUID()) && Nick.active()) cir.setReturnValue(Nick.replace(cir.getReturnValue()));
    }
}
