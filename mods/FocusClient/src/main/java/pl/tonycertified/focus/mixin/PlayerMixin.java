package pl.tonycertified.focus.mixin;

import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.tonycertified.focus.feature.Nick;

@Mixin(Player.class)
public abstract class PlayerMixin {
    @Inject(method = "getDisplayName", at = @At("RETURN"), cancellable = true)
    private void focus$nick(CallbackInfoReturnable<Component> cir) {
        if (Nick.active() && (Object) this == Minecraft.getInstance().player) cir.setReturnValue(Nick.replace(cir.getReturnValue()));
    }
}
