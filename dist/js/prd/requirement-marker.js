(function () {
  const registries = window.REQUIREMENT_REGISTRIES || [];
  const byAnchor = new Map();
  registries.forEach((registry) => {
    registry.requirements.forEach((item, index) => {
      byAnchor.set(item.anchorId, { item, no: index + 1 });
    });
  });

  function refreshReqMarkers() {
    document.querySelectorAll("[data-req-anchor]").forEach((anchor) => {
      const found = byAnchor.get(anchor.getAttribute("data-req-anchor"));
      if (!found || anchor.nextElementSibling?.classList.contains("req-marker")) return;
      const badge = document.createElement("button");
      badge.type = "button";
      badge.className = "req-marker";
      badge.textContent = String(found.no);
      badge.title = found.item.title;
      badge.dataset.reqOpen = found.item.id;
      anchor.insertAdjacentElement("afterend", badge);
    });
  }

  function esc(text) {
    return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  function closeCard() {
    document.getElementById("req-float")?.remove();
    document.querySelectorAll(".req-marker.is-active").forEach((el) => el.classList.remove("is-active"));
  }

  function openCard(item, no, badge) {
    closeCard();
    badge.classList.add("is-active");
    const card = document.createElement("div");
    card.id = "req-float";
    card.className = "req-float";
    const sections = (item.logicSections || [])
      .map(
        (section) => `<section class="req-float__section">
          <h3>${esc(section.title)}</h3>
          <ol>${section.items.map((text, i) => `<li><span>1.${i + 1}</span>${esc(text)}</li>`).join("")}</ol>
        </section>`
      )
      .join("");
    card.innerHTML = `<header class="req-float__head">
        <strong>${no} ${esc(item.title)}</strong>
        <span>${esc(item.id)}</span>
        <button type="button" data-req-close aria-label="关闭">×</button>
      </header>
      <div class="req-float__body">${sections}</div>`;
    document.body.appendChild(card);
    const rect = badge.getBoundingClientRect();
    const left = Math.min(rect.left, window.innerWidth - 380);
    card.style.left = Math.max(12, left) + "px";
    card.style.top = Math.min(rect.bottom + 8, window.innerHeight - 40) + "px";
  }

  document.addEventListener("click", (event) => {
    const badge = event.target.closest(".req-marker");
    if (badge) {
      event.preventDefault();
      event.stopPropagation();
      const item = registries.flatMap((registry) => registry.requirements).find((req) => req.id === badge.dataset.reqOpen);
      const no = Number(badge.textContent);
      if (item) openCard(item, no, badge);
      return;
    }
    if (event.target.closest("[data-req-close]") || !event.target.closest("#req-float")) closeCard();
  });

  function setReqMarkersHidden(hidden) {
    const off = Boolean(hidden);
    document.body.classList.toggle("is-req-markers-off", off);
    const btn = document.getElementById("proto-req-toggle");
    if (btn) {
      btn.setAttribute("aria-pressed", off ? "true" : "false");
      const label = off ? "显示注释角标" : "隐藏注释角标";
      btn.title = label;
      btn.setAttribute("aria-label", label);
    }
    if (off) closeCard();
    try {
      localStorage.setItem("xb-req-markers-off", off ? "1" : "0");
    } catch (error) {
      /* 本地存储不可用时，本次切换仍然生效 */
    }
  }

  function bindReqToggle() {
    const btn = document.getElementById("proto-req-toggle");
    if (!btn) return;
    let off = false;
    try {
      off = localStorage.getItem("xb-req-markers-off") === "1";
    } catch (error) {
      off = false;
    }
    setReqMarkersHidden(off);
    btn.addEventListener("click", () => {
      setReqMarkersHidden(!document.body.classList.contains("is-req-markers-off"));
    });
  }

  window.refreshReqMarkers = refreshReqMarkers;
  window.setReqMarkersHidden = setReqMarkersHidden;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      refreshReqMarkers();
      bindReqToggle();
    });
  } else {
    refreshReqMarkers();
    bindReqToggle();
  }
})();
