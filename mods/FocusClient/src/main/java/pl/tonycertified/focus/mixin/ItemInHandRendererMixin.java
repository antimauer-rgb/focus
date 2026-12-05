package pl.tonycertified.focus.mixin;

import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.llamalad7.mixinextras.sugar.Local;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.math.Axis;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.ItemInHandRenderer;
import net.minecraft.tags.ItemTags;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.HumanoidArm;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import pl.tonycertified.focus.module.Modules;

@Mixin(ItemInHandRenderer.class)
public abstract class ItemInHandRendererMixin {
    @Shadow
    protected abstract void applyItemArmAttackTransform(PoseStack pose, HumanoidArm arm, float swing);

    @ModifyExpressionValue(method = "tick", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/player/LocalPlayer;getItemSwapScale(F)F"))
    private float focus$noDip(float original) {
        return Modules.OLD_ANIM.enabled && Modules.ANIM_NO_DIP.on() ? 1f : original;
    }

    @WrapOperation(method = "renderArmWithItem", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/ItemInHandRenderer;applyItemArmTransform(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/world/entity/HumanoidArm;F)V"))
    private void focus$oldAnim(ItemInHandRenderer self, PoseStack pose, HumanoidArm arm, float equip, Operation<Void> original,
                               @Local(argsOnly = true) AbstractClientPlayer player,
                               @Local(argsOnly = true) InteractionHand hand,
                               @Local(argsOnly = true) ItemStack stack,
                               @Local(argsOnly = true, ordinal = 2) float swing) {
        if (Modules.OLD_ANIM.enabled && Modules.ANIM_OLD_POS.on()) {
            // 1.7-style: item sits a little lower and closer
            pose.translate(arm == HumanoidArm.RIGHT ? 0.02f : -0.02f, -0.02f, 0.03f);
        }
        original.call(self, pose, arm, equip);
        if (!Modules.OLD_ANIM.enabled) return;
        Minecraft mc = Minecraft.getInstance();
        boolean main = hand == InteractionHand.MAIN_HAND;
        if (Modules.ANIM_BLOCKHIT.on() && main && stack.is(ItemTags.SWORDS) && mc.options.keyUse.isDown() && !player.isUsingItem()) {
            int side = arm == HumanoidArm.RIGHT ? 1 : -1;
            // swing on top of the block pose = classic blockhit
            if (swing > 0f) applyItemArmAttackTransform(pose, arm, swing);
            pose.translate(side * -0.14f, 0.12f, 0.08f);
            pose.mulPose(Axis.YP.rotationDegrees(side * 30f));
            pose.mulPose(Axis.XP.rotationDegrees(-80f));
            pose.mulPose(Axis.YP.rotationDegrees(side * 60f));
        } else if (Modules.ANIM_SWING_USE.on() && main && player.isUsingItem() && swing > 0f) {
            applyItemArmAttackTransform(pose, arm, swing);
        }
    }
}
