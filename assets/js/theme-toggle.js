(() => {
  const storageKey = "site-theme";
  const root = document.documentElement;
  const toggle = document.getElementById("theme-toggle");
  if (!toggle) return;

  const applyTheme = (theme, persist) => {
    const isDark = theme === "dark";
    root.setAttribute("data-theme", isDark ? "dark" : "light");
    root.style.colorScheme = isDark ? "dark" : "light";
    toggle.setAttribute("aria-checked", String(isDark));
    toggle.setAttribute(
      "title",
      isDark ? "Switch to light mode" : "Switch to dark mode"
    );
    if (persist) {
      try {
        localStorage.setItem(storageKey, isDark ? "dark" : "light");
      } catch (_) {}
    }
  };

  applyTheme(root.getAttribute("data-theme") === "dark" ? "dark" : "light", false);

  toggle.addEventListener("click", () => {
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next, true);
  });

  /* Keep greedy-nav aware of #theme-toggle width and simplify mobile bar to News + hamburger */
  const nav = document.querySelector("nav.greedy-nav");
  const visibleLinks = nav && nav.querySelector(".visible-links");
  const hiddenLinks = nav && nav.querySelector(".hidden-links");
  const menuBtn = nav && nav.querySelector(".greedy-nav__toggle");
  if (!nav || !visibleLinks || !hiddenLinks || !menuBtn) return;

  const siteLogo = nav.querySelector(".site-logo");
  const siteTitle = nav.querySelector(".site-title");
  const searchBtn = nav.querySelector("button.search__toggle");
  const items = Array.from(visibleLinks.children);
  const newsItem = items.find((li) => {
    const a = li.querySelector("a");
    return a && /\/news\/?$/.test(a.getAttribute("href") || "");
  });
  const mobileQuery = window.matchMedia("(max-width: 600px)");

  const outerWidth = (el) => {
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return (
      rect.width +
      (parseFloat(cs.marginLeft) || 0) +
      (parseFloat(cs.marginRight) || 0)
    );
  };

  const measureMenuBtnWidth = () => {
    const wasHidden = menuBtn.classList.contains("hidden");
    if (wasHidden) {
      menuBtn.style.visibility = "hidden";
      menuBtn.classList.remove("hidden");
    }
    const w = Math.ceil(outerWidth(menuBtn));
    if (wasHidden) {
      menuBtn.classList.add("hidden");
      menuBtn.style.visibility = "";
    }
    return w || 36;
  };

  const measureItemWidth = (li) => {
    if (li.parentNode === visibleLinks) {
      return Math.ceil(outerWidth(li));
    }
    const clone = li.cloneNode(true);
    clone.style.visibility = "hidden";
    clone.style.position = "absolute";
    visibleLinks.appendChild(clone);
    const w = Math.ceil(outerWidth(clone));
    visibleLinks.removeChild(clone);
    return w;
  };

  const sameOrder = (parent, list) =>
    parent.children.length === list.length &&
    list.every((el, idx) => parent.children[idx] === el);

  let rafId = 0;
  const syncNav = () => {
    rafId = 0;
    const navWidth = nav.clientWidth;
    if (!navWidth) return;

    const fixedBase =
      outerWidth(siteLogo) +
      outerWidth(siteTitle) +
      outerWidth(toggle) +
      outerWidth(searchBtn);
    const menuBtnW = measureMenuBtnWidth();
    const widths = new Map(items.map((li) => [li, measureItemWidth(li)]));

    let desiredVisible = [];
    let desiredHidden = [];

    if (mobileQuery.matches) {
      const avail = navWidth - fixedBase - menuBtnW;
      if (newsItem && widths.get(newsItem) <= avail) {
        desiredVisible = [newsItem];
        desiredHidden = items.filter((li) => li !== newsItem);
      } else {
        desiredHidden = items.slice();
      }
    } else {
      const total = items.reduce((sum, li) => sum + widths.get(li), 0);
      if (total <= navWidth - fixedBase) {
        desiredVisible = items.slice();
      } else {
        const avail = navWidth - fixedBase - menuBtnW;
        let used = 0;
        for (const li of items) {
          const w = widths.get(li);
          if (desiredHidden.length === 0 && used + w <= avail) {
            desiredVisible.push(li);
            used += w;
          } else {
            desiredHidden.push(li);
          }
        }
      }
    }

    if (!sameOrder(visibleLinks, desiredVisible)) {
      desiredVisible.forEach((li) => visibleLinks.appendChild(li));
    }
    if (!sameOrder(hiddenLinks, desiredHidden)) {
      desiredHidden.forEach((li) => hiddenLinks.appendChild(li));
    }

    menuBtn.setAttribute("count", String(desiredHidden.length));
    if (desiredHidden.length === 0) {
      menuBtn.classList.add("hidden");
      menuBtn.classList.remove("close");
      hiddenLinks.classList.add("hidden");
    } else {
      menuBtn.classList.remove("hidden");
    }
  };

  const scheduleSync = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(syncNav);
  };

  document.addEventListener("DOMContentLoaded", scheduleSync);
  window.addEventListener("load", scheduleSync);
  window.addEventListener("resize", scheduleSync);
  if (mobileQuery.addEventListener) {
    mobileQuery.addEventListener("change", scheduleSync);
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleSync);
  }
  scheduleSync();
})();
