package pl.tonycertified.focus.module;

import com.google.gson.JsonObject;
import net.minecraft.client.gui.GuiGraphics;

/** A draggable HUD element. Position is stored as a fraction of the screen (0..1) of its top-left corner. */
public abstract class HudModule extends Module {
    public double x, y;
    public float scale = 1f;
    public final double defX, defY;
    public final Setting.Bool background;
    public final Setting.Color textColor;
    /** Last rendered size in unscaled GUI pixels. */
    public int w = 40, h = 12;

    protected HudModule(String id, String icon, String namePl, String nameEn, String descPl, String descEn, boolean enabled, double x, double y) {
        super(id, icon, Category.HUD, namePl, nameEn, descPl, descEn, enabled);
        this.x = this.defX = x;
        this.y = this.defY = y;
        background = add(new Setting.Bool("background", pl.tonycertified.focus.util.Lang.t("Tło", "Background"), true));
        textColor = add(new Setting.Color("color", pl.tonycertified.focus.util.Lang.t("Kolor tekstu", "Text color"), 0xFFFFFFFF));
        accent(0xFF38BDF8);
    }

    /** Draws at (0,0) in local space; returns nothing — must set {@link #w} and {@link #h}. */
    public abstract void draw(GuiGraphics g, boolean editor);

    /** Sample text for the HUD editor when there is no live data. */
    public boolean visibleInGame() { return true; }

    public int px(int screenW) { return (int) Math.round(x * screenW); }
    public int py(int screenH) { return (int) Math.round(y * screenH); }

    @Override
    public JsonObject save() {
        JsonObject o = super.save();
        o.addProperty("x", x);
        o.addProperty("y", y);
        o.addProperty("scale", scale);
        return o;
    }

    @Override
    public void load(JsonObject o) {
        super.load(o);
        if (o.has("x")) x = o.get("x").getAsDouble();
        if (o.has("y")) y = o.get("y").getAsDouble();
        if (o.has("scale")) scale = o.get("scale").getAsFloat();
    }

    public void resetPosition() {
        x = defX;
        y = defY;
        scale = 1f;
    }
}
