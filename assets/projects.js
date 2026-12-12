(() => {
  const gallery = document.querySelector(".gallery");
  const deck = gallery.querySelector(".deck");
  const works = [...deck.querySelectorAll(".work")];
  const count = works.length;
  const number = n => String(n).padStart(2, "0");
  const titles = works.map(work => work.querySelector("h2").textContent);
  const catalog = document.querySelector(".catalog");
  const open = document.querySelector(".catalog-open");
  const list = catalog.querySelector(".catalog-list");
  const scrubber = gallery.querySelector(".scrubber");
  const compact = matchMedia("(max-width:760px)");
  let current = 0, drag = null;

  works.forEach((work, i) => {
    const name = titles[i];
    const link = work.querySelector(".card-link");
    const icon = link.dataset.secretId
      ? '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
      : '<path d="M6 18 18 6M6 6h12v12"/>';
    link.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 24 24" aria-hidden="true">' + icon + '</svg>');
    const label = document.createElement("span");
    label.className = "spine";
    label.setAttribute("aria-hidden", "true");
    label.innerHTML = "<small>" + number(i+1) + "</small>";
    label.append(name);
    work.append(label);

    const marker = document.createElement("button");
    marker.type = "button";
    marker.setAttribute("aria-label", name);
    marker.addEventListener("click", () => select(i));
    scrubber.append(marker);

    const item = document.createElement("button");
    item.type = "button";
    const title = document.createElement("strong");
    title.textContent = name;
    const meta = document.createElement("small");
    meta.textContent = work.querySelector(".project-kind").textContent + (link.dataset.secretId ? " · 需要密码" : "");
    title.append(meta);
    item.append(work.querySelector("img").cloneNode(), title);
    item.addEventListener("click", () => {
      catalog.close();
      select(i);
    });
    list.append(item);
  });

  // Keep the nearest covers on either side even when wrapping from the last to the first.
  function arrange(progress = 0) {
    works.forEach((work, i) => {
      let offset = (i - current + count) % count;
      if (offset > count / 2) offset -= count;
      const distance = offset + progress;
      const depth = Math.min(3, Math.abs(distance));
      const side = Math.sign(distance);
      const shift = Math.min(depth, 1) * (compact.matches ? 33 : 42) + Math.max(0, depth-1) * 21;
      const scale = 1 - Math.min(1,depth) * .21 - Math.max(0,depth-1) * .14;
      work.style.setProperty("--shift", side * shift + "%");
      work.style.setProperty("--angle", -side * Math.min(depth,1.5) * 28 + "deg");
      work.style.setProperty("--size", scale);
      work.style.setProperty("--pan", -side * 3 + "%");
      work.style.zIndex = 100 - Math.round(depth * 30);
      work.style.opacity = Math.min(1,3-depth);
      work.style.pointerEvents = Math.abs(offset) <= 2 ? "auto" : "none";
    });
  }

  function select(index) {
    current = (index + count) % count;
    works.forEach((work, i) => {
      const active = current === i;
      const next = (i-current+count) % count;
      work.classList.toggle("is-front", active);
      work.classList.toggle("is-near", next === 1 || next === count - 1);
      work.dataset.side = next > count / 2 ? "left" : "right";
      work.setAttribute("aria-hidden", String(!active));
      work.querySelector(".project-actions").inert = !active;
      if (next <= 2 || next >= count - 2) work.querySelector("img").loading = "eager";
      for (const item of [list.children[i], scrubber.children[i]]) {
        if (active) item.setAttribute("aria-current", "true");
        else item.removeAttribute("aria-current");
      }
    });
    gallery.querySelector(".position").textContent = number(current + 1);
    gallery.querySelector("[role=status]").textContent = titles[current] + "，第 " + (current+1) + " 个，共 " + count + " 个";
    arrange();
  }

  gallery.querySelector(".prev").addEventListener("click", () => select(current - 1));
  gallery.querySelector(".next").addEventListener("click", () => select(current + 1));
  document.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || catalog.open ||
      document.querySelector(".diary-lock-backdrop,.command-palette:not([hidden]),.menu-open") ||
      event.target.closest("input,textarea,select,[contenteditable]")) return;
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    select(current + (event.key === "ArrowRight" ? 1 : -1));
    if (deck.contains(document.activeElement) || scrubber.contains(document.activeElement)) {
      scrubber.children[current].focus({preventScroll:true});
    }
  });

  deck.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest("a")) return;
    const target = event.target.closest(".work");
    if (!target) return;
    drag = { id:event.pointerId, x:event.clientX, y:event.clientY, target, dx:0 };
    deck.setPointerCapture(event.pointerId);
  });
  deck.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    drag.dx = event.clientX - drag.x;
    if (Math.abs(drag.dx) < 5 && !deck.classList.contains("dragging")) return;
    deck.classList.add("dragging");
    arrange(Math.max(-1,Math.min(1,drag.dx / (deck.clientWidth * .56))));
  });
  deck.addEventListener("pointerup", event => {
    if (drag?.id !== event.pointerId) return;
    const {target, x, y} = drag;
    drag = null;
    deck.classList.remove("dragging");
    const dx = event.clientX - x;
    if (Math.abs(dx) > Math.min(56,deck.clientWidth * .12)) select(current - Math.sign(dx));
    else if (Math.hypot(dx,event.clientY-y) < 7) select(works.indexOf(target));
    else arrange();
  });
  deck.addEventListener("lostpointercapture", event => {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    deck.classList.remove("dragging");
    arrange();
  });
  compact.addEventListener("change", () => arrange());
  open.addEventListener("click", () => {
    catalog.showModal();
    list.children[current].scrollIntoView({block:"nearest",behavior:"instant"});
  });
  catalog.querySelector(".catalog-heading button").addEventListener("click", () => catalog.close());
  catalog.addEventListener("click", event => {
    if (event.target === catalog) catalog.close();
  });
  open.querySelector("span").textContent = count;
  gallery.querySelector(".total").textContent = number(count);
  gallery.querySelector(".deck-nav").hidden = false;
  open.hidden = false;
  gallery.classList.add("enhanced");
  select(0);
  requestAnimationFrame(() => requestAnimationFrame(() => gallery.classList.add('interactive')));
})();