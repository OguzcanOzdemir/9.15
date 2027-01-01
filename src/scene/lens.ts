import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { Uniform, Vector2 } from 'three';

/** Oyunun merceği: hız bulanıklığı, renk saçılması, ağır çekim tonu, kenar karartma ve gren tek geçişte. */
export class LensEffect extends Effect {
  constructor() {
    super(
      'LensEffect',
      /* glsl */ `
      uniform float uRush; uniform float uFocus; uniform float uHit; uniform vec2 uCenter;
      float grain(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time * 7.) * 43758.5453); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
        vec2 d = uv - uCenter;
        float r = length(d * vec2(min(aspect, 1.6), 1.));
        vec3 c = inputColor.rgb;
        float amount = uRush * smoothstep(.12, .75, r);
        float split = uHit * .010 + uFocus * .0035 * smoothstep(.2, .8, r);
        if (amount > .004 || split > .0004) {
          float j = grain(uv) * .5;
          vec3 s = vec3(0.);
          for (int i = 0; i < 6; i++) {
            vec2 q = uv - d * amount * .16 * (float(i) + j) / 6.;
            s += vec3(texture2D(inputBuffer, q + d * split).r, texture2D(inputBuffer, q).g, texture2D(inputBuffer, q - d * split).b);
          }
          c = s / 6.;
        }
        // Eksi renk aşağıdaki kontrast eğrisinde küpü alınıp devleşir
        c = max(c, 0.);
        // Ağır çekimde renkler çekilir, dünya soğuk maviye döner
        float l = dot(c, vec3(.2126, .7152, .0722));
        c = mix(c, mix(vec3(l), c, .45) * vec3(.62, .88, 1.28), uFocus * .85);
        // Gölgeler laciverte, ışıklar ılığa kayar
        c = mix(c * vec3(.93, .99, 1.12), c * vec3(1.05, 1.005, .95), smoothstep(.02, .65, l));
        // Hafif kontrast ve doygunluk
        c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.14);
        c = mix(c, c * c * (3. - 2. * min(c, 1.)), .22 * step(l, 1.));
        c *= 1. - (.34 + .32 * uFocus) * smoothstep(.35, 1.15, r);
        c += (grain(uv + .5) - .5) * .018 * (.4 + l);
        // Ekran hep opaktır: seyircilerin yarı saydam kenarlarından sayfa sızmaz
        // Tek bozuk piksel, arkadan gelen ışımayla ekranın yarısını karartır
        if (any(isnan(c)) || any(isinf(c))) c = vec3(0.);
        outputColor = vec4(clamp(c, 0., 64.), 1.);
      }`,
      {
        blendFunction: BlendFunction.SRC,
        attributes: EffectAttribute.CONVOLUTION,
        uniforms: new Map<string, Uniform>([['uRush', new Uniform(0)], ['uFocus', new Uniform(0)], ['uHit', new Uniform(0)], ['uCenter', new Uniform(new Vector2(0.5, 0.5))]]),
      },
    );
  }

  set(rush: number, focus: number, hit: number, center: { x: number; y: number }): void {
    this.uniforms.get('uRush')!.value = rush;
    this.uniforms.get('uFocus')!.value = focus;
    this.uniforms.get('uHit')!.value = hit;
    (this.uniforms.get('uCenter')!.value as Vector2).set(center.x, center.y);
  }
}
