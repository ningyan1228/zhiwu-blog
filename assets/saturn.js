// Distances are in pixels of the original wallpaper, measured from the planet's centre.
const projection = `
  vec4 project(vec2 p) {
    return vec4((p.x + 720.) / 658. - 1., -p.y / 350., 0., 1.);
  }
`;

const globeVertex = `
  attribute vec2 position;
  varying vec2 offset;
  ${projection}
  void main() {
    offset = position * 350.;
    gl_Position = project(offset);
  }
`;

const globeFragment = `
  precision highp float;
  uniform sampler2D bands;
  uniform float turns;
  varying vec2 offset;
  void main() {
    // Orthographic ray / oblate spheroid intersection, with the spin axis at 20 degrees.
    vec2 p = mat2(.939693,.342020,-.342020,.939693) * offset;
    vec2 xy = p / vec2(349.,341.);
    float rr = dot(xy,xy);
    if (rr >= 1.) discard;
    float z = sqrt(1. - rr);
    vec3 normal = normalize(vec3(xy.x,xy.y * 1.02346,z));
    // Tip the pole towards the viewer so bands pass behind the near side of the rings.
    float lat = asin(clamp(.9962 * xy.y - .08716 * z, -1., 1.));
    float lon = atan(xy.x, .9962 * z + .08716 * xy.y);
    vec2 uv = vec2(.5 + lon / 6.2831853 - turns, .5 + lat / 3.14159265);
    float cloud = texture2D(bands,uv).r - .46;
    float polar = smoothstep(1.24,1.56,abs(lat));
    cloud *= 1. - polar;

    // Light and atmospheric scattering stay in the observer's frame during rotation.
    float sun = dot(normal,vec3(-.617,-.787,0.));
    float light = smoothstep(-.38,.54,sun);
    float day = smoothstep(.39,1.02,sun + .16 * cloud + .13 * xy.y + .09);
    float warmth = smoothstep(.035,.46,cloud);
    vec3 night = vec3(.005,.012,.025);
    vec3 sky = vec3(.31,.387,.46);
    vec3 cream = vec3(1.,.855,.71);
    vec3 color = mix(night,sky,light);
    color = mix(color,cream,day);
    color += (cloud * vec3(.37,.302,.23) + warmth * vec3(.185,.064,.006))
             * smoothstep(-.32,.30,sun) * (1. - .58 * day);
    color += vec3(.034,.065,.105) * smoothstep(-.54,.2,sun) * smoothstep(-.25,.18,xy.y);
    color += vec3(.24,.19,.136) * pow(1. - z,3.) * light;
    color += vec3(.034,.068,.11) * pow(1. - z,3.5) * (1. - light);

    // Leave the photographic foreground rings and the atmospheric rim untouched.
    float ring = 32.5 - .000098 * p.x * p.x;
    float mask = smoothstep(19.,25.,abs(p.y - ring));
    float alpha = (1. - smoothstep(.86,.993,rr)) * mask;
    gl_FragColor = vec4(color * alpha,alpha);
  }
`;

const dustVertex = `
  attribute vec3 orbit;
  uniform float seconds;
  uniform float scale;
  varying float opacity;
  ${projection}
  void main() {
    float r = orbit.x;
    float a = orbit.y + seconds * .042 * pow(565. / r,1.5);
    float depth = sin(a);
    vec2 p = vec2(r * cos(a),r * .102 * depth - 23.);
    vec2 offset = mat2(.939693,-.342020,.342020,.939693) * p;
    gl_Position = project(offset);
    gl_PointSize = max(1.,(1.4 + 3.2 * orbit.z) * scale);
    float visible = depth > 0. ? 1. : smoothstep(347.,366.,length(p)) * .46;
    opacity = visible * (.13 + orbit.z * .73) * (.86 + .14 * sin(4. * seconds + orbit.y));
  }
`;

const dustFragment = `
  precision mediump float;
  varying float opacity;
  void main() {
    float glow = 1. - smoothstep(.0,.5,length(gl_PointCoord - .5));
    gl_FragColor = vec4(vec3(1.,.86,.63) * glow * opacity,0.);
  }
`;

const quad = new Float32Array([-1,-1,1,-1,-1,1,1,1]);

function program(gl, vertex, fragment, attribute, data, size) {
  const result = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(result, shader);
    gl.deleteShader(shader);
  }
  gl.bindAttribLocation(result, 0, attribute);
  gl.linkProgram(result);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(result));
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return {
    uniform: name => gl.getUniformLocation(result, name),
    use() {
      gl.useProgram(result);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0);
    }
  };
}

function bindTexture(gl, image, unit) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  if (gl.getError() !== gl.NO_ERROR) throw Error("Cannot load planet texture");
}

function createSaturn(gl, [image]) {
  const globe = program(gl, globeVertex, globeFragment, "position", quad, 2);
  const turns = globe.uniform("turns");
  const particles = new Float32Array(960 * 3);
  for (let i = 0; i < particles.length; i += 3) {
    particles[i] = 490 + Math.random() * 168;
    particles[i+1] = Math.random() * 2 * Math.PI;
    particles[i+2] = Math.random() ** 6;
  }
  const dust = program(gl, dustVertex, dustFragment, "orbit", particles, 3);
  const time = dust.uniform("seconds");
  const scale = dust.uniform("scale");

  bindTexture(gl, image, 0);
  gl.blendFunc(gl.ONE, gl.ONE);

  return (rotation, seconds) => {
    globe.use();
    gl.uniform1f(turns, rotation % 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    dust.use();
    gl.uniform1f(time, seconds);
    gl.uniform1f(scale, gl.drawingBufferWidth / 1316);
    gl.enable(gl.BLEND);
    gl.drawArrays(gl.POINTS, 0, particles.length / 3);
    gl.disable(gl.BLEND);
  };
}

// NASA Earth Observatory, Black Marble (2016) and MODIS Blue Marble clouds (2002).
// https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/
// https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/
const earthVertex = `
  attribute vec2 position;
  varying vec2 offset;
  void main() {
    gl_Position = vec4(position,0.,1.);
    offset = vec2(836. * position.x + 24.,224.5 * (1. - position.y));
  }
`;

const earthFragment = `
  precision highp float;
  varying vec2 offset;
  uniform sampler2D night;
  uniform sampler2D clouds;
  uniform float turns;
  uniform float seconds;
  void main() {
    // Orthographic view over the limb. The centre of the sphere lies below the viewport.
    vec2 xy = vec2(offset.x,2370. - offset.y) / 2370.;
    float rr = dot(xy,xy);
    if (rr >= 1.) discard;
    float z = sqrt(1. - rr);
    float depth = (1. - sqrt(rr)) * 2370.;
    float lon = atan(xy.x, .566 * xy.y + .824 * z);
    float lat = asin(.824 * xy.y - .566 * z);
    vec2 uv = vec2(.85 + lon / 6.2831853 - turns, .5 - lat / 3.14159265);
    vec3 base = texture2D(night, uv).rgb;
    float lights = max(0.,base.r - base.b * .55);
    // Vary small light clusters in geographical space so they move with the land.
    float detail = texture2D(clouds,uv * 9.).r;
    lights *= .75 + 1.1 * detail;
    float horizon = exp(-depth * .013);
    float sunrise = exp(-pow(abs(offset.x-304.) / 290.,2.));
    float light = horizon * (.58 + .42 * sunrise);

    vec2 wind = vec2(.036 - seconds * .000074,0.);
    float vapor = texture2D(clouds,uv + wind).r;
    float wisps = texture2D(clouds,uv * 3. + wind * 3.2).r;
    float veil = texture2D(clouds,uv * 8. + wind * 8.).r;
    float cloud = smoothstep(.26,.87,vapor * .68 + wisps * .34 + veil * .17);
    vec3 ocean = vec3(.005,.055,.152) + vec3(.015,.19,.36) * light;
    vec3 ground = ocean + base.b * vec3(.21,.36,.49);
    ground += vec3(2.3,1.13,.27) * lights * (1. - .35 * horizon);
    vec3 haze = mix(vec3(.09,.18,.32),vec3(.75,.86,1.),sqrt(horizon));
    haze += sunrise * horizon * vec3(.72,.38,.12);
    vec3 color = mix(ground,haze,cloud * .82);
    color += light * vec3(.024,.124,.25) + vec3(1.,.51,.20) * sunrise * exp(-depth * .043);
    float alpha = smoothstep(8.,46.,depth);
    gl_FragColor = vec4(color * alpha,alpha);
  }
`;

function createEarth(gl, [night, clouds]) {
  const earth = program(gl, earthVertex, earthFragment, "position", quad, 2);
  earth.use();
  bindTexture(gl, night, 0);
  bindTexture(gl, clouds, 1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.uniform1i(earth.uniform("night"), 0);
  gl.uniform1i(earth.uniform("clouds"), 1);
  const turns = earth.uniform("turns");
  const time = earth.uniform("seconds");
  return (rotation, seconds) => {
    gl.uniform1f(turns, rotation % 1);
    gl.uniform1f(time, seconds);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
}

const reduced = matchMedia("(prefers-reduced-motion: reduce), (prefers-reduced-data: reduce)");
const compact = matchMedia("(max-width: 760px), (pointer: coarse)");

function mount({ surface, control, renderer, name, files, period, aspect, dragScale, keySteps }) {
  let images;
  let gl, draw, drag, frame, previous;
  let started = false, visible = false, paused = false, moved = false;
  let rotation = 0, seconds = 0;

  function active() {
    return visible && !document.hidden && !reduced.matches && surface.clientWidth > 0;
  }

  function animate(now) {
    frame = 0;
    const elapsed = (now - previous) / 1000;
    if (!previous || elapsed >= 1 / (compact.matches ? 24 : 36)) {
      if (previous && !paused && !drag) {
        const delta = Math.min(.15, elapsed);
        seconds += delta;
        rotation += delta / period;
      }
      previous = now;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT);
      draw(rotation, seconds);
      surface.classList.add("is-ready");
      control.hidden = false;
    }
    if (!paused && !drag) frame = requestAnimationFrame(animate);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    previous = 0;
    if (!active() || !draw) {
      drag = null;
      control.hidden = true;
      surface.classList.remove("is-ready");
      if (active() && !started) start();
      return;
    }
    const ratio = Math.min(devicePixelRatio, compact.matches ? 1.5 : 2);
    const width = Math.min(compact.matches ? 880 : 1600, Math.round(surface.clientWidth * ratio));
    if (width && surface.width !== width) {
      surface.width = width;
      surface.height = Math.round(width * aspect);
    }
    frame = requestAnimationFrame(animate);
  }

  function setup() {
    try {
      gl.enableVertexAttribArray(0);
      draw = renderer(gl, images);
    } catch (error) {
      console.warn("Static wallpaper in use", error);
    }
    refresh();
  }

  async function start() {
    started = true;
    gl = surface.getContext("webgl", { antialias:false, depth:false, powerPreference:"low-power" });
    if (!gl) return;
    try {
      images = await Promise.all(files.map(async file => {
        const image = new Image();
        image.src = new URL(file, import.meta.url);
        await image.decode();
        if (image.width > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw Error("Texture too large");
        return image;
      }));
    } catch { return; }
    setup();
  }

  surface.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    draw = null;
    refresh();
  });
  surface.addEventListener("webglcontextrestored", setup);

  function updateLabel() {
    const label = (paused ? "继续" : "暂停") + name + "自转";
    control.setAttribute("aria-label", label);
    control.title = "左右拖动旋转，点击" + label;
  }
  updateLabel();

  control.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    control.setPointerCapture(event.pointerId);
    drag = { id:event.pointerId, x:event.clientX, rotation, width:control.clientWidth };
    moved = false;
    refresh();
  });
  control.addEventListener("pointermove", event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    if (!moved && Math.abs(dx) < 4) return;
    moved = true;
    rotation = drag.rotation + dx / (drag.width * dragScale);
    refresh();
  });
  control.addEventListener("lostpointercapture", event => {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    refresh();
  });
  control.addEventListener("click", event => {
    if (event.detail && moved) return;
    paused = !paused;
    updateLabel();
    refresh();
  });
  control.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    rotation += (event.key === "ArrowRight" ? 1 : -1) / keySteps;
    refresh();
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(surface);
  new ResizeObserver(refresh).observe(surface);
  document.addEventListener("visibilitychange", refresh);
  reduced.addEventListener("change", refresh);
  document.querySelector(".scene-toggle").addEventListener("click", refresh);
}

mount({
  surface: document.querySelector(".planet-surface"),
  control: document.querySelector(".planet-control"),
  name: "土星", files: ["./saturn-bands.webp"], renderer: createSaturn,
  period: 90, aspect: 700 / 1316, dragScale: Math.PI, keySteps: 24
});
mount({
  surface: document.querySelector(".earth-surface"),
  control: document.querySelector(".earth-control"),
  name: "地球", files: ["./earth-night.webp", "./earth-clouds.jpg"], renderer: createEarth,
  period: 540, aspect: 449 / 1672, dragScale: 7.25, keySteps: 120
});
