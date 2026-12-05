package pl.tonycertified.focus.module;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.tonycertified.focus.util.Lang;

import java.util.ArrayList;
import java.util.List;

public class Module {
    public final String id;
    public final String icon;
    public final Category category;
    private final String namePl, nameEn, descPl, descEn;
    public boolean enabled;
    public final boolean defaultEnabled;
    public final List<Setting<?>> settings = new ArrayList<>();
    /** Accent used for the card icon. */
    public int accent = 0xFFA855F7;

    public Module(String id, String icon, Category category, String namePl, String nameEn, String descPl, String descEn, boolean enabled) {
        this.id = id;
        this.icon = icon;
        this.category = category;
        this.namePl = namePl;
        this.nameEn = nameEn;
        this.descPl = descPl;
        this.descEn = descEn;
        this.enabled = enabled;
        this.defaultEnabled = enabled;
    }

    public String name() { return Lang.t(namePl, nameEn); }
    public String desc() { return Lang.t(descPl, descEn); }

    public <S extends Setting<?>> S add(S s) {
        settings.add(s);
        return s;
    }

    public Module accent(int argb) { this.accent = argb; return this; }

    public void toggle() {
        enabled = !enabled;
        onToggle();
    }

    public void onToggle() {}

    public JsonObject save() {
        JsonObject o = new JsonObject();
        o.addProperty("enabled", enabled);
        JsonObject s = new JsonObject();
        for (Setting<?> st : settings) s.add(st.id, st.save());
        o.add("settings", s);
        return o;
    }

    public void load(JsonObject o) {
        if (o.has("enabled")) enabled = o.get("enabled").getAsBoolean();
        if (o.has("settings")) {
            JsonObject s = o.getAsJsonObject("settings");
            for (Setting<?> st : settings) {
                JsonElement e = s.get(st.id);
                if (e != null) {
                    try { st.load(e); } catch (Exception ignored) {}
                }
            }
        }
    }
}
