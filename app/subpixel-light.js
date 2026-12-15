// Draws the Subpixel style's background with WebGL: red, green and blue dots close
// together on one shared lattice, with a hint of moiré from faint, slightly mismatched
// copies. Where the light is strong the dots swell, overlap and blur; where it ends they
// are small and faint. The glass is flat and rolls over sharply along the screen's edges.
// Without WebGL the stylesheet's own dots stay in place.

const ambient = document.querySelector('body > .ambient');
const root = document.documentElement;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const vertexSource = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
const fragmentSource = `
precision highp float;
uniform vec2 size;      // CSS pixels
uniform float scale;    // canvas pixels per CSS pixel
uniform vec2 cell;      // canvas pixels between dots, and between rows
uniform float time;     // seconds
uniform vec3 glowA, glowB, glowC;
uniform float radius;   // corner radius of the glass, in CSS pixels

const float CENTRE_BLUR = 1.0;   // how far bright dots melt together
const float BURN = 1.1;          // overexposure in the hottest part
const float ZOOM = 0.10;         // how much larger the pattern gets in the centre
const float MARGIN = 8.;         // frame around the screen, in CSS pixels
const float ROLL = 30.;          // width of the rolled glass edge, in CSS pixels
const float OUTSIDE = 0.075;      // light left where the glow has ended
const float WAVE = 60.;          // length of the noise waves, in pitches
const float WANDER = 0.35;       // shared dot movement, in pitches
const float SPLIT = 0.14;        // each colour's distance from its trio's middle, inside the glow
const float SPLIT_DARK = 0.29;   // and outside it, where a third would keep them fully apart
const float MOIRE = 0.26;        // how strongly the mismatched grids show through
const float CLOUDS = 0.12;       // colour drift in the blurred areas

vec2 hash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

// Smooth noise whose values breathe in place, from -1 to 1 in each direction.
vec2 cells(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec2 a = sin(hash(i) * 6.2832 + t);
  vec2 b = sin(hash(i + vec2(1., 0.)) * 6.2832 + t);
  vec2 c = sin(hash(i + vec2(0., 1.)) * 6.2832 + t);
  vec2 d = sin(hash(i + vec2(1., 1.)) * 6.2832 + t);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Two turned layers, so the noise's own square cells never show.
vec2 wander(vec2 p, float t) {
  return .6 * cells(mat2(.80, .60, -.60, .80) * p, t) +
    .5 * cells(mat2(.38, -.92, .92, .38) * p * 1.37 + 7.3, t * 1.21);
}

// One soft peak (1) per dot of a hexagonal lattice, falling to 0 between them.
float lattice(vec2 p) {
  const float k = 6.28318, h = 0.57735;
  return (cos(k * (p.x - h * p.y)) + cos(k * (p.x + h * p.y)) + cos(k * 2. * h * p.y) + 1.5) / 4.5;
}

// The same lattice turned and stretched a little, to beat against the straight one.
float askew(vec2 p, float turn, float stretch) {
  return lattice(mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p * stretch);
}

float pool(vec2 uv, vec2 centre, vec2 radius, vec3 phase) {
  centre += radius * (.50 * sin(vec2(time * .34, time * .29) + phase.xy) + .16 * sin(vec2(time * .61, time * .53) + phase.yz));
  vec2 d = (uv - centre) / (radius * (1. + .14 * sin(time * .27 + phase.z)));
  // Steady across the middle, then a clear drop where the glow ends.
  return exp(-.70 * pow(dot(d, d), 2.4));
}

float rollWidth() { return min(ROLL, min(size.x, size.y) * .05); }

// Distance inwards from the rounded edge of the screen.
float inside(vec2 css) {
  float corner = max(radius, rollWidth() * 1.3);
  vec2 q = abs(css - size * .5) - size * .5 + MARGIN + corner;
  return corner - length(max(q, 0.)) - min(max(q.x, q.y), 0.);
}

void main() {
  vec2 css = vec2(gl_FragCoord.x, size.y * scale - gl_FragCoord.y) / scale;

  // Glass with a rolled edge: flat across the screen, then a quarter circle that ends
  // in a straight drop. The picture wraps around it, so dots crowd together there.
  vec2 q = css / size * 2. - 1.;
  float depth = inside(css);
  float roll = clamp(1. - depth / rollWidth(), 0., .999);
  float height = sqrt(1. - roll * roll);
  vec2 inwards = vec2(inside(css + vec2(1., 0.)) - inside(css - vec2(1., 0.)),
    inside(css + vec2(0., 1.)) - inside(css - vec2(0., 1.))) * .5;
  css -= inwards * rollWidth() * (asin(roll) - roll);
  vec2 uv = css / size;

  // The light: three wide pools over a faint base.
  vec3 light = glowA * OUTSIDE;
  light = mix(light, glowA, .92 * pool(uv, vec2(.22, .40), vec2(.44, .55), vec3(0., 1.3, .4)));
  light = mix(light, glowB, .74 * pool(uv, vec2(.36, .96), vec2(.42, .42), vec3(2.1, .2, 1.9)));
  light = mix(light, glowC, .58 * pool(uv, vec2(.56, .56), vec2(.30, .38), vec3(4.0, 3.1, 3.3)));
  float strength = max(light.r, max(light.g, light.b));
  // Like an overexposed lamp: size and brightness peak in a small hot core, while
  // the blur lingers around it and fades out slowly.
  float heat = pow(strength, 2.);
  float melt = (1. - exp(-2.4 * strength * strength)) * 1.1 * CENTRE_BLUR;

  // The dots.
  // The pattern is magnified around the middle of the light and eases back to its
  // normal size as the light falls off.
  vec2 hot = size * (vec2(.37, .58) + .05 * sin(vec2(time * .11, time * .09 + 1.)));
  vec2 away = css - hot;
  float reach = length(away / (vec2(.42, .52) * max(size, size.yx * .6)));
  vec2 lens = css - away * ZOOM * exp(-reach * reach);
  vec2 p = (lens * scale - floor(size * scale * .5)) / cell * vec2(1., .866025);
  p += WANDER * wander(p / WAVE, time * .55);
  vec2 noise = p / (WAVE * .8);
  vec2 red = wander(noise + 17., time * .27);
  vec2 green = wander(noise + 53., time * .31);
  vec2 blue = wander(noise + 91., time * .23);
  // The colours come apart as the light fades.
  float apart = mix(SPLIT_DARK, SPLIT, smoothstep(.08, .65, strength));
  // The three colours form small triangles on one shared lattice, close enough to
  // overlap a little. On their own they can't form moiré bands.
  vec3 peak = vec3(
    lattice(p - apart * vec2(1., 0.)),
    lattice(p - apart * vec2(-.5, .866)),
    lattice(p - apart * vec2(-.5, -.866)));

  // A hint of moiré: mix in slightly mismatched grids, whose wide, soft bands drift.
  float sway = .004 * sin(time * .13);
  peak = mix(peak, vec3(
    askew(p - apart * vec2(1., 0.), .012 + sway, 1.003),
    askew(p - apart * vec2(-.5, .866), -.011 + sway, 1.009),
    askew(p - apart * vec2(-.5, -.866), .004 - sway, .988)), MOIRE);

  // Stronger light makes larger dots. A lens focuses green best and blue worst.
  vec3 edge = mix(vec3(.68), vec3(.42), mix(light * light, vec3(heat), .5));
  // Small dots need an edge at least a pixel wide, or they shimmer.
  float crisp = max(.20, 2.3 / cell.x) * min(1. / height, 4.);
  vec3 soft = mix(vec3(crisp), vec3(max(crisp, .52)), melt) * vec3(1., .98, 1.03);
  vec3 dots = smoothstep(edge - soft, edge + soft, peak);
  // Out of focus, they melt into soft clouds of whichever colour is ahead there.
  vec3 clouds = .56 + CLOUDS * vec3(red.x, green.x, blue.x);
  dots = mix(dots, clouds, melt * mix(.16, .46, heat));

  // Each row adds up to the same total, so equal light stays neutral.
  vec3 lit = light * dots;
  vec3 colour = vec3(
    dot(lit, vec3(1., .10, .16)),
    dot(lit, vec3(.10, .92, .24)),
    dot(lit, vec3(.10, .16, 1.)));
  vec3 spill = light * mix(.04, .20, melt);
  colour = spill + min(colour, 1.) * (1. - spill);
  colour = 1. - exp(-colour * (1.6 + BURN * heat));

  // Light catching the shoulder of the roll, strongest towards the top left.
  colour += vec3(.80, .86, 1.) * .07 * roll * roll * height * 2. * smoothstep(.9, -.9, (q.x + q.y) * .5) * strength;
  // Clip the last trace of light, so unlit glass is truly black.
  colour = max(colour - .016, 0.) * 1.016;
  // Brightness follows the shape of the glass, then the black frame begins at once.
  colour *= height * clamp(depth * scale + .5, 0., 1.);

  // A trace of grain hides banding in the wide, smooth gradients.
  colour += (hash(gl_FragCoord.xy).x - .5) / 255. * step(.004, colour);
  gl_FragColor = vec4(colour, 1.);
}`;

const swatch = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
const readColour = name => {
  swatch.fillStyle = '#000';
  swatch.fillStyle = getComputedStyle(ambient).getPropertyValue(name).trim();
  swatch.fillRect(0, 0, 1, 1);
  return [...swatch.getImageData(0, 0, 1, 1).data].slice(0, 3).map(value => value / 255);
};
// Brighten each glow: half by plain gain, which fades soft colours to white, and half
// only until its strongest channel is full, which keeps the tint. Gain alone loses the
// colour and tint alone lets it take over.
const readGlow = name => {
  const colour = readColour(name);
  const tint = Math.min(2.6, 1 / Math.max(...colour, .01));
  return colour.map(value => (Math.min(1, value * 2.6) + value * tint) / 2);
};

// Corner radius of each iPhone screen, by its size in points. Browsers don't report it.
const screenCorners = {
  '375x812': 42, '414x896': 41, '390x844': 47, '428x926': 53, '393x852': 55, '430x932': 55,
  '402x874': 62, '440x956': 62, '420x912': 62,
};
// As a home-screen app the page fills the phone's screen, so the glass follows its corners,
// drawn in by the 8px frame. Anywhere else the corner just scales with the window.
const cornerRadius = width => {
  if (navigator.standalone === true) {
    const sides = [screen.width, screen.height].sort((a, b) => a - b);
    const corner = screenCorners[sides.join('x')];
    if (corner) return corner - 8;
  }
  return Math.min(52, Math.max(20, width * .045));
};

let view = null, unsupported = false;

function start() {
  const canvas = document.createElement('canvas');
  canvas.className = 'subpixel-light';
  const gl = canvas.getContext('webgl', {alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power'});
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const uniform = Object.fromEntries(['size', 'scale', 'cell', 'time', 'glowA', 'glowB', 'glowC', 'radius']
    .map(name => [name, gl.getUniformLocation(program, name)]));
  const names = ['--glow-a', '--glow-b', '--glow-c'];
  // The app fades its glow colours with a CSS transition, so after a change keep
  // reading them until that has finished.
  let glow = names.map(readGlow), settled = performance.now() + 2000;
  let frame = 0, last = 0, clock = 40, stopped = false;

  const still = () => document.body.classList.contains('still-background') ||
    (reducedMotion.matches && !document.body.classList.contains('motion-explicit'));

  const draw = () => {
    const width = canvas.clientWidth || innerWidth, height = canvas.clientHeight || innerHeight;
    // Two canvas pixels per CSS pixel is plenty for soft dots; cap the total too.
    const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.6e6 / (width * height)));
    const w = Math.round(width * scale), h = Math.round(height * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform2f(uniform.size, width, height);
    gl.uniform1f(uniform.scale, w / width);
    // Whole pixels between dots and rows: otherwise each dot lands differently on the
    // screen's own pixels, and that mismatch shows up as faint moiré.
    const pitch = Math.max(6, Math.round(8 * w / width));
    gl.uniform2f(uniform.cell, pitch, Math.round(pitch * .866));
    gl.uniform1f(uniform.time, clock);
    gl.uniform1f(uniform.radius, cornerRadius(width));
    gl.uniform3fv(uniform.glowA, glow[0]);
    gl.uniform3fv(uniform.glowB, glow[1]);
    gl.uniform3fv(uniform.glowC, glow[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const tick = now => {
    frame = 0;
    if (stopped || document.hidden) return;
    const fading = now < settled;
    // The movement is slow, so 30 frames a second is enough and saves battery.
    if (now - last >= 30) {
      const step = Math.min(.1, (now - last) / 1000);
      last = now;
      if (!still()) clock += step;
      if (fading) glow = names.map(readGlow);
      draw();
    }
    if (!still() || fading) frame = requestAnimationFrame(tick);
  };
  const wake = () => { if (!frame && !stopped) frame = requestAnimationFrame(tick); };
  const refresh = () => { settled = performance.now() + 2000; wake(); };
  const resize = () => { if (!stopped) { draw(); wake(); } };
  const lost = event => { event.preventDefault(); stop(); };

  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', refresh);
  root.addEventListener('transitionend', refresh);
  reducedMotion.addEventListener('change', wake);
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', sync);
  ambient.append(canvas);
  ambient.classList.add('has-subpixel-light');
  draw();
  wake();

  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', refresh);
    root.removeEventListener('transitionend', refresh);
    reducedMotion.removeEventListener('change', wake);
    canvas.remove();
    ambient.classList.remove('has-subpixel-light');
    view = null;
  };
  return {refresh, stop};
}

function sync() {
  const wanted = root.dataset.libraryStyle === 'subpixel';
  if (wanted && !view && !unsupported) {
    view = start();
    unsupported = !view;
  } else if (!wanted && view) view.stop();
  else view?.refresh();
}

if (ambient) {
  new MutationObserver(sync).observe(root, {attributes: true});
  new MutationObserver(() => view?.refresh()).observe(document.body, {attributes: true, attributeFilter: ['class']});
  sync();
}
