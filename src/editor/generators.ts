import { STARTERS } from './code'

/**
 * Ready-made code layers for the Generators menu. Each is ordinary code-layer source: once added it is edited in
 * the panel like any other. `square` ones are sized to the frame's shorter side and centred; the rest fill it.
 */
export type Generator = { id: string; label: string; hint: string; kind: 'shader' | 'canvas'; src: string; square?: boolean; p: number[]; names?: string[] }

const KALEIDOSCOPE = `// Kaleidoscope tunnel. Nothing is random: one small pattern is drawn in a wedge, mirrored around the
// centre, and repeated inward forever, so the camera can swirl and pull in without end.
// p1 = mirrors, p2 = swirl, p3 = pull speed (middle = still), p4 = colour fringe,
// p5 = line thickness, p6 = glow, p7 = turn speed (middle = still), p8 = detail.
const float PI = 3.14159265;
#define LINE (0.01 + p5 * 0.1)
#define GLOW (p6 * 2.0)

// a line of half-width w at distance d, never thinner than a pixel
float ln(float d, float w, float px) { w = max(w, px); return smoothstep(w, w * 0.35, d) + GLOW * 0.35 * smoothstep(w * 6.0, 0.0, d); }
// 1 for the first \`on\` of every repeat, soft-edged
float gate(float x, float on) { x = fract(x); return smoothstep(0.0, 0.04, x) * smoothstep(on, on - 0.04, x); }

float scene(vec2 p) {
  float seg = floor(3.0 + p1 * 21.0);            // number of mirrors
  float r = length(p) + 1e-5;
  float lr = log(r);
  float a = atan(p.y, p.x);

  // camera: the view twists more the deeper it goes, breathes with the bar, and turns a whole number of mirrors per bar
  float swirl = (p2 - 0.5) * 3.0 * (0.75 + 0.25 * sin(uBar * 2.0 * PI));
  a += swirl * lr + uBeats * 0.25 * 2.0 * PI / seg * (p7 - 0.5) * 4.0;

  // fold the angle into one wedge, then into half of it: that is the kaleidoscope
  float w = PI / seg;
  a = abs(mod(a, 2.0 * w) - w);

  // wedge coordinates: v runs 0..1 across the half wedge, u runs inward with depth, in the same units,
  // so shapes keep their proportions at every depth. Sliding u is the camera pulling in.
  float k = 1.0 / w;
  float v = a * k;
  float u = lr * k - uBeats * (p3 - 0.5) * 2.0;
  float px = 1.5 * k / (r * 0.5 * min(uRes.x, uRes.y));

  float I = 0.0;
  // long rays down both mirror edges, broken into dashes
  I += ln(v, LINE, px) * gate(u * 0.5, 0.7);
  I += ln(1.0 - v, LINE * 0.6, px) * gate(u * 0.5 + 0.5, 0.45);
  // everything below is detail on top of the rays, faded by p8
  float D = 0.0;
  // diagonals: mirrored, they close into nested stars
  D += ln(abs(fract(u + v) - 0.5) * 0.707, LINE * 0.7, px) * gate(v * 2.0 + u, 0.5);
  D += ln(abs(fract(u * 2.0 - v * 2.0) - 0.5) * 0.354, LINE * 0.35, px) * gate(u * 0.5 + 0.25, 0.25);
  // short strokes streaming along the wedge, on a regular beat
  for (int i = 1; i < 4; i++) {
    float f = float(i) * 0.25;
    D += ln(abs(v - f), LINE * 0.3, px) * gate(u * 2.0 + f * 3.0, 0.22);
  }
  // rings
  D += 0.8 * ln(abs(fract(u * 0.5) - 0.5) * 2.0, LINE * 0.5, px) * gate(v * 3.0, 0.5);
  I += D * p8;

  // fade into the far end of the tunnel and out at the rim, with a small light at the centre
  I *= smoothstep(0.02, 0.3, r) * smoothstep(1.6, 1.0, r);
  I += exp(-r * r * 90.0) * 1.2;
  return I;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0 * uRes / min(uRes.x, uRes.y);
  float ab = p4 * 0.06;
  vec3 c = clamp(vec3(scene(p * (1.0 + ab)), scene(p), scene(p * (1.0 - ab))) * uColor, 0.0, 1.0);
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
}`

export const GENERATORS: Generator[] = [
  { id: 'kaleidoscope', label: 'Kaleidoscope', hint: 'A mirrored tunnel that swirls and pulls in on the beat', kind: 'shader', src: KALEIDOSCOPE, square: true, p: [0.25, 0.65, 0.75, 0.3, 0.25, 0.25, 0.75, 1], names: ['Mirrors', 'Swirl', 'Pull', 'Fringe', 'Line', 'Glow', 'Turn', 'Detail'] },
  { id: 'shader', label: 'Rings', hint: 'Shader: rings pulsing with the bar', kind: 'shader', src: STARTERS.shader, p: [0.5, 0.5, 0.625, 0.5, 0, 0], names: ['Count', 'Sharpness', 'Speed', 'Size', 'Warp', 'Fringe'] },
  { id: 'canvas', label: 'Spokes', hint: 'Canvas script: lines turning round a centre', kind: 'canvas', src: STARTERS.canvas, p: [0.5, 0.5, 0.5, 0.5, 0.625, 0], names: ['Count', 'Width', 'Inner', 'Length', 'Turn', 'Pulse'] },
]
