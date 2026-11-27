(() => {
  const image = document.querySelector(".page__hero-image");
  const hero = image?.closest(".page__hero");
  if (!hero) return;

  const canvas = document.createElement("canvas");
  canvas.className = "network-banner__canvas";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power"
  });
  if (!gl) return;

  const backgroundVertex = `
    attribute vec2 aPosition;
    void main() {
      gl_Position = vec4(aPosition, 0.0, 1.0);
    }
  `;
  const backgroundFragment = `
    precision highp float;
    uniform vec2 uResolution;
    uniform vec2 uFocus;
    uniform float uTime;
    uniform float uSeed;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453);
    }
    float noise(vec2 p) {
      vec2 cell = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
        mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0)), f.x), f.y);
    }
    void main() {
      vec2 p = (gl_FragCoord.xy - uResolution * 0.5) / uResolution.y;
      vec2 focus = (uFocus - 0.5) * vec2(uResolution.x / uResolution.y, 1.0);
      float fog = noise(p * vec2(0.7, 1.8) + vec2(uTime * 0.025, -uTime * 0.016));
      fog += noise(p * 1.9 + vec2(-uTime * 0.018, uTime * 0.023)) * 0.35;
      float light = exp(-dot(p - focus, p - focus) * 0.35);
      vec3 color = vec3(0.012, 0.075, 0.11) + vec3(0.009, 0.043, 0.063) * fog;
      color += vec3(0.006, 0.021, 0.028) * light;
      gl_FragColor = vec4(color, 1.0);
    }
  `;
  const meshVertex = `
    attribute vec2 aPosition;
    attribute vec2 aLocal;
    attribute vec4 aStyle;
    uniform vec2 uResolution;
    varying vec2 vLocal;
    varying vec4 vStyle;
    void main() {
      vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
      gl_Position = vec4(aPosition * 2.0 / aspect, 0.0, 1.0);
      vLocal = aLocal;
      vStyle = aStyle;
    }
  `;
  const lineFragment = `
    precision highp float;
    uniform vec2 uResolution;
    varying vec2 vLocal;
    varying vec4 vStyle;
    void main() {
      float outside = max(max(-vLocal.x, vLocal.x - vStyle.x), 0.0);
      float distanceSquared = outside * outside + vLocal.y * vLocal.y;
      float blur = max(vStyle.y, 0.6 / uResolution.y);
      float core = exp(-0.5 * distanceSquared / (blur * blur));
      float glow = exp(-0.5 * distanceSquared / (blur * blur * 6.0));
      float alpha = (core + glow * 0.1) * vStyle.z / blur * vStyle.w;
      gl_FragColor = vec4(0.18, 0.48, 0.66, min(alpha, 1.0));
    }
  `;
  const nodeFragment = `
    precision highp float;
    uniform vec2 uResolution;
    varying vec2 vLocal;
    varying vec4 vStyle;
    void main() {
      float nodeRadius = vStyle.x;
      float blur = max(vStyle.y, 0.5 / uResolution.y);
      float distanceSquared = dot(vLocal, vLocal);
      float radius = nodeRadius + blur;
      float haloRadius = nodeRadius * 3.0 + blur;
      float core = exp(-distanceSquared / (radius * radius));
      float halo = exp(-distanceSquared / (haloRadius * haloRadius));
      float alpha = (core + halo * 0.17) * vStyle.z * nodeRadius / radius;
      vec3 color = mix(vec3(0.2, 0.49, 0.67), vec3(0.62, 0.86, 1.0), vStyle.w);
      gl_FragColor = vec4(color, min(alpha, 1.0));
    }
  `;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const error = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(error);
    }
    return shader;
  }

  function createProgram(vertexSource, fragmentSource, mesh = false) {
    const vertex = compile(gl.VERTEX_SHADER, vertexSource);
    const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program));
    }
    return {
      program,
      mesh,
      position: gl.getAttribLocation(program, "aPosition"),
      local: mesh ? gl.getAttribLocation(program, "aLocal") : -1,
      style: mesh ? gl.getAttribLocation(program, "aStyle") : -1,
      resolution: gl.getUniformLocation(program, "uResolution")
    };
  }

  let background, lines, nodes;
  try {
    background = createProgram(backgroundVertex, backgroundFragment);
    lines = createProgram(meshVertex, lineFragment, true);
    nodes = createProgram(meshVertex, nodeFragment, true);
  } catch (error) {
    console.warn("Using the static network banner:", error);
    return;
  }

  const backgroundBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, backgroundBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const meshBuffer = gl.createBuffer();
  const focusUniform = gl.getUniformLocation(background.program, "uFocus");
  const timeUniform = gl.getUniformLocation(background.program, "uTime");
  const seedUniform = gl.getUniformLocation(background.program, "uSeed");
  const seed = Math.random() * 20;
  const corners = [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]];
  const enabledAttributes = [];
  const random = (min, max) => min + Math.random() * (max - min);
  const smoothstep = (min, max, value) => {
    const x = Math.max(0, Math.min(1, (value - min) / (max - min)));
    return x * x * (3 - 2 * x);
  };
  const hash = value => {
    const h = Math.sin(value * 12.9898 + seed * 78.233) * 43758.5453;
    return h - Math.floor(h);
  };

  hero.classList.add("page__hero--network");
  hero.appendChild(canvas);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const focus = { x: 0.5, y: 0.5 };
  const target = { x: 0.5, y: 0.5 };
  let hovering = false;
  let catchingUp = false;
  let inView = true;
  let lost = false;
  let frame = null;
  let previous = null;
  let time = 0;
  let aspect = 0;
  let points = [];
  let network = [];
  let clusters = [];
  let edgeVertices, nodeVertices;
  let edges = new Map();
  let selected = new Map();
  let selectionTime = -Infinity;

  function addPoint(x, y, role, group, particle = false) {
    const hub = role >= 0.9;
    const point = {
      id: points.length, baseX: x, baseY: y, x, y, role, group, particle,
      size: hub ? random(0.014, 0.038) : random(0.0035, 0.015),
      depth: hub ? random(0.05, 0.25) : random(0.12, 0.95),
      brightness: hub ? random(0.95, 1.35) : random(0.38, 0.85),
      amplitudeX: hub ? random(0.035, 0.085) : random(0.055, 0.19),
      amplitudeY: hub ? random(0.025, 0.065) : random(0.04, 0.13),
      speedX: random(0.28, 0.8), speedY: random(0.23, 0.75),
      phaseX: random(0, Math.PI * 2), phaseY: random(0, Math.PI * 2),
      velocityX: random(-0.1, 0.1), velocityY: random(-0.09, 0.09),
      degree: hub ? Math.floor(random(5, 11)) : Math.floor(random(2, 5))
    };
    points.push(point);
    if (!particle) network.push(point);
    return point;
  }

  function createNetwork() {
    points = [];
    network = [];
    clusters = [];
    edges.clear();
    selected.clear();
    selectionTime = -Infinity;
    const pointer = addPoint(0, 0, 1, -1);
    pointer.size = 0.021;
    pointer.brightness = 1.5;
    pointer.degree = 8;
    const count = Math.max(2, Math.round(aspect * 0.8));
    const fieldWidth = aspect + 1.4;
    const centers = [{ x: 0, y: 0 }];
    for (let i = 0; i < count + 2; i++) {
      let x, y;
      for (let attempt = 0; attempt < 40; attempt++) {
        x = i === count ? -aspect / 2 - random(0.45, 0.75) :
          i === count + 1 ? aspect / 2 + random(0.45, 0.75) :
          i === 0 ? random(-aspect * 0.47, -aspect * 0.35) :
          i === 1 ? random(aspect * 0.35, aspect * 0.47) : random(-aspect * 0.36, aspect * 0.36);
        y = random(-0.34, 0.34);
        if (centers.every(center => Math.hypot(x - center.x, y - center.y) > 0.5)) break;
      }
      centers.push({ x, y });
      clusters.push({ phase: random(0, Math.PI * 2), speed: random(0.13, 0.32) });
      addPoint(x, y, random(0.9, 1), i);
      const satellites = Math.floor(random(3, 10));
      const stretch = random(0.6, 1.8);
      for (let j = 0; j < satellites; j++) {
        const angle = random(0, Math.PI * 2);
        const radius = random(0.18, 0.7);
        addPoint(x + Math.cos(angle) * radius * stretch,
          y + Math.sin(angle) * radius * random(0.35, 0.85), random(0.3, 0.75), i);
      }
    }
    for (let i = 0; i < Math.round(fieldWidth * 1.1); i++) {
      addPoint(random(-fieldWidth / 2, fieldWidth / 2), random(-0.62, 0.62), random(0.25, 0.65), -1);
    }
    for (let i = 0; i < Math.round(fieldWidth * 3); i++) {
      const particle = addPoint(random(-fieldWidth / 2, fieldWidth / 2),
        random(-0.75, 0.75), random(0.2, 0.55), -1, true);
      particle.size = i % 5 === 0 ? random(0.025, 0.05) : random(0.002, 0.006);
      particle.brightness = i % 5 === 0 ? random(0.14, 0.3) : random(0.25, 0.6);
    }
    edgeVertices = new Float32Array(network.length * network.length * 48);
    nodeVertices = new Float32Array(points.length * 48);
  }

  function updatePoints() {
    for (const point of points) {
      if (point.id === 0) {
        point.x = (focus.x - 0.5) * aspect;
        point.y = focus.y - 0.5;
      } else {
        const cluster = clusters[point.group];
        const driftX = cluster ? Math.sin(time * cluster.speed + cluster.phase) * 0.04 : 0;
        const driftY = cluster ? Math.cos(time * cluster.speed * 0.8 + cluster.phase) * 0.03 : 0;
        point.x = point.baseX + driftX + point.amplitudeX *
          (Math.sin(time * point.speedX + point.phaseX) * 0.7 +
           Math.sin(time * point.speedY * 0.57 + point.phaseY) * 0.3);
        point.y = point.baseY + driftY + point.amplitudeY *
          (Math.sin(time * point.speedY + point.phaseY) * 0.7 +
           Math.cos(time * point.speedX * 0.63 + point.phaseX) * 0.3);
        if (point.particle) {
          const width = aspect + 1.4;
          point.x = ((point.x + time * point.velocityX + width / 2) % width + width) % width - width / 2;
          point.y = ((point.y + time * point.velocityY + 0.75) % 1.5 + 1.5) % 1.5 - 0.75;
        }
      }
      const horizontalDistance = Math.abs(point.x - network[0].x);
      const defocus = smoothstep(0.3, 1.8, horizontalDistance);
      point.blur = (point.role >= 0.9 ? 0.0008 : 0.0015) +
        Math.pow(point.depth, 3) * 0.018 + defocus * 0.0035;
      const visibility = 1 - smoothstep(0.44, 0.73, Math.abs(point.y));
      point.opacity = point.brightness * visibility *
        (0.9 + Math.sin(time * point.speedY + point.phaseX) * 0.1);
    }
  }

  function chooseConnections() {
    selected.clear();
    const choose = (a, b, anchor) => {
      if (a.id > b.id) [a, b] = [b, a];
      const key = `${a.id}:${b.id}`;
      const existing = selected.get(key);
      selected.set(key, { a, b, anchor: anchor || existing?.anchor });
    };
    for (const point of network) {
      const neighbors = network.filter(other => other !== point).map(other => ({
        other,
        distance: Math.hypot(point.x - other.x, point.y - other.y)
      })).filter(({ distance }) => distance > 0.045 && distance < (point.role >= 0.9 ? 2.1 : 1.2));
      neighbors.sort((a, b) =>
        a.distance * (a.other.group === point.group ? 0.72 : 1) -
        b.distance * (b.other.group === point.group ? 0.72 : 1));
      neighbors.slice(0, point.degree).forEach(({ other }, index) => {
        choose(point, other, point.role >= 0.9 && index < 3);
      });
      if (point.role >= 0.9) {
        const hubs = neighbors.filter(({ other }) => other.role >= 0.9);
        hubs.slice(0, point.id % 3 === 0 ? 2 : 1).forEach(({ other }) => choose(point, other, true));
      }
    }
    // Keep the prominent hubs connected while the smaller links grow and fade.
    const hubs = network.filter(point => point.role >= 0.9);
    const connected = new Set([hubs[0]]);
    while (connected.size < hubs.length) {
      let closest;
      let distance = Infinity;
      for (const a of connected) {
        for (const b of hubs) {
          if (connected.has(b)) continue;
          const span = Math.hypot(a.x - b.x, a.y - b.y);
          if (span < distance) {
            distance = span;
            closest = { a, b };
          }
        }
      }
      choose(closest.a, closest.b, true);
      connected.add(closest.b);
    }
    selectionTime = time;
  }

  function writeVertex(array, offset, x, y, localX, localY, style) {
    array[offset] = x;
    array[offset + 1] = y;
    array[offset + 2] = localX;
    array[offset + 3] = localY;
    array.set(style, offset + 4);
    return offset + 8;
  }

  function buildEdges(delta) {
    if (time - selectionTime > 0.15 || hovering || delta === 0) chooseConnections();
    for (const [key, candidate] of selected) {
      if (!edges.has(key)) edges.set(key, { ...candidate, opacity: 0 });
      edges.get(key).anchor = candidate.anchor;
    }
    let offset = 0;
    for (const [key, edge] of edges) {
      const { a, b } = edge;
      const h = hash(a.id * 97 + b.id * 13);
      const phase = hash(a.id * 17 + b.id * 71) * Math.PI * 2;
      const life = edge.anchor ? 1 : smoothstep(-0.45, 0.4,
        Math.sin(time * (0.35 + h * 0.5) + phase));
      const desired = selected.has(key) ? life : 0;
      const easing = reducedMotion.matches || delta === 0 ? 1 : 1 - Math.exp(-delta * 5);
      edge.opacity += (desired - edge.opacity) * easing;
      if (edge.opacity < 0.005) {
        if (!selected.has(key)) edges.delete(key);
        continue;
      }
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      if (length < 0.01) continue;
      const ux = dx / length;
      const uy = dy / length;
      const width = 0.0018 + h * 0.0025;
      const blur = Math.max(width, (a.blur + b.blur) * 0.24, 0.6 / canvas.height);
      const padding = blur * 4;
      const brightness = (edge.anchor ? 0.58 + h * 0.3 : 0.24 + h * 0.32) *
        edge.opacity * Math.min(1, a.opacity, b.opacity) *
        (1 - smoothstep(0.8, 2.4, length) * 0.6);
      const style = [length, blur, width, brightness];
      for (const [cx, cy] of corners) {
        const along = cx < 0 ? -padding : length + padding;
        const across = cy * padding;
        offset = writeVertex(edgeVertices, offset, a.x + ux * along - uy * across,
          a.y + uy * along + ux * across, along, across, style);
      }
    }
    return offset;
  }

  function buildNodes() {
    let offset = 0;
    for (const point of points) {
      const extent = point.size * 5 + Math.max(point.blur, 0.5 / canvas.height) * 4;
      const style = [point.size, point.blur, point.opacity, point.role];
      for (const [cx, cy] of corners) {
        const x = cx * extent;
        const y = cy * extent;
        offset = writeVertex(nodeVertices, offset, point.x + x, point.y + y, x, y, style);
      }
    }
    return offset;
  }

  function useProgram(renderer, buffer) {
    for (const attribute of enabledAttributes) gl.disableVertexAttribArray(attribute);
    enabledAttributes.length = 0;
    gl.useProgram(renderer.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = renderer.mesh ? 32 : 8;
    const attributes = [[renderer.position, 2, 0]];
    if (renderer.mesh) attributes.push([renderer.local, 2, 8], [renderer.style, 4, 16]);
    for (const [attribute, size, offset] of attributes) {
      gl.enableVertexAttribArray(attribute);
      gl.vertexAttribPointer(attribute, size, gl.FLOAT, false, stride, offset);
      enabledAttributes.push(attribute);
    }
    gl.uniform2f(renderer.resolution, canvas.width, canvas.height);
  }

  function draw(delta) {
    if (lost || !canvas.width || !canvas.height) return;
    const following = hovering || catchingUp;
    const drift = following || reducedMotion.matches ? 0 : 0.016;
    const x = target.x + Math.sin(time * 0.27) * drift / aspect;
    const y = (following ? target.y : 0.5) + Math.sin(time * 0.23) * drift;
    const easing = reducedMotion.matches ? 1 : 1 - Math.exp(-delta * 12);
    const verticalEasing = following ? easing : 1 - Math.exp(-delta * 0.15);
    focus.x += (x - focus.x) * easing;
    focus.y += (y - focus.y) * verticalEasing;
    if (catchingUp && Math.abs(focus.y - target.y) < 0.002) catchingUp = false;
    updatePoints();
    const edgeLength = buildEdges(delta);
    const nodeLength = buildNodes();
    gl.disable(gl.BLEND);
    useProgram(background, backgroundBuffer);
    gl.uniform2f(focusUniform, focus.x, focus.y);
    gl.uniform1f(timeUniform, time);
    gl.uniform1f(seedUniform, seed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    useProgram(lines, meshBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, edgeVertices.subarray(0, edgeLength), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, edgeLength / 8);
    useProgram(nodes, meshBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, nodeVertices.subarray(0, nodeLength), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, nodeLength / 8);
    hero.classList.add("is-network-ready");
  }

  function animate(now) {
    // Ignore queued callbacks after animation is paused.
    if (lost || document.hidden || !inView || reducedMotion.matches) {
      frame = null;
      previous = null;
      return;
    }
    frame = requestAnimationFrame(animate);
    if (previous !== null && now - previous < 1000 / 30 - 1) return;
    const delta = previous === null ? 0 : Math.min((now - previous) / 1000, 0.1);
    previous = now;
    time += delta;
    draw(delta);
  }

  function updateAnimation() {
    cancelAnimationFrame(frame);
    frame = null;
    previous = null;
    if (lost || document.hidden || !inView) return;
    draw(0);
    if (!reducedMotion.matches) frame = requestAnimationFrame(animate);
  }

  function resize() {
    if (lost) return;
    const bounds = hero.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5, 1920 / bounds.width);
    canvas.width = Math.round(bounds.width * ratio);
    canvas.height = Math.round(bounds.height * ratio);
    const nextAspect = canvas.width / canvas.height;
    if (!points.length || Math.abs(nextAspect - aspect) > 0.25) {
      aspect = nextAspect;
      createNetwork();
    } else {
      aspect = nextAspect;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    updateAnimation();
  }

  hero.addEventListener("pointermove", event => {
    if (event.pointerType === "touch") return;
    const bounds = hero.getBoundingClientRect();
    target.x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    target.y = 1 - Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
    hovering = true;
    catchingUp = false;
    if (reducedMotion.matches) updateAnimation();
  }, { passive: true });
  hero.addEventListener("pointerleave", event => {
    if (event.pointerType === "touch" || !hovering) return;
    const bounds = hero.getBoundingClientRect();
    if (event.clientY >= bounds.bottom) target.y = 0;
    else if (event.clientY <= bounds.top) target.y = 1;
    hovering = false;
    catchingUp = true;
    if (reducedMotion.matches) updateAnimation();
  });
  canvas.addEventListener("webglcontextlost", () => {
    lost = true;
    hero.classList.remove("is-network-ready");
    updateAnimation();
  });
  document.addEventListener("visibilitychange", updateAnimation);
  reducedMotion.addEventListener("change", updateAnimation);
  new ResizeObserver(resize).observe(hero);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    updateAnimation();
  }).observe(hero);
  window.addEventListener("resize", resize, { passive: true });
  resize();
})();
