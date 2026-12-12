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

function createSaturn(gl, image) {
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

const reduced = matchMedia("(prefers-reduced-motion: reduce), (prefers-reduced-data: reduce)");
const compact = matchMedia("(max-width: 760px), (pointer: coarse)");

function mountSaturn() {
  const surface = document.querySelector(".planet-surface");
  const control = document.querySelector(".planet-control");
  const image = new Image();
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
        rotation += delta / 90;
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
      surface.height = Math.round(width * 700 / 1316);
    }
    frame = requestAnimationFrame(animate);
  }

  function setup() {
    try {
      gl.enableVertexAttribArray(0);
      draw = createSaturn(gl, image);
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
      image.src = new URL("./saturn-bands.webp", import.meta.url);
      await image.decode();
      if (image.width > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return;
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
    const label = paused ? "继续土星自转" : "暂停土星自转";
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
    rotation = drag.rotation + dx / (drag.width * Math.PI);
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
    rotation += (event.key === "ArrowRight" ? 1 : -1) / 24;
    refresh();
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(surface);
  new ResizeObserver(refresh).observe(surface);
  document.addEventListener("visibilitychange", refresh);
  reduced.addEventListener("change", refresh);
}

mountSaturn();
