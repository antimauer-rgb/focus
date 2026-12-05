package pl.tonycertified.focus.module;

import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;

/** A configurable module option (bool / slider / color / choice / text). */
public abstract class Setting<T> {
    public final String id;
    public final String name;
    protected T value;
    public final T def;
    /** Only shown when this returns true (e.g. sub-options of a toggle). */
    public java.util.function.BooleanSupplier visible = () -> true;

    protected Setting(String id, String name, T def) {
        this.id = id;
        this.name = name;
        this.def = def;
        this.value = def;
    }

    public T get() { return value; }
    public void set(T v) { value = v; }
    public void reset() { value = def; }
    public abstract JsonElement save();
    public abstract void load(JsonElement e);

    public Setting<T> showIf(java.util.function.BooleanSupplier s) { this.visible = s; return this; }

    public static final class Bool extends Setting<Boolean> {
        public Bool(String id, String name, boolean def) { super(id, name, def); }
        public boolean on() { return value; }
        public void toggle() { value = !value; }
        public JsonElement save() { return new JsonPrimitive(value); }
        public void load(JsonElement e) { if (e.isJsonPrimitive()) value = e.getAsBoolean(); }
    }

    public static final class Slider extends Setting<Double> {
        public final double min, max, step;
        public final String unit;
        public Slider(String id, String name, double def, double min, double max, double step, String unit) {
            super(id, name, def);
            this.min = min; this.max = max; this.step = step; this.unit = unit;
        }
        public float f() { return value.floatValue(); }
        public int i() { return (int) Math.round(value); }
        @Override public void set(Double v) {
            double c = Math.max(min, Math.min(max, v));
            value = step > 0 ? Math.round(c / step) * step : c;
        }
        public String display() {
            return (step >= 1 ? String.valueOf(Math.round(value)) : String.format(java.util.Locale.ROOT, step >= 0.1 ? "%.1f" : "%.2f", value)) + unit;
        }
        public JsonElement save() { return new JsonPrimitive(value); }
        public void load(JsonElement e) { if (e.isJsonPrimitive()) set(e.getAsDouble()); }
    }

    public static final class Color extends Setting<Integer> {
        public Color(String id, String name, int argb) { super(id, name, argb); }
        public int argb() { return value; }
        public JsonElement save() { return new JsonPrimitive(value); }
        public void load(JsonElement e) { if (e.isJsonPrimitive()) value = e.getAsInt(); }
    }

    public static final class Choice extends Setting<Integer> {
        public final String[] options;
        public Choice(String id, String name, int def, String... options) { super(id, name, def); this.options = options; }
        public int index() { return value; }
        public String label() { return options[Math.max(0, Math.min(options.length - 1, value))]; }
        public void next(int dir) { value = Math.floorMod(value + dir, options.length); }
        public JsonElement save() { return new JsonPrimitive(value); }
        public void load(JsonElement e) { if (e.isJsonPrimitive()) value = Math.max(0, Math.min(options.length - 1, e.getAsInt())); }
    }

    public static final class Text extends Setting<String> {
        public final int maxLen;
        public Text(String id, String name, String def, int maxLen) { super(id, name, def); this.maxLen = maxLen; }
        public JsonElement save() { return new JsonPrimitive(value); }
        public void load(JsonElement e) { if (e.isJsonPrimitive()) value = e.getAsString(); }
    }
}
