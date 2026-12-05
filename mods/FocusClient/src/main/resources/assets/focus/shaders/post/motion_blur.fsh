#version 330

uniform sampler2D InSampler;
uniform sampler2D PrevSampler;

layout(std140) uniform MotionBlurConfig {
    float BlendFactor;
};

in vec2 texCoord;

out vec4 fragColor;

void main() {
    vec4 cur = texture(InSampler, texCoord);
    vec4 prev = texture(PrevSampler, texCoord);
    // Frame accumulation: keep a fraction of the previous accumulated frame.
    fragColor = vec4(mix(cur.rgb, prev.rgb, BlendFactor), 1.0);
}
