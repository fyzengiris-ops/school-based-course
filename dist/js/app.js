/**
 * 拓展学习原型框架 — 终端切换 / PC 身份切换 / 教师资源列表
 */
(function () {
  const state = {
    terminal: "pc", // pc | pad
    role: "teacher", // teacher | jiaowu
    pcPage: "home", // home | module | my-resources | add-resource
    padPage: "home", // home | xiaoben | jingxuan | teacher-inbox | course-detail | course-ware | course-video | course-video-notes | course-hw | course-hw-grade | course-hw-report | course-hw-detail | course-hw-status
    jwNav: "manage", // manage | lib | publish | learners | learners-import | learners-add | learn-data
    tcNav: "manage",
    publishStep: 1, // 1 | 2
    protoMode: "proto", // flow | proto
  };

  const PROTO_STORE_KEY = "xb-proto-v085-jw-teacher-pack-name";
  let persistTimer = null;
  let persistReady = false;

  let manageScope = "jw";
  let jwManageSourceTab = "jw"; // jw | teacher
  const MANAGE_ID_KEEP = new Set([
    "jw-review-modal",
    "jw-review-title",
    "jw-review-opinion",
    "jw-review-count",
    "jw-review-ok",
    "jw-add-btn",
    "jw-add-group-btn",
    "jw-group-tags",
    "jw-move-btn",
    "jw-check-all",
    "jw-course-tbody",
    "jw-record-count",
    "jw-tip-pop",
  ]);

  function mapManageId(id) {
    if (manageScope !== "tc") return id;
    if (id === "pc-diff-learn-pin") return "tc-diff-learn-pin";
    if (id === "pc-diff-publish-pin") return "tc-diff-publish-pin";
    if (id.startsWith("jw-") && !MANAGE_ID_KEEP.has(id)) return "tc-" + id.slice(3);
    return id;
  }

  function mapManageSelector(sel) {
    if (manageScope !== "tc" || typeof sel !== "string") return sel;
    return sel
      .replace(/#([A-Za-z0-9_-]+)/g, (full, id) => "#" + mapManageId(id))
      .replace(/name="jw-(learn-mode|learn-sub|progress|hw-check|add-learner-mode)"/g, 'name="tc-$1"')
      .replace(/name='jw-(learn-mode|learn-sub|progress|hw-check|add-learner-mode)'/g, "name='tc-$1'");
  }

  function isManageSelector(sel) {
    return (
      typeof sel === "string" &&
      (/[.#](?:jw|tc)-/.test(sel) ||
        /name=["'](?:jw|tc)-/.test(sel) ||
        sel.includes("pc-diff-learn-pin") ||
        sel.includes("pc-diff-publish-pin"))
    );
  }

  function manageHost() {
    return document.getElementById(manageScope === "tc" ? "pc-teacher-lib" : "pc-jiaowu-lib");
  }

  const $ = (sel, root = document) => {
    if (root !== document) return root.querySelector(sel);
    const mapped = mapManageSelector(sel);
    if (isManageSelector(sel) || isManageSelector(mapped)) {
      const hit = manageHost()?.querySelector(mapped);
      if (hit) return hit;
    }
    return document.querySelector(mapped);
  };
  const $$ = (sel, root = document) => {
    if (root !== document) return Array.from(root.querySelectorAll(sel));
    const mapped = mapManageSelector(sel);
    if (isManageSelector(sel) || isManageSelector(mapped)) {
      const host = manageHost();
      const hits = host ? Array.from(host.querySelectorAll(mapped)) : [];
      if (hits.length) return hits;
    }
    return Array.from(document.querySelectorAll(mapped));
  };

  function bindManageControl(id, type, handler) {
    const suffix = id.replace(/^jw-/, "");
    ["jw-", "tc-"].forEach((prefix) => {
      if (prefix === "tc-" && MANAGE_ID_KEEP.has(id)) return;
      document.getElementById(prefix + suffix)?.addEventListener(type, handler);
    });
  }

  function syncManageScopeFromEvent(event) {
    const page = event.target?.closest?.("#pc-teacher-lib, #pc-jiaowu-lib");
    if (!page) return;
    manageScope = page.id === "pc-teacher-lib" ? "tc" : "jw";
  }

  function loadProtoState() {
    try {
      return JSON.parse(localStorage.getItem(PROTO_STORE_KEY) || "null");
    } catch {
      return null;
    }
  }

  function schedulePersist() {
    if (!persistReady) return;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(persistProtoState, 120);
  }

  const PUBLISH_VIDEO_DEFAULTS_VERSION = 2;

  function snapshotPublishForm() {
    return {
      videoDefaultsVersion: PUBLISH_VIDEO_DEFAULTS_VERSION,
      name: $("#jw-pub-name")?.value || "",
      grade: $("#jw-pub-grade")?.value || "",
      subject: $("#jw-pub-subject")?.value || "",
      learnMode: $('input[name="jw-learn-mode"]:checked')?.value || "free",
      learnSub: $('input[name="jw-learn-sub"]:checked')?.value || "video",
      progress: $('input[name="jw-progress"]:checked')?.value || "unlock",
      hwCheck: $('input[name="jw-hw-check"]:checked')?.value || "self",
    };
  }

  function applyPublishSnapshot(form) {
    if (!form) return;
    const nameInput = $("#jw-pub-name");
    if (nameInput) {
      nameInput.value = form.name || "";
      syncPublishNameCount(nameInput);
    }
    if ($("#jw-pub-grade") && form.grade) $("#jw-pub-grade").value = form.grade;
    if ($("#jw-pub-subject") && form.subject) $("#jw-pub-subject").value = form.subject;
    // 旧版缓存无法区分旧默认值与主动选择；仅迁移这两项视频设置，其他表单内容照常恢复。
    applyPublishVideoSettings(form.videoDefaultsVersion === PUBLISH_VIDEO_DEFAULTS_VERSION ? form : {});
    const hw = $(`input[name="jw-hw-check"][value="${form.hwCheck || "self"}"]`);
    if (hw) hw.checked = true;
  }

  function applyPublishVideoSettings(settings = {}) {
    const mode = settings.learnMode === "order" ? "order" : "free";
    const subMode = settings.learnSub === "hw" ? "hw" : "video";
    const progressMode = settings.progress === "lock" ? "lock" : "unlock";
    const learn = $(`input[name="jw-learn-mode"][value="${mode}"]`);
    if (learn) learn.checked = true;
    const learnSub = $(`input[name="jw-learn-sub"][value="${subMode}"]`);
    if (learnSub) learnSub.checked = true;
    const sub = $("#jw-learn-sub");
    if (sub) sub.hidden = mode !== "order";
    const progress = $(`input[name="jw-progress"][value="${progressMode}"]`);
    if (progress) progress.checked = true;
  }

  function persistProtoState() {
    if (!persistReady) return;
    try {
      const payload = {
        terminal: state.terminal,
        role: state.role,
        pcPage: state.pcPage,
        padPage: state.padPage,
        protoMode: state.protoMode,
        padXbSubject,
        padXbGrade,
        padXbResourceSource,
        padXbCourseId,
        padXbTeacherInboxId,
        padXbPlaceDirId,
        padXbFromTeacherInbox,
        padXbStandalonePlay,
        padXbCourseScheme,
        padXbBFocusId,
        padXbHwStep,
        padXbHwStatus,
        jwNav: state.jwNav,
        tcNav: state.tcNav,
        publishStep: state.publishStep,
        editingPublishId,
        publishMode,
        scheduleMode,
        scheduleDirty,
        manageListSeq,
        manageCourseList,
        jwManageSourceTab,
        scheduleUnitSeq,
        scheduleUnits,
        learnersCourseId,
        learnDataCourseId,
        learnDataCourseIds,
        learnersByCourse,
        removedLearnersByCourse,
        devicesByCourse,
        removedDevicesByCourse,
        learnersMaintainModeByCourse,
        addCourseVideos: ADD_COURSE_VIDEOS,
        publishForm: snapshotPublishForm(),
      };
      localStorage.setItem(PROTO_STORE_KEY, JSON.stringify(payload));
    } catch {
      /* ignore quota / private mode */
    }
  }

  function hydrateImages(root) {
    if (!root) return;
    root.querySelectorAll("img[data-src]").forEach((img) => {
      if (img.getAttribute("src")) return;
      img.src = img.dataset.src;
    });
  }

  function setTerminal(terminal) {
    state.terminal = terminal;
    document.body.dataset.terminal = terminal;

    $$(".seg__btn[data-terminal]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.terminal === terminal);
    });

    $$(".view").forEach((view) => {
      view.classList.toggle("is-active", view.dataset.view === terminal);
    });

    const stage = $(".stage");
    if (stage) stage.dataset.terminal = terminal;
    if (terminal === "pad") hydrateImages(document.querySelector('[data-view="pad"]'));

    closeRoleMenu();
    closeDiffDrawer();
    closeLightbox();
    updateDiffNotes();
    schedulePersist();
  }

  function setRole(role) {
    const stayOnModule = state.pcPage === "module";
    state.role = role;

    $$(".pc-role-panel").forEach((panel) => {
      panel.hidden = panel.dataset.role !== role;
    });

    $$(".role-menu__item[data-role]").forEach((item) => {
      item.classList.toggle("is-current", item.dataset.role === role);
    });

    closeRoleMenu();
    closeDiffDrawer();
    closeLightbox();
    updateDiffNotes();

    // 详情页内切换：直接进入对应身份的列表页；首页切换：回对应身份首页
    if (stayOnModule) openPcModule();
    else showPcHome();
    schedulePersist();
  }

  function resetRoleMenuPosition(menu) {
    if (!menu) return;
    menu.style.position = "";
    menu.style.top = "";
    menu.style.right = "";
    menu.style.left = "";
    menu.classList.remove("role-menu--fixed");
  }

  function openRoleMenu(anchorEl) {
    const menu = $(".role-menu");
    const backdrop = $(".backdrop");
    if (!menu) return;
    const trigger =
      anchorEl?.closest?.("[data-role-switch], .pc-role-hotspot") ||
      (anchorEl?.classList?.contains("pc-role-hotspot") ? anchorEl : null);
    if (trigger) {
      const rect = trigger.getBoundingClientRect();
      menu.classList.add("role-menu--fixed");
      menu.style.position = "fixed";
      menu.style.top = `${Math.round(rect.bottom + 6)}px`;
      menu.style.right = `${Math.round(window.innerWidth - rect.right)}px`;
      menu.style.left = "auto";
      backdrop?.classList.add("is-high");
    } else {
      resetRoleMenuPosition(menu);
      backdrop?.classList.remove("is-high");
    }
    menu.classList.add("is-open");
    backdrop?.classList.add("is-open");
  }

  function closeRoleMenu() {
    const menu = $(".role-menu");
    menu?.classList.remove("is-open");
    resetRoleMenuPosition(menu);
    $(".backdrop")?.classList.remove("is-open", "is-high");
  }

  function hideModulePages() {
    $("#pc-teacher-lib")?.classList.remove("is-active");
    $("#pc-jiaowu-lib")?.classList.remove("is-active");
  }

  let closeXbShare = () => {};

  function hideMyResources() {
    const page = $("#pc-teacher-my-resources");
    if (page) {
      page.hidden = true;
      page.classList.remove("is-usage-open");
    }
    closeResUse();
    closeXbShare();
    closeResDelete();
  }

  function hideAddResource() {
    const page = $("#pc-teacher-add-resource");
    if (page) page.hidden = true;
    closeUploadModals();
  }

  let resShareMarks = { school: false, leke: false, region: false, xiaoben: false };
  let resShareXiaobenSnap = {
    shared: false,
    mode: "learner",
    selectedPackId: "",
    learnerKeys: [],
  };
  let xbShareSnap = {
    shared: false,
    mode: "learner",
    selectedPackId: "",
    learnerKeys: [],
  };

  function xiaobenShareTagText() {
    return "拓展学习已分享";
  }

  function renderResShareTags() {
    const shareItem = document.querySelector("[data-action='open-res-share']");
    // 拓展学习可反复进入调整，分享入口保持可点
    if (shareItem) shareItem.hidden = false;
    const box = $("#res-share-tags");
    if (!box) return;
    box.querySelectorAll("[data-share-tag]").forEach((el) => {
      const key = el.dataset.shareTag;
      if (key === "xiaoben") {
        el.textContent = xiaobenShareTagText();
      }
      el.hidden = !resShareMarks[key];
    });
    box.hidden = !(resShareMarks.school || resShareMarks.leke || resShareMarks.region || resShareMarks.xiaoben);
  }

  function closeResShare() {
    const modal = $("#res-share-modal");
    if (!modal) return;
    modal.classList.remove("is-open", "is-learner-pick");
    modal.hidden = true;
    const menu = $("#res-share-float-menu");
    if (menu) menu.hidden = true;
    const confirm = $("#res-share-confirm");
    if (confirm) confirm.hidden = true;
  }

  function openResDelete() {
    const modal = $("#res-del-modal");
    const warn = $("#res-del-warn");
    if (!modal) return;
    if (warn) {
      warn.textContent = resShareMarks.xiaoben
        ? "删除后不可恢复（学生端也将不可在拓展学习查看这份资源）"
        : "删除后不可恢复";
    }
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeResDelete() {
    const modal = $("#res-del-modal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function openResUse() {
    const modal = $("#res-use-modal");
    if (!modal) return;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeResUse() {
    const modal = $("#res-use-modal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  const XB_DEFAULT_PACK_TIP = "以教师个人名字命名的资源包为默认资源包，不可删除和编辑，学生可通过教师名称选择资源包进行学习";
  let xbShareScheme = "b";
  let applyXbModalScheme = () => {};

  function createTeacherPack() {
    return {
      id: "pack-teacher",
      name: "蒋雯",
      fixed: true,
      open: true,
      children: [],
      files: [
        { type: "ppt", label: "PPT", name: "正数和负数的定义" },
        { type: "video", label: "微课", name: "正数和负数的应用" },
        { type: "paper", label: "试卷", name: "正数和负数的综合检测" },
      ],
    };
  }

  function teacherPackInfoHtml() {
    return `<span class="res-share-help res-node__help">
      <button type="button" class="res-share-help__btn res-share-help__btn--info" aria-label="默认资源包说明">i</button>
      <span class="res-share-help__tip" role="tooltip">${XB_DEFAULT_PACK_TIP}</span>
    </span>`;
  }

  function syncPackFloatMenu(menu, kind, fixed) {
    if (!menu) return;
    const addBtn = menu.querySelector("[data-share-add-dir]");
    const editBtn = menu.querySelector("[data-share-edit-dir]");
    const delBtn = menu.querySelector("[data-share-del-dir]");
    const learnersBtn = menu.querySelector("[data-share-learners]");
    if (addBtn) addBtn.hidden = fixed || kind !== "pack";
    if (editBtn) {
      editBtn.hidden = fixed;
      editBtn.textContent = kind === "pack" ? "编辑资源包" : "编辑目录";
    }
    if (delBtn) {
      delBtn.hidden = fixed;
      delBtn.textContent = kind === "pack" ? "删除资源包" : "删除目录";
    }
    if (learnersBtn) learnersBtn.hidden = kind !== "pack";
  }

  let packLearnerName = "";
  const packLearnerChecks = new Map();

  function learnerStudentInputs(root) {
    return [...root.querySelectorAll("input")].filter((input) => !input.closest(".res-learner-node__row"));
  }

  function learnerStudentKey(input) {
    const label = input.closest("label");
    const node = label?.closest(".res-learner-node");
    if (!label || !node || label.closest(".res-learner-node__row")) return "";
    const parent = node.parentElement?.closest(".res-learner-node");
    const klass = (parent || node).querySelector(":scope > .res-learner-node__row label")?.textContent.trim() || "";
    const group = parent ? node.querySelector(":scope > .res-learner-node__row label")?.textContent.trim() || "" : "";
    return `${klass}|${group}|${label.textContent.trim()}`;
  }

  function syncLearnerNode(node) {
    const box = node.querySelector(":scope > .res-learner-node__row input");
    const kids = node.querySelector(":scope > .res-learner-node__kids");
    if (!box || !kids) return;
    const boxes = [...kids.querySelectorAll("input")];
    const checked = boxes.filter((el) => el.checked).length;
    const partial = boxes.some((el) => el.indeterminate);
    box.checked = boxes.length > 0 && checked === boxes.length;
    box.indeterminate = !box.checked && (partial || checked > 0);
  }

  function syncLearnerBottomUp(root) {
    [...root.querySelectorAll(".res-learner-node")].reverse().forEach(syncLearnerNode);
  }

  function syncLearnerAncestors(node) {
    let current = node;
    while (current) {
      syncLearnerNode(current);
      current = current.parentElement?.closest(".res-learner-node") || null;
    }
  }

  function toggleLearnerNode(event) {
    const toggle = event.target.closest(".res-learner-node__toggle");
    if (!toggle || !event.currentTarget.contains(toggle)) return;
    const kids = toggle.closest(".res-learner-node")?.querySelector(":scope > .res-learner-node__kids");
    if (!kids) return;
    const open = kids.hidden;
    kids.hidden = !open;
    toggle.textContent = open ? "▾" : "▸";
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    const name = toggle.closest(".res-learner-node")?.querySelector(".res-learner-node__row label")?.textContent?.trim() || "";
    toggle.setAttribute("aria-label", (open ? "收起" : "展开") + name);
  }

  function changeLearnerNode(event) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !event.currentTarget.contains(input)) return;
    const node = input.closest(".res-learner-node");
    if (!node) return;
    const own = node.querySelector(":scope > .res-learner-node__row input");
    if (input === own) {
      node.querySelectorAll(":scope > .res-learner-node__kids input").forEach((el) => {
        el.checked = input.checked;
        el.indeterminate = false;
      });
      input.indeterminate = false;
    }
    syncLearnerAncestors(node);
  }

  function updateLearnerCount(root, countSel) {
    const count = $(countSel);
    if (!count || !root) return;
    const selected = learnerStudentInputs(root).filter((el) => el.checked).length;
    count.textContent = `已选 ${selected} 名学生`;
  }

  function updatePackLearnerCount(root) {
    updateLearnerCount(root, "#res-pack-learners-count");
  }

  function updateShareLearnerCount(root = $("#res-share-learner-list")) {
    updateLearnerCount(root, "#res-share-learner-count");
  }

  function decorateLearnerLooseGroups(root) {
    if (!root) return;
    root.querySelectorAll(":scope > .res-learner-node > .res-learner-node__kids").forEach((kids) => {
      if (kids.querySelector(":scope > .res-learner-loose")) return;
      const loose = [...kids.querySelectorAll(":scope > label")];
      if (!loose.length) return;
      const section = document.createElement("div");
      section.className = "res-learner-loose";
      const title = document.createElement("p");
      title.className = "res-learner-loose__title";
      title.textContent = "未分组";
      const people = document.createElement("div");
      people.className = "res-learner-loose__people";
      loose.forEach((label) => people.appendChild(label));
      section.append(title, people);
      kids.appendChild(section);
    });
  }

  function prepareLearnerTree(root, { expand = true } = {}) {
    if (!root) return;
    decorateLearnerLooseGroups(root);
    if (!expand) return;
    root.querySelectorAll(".res-learner-node__kids").forEach((kids) => {
      kids.hidden = false;
    });
    root.querySelectorAll(".res-learner-node__toggle").forEach((toggle) => {
      toggle.textContent = "▾";
      toggle.setAttribute("aria-expanded", "true");
      const name = toggle.closest(".res-learner-node")?.querySelector(".res-learner-node__row label")?.textContent?.trim() || "";
      toggle.setAttribute("aria-label", `收起${name}`);
    });
  }

  function savePackLearnerChecks(root) {
    if (!packLearnerName || !root) return;
    packLearnerChecks.set(
      packLearnerName,
      new Set(learnerStudentInputs(root).filter((el) => el.checked).map(learnerStudentKey))
    );
  }

  function openPackLearners(packName) {
    const modal = $("#res-pack-learners");
    const source = $("#res-share-learner-list");
    const root = $("#res-pack-learners-tree");
    if (!modal || !source || !root) return;
    packLearnerName = packName || "资源包";
    const nameEl = $("#res-pack-learners-name");
    if (nameEl) nameEl.textContent = packLearnerName;
    prepareLearnerTree(source, { expand: false });
    root.replaceChildren(...[...source.children].map((node) => node.cloneNode(true)));
    prepareLearnerTree(root);
    const saved = packLearnerChecks.get(packLearnerName);
    learnerStudentInputs(root).forEach((input) => {
      input.checked = saved ? saved.has(learnerStudentKey(input)) : true;
      input.indeterminate = false;
    });
    syncLearnerBottomUp(root);
    updatePackLearnerCount(root);
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closePackLearners() {
    const modal = $("#res-pack-learners");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
    packLearnerName = "";
  }

  function confirmPackLearners() {
    const root = $("#res-pack-learners-tree");
    savePackLearnerChecks(root);
    closePackLearners();
  }

  $$("[data-close-pack-learners]").forEach((el) => {
    el.addEventListener("click", closePackLearners);
  });
  $("#res-pack-learners-ok")?.addEventListener("click", confirmPackLearners);

  function setXbShareScheme(scheme) {
    xbShareScheme = scheme === "b" ? "b" : "a";
    $$("#res-xb-modal [data-xb-scheme]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.xbScheme === xbShareScheme);
    });
    applyXbModalScheme();
  }

  function mountXbShare() {
    const modal = $("#res-xb-modal");
    if (!modal) return;
    const q = (sel) => modal.querySelector(sel);
    const place = mountUploadSharePlace(modal);
    let tree = [];
    let selectedId = "";
    let composer = null;
    let seq = 1;
    let dirId = "";
    let nodeKind = "dir";
    let deleteId = "";
    let menuTimer = null;
    let fileDrag = null;

    const esc = (text) =>
      String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

    function roots() {
      return tree;
    }

    function findNode(id, nodes = roots()) {
      for (const node of nodes) {
        if (node.id === id) return node;
        const found = findNode(id, node.children || []);
        if (found) return found;
      }
      return null;
    }

    function findParent(id, nodes = roots(), parent = null) {
      for (const node of nodes) {
        if (node.id === id) return parent;
        const found = findParent(id, node.children || [], node);
        if (found) return found;
      }
      return null;
    }

    function shareMode() {
      const radio = q("[data-upload-share-mode]:checked");
      if (radio) return radio.value === "pack" ? "pack" : "learner";
      return q("[data-xb-mode]")?.value === "pack" ? "pack" : "learner";
    }

    function updateXbLearnerCount() {
      const list = q("[data-xb-learner-list]");
      const count = q("[data-xb-learner-count]");
      if (!list || !count) return;
      const selected = learnerStudentInputs(list).filter((el) => el.checked).length;
      count.textContent = `已选 ${selected} 名学生`;
    }

    function syncXbLearners() {
      const source = $("#res-share-learner-list");
      const list = q("[data-xb-learner-list]");
      if (!source || !list) return;
      prepareLearnerTree(source, { expand: false });
      if (list.dataset.ready !== "1") {
        list.replaceChildren(...[...source.children].map((node) => node.cloneNode(true)));
        list.dataset.ready = "1";
        if (xbShareSnap.shared && (xbShareSnap.learnerKeys || []).length) {
          applyLearnerKeys(list, xbShareSnap.learnerKeys);
        } else {
          list.querySelectorAll("input").forEach((el) => {
            el.checked = false;
            el.indeterminate = false;
          });
          syncLearnerBottomUp(list);
        }
      }
      prepareLearnerTree(list);
      syncLearnerBottomUp(list);
      updateXbLearnerCount();
    }

    function sync() {
      if (q("[data-upload-share-xiaoben]")) {
        const ok = q("[data-xb-ok]");
        if (ok) ok.disabled = false;
        modal.classList.add("is-learner-pick");
        return;
      }
      const byPack = shareMode() === "pack";
      const byLearner = !byPack;
      const learnerPanel = q("[data-xb-learner-panel]");
      const packSlot = q("[data-xb-pack-slot]");
      const treeEl = q("[data-xb-tree]");
      if (learnerPanel) learnerPanel.hidden = !byLearner;
      if (packSlot) packSlot.hidden = !byPack;
      if (treeEl) treeEl.hidden = !byPack;
      modal.classList.toggle("is-learner-pick", true);
      placeNewPackButton(q("[data-xb-new-pack-group]"), null, null, byPack, false, packSlot);
      q("[data-xb-form]")?.classList.toggle("is-scheme-b", byPack);
      if (byLearner) syncXbLearners();
      const ok = q("[data-xb-ok]");
      if (ok) {
        ok.disabled = byPack
          ? !selectedId
          : collectLearnerKeys(q("[data-xb-learner-list]")).length === 0;
      }
    }

    function composerHtml(depth, placeholder) {
      const pad = 30 + depth * 18;
      const draft = esc(composer?.draft || "");
      const err = composer?.error ? `<p class="res-share-compose__err">请输入名称</p>` : "";
      return `<div class="res-share-compose" style="padding-left:${pad}px">
        <input class="res-share-compose__input" type="text" placeholder="${placeholder}" value="${draft}" />
        <button type="button" class="res-share-compose__ok" data-share-compose="ok">确定</button>
        <button type="button" class="res-share-compose__cancel" data-share-compose="cancel">取消</button>
        ${err}
      </div>`;
    }

    function filesHtml(files, depth, parentId) {
      return (files || [])
        .map(
          (file, index) => `<div class="res-file" draggable="true" data-file-dir="${esc(parentId)}" data-file-index="${index}" style="padding-left:${30 + depth * 18}px" title="按住拖动调整顺序">
            <span class="res-file__grip" aria-hidden="true"></span>
            ${resFileTypeMark(file.type, esc(file.label))}
            <span class="res-file__name">${esc(file.name)}</span>
          </div>`
        )
        .join("");
    }

    function nodesHtml(nodes, depth) {
      return nodes
        .map((node) => {
          const isPack = depth === 0;
          const selected = node.id === selectedId ? " is-selected" : "";
          const hasKids = (node.children || []).length > 0;
          const hasFiles = (node.files || []).length > 0;
          const kind = isPack ? "res-node__row--pack" : "res-node__row--sec";
          const icon = isPack
            ? `<span class="res-node__icon res-node__icon--pack" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M1.5 3.4A1.4 1.4 0 0 1 2.9 2h3.1l1.2 1.4H13a1.4 1.4 0 0 1 1.4 1.4v7.3A1.4 1.4 0 0 1 13 13.5H2.9a1.4 1.4 0 0 1-1.4-1.4V3.4z"/></svg></span>`
            : `<span class="res-node__icon res-node__icon--sec" aria-hidden="true"><svg viewBox="0 0 16 16"><circle cx="2.4" cy="3.6" r="1.15"/><circle cx="2.4" cy="8" r="1.15"/><circle cx="2.4" cy="12.4" r="1.15"/><path d="M5.2 3.6h8.2M5.2 8h8.2M5.2 12.4h6.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg></span>`;
          const more = `<div class="res-node__more" data-dir-id="${esc(node.id)}" data-node-kind="${isPack ? "pack" : "dir"}"${node.fixed ? ' data-node-fixed="1"' : ""}>
            <button type="button" class="res-node__more-btn" aria-label="更多" aria-haspopup="menu"><i></i><i></i><i></i></button>
          </div>`;
          const info = node.fixed ? teacherPackInfoHtml() : "";
          const packAnchor = node.fixed ? `<span data-req-anchor="myres.teacher-pack"></span>` : "";
          const editing = composer && composer.editId === node.id;
          const editErr = editing && composer.error ? `<p class="res-share-compose__err">请输入名称</p>` : "";
          const nameCell = editing
            ? `<div class="res-node__edit">
                ${icon}
                <input class="res-share-compose__input" type="text" value="${esc(composer.draft ?? node.name)}" aria-label="${isPack ? "资源包名称" : "目录名称"}" />
                <button type="button" class="res-share-compose__ok" data-share-compose="ok">确定</button>
                <button type="button" class="res-share-compose__cancel" data-share-compose="cancel">取消</button>
                ${editErr}
              </div>`
            : `<button type="button" class="res-node__pick" data-share-pick="${esc(node.id)}">${icon}<span class="res-node__name">${esc(node.name)}</span></button>`;
          const composingChild = composer && composer.parentId === node.id;
          const afterComposer = composer && composer.afterId === node.id ? composerHtml(depth, "请输入目录名称") : "";
          const empty =
            node.open && !hasKids && !hasFiles && !composingChild
              ? `<div class="res-node__empty" style="padding-left:${30 + (depth + 1) * 18}px">暂无资源</div>`
              : "";
          const kids =
            node.open || composingChild
              ? `<div class="res-node__kids">${composingChild ? composerHtml(depth + 1, "请输入目录名称") : ""}${
                  node.open ? nodesHtml(node.children || [], depth + 1) : ""
                }${node.open ? filesHtml(node.files, depth + 1, node.id) : ""}${empty}</div>`
              : "";
          return `<div class="res-node ${isPack ? "res-node--pack" : "res-node--sec"}">
            <div class="res-node__row ${kind}${node.fixed ? " res-node__row--fixed" : ""}${selected}" style="padding-left:${12 + depth * 18}px">
              <button type="button" class="res-node__toggle" data-share-toggle="${esc(node.id)}" aria-expanded="${node.open ? "true" : "false"}" aria-label="${node.open ? "收起" : "展开"}">${node.open ? "▾" : "▸"}</button>
              ${nameCell}
              ${editing ? "" : info}
              ${packAnchor}
              ${editing ? "" : more}
            </div>
            ${kids}
          </div>${afterComposer}`;
        })
        .join("");
    }

    function render() {
      const root = q("[data-xb-tree]");
      if (!root) return;
      const menu = q("[data-xb-menu]");
      if (menu) menu.hidden = true;
      const creating = composer && composer.root;
      const composerBox = creating ? composerHtml(0, "请输入资源包名称") : "";
      root.innerHTML = `${composerBox}${nodesHtml(tree, 0)}`;
      const input = root.querySelector(".res-share-compose__input");
      if (input) {
        input.focus();
        const end = input.value.length;
        input.setSelectionRange(end, end);
      }
      if (window.refreshReqMarkers) window.refreshReqMarkers();
    }

    function reset() {
      tree = JSON.parse(JSON.stringify(SHARE_PACK_SEED));
      selectedId = "";
      composer = null;
      seq = 1;
      render();
    }

    function confirmCompose() {
      if (!composer) return;
      const input = q("[data-xb-tree] .res-share-compose__input");
      const raw = input?.value || "";
      const name = raw.trim();
      if (!name) {
        composer.draft = raw;
        composer.error = true;
        render();
        return;
      }
      if (composer.editId) {
        const editing = findNode(composer.editId);
        if (editing) editing.name = name;
        composer = null;
        render();
        return;
      }
      const node = { id: `xb-share-${seq++}`, name, open: true, children: [], files: [] };
      if (composer.root) {
        node.subject = "初中数学";
        tree.unshift(node);
      } else if (composer.parentId) {
        const parent = findNode(composer.parentId);
        if (parent) {
          parent.open = true;
          parent.children.unshift(node);
        }
      } else if (composer.afterId) {
        const parent = findParent(composer.afterId);
        if (parent) {
          const index = parent.children.findIndex((item) => item.id === composer.afterId);
          parent.children.splice(index + 1, 0, node);
        }
      }
      selectedId = node.id;
      composer = null;
      render();
      sync();
    }

    function moveFile(parentId, from, to) {
      const dir = findNode(parentId);
      if (!dir?.files || from === to || from < 0 || to < 0) return;
      const [item] = dir.files.splice(from, 1);
      const dest = from < to ? to - 1 : to;
      dir.files.splice(Math.max(0, Math.min(dest, dir.files.length)), 0, item);
    }

    function hasResources(node) {
      if (!node) return false;
      if ((node.files || []).length) return true;
      return (node.children || []).some((child) => hasResources(child));
    }

    function removeDir(id) {
      if (id === "pack-teacher") return;
      const parent = findParent(id);
      if (parent) parent.children = parent.children.filter((item) => item.id !== id);
      else tree = tree.filter((item) => item.id !== id);
      if (selectedId && !findNode(selectedId)) selectedId = "";
      if (composer && [composer.afterId, composer.editId, composer.parentId].some((item) => item && !findNode(item))) {
        composer = null;
      }
      render();
      sync();
    }

    function openConfirm(kind) {
      const title = q("#res-xb-confirm-title");
      const desc = q(".res-share-confirm__desc");
      const ok = q("[data-xb-confirm-ok]");
      if (kind === "pack") {
        if (title) title.textContent = "确定删除资源包吗？";
        if (desc) desc.textContent = "删除资源包，将同步删除资源包下面的目录和资源";
        if (ok) ok.textContent = "确定";
      } else {
        if (title) title.textContent = "确认删除当前目录吗？";
        if (desc) {
          desc.innerHTML = "删除目录，将同时删除当前目录下的资料，学生端将不可查看当前目录下的资料<br>（资料本身，仍存放在您的个人资源库里）";
        }
        if (ok) ok.textContent = "确认";
      }
      const confirm = q("[data-xb-confirm]");
      if (confirm) confirm.hidden = false;
    }

    function closeConfirm() {
      deleteId = "";
      const confirm = q("[data-xb-confirm]");
      if (confirm) confirm.hidden = true;
    }

    function close() {
      modal.classList.remove("is-open", "is-learner-pick");
      modal.hidden = true;
      const menu = q("[data-xb-menu]");
      if (menu) menu.hidden = true;
      closeConfirm();
    }

    function open() {
      if (q("[data-upload-share-xiaoben]")) {
        modal.hidden = false;
        modal.classList.add("is-open", "is-learner-pick");
        place?.sync();
        return;
      }
      q("[data-xb-form]")?.reset();
      xbShareScheme = "b";
      if (!tree.length) reset();
      else {
        composer = null;
        selectedId = "";
        render();
      }
      const learnerList = q("[data-xb-learner-list]");
      if (learnerList) {
        delete learnerList.dataset.ready;
        learnerList.replaceChildren();
      }
      const mode = q("[data-xb-mode]");
      if (xbShareSnap.shared) {
        if (mode) mode.value = xbShareSnap.mode === "pack" ? "pack" : "learner";
        selectedId = xbShareSnap.selectedPackId || "";
        if (selectedId && !findNode(selectedId)) selectedId = "";
      } else if (mode) {
        mode.value = "learner";
      }
      sync();
      if (shareMode() === "pack") render();
      if (xbShareSnap.shared && shareMode() === "learner") {
        applyLearnerKeys(q("[data-xb-learner-list]"), xbShareSnap.learnerKeys);
        updateXbLearnerCount();
        sync();
      }
      modal.hidden = false;
      modal.classList.add("is-open");
    }

    q("[data-xb-form]")?.addEventListener("submit", (event) => event.preventDefault());
    q("[data-xb-mode]")?.addEventListener("change", () => {
      if (selectedId === "pack-teacher" || (selectedId && !findNode(selectedId))) {
        selectedId = "";
      }
      sync();
      if (shareMode() === "pack") render();
    });
    const xbLearnerList = q("[data-xb-learner-list]");
    xbLearnerList?.addEventListener("click", toggleLearnerNode);
    xbLearnerList?.addEventListener("change", (event) => {
      changeLearnerNode(event);
      updateXbLearnerCount();
      sync();
    });
    q("[data-xb-new-pack]")?.addEventListener("click", () => {
      if (shareMode() !== "pack") return;
      if (composer?.root) {
        q("[data-xb-tree] .res-share-compose__input")?.focus();
        return;
      }
      composer = { root: true, draft: "", error: false };
      render();
    });
    q("[data-xb-ok]")?.addEventListener("click", () => {
      if (q("[data-xb-ok]")?.disabled) return;
      const mode = shareMode();
      xbShareSnap = {
        shared: true,
        mode,
        selectedPackId: selectedId || "",
        learnerKeys: collectLearnerKeys(q("[data-upload-share-learner-list]") || q("[data-xb-learner-list]")),
      };
      resShareMarks.xiaoben = true;
      resShareXiaobenSnap.shared = true;
      resShareXiaobenSnap.mode = mode;
      renderResShareTags();
      close();
      closeResUse();
      $("#pc-teacher-my-resources")?.classList.remove("is-usage-open");
      schedulePersist();
    });
    modal.querySelectorAll("[data-close-xb-share]").forEach((el) => {
      el.addEventListener("click", close);
    });

    const treeEl = q("[data-xb-tree]");
    treeEl?.addEventListener("click", (event) => {
      const toggle = event.target.closest("[data-share-toggle]");
      const pick = event.target.closest("[data-share-pick]");
      const composeOk = event.target.closest('[data-share-compose="ok"]');
      const composeCancel = event.target.closest('[data-share-compose="cancel"]');
      if (toggle) {
        const node = findNode(toggle.dataset.shareToggle);
        if (node) node.open = !node.open;
        render();
        return;
      }
      if (pick) {
        selectedId = pick.dataset.sharePick;
        render();
        sync();
        return;
      }
      if (composeOk) confirmCompose();
      if (composeCancel) {
        composer = null;
        render();
      }
    });
    treeEl?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target.classList.contains("res-share-compose__input")) {
        event.preventDefault();
        confirmCompose();
      }
    });

    function clearDropMarks() {
      treeEl?.querySelectorAll(".res-file.is-drop-before, .res-file.is-drop-after, .res-file.is-dragging").forEach((el) => {
        el.classList.remove("is-drop-before", "is-drop-after", "is-dragging");
      });
    }
    treeEl?.addEventListener("dragstart", (event) => {
      const row = event.target.closest(".res-file");
      if (!row) return;
      fileDrag = { dirId: row.dataset.fileDir, index: Number(row.dataset.fileIndex) };
      row.classList.add("is-dragging");
      const menu = q("[data-xb-menu]");
      if (menu) menu.hidden = true;
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(fileDrag.index));
      }
    });
    treeEl?.addEventListener("dragover", (event) => {
      const row = event.target.closest(".res-file");
      if (!row || !fileDrag || row.dataset.fileDir !== fileDrag.dirId) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      const after = event.clientY > row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2;
      clearDropMarks();
      treeEl.querySelector(`.res-file[data-file-index="${fileDrag.index}"][data-file-dir="${fileDrag.dirId}"]`)?.classList.add("is-dragging");
      row.classList.add(after ? "is-drop-after" : "is-drop-before");
    });
    treeEl?.addEventListener("drop", (event) => {
      const row = event.target.closest(".res-file");
      if (!row || !fileDrag || row.dataset.fileDir !== fileDrag.dirId) return;
      event.preventDefault();
      const from = fileDrag.index;
      const rect = row.getBoundingClientRect();
      let to = Number(row.dataset.fileIndex);
      if (event.clientY > rect.top + rect.height / 2) to += 1;
      moveFile(fileDrag.dirId, from, to);
      fileDrag = null;
      render();
    });
    treeEl?.addEventListener("dragend", () => {
      fileDrag = null;
      clearDropMarks();
    });

    const menu = q("[data-xb-menu]");
    function placeMenu(more) {
      if (!menu || !more) return;
      clearTimeout(menuTimer);
      dirId = more.dataset.dirId || "";
      nodeKind = more.dataset.nodeKind === "pack" ? "pack" : "dir";
      syncPackFloatMenu(menu, nodeKind, more.dataset.nodeFixed === "1");
      const btn = more.querySelector(".res-node__more-btn");
      const host = modal.querySelector(".xb-modal__dialog");
      if (!btn || !host) return;
      menu.hidden = false;
      const rect = btn.getBoundingClientRect();
      const box = host.getBoundingClientRect();
      const menuWidth = menu.offsetWidth || 112;
      menu.style.left = `${Math.max(8, rect.right - box.left - menuWidth)}px`;
      menu.style.top = `${rect.bottom - box.top + 4}px`;
    }
    function hideMenuSoon() {
      clearTimeout(menuTimer);
      menuTimer = setTimeout(() => {
        if (menu) menu.hidden = true;
        dirId = "";
      }, 160);
    }
    treeEl?.addEventListener("mouseover", (event) => {
      const more = event.target.closest(".res-node__more");
      if (more) placeMenu(more);
    });
    treeEl?.addEventListener("mouseout", (event) => {
      const more = event.target.closest(".res-node__more");
      if (!more) return;
      if (more.contains(event.relatedTarget) || menu?.contains(event.relatedTarget)) return;
      hideMenuSoon();
    });
    menu?.addEventListener("mouseenter", () => clearTimeout(menuTimer));
    menu?.addEventListener("mouseleave", hideMenuSoon);
    menu?.addEventListener("click", (event) => {
      const id = dirId;
      if (!id) return;
      if (event.target.closest("[data-share-learners]")) {
        const node = findNode(id);
        menu.hidden = true;
        dirId = "";
        openPackLearners(node?.name || "");
        return;
      }
      if (event.target.closest("[data-share-add-dir]")) {
        if (nodeKind === "pack") {
          const node = findNode(id);
          if (node) node.open = true;
          composer = { parentId: id, draft: "", error: false };
        } else {
          composer = { afterId: id, draft: "", error: false };
        }
        menu.hidden = true;
        dirId = "";
        render();
        return;
      }
      if (event.target.closest("[data-share-edit-dir]")) {
        const node = findNode(id);
        composer = { editId: id, draft: node?.name || "", error: false };
        menu.hidden = true;
        dirId = "";
        render();
        return;
      }
      if (!event.target.closest("[data-share-del-dir]")) return;
      const node = findNode(id);
      const kind = nodeKind;
      menu.hidden = true;
      dirId = "";
      const needsConfirm = kind === "pack" ? (node?.children || []).length > 0 : hasResources(node);
      if (needsConfirm) {
        deleteId = id;
        openConfirm(kind);
        return;
      }
      removeDir(id);
    });
    modal.querySelectorAll("[data-xb-confirm-cancel]").forEach((el) => {
      el.addEventListener("click", closeConfirm);
    });
    q("[data-xb-confirm-ok]")?.addEventListener("click", () => {
      const id = deleteId;
      closeConfirm();
      if (id) removeDir(id);
    });

    closeXbShare = close;
    applyXbModalScheme = () => {
      if (selectedId === "pack-teacher" || (selectedId && !findNode(selectedId))) selectedId = "";
      sync();
      if (shareMode() === "pack") render();
    };
    return { open, close };
  }

  function mountUploadSharePlace(modal) {
    if (!modal) return null;
    const q = (sel) => modal.querySelector(sel);
    const purposeRoot = q("[data-upload-purpose]");
    if (!purposeRoot) return null;

    let packTreeData = [];
    let learnerTreeData = [];
    let tree = [];
    let treeKind = "learner";
    let selectedId = "";
    let composer = null;
    let seq = 1;
    let dirId = "";
    let nodeKind = "dir";
    let deleteId = "";
    let menuTimer = null;
    let packDrag = null;
    let ignoreRowClick = false;
    let rowClickTimer = null;

    const esc = (text) =>
      String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

    function checked(value) {
      return !!modal.querySelector(
        `input[name="upload-share-to"][value="${value}"], input[name="share-to"][value="${value}"]`
      )?.checked;
    }

    function isLearnerPlace() {
      return shareMode() === "learner";
    }

    function collapseLearnerTree(root) {
      if (!root) return;
      root.querySelectorAll(":scope > .res-learner-node").forEach((node) => {
        const kids = node.querySelector(":scope > .res-learner-node__kids");
        const toggle = node.querySelector(":scope > .res-learner-node__row .res-learner-node__toggle");
        if (kids) kids.hidden = true;
        if (toggle) {
          toggle.textContent = "▸";
          toggle.setAttribute("aria-expanded", "false");
          const name = node.querySelector(":scope > .res-learner-node__row label")?.textContent?.trim() || "";
          toggle.setAttribute("aria-label", `展开${name}`);
        }
        node.querySelectorAll(":scope > .res-learner-node__kids .res-learner-node__kids").forEach((nested) => {
          nested.hidden = false;
        });
        node.querySelectorAll(":scope > .res-learner-node__kids .res-learner-node__toggle").forEach((nestedToggle) => {
          nestedToggle.hidden = true;
          nestedToggle.textContent = "▾";
          nestedToggle.setAttribute("aria-expanded", "true");
        });
      });
    }

    function selectLearnerClasses(root) {
      if (!root) return;
      root.querySelectorAll(":scope > .res-learner-node").forEach((node) => {
        const box = node.querySelector(":scope > .res-learner-node__row input");
        if (!box) return;
        box.checked = true;
        box.indeterminate = false;
        node.querySelectorAll(":scope > .res-learner-node__kids input").forEach((el) => {
          el.checked = true;
          el.indeterminate = false;
        });
      });
      syncLearnerBottomUp(root);
    }

    function updateClassCounts() {
      const list = q("[data-upload-share-learner-list]");
      if (!list) return;
      list.querySelectorAll(":scope > .res-learner-node").forEach((node) => {
        const selected = [...node.querySelectorAll("input")].filter(
          (input) => !input.closest(".res-learner-node__row") && input.checked
        ).length;
        const row = node.querySelector(":scope > .res-learner-node__row");
        if (!row) return;
        let badge = row.querySelector("[data-learner-class-count]");
        if (!badge) {
          badge = document.createElement("span");
          badge.className = "res-learner-class-count";
          badge.dataset.learnerClassCount = "";
          row.appendChild(badge);
        }
        badge.textContent = `已选 ${selected} 人`;
      });
    }

    function setFieldRequired(field, required) {
      const label = field?.querySelector(".res-upload-field__label");
      if (!label) return;
      let star = label.querySelector(".xb-required");
      if (required) {
        if (!star) {
          star = document.createElement("i");
          star.className = "xb-required";
          star.textContent = "*";
          label.prepend(star);
        }
      } else if (star) {
        star.remove();
      }
    }

    function syncAttrs() {
      const stack = q("[data-upload-attrs-stack]");
      if (!stack) return;
      const libOn = checked("school") || checked("leke") || checked("region");
      const map = new Map();
      stack.querySelectorAll("[data-upload-attr]").forEach((field) => {
        map.set(field.dataset.uploadAttr, field);
      });
      const required = [];
      const optional = [];
      const pushField = (key, bucket, requiredFlag, hidden = false) => {
        const field = map.get(key);
        if (!field) return;
        field.hidden = hidden;
        setFieldRequired(field, !!requiredFlag && !hidden);
        bucket.push(field);
      };

      // 始终必填
      pushField("subject", required, true);
      pushField("type", required, true);

      if (libOn) {
        // 库类去向：用途等升为必填；分组类非必填按勾选展示并垫后
        ["usage", "chapter", "knowledge", "year", "area"].forEach((key) => {
          pushField(key, required, true);
        });
        pushField("group-personal", optional, false);
        pushField("group-school", optional, false, !checked("school"));
        pushField("group-region", optional, false, !checked("region"));
      } else {
        // 仅个人库：只显示个人库原有字段；个人分组放在地区后面
        ["usage", "chapter", "knowledge", "year", "area"].forEach((key) => {
          pushField(key, optional, false);
        });
        pushField("group-personal", optional, false);
        pushField("group-school", optional, false, true);
        pushField("group-region", optional, false, true);
      }

      [...required, ...optional].forEach((field) => stack.appendChild(field));
    }

    function shareMode() {
      const checkedMode = q("[data-upload-share-mode]:checked") || q("[data-upload-share-mode]");
      return checkedMode?.value === "pack" ? "pack" : "learner";
    }

    function findNode(id, nodes = tree) {
      for (const node of nodes) {
        if (node.id === id) return node;
        const found = findNode(id, node.children || []);
        if (found) return found;
      }
      return null;
    }

    function findParent(id, nodes = tree, parent = null) {
      for (const node of nodes) {
        if (node.id === id) return parent;
        const found = findParent(id, node.children || [], node);
        if (found) return found;
      }
      return null;
    }

    function hasResources(node) {
      if (!node) return false;
      if ((node.files || []).length) return true;
      return (node.children || []).some((child) => hasResources(child));
    }

    function updateLearnerCount() {
      const list = q("[data-upload-share-learner-list]");
      const count = q("[data-upload-share-learner-count]");
      if (!list) return;
      const selected = learnerStudentInputs(list).filter((el) => el.checked).length;
      if (count) count.textContent = `已选 ${selected} 名学生`;
      updateClassCounts();
    }

    function syncLearners() {
      const source = $("#res-share-learner-list");
      const list = q("[data-upload-share-learner-list]");
      if (!list) return;
      if (list.dataset.ready !== "1") {
        if (source) {
          prepareLearnerTree(source, { expand: false });
          list.replaceChildren(...[...source.children].map((node) => node.cloneNode(true)));
        }
        decorateLearnerLooseGroups(list);
        collapseLearnerTree(list);
        selectLearnerClasses(list);
        list.dataset.ready = "1";
      }
      updateLearnerCount();
    }

    function hasSelectedLearners() {
      const list = q("[data-upload-share-learner-list]");
      if (!list) return false;
      return learnerStudentInputs(list).some((el) => el.checked);
    }

    function createLearnerPlaceRoot() {
      return {
        id: "pack-teacher",
        name: "蒋雯",
        fixed: true,
        open: true,
        children: [
          {
            id: "pack-dir-nov",
            name: "11月自主学习资料",
            open: false,
            children: [],
            files: [],
          },
          {
            id: "pack-dir-oct",
            name: "10月自主学习资料",
            open: true,
            children: [],
            files: [
              { type: "ppt", label: "PPT", name: "正数和负数" },
              { type: "paper", label: "试卷", name: "正数和负数的综合练习" },
              { type: "video", label: "视频", name: "正数和负数的考频考点精讲" },
              { type: "pdf", label: "PDF", name: "有理数的比较" },
              { type: "img", label: "图片", name: "有理数知识卡片" },
              { type: "word", label: "Word", name: "有理数的认识" },
            ],
          },
        ],
        files: [{ type: "ppt", label: "PPT", name: "一次函数的应用" }],
      };
    }

    function isAncestor(ancestorId, nodeId) {
      let current = findParent(nodeId);
      while (current) {
        if (current.id === ancestorId) return true;
        current = findParent(current.id);
      }
      return false;
    }

    function detachNode(id) {
      if (id === "pack-teacher") return null;
      const parent = findParent(id);
      const list = parent ? parent.children : tree;
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) return null;
      return list.splice(index, 1)[0];
    }

    function movePackNode(dragId, targetId, position) {
      if (!dragId || !targetId || dragId === targetId || dragId === "pack-teacher") return false;
      if (targetId === "pack-teacher" && position !== "into") return false;
      if (isAncestor(dragId, targetId)) return false;
      const sourceParent = findParent(dragId);
      const sourceList = sourceParent ? sourceParent.children : tree;
      const sourceIndex = sourceList.findIndex((item) => item.id === dragId);
      const node = detachNode(dragId);
      if (!node) return false;
      const restore = () => {
        if (sourceIndex < 0) return;
        sourceList.splice(sourceIndex, 0, node);
      };
      if (position === "into") {
        const target = findNode(targetId);
        if (!target) {
          restore();
          return false;
        }
        target.open = true;
        target.children = target.children || [];
        target.children.unshift(node);
        return true;
      }
      const parent = findParent(targetId);
      const list = parent ? parent.children : tree;
      const index = list.findIndex((item) => item.id === targetId);
      if (index < 0) {
        restore();
        return false;
      }
      list.splice(position === "before" ? index : index + 1, 0, node);
      return true;
    }

    function clearPackDropMarks() {
      q("[data-upload-share-tree]")
        ?.querySelectorAll(".is-drop-before, .is-drop-after, .is-drop-into, .is-dragging")
        .forEach((el) => el.classList.remove("is-drop-before", "is-drop-after", "is-drop-into", "is-dragging"));
    }

    function composerHtml(depth, placeholder) {
      const pad = 30 + depth * 18;
      const draft = esc(composer?.draft || "");
      const err = composer?.error ? `<p class="res-share-compose__err">请输入名称</p>` : "";
      return `<div class="res-share-compose" style="padding-left:${pad}px">
        <input class="res-share-compose__input" type="text" placeholder="${placeholder}" value="${draft}" />
        <button type="button" class="res-share-compose__ok" data-share-compose="ok">确定</button>
        <button type="button" class="res-share-compose__cancel" data-share-compose="cancel">取消</button>
        ${err}
      </div>`;
    }

    function filesHtml(files, depth, parentId) {
      return (files || [])
        .map(
          (file, index) => `<div class="res-file" data-file-dir="${esc(parentId)}" data-file-index="${index}" style="padding-left:${30 + depth * 18}px">
            <span class="res-file__grip" aria-hidden="true"></span>
            ${resFileTypeMark(file.type, esc(file.label))}
            <span class="res-file__name">${esc(file.name)}</span>
          </div>`
        )
        .join("");
    }

    function nodesHtml(nodes, depth) {
      const learnerPlace = treeKind === "learner";
      return nodes
        .map((node) => {
          const isPack = learnerPlace || depth === 0;
          const selected = node.id === selectedId ? " is-selected" : "";
          const hasKids = (node.children || []).length > 0;
          const hasFiles = (node.files || []).length > 0;
          const kind = isPack ? "res-node__row--pack" : "res-node__row--sec";
          const icon = isPack
            ? `<span class="res-node__icon res-node__icon--pack" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M1.5 3.4A1.4 1.4 0 0 1 2.9 2h3.1l1.2 1.4H13a1.4 1.4 0 0 1 1.4 1.4v7.3A1.4 1.4 0 0 1 13 13.5H2.9a1.4 1.4 0 0 1-1.4-1.4V3.4z"/></svg></span>`
            : `<span class="res-node__icon res-node__icon--sec" aria-hidden="true"><svg viewBox="0 0 16 16"><circle cx="2.4" cy="3.6" r="1.15"/><circle cx="2.4" cy="8" r="1.15"/><circle cx="2.4" cy="12.4" r="1.15"/><path d="M5.2 3.6h8.2M5.2 8h8.2M5.2 12.4h6.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg></span>`;
          const more = `<div class="res-node__more" data-dir-id="${esc(node.id)}" data-node-kind="${
            learnerPlace || isPack ? "pack" : "dir"
          }"${node.fixed ? ' data-node-fixed="1"' : ""}>
            <button type="button" class="res-node__more-btn" aria-label="更多" aria-haspopup="menu"><i></i><i></i><i></i></button>
          </div>`;
          const info = node.fixed && !learnerPlace ? teacherPackInfoHtml() : "";
          const editing = composer && composer.editId === node.id;
          const editErr = editing && composer.error ? `<p class="res-share-compose__err">请输入名称</p>` : "";
          const nameCell = editing
            ? `<div class="res-node__edit">
                ${icon}
                <input class="res-share-compose__input" type="text" value="${esc(composer.draft ?? node.name)}" aria-label="${
                  node.fixed ? "教师名称" : learnerPlace ? "目录名称" : "资源包名称"
                }" />
                <button type="button" class="res-share-compose__ok" data-share-compose="ok">确定</button>
                <button type="button" class="res-share-compose__cancel" data-share-compose="cancel">取消</button>
                ${editErr}
              </div>`
            : `<span class="res-node__pick" data-share-pick="${esc(node.id)}">${icon}<span class="res-node__name">${esc(
                node.name
              )}</span></span>`;
          const composingChild = composer && composer.parentId === node.id;
          const composePlaceholder = learnerPlace ? "请输入目录名称" : "请输入目录名称";
          const afterComposer =
            composer && composer.afterId === node.id ? composerHtml(depth, composePlaceholder) : "";
          const empty =
            node.open && !hasKids && !hasFiles && !composingChild
              ? `<div class="res-node__empty" style="padding-left:${30 + (depth + 1) * 18}px">暂无资源</div>`
              : "";
          const kids =
            node.open || composingChild
              ? `<div class="res-node__kids">${
                  composingChild ? composerHtml(depth + 1, composePlaceholder) : ""
                }${node.open ? nodesHtml(node.children || [], depth + 1) : ""}${
                  node.open ? filesHtml(node.files, depth + 1, node.id) : ""
                }${empty}</div>`
              : "";
          const canDrag = learnerPlace && !node.fixed;
          return `<div class="res-node ${isPack ? "res-node--pack" : "res-node--sec"}" data-node-id="${esc(node.id)}">
            <div class="res-node__row ${kind}${node.fixed ? " res-node__row--fixed" : ""}${selected}" style="padding-left:${
              12 + depth * 18
            }px" data-node-id="${esc(node.id)}"${canDrag ? ' draggable="true" title="拖拽调整层级，双击展开或收起"' : ""}>
              ${canDrag ? `<span class="res-node__grip" aria-hidden="true"></span>` : ""}
              <button type="button" class="res-node__toggle" data-share-toggle="${esc(node.id)}" aria-expanded="${
                node.open ? "true" : "false"
              }" aria-label="${node.open ? "收起" : "展开"}">${node.open ? "▾" : "▸"}</button>
              ${nameCell}
              ${editing ? "" : info}
              ${editing ? "" : more}
            </div>
            ${kids}
          </div>${afterComposer}`;
        })
        .join("");
    }

    function renderTree() {
      const root = q("[data-upload-share-tree]");
      if (!root) return;
      const menu = q("[data-upload-share-menu]");
      if (menu) menu.hidden = true;
      const creating = composer && composer.root;
      const composerBox = creating
        ? composerHtml(0, treeKind === "learner" ? "请输入目录名称" : "请输入资源包名称")
        : "";
      root.innerHTML = `${composerBox}${nodesHtml(tree, 0)}`;
      const input = root.querySelector(".res-share-compose__input");
      if (input) {
        input.focus();
        const end = input.value.length;
        input.setSelectionRange(end, end);
      }
    }

    function resetPackTree() {
      packTreeData = JSON.parse(JSON.stringify(SHARE_PACK_SEED));
      tree = packTreeData;
      treeKind = "pack";
      selectedId = "";
      composer = null;
      seq = 1;
      renderTree();
    }

    function resetLearnerTree() {
      learnerTreeData = [createLearnerPlaceRoot()];
      tree = learnerTreeData;
      treeKind = "learner";
      selectedId = "";
      composer = null;
      seq = 1;
      renderTree();
    }

    function resetTree() {
      if (isLearnerPlace()) resetLearnerTree();
      else resetPackTree();
    }

    function confirmCompose() {
      if (!composer) return;
      const input = q("[data-upload-share-tree] .res-share-compose__input");
      const raw = input?.value || "";
      const name = raw.trim();
      if (!name) {
        composer.draft = raw;
        composer.error = true;
        renderTree();
        return;
      }
      if (composer.editId) {
        const editing = findNode(composer.editId);
        if (editing) editing.name = name;
        composer = null;
        renderTree();
        return;
      }
      const node = { id: `upload-share-${seq++}`, name, open: true, children: [], files: [] };
      if (composer.root) {
        if (treeKind === "learner") {
          const teacher = findNode("pack-teacher");
          if (teacher) {
            teacher.open = true;
            teacher.children.unshift(node);
            selectedId = node.id;
          }
        } else {
          node.subject = "初中数学";
          tree.unshift(node);
          selectedId = node.id;
        }
      } else if (composer.parentId) {
        const parent = findNode(composer.parentId);
        if (parent) {
          parent.open = true;
          parent.children.unshift(node);
          selectedId = node.id;
        }
      } else if (composer.afterId) {
        const parent = findParent(composer.afterId);
        if (parent) {
          const index = parent.children.findIndex((item) => item.id === composer.afterId);
          parent.children.splice(index + 1, 0, node);
          selectedId = node.id;
        }
      }
      composer = null;
      renderTree();
      sync();
    }

    function removeDir(id) {
      if (id === "pack-teacher") return;
      const parent = findParent(id);
      if (parent) parent.children = parent.children.filter((item) => item.id !== id);
      else tree = tree.filter((item) => item.id !== id);
      if (selectedId && !findNode(selectedId)) selectedId = "";
      if (
        composer &&
        [composer.afterId, composer.editId, composer.parentId].some((item) => item && !findNode(item))
      ) {
        composer = null;
      }
      renderTree();
      sync();
    }

    function openConfirm(kind) {
      const title = q("[data-upload-share-confirm] .res-share-confirm__title");
      const desc = q("[data-upload-share-confirm] .res-share-confirm__desc");
      const ok = q("[data-upload-share-confirm-ok]");
      if (kind === "pack") {
        if (title) title.textContent = "确定删除资源包吗？";
        if (desc) desc.textContent = "删除资源包，将同步删除资源包下面的目录和资源";
        if (ok) ok.textContent = "确定";
      } else {
        if (title) title.textContent = "确认删除当前目录吗？";
        if (desc) {
          desc.innerHTML = "删除目录，将同时删除当前目录下的资料，学生端将不可查看当前目录下的资料<br>（资料本身，仍存放在您的个人资源库里）";
        }
        if (ok) ok.textContent = "确认";
      }
      const confirm = q("[data-upload-share-confirm]");
      if (confirm) confirm.hidden = false;
    }

    function closeConfirm() {
      deleteId = "";
      const confirm = q("[data-upload-share-confirm]");
      if (confirm) confirm.hidden = true;
    }

    function sync() {
      syncAttrs();
      const xiaobenOn = checked("xiaoben");
      const xiaoben = q("[data-upload-share-xiaoben]");
      if (xiaoben) xiaoben.hidden = !xiaobenOn;

      const byPack = xiaobenOn && shareMode() === "pack";
      const byLearner = xiaobenOn && !byPack;
      const learnerPanel = q("[data-upload-share-learner-panel]");
      const packSlot = q("[data-upload-share-pack-slot]");
      const placeWrap = q("[data-upload-share-place]");
      const placeHead = q("[data-upload-share-place-head]");
      const placeTools = q("[data-upload-share-place-tools]");
      const treeEl = q("[data-upload-share-tree]");
      if (learnerPanel) learnerPanel.hidden = !byLearner;
      if (packSlot) packSlot.hidden = !byPack;
      placeNewPackButton(q("[data-upload-share-new-pack-group]"), null, null, byPack, false, packSlot);

      if (byLearner) syncLearners();
      const showLearnerPlace = byLearner && hasSelectedLearners();
      const showPlace = byPack || showLearnerPlace;
      if (placeWrap) placeWrap.hidden = !showPlace;
      if (placeHead) placeHead.hidden = !showLearnerPlace;
      if (placeTools) placeTools.hidden = !showLearnerPlace;
      if (treeEl) treeEl.hidden = !showPlace;

      if (byPack) {
        treeKind = "pack";
        if (!packTreeData.length) resetPackTree();
        else {
          tree = packTreeData;
          renderTree();
        }
      } else if (showLearnerPlace) {
        treeKind = "learner";
        if (!learnerTreeData.length) resetLearnerTree();
        else {
          tree = learnerTreeData;
          if (selectedId && !findNode(selectedId)) selectedId = "";
          renderTree();
        }
      } else {
        const menu = q("[data-upload-share-menu]");
        if (menu) menu.hidden = true;
        closeConfirm();
        clearPackDropMarks();
      }
    }

    function reset() {
      modal.querySelectorAll('input[name="upload-share-to"]').forEach((el) => {
        if (el.value === "personal") {
          el.checked = true;
          el.disabled = true;
          el.closest("label")?.classList.add("is-locked");
          return;
        }
        el.checked = false;
      });
      modal.querySelectorAll("[data-upload-share-mode]").forEach((el) => {
        el.checked = el.value === "learner";
      });
      const learnerList = q("[data-upload-share-learner-list]");
      if (learnerList) {
        delete learnerList.dataset.ready;
        learnerList.replaceChildren();
      }
      packTreeData = [];
      learnerTreeData = [];
      tree = [];
      treeKind = "learner";
      selectedId = "";
      composer = null;
      packDrag = null;
      closeConfirm();
      const menu = q("[data-upload-share-menu]");
      if (menu) menu.hidden = true;
      setGroupOpen(null, false);
      sync();
    }

    function setGroupOpen(drop, open) {
      const targets = drop ? [drop] : [...modal.querySelectorAll("[data-upload-share-group-drop]")];
      targets.forEach((item) => {
        const panel = item.querySelector(".res-share-drop__panel");
        const btn = item.querySelector(".res-share-drop__btn");
        if (!panel || !btn) return;
        item.classList.toggle("is-open", open);
        panel.hidden = !open;
        btn.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }

    purposeRoot.querySelectorAll('input[name="upload-share-to"], input[name="share-to"]').forEach((el) => {
      el.addEventListener("click", (event) => {
        if (el.value === "personal") event.preventDefault();
      });
      el.addEventListener("change", sync);
    });
    modal.querySelectorAll("[data-upload-share-mode]").forEach((el) => {
      el.addEventListener("change", () => {
        selectedId = "";
        composer = null;
        sync();
      });
    });
    const learnerList = q("[data-upload-share-learner-list]");
    learnerList?.addEventListener("click", (event) => {
      if (event.target.closest("input")) return;
      const row = event.target.closest(".res-learner-node__row");
      if (!row || !learnerList.contains(row)) return;
      const node = row.closest(".res-learner-node");
      if (!node || node.parentElement !== learnerList) return;
      const kids = node.querySelector(":scope > .res-learner-node__kids");
      const toggle = row.querySelector(".res-learner-node__toggle");
      if (!kids || !toggle) return;
      event.preventDefault();
      const open = kids.hidden;
      kids.hidden = !open;
      toggle.textContent = open ? "▾" : "▸";
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      const name = row.querySelector("label")?.textContent?.trim() || "";
      toggle.setAttribute("aria-label", `${open ? "收起" : "展开"}${name}`);
      if (!open) return;
      kids.querySelectorAll(".res-learner-node__kids").forEach((nested) => {
        nested.hidden = false;
      });
      kids.querySelectorAll(".res-learner-node__toggle").forEach((nestedToggle) => {
        nestedToggle.hidden = true;
        nestedToggle.textContent = "▾";
        nestedToggle.setAttribute("aria-expanded", "true");
      });
    });
    learnerList?.addEventListener("change", (event) => {
      changeLearnerNode(event);
      updateLearnerCount();
      sync();
    });
    q("[data-upload-share-new-pack]")?.addEventListener("click", () => {
      if (shareMode() !== "pack") return;
      if (composer?.root) {
        q("[data-upload-share-tree] .res-share-compose__input")?.focus();
        return;
      }
      composer = { root: true, draft: "", error: false };
      renderTree();
    });
    q("[data-upload-share-new-place-pack]")?.addEventListener("click", () => {
      if (!isLearnerPlace()) return;
      const parentId =
        selectedId && findNode(selectedId) ? selectedId : "pack-teacher";
      if (composer?.parentId === parentId) {
        q("[data-upload-share-tree] .res-share-compose__input")?.focus();
        return;
      }
      const parent = findNode(parentId);
      if (parent) parent.open = true;
      composer = { parentId, draft: "", error: false };
      renderTree();
    });
    modal.querySelectorAll("[data-upload-share-group-drop] .res-share-drop__btn").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        const drop = btn.closest("[data-upload-share-group-drop]");
        if (!drop) return;
        const willOpen = !drop.classList.contains("is-open");
        setGroupOpen(null, false);
        if (willOpen) setGroupOpen(drop, true);
      });
    });
    document.addEventListener("click", (event) => {
      if (event.target.closest("[data-upload-share-group-drop]")) return;
      if (modal.contains(event.target)) setGroupOpen(null, false);
    });
    const treeEl = q("[data-upload-share-tree]");
    function toggleTreeNode(node) {
      if (!node) return;
      selectedId = node.id;
      node.open = !node.open;
      renderTree();
    }
    function selectTreeRow(nodeId) {
      const node = findNode(nodeId);
      if (!node || !treeEl) return;
      selectedId = node.id;
      treeEl.querySelectorAll(".res-node__row.is-selected").forEach((row) => {
        row.classList.remove("is-selected");
      });
      const row = treeEl.querySelector(`.res-node__row[data-node-id="${CSS.escape(node.id)}"]`);
      row?.classList.add("is-selected");
    }
    function isTreeRowChrome(target) {
      return !!(
        target.closest(".res-node__more") ||
        target.closest(".res-share-compose") ||
        target.closest(".res-file") ||
        target.closest("input") ||
        target.closest("[data-share-toggle]")
      );
    }
    treeEl?.addEventListener("mousedown", (event) => {
      if (event.detail < 2 || isTreeRowChrome(event.target)) return;
      if (event.target.closest(".res-node__row")) event.preventDefault();
    });
    treeEl?.addEventListener("click", (event) => {
      if (ignoreRowClick) return;
      const composeOk = event.target.closest('[data-share-compose="ok"]');
      const composeCancel = event.target.closest('[data-share-compose="cancel"]');
      if (composeOk) {
        confirmCompose();
        return;
      }
      if (composeCancel) {
        composer = null;
        renderTree();
        return;
      }
      const toggle = event.target.closest("[data-share-toggle]");
      if (toggle && treeEl.contains(toggle)) {
        event.preventDefault();
        clearTimeout(rowClickTimer);
        toggleTreeNode(findNode(toggle.dataset.shareToggle || ""));
        return;
      }
      if (isTreeRowChrome(event.target)) return;
      const row = event.target.closest(".res-node__row");
      if (!row || !treeEl.contains(row)) return;
      const nodeId = row.dataset.nodeId || "";
      clearTimeout(rowClickTimer);
      if (event.detail >= 2) {
        toggleTreeNode(findNode(nodeId));
        return;
      }
      rowClickTimer = setTimeout(() => selectTreeRow(nodeId), 220);
    });
    treeEl?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target.classList.contains("res-share-compose__input")) {
        event.preventDefault();
        confirmCompose();
      }
    });

    const menu = q("[data-upload-share-menu]");
    function syncUploadPlaceMenu(fixed) {
      if (!menu) return;
      const addBtn = menu.querySelector("[data-share-add-dir]");
      const editBtn = menu.querySelector("[data-share-edit-dir]");
      const delBtn = menu.querySelector("[data-share-del-dir]");
      const learnersBtn = menu.querySelector("[data-share-learners]");
      if (learnersBtn) learnersBtn.hidden = true;
      if (addBtn) addBtn.hidden = true;
      if (editBtn) {
        editBtn.hidden = false;
        editBtn.textContent = "重命名";
      }
      if (delBtn) {
        delBtn.hidden = !!fixed;
        delBtn.textContent = "删除目录";
      }
    }
    function placeMenu(more) {
      if (!menu || !more) return;
      clearTimeout(menuTimer);
      dirId = more.dataset.dirId || "";
      nodeKind = more.dataset.nodeKind === "pack" ? "pack" : "dir";
      const fixed = more.dataset.nodeFixed === "1";
      if (treeKind === "learner") syncUploadPlaceMenu(fixed);
      else syncPackFloatMenu(menu, nodeKind, fixed);
      const btn = more.querySelector(".res-node__more-btn");
      const host = modal.querySelector(".xb-modal__dialog");
      if (!btn || !host) return;
      menu.hidden = false;
      const rect = btn.getBoundingClientRect();
      const box = host.getBoundingClientRect();
      const menuWidth = menu.offsetWidth || 112;
      menu.style.left = `${Math.max(8, rect.right - box.left - menuWidth)}px`;
      menu.style.top = `${rect.bottom - box.top + 4}px`;
    }
    function hideMenuSoon() {
      clearTimeout(menuTimer);
      menuTimer = setTimeout(() => {
        if (menu) menu.hidden = true;
        dirId = "";
      }, 160);
    }
    treeEl?.addEventListener("mouseover", (event) => {
      const more = event.target.closest(".res-node__more");
      if (more) placeMenu(more);
    });
    treeEl?.addEventListener("mouseout", (event) => {
      const more = event.target.closest(".res-node__more");
      if (!more) return;
      if (more.contains(event.relatedTarget) || menu?.contains(event.relatedTarget)) return;
      hideMenuSoon();
    });
    menu?.addEventListener("mouseenter", () => clearTimeout(menuTimer));
    menu?.addEventListener("mouseleave", hideMenuSoon);
    menu?.addEventListener("click", (event) => {
      const id = dirId;
      if (!id) return;
      if (event.target.closest("[data-share-learners]")) {
        const node = findNode(id);
        menu.hidden = true;
        dirId = "";
        openPackLearners(node?.name || "");
        return;
      }
      if (event.target.closest("[data-share-add-dir]")) {
        const node = findNode(id);
        if (node) node.open = true;
        if (treeKind === "learner" || nodeKind === "pack") {
          composer = { parentId: id, draft: "", error: false };
        } else {
          composer = { afterId: id, draft: "", error: false };
        }
        menu.hidden = true;
        dirId = "";
        renderTree();
        return;
      }
      if (event.target.closest("[data-share-edit-dir]")) {
        const node = findNode(id);
        composer = { editId: id, draft: node?.name || "", error: false };
        menu.hidden = true;
        dirId = "";
        renderTree();
        return;
      }
      if (!event.target.closest("[data-share-del-dir]")) return;
      const node = findNode(id);
      const kind = treeKind === "learner" ? "dir" : nodeKind;
      menu.hidden = true;
      dirId = "";
      const needsConfirm =
        treeKind === "learner"
          ? hasResources(node)
          : kind === "pack"
            ? (node?.children || []).length > 0 || hasResources(node)
            : hasResources(node);
      if (needsConfirm) {
        deleteId = id;
        openConfirm(kind);
        return;
      }
      removeDir(id);
    });
    modal.querySelectorAll("[data-upload-share-confirm-cancel]").forEach((el) => {
      el.addEventListener("click", closeConfirm);
    });
    q("[data-upload-share-confirm-ok]")?.addEventListener("click", () => {
      const id = deleteId;
      closeConfirm();
      if (id) removeDir(id);
    });

    treeEl?.addEventListener("dragstart", (event) => {
      if (treeKind !== "learner") return;
      clearTimeout(rowClickTimer);
      if (
        event.target.closest(".res-node__more") ||
        event.target.closest(".res-share-compose") ||
        event.target.closest(".res-file") ||
        event.target.closest("input")
      ) {
        event.preventDefault();
        return;
      }
      const row = event.target.closest(".res-node__row[data-node-id]");
      if (!row || !treeEl.contains(row) || row.getAttribute("draggable") !== "true") return;
      const id = row.dataset.nodeId || "";
      if (!id || id === "pack-teacher") {
        event.preventDefault();
        return;
      }
      packDrag = { id };
      row.classList.add("is-dragging");
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", id);
      }
    });
    treeEl?.addEventListener("dragend", () => {
      packDrag = null;
      clearPackDropMarks();
      ignoreRowClick = true;
      setTimeout(() => {
        ignoreRowClick = false;
      }, 0);
    });
    treeEl?.addEventListener("dragover", (event) => {
      if (treeKind !== "learner" || !packDrag) return;
      const row = event.target.closest(".res-node__row[data-node-id]");
      if (!row || !treeEl.contains(row)) return;
      const targetId = row.dataset.nodeId || "";
      if (!targetId || targetId === packDrag.id) return;
      if (isAncestor(packDrag.id, targetId)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      clearPackDropMarks();
      treeEl.querySelector(`.res-node__row[data-node-id="${packDrag.id}"]`)?.classList.add("is-dragging");
      const rect = row.getBoundingClientRect();
      const ratio = (event.clientY - rect.top) / Math.max(rect.height, 1);
      if (targetId === "pack-teacher" || ratio > 0.22) {
        row.classList.add("is-drop-into");
      } else {
        row.classList.add("is-drop-before");
      }
    });
    treeEl?.addEventListener("drop", (event) => {
      if (treeKind !== "learner" || !packDrag) return;
      const row = event.target.closest(".res-node__row[data-node-id]");
      if (!row || !treeEl.contains(row)) return;
      const targetId = row.dataset.nodeId || "";
      if (!targetId || targetId === packDrag.id) return;
      event.preventDefault();
      let position = "into";
      if (row.classList.contains("is-drop-before")) position = "before";
      else if (row.classList.contains("is-drop-after")) position = "after";
      else position = "into";
      const dragId = packDrag.id;
      packDrag = null;
      clearPackDropMarks();
      if (movePackNode(dragId, targetId, position)) renderTree();
    });

    return {
      reset,
      sync,
      placeId: () => (treeKind === "learner" && selectedId && findNode(selectedId) ? selectedId : ""),
    };
  }

  function closeUploadCw() {
    const modal = $("#res-upload-cw-modal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function closeUploadVideo() {
    const modal = $("#res-upload-video-modal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function closeUploadModals() {
    closeUploadCw();
    closeUploadVideo();
  }

  let uploadCwShare = null;
  let uploadVideoShare = null;
  let resSharePlace = null;

  function openUploadCw() {
    const modal = $("#res-upload-cw-modal");
    if (!modal) return;
    closeUploadVideo();
    $("#res-upload-cw-form")?.reset?.();
    const picked = modal.querySelector(".res-upload-picked");
    if (picked) picked.hidden = true;
    uploadCwShare?.reset();
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function openUploadVideo() {
    const modal = $("#res-upload-video-modal");
    if (!modal) return;
    closeUploadCw();
    $("#res-upload-video-form")?.reset?.();
    uploadVideoShare?.reset();
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  const SHARE_PACK_SEED = [
    {
      id: "pack-rational",
      name: "有理数",
      subject: "初中数学",
      open: true,
      children: [
        {
          id: "sec-pos",
          name: "正数和负数",
          open: true,
          children: [],
          files: [
            { type: "ppt", label: "PPT", name: "正数和负数的定义" },
            { type: "video", label: "微课", name: "正数和负数的应用" },
            { type: "paper", label: "试卷", name: "正数和负数的综合检测" },
          ],
        },
        { id: "sec-concept", name: "有理数的概念", open: false, children: [] },
        { id: "sec-axis", name: "数轴", open: false, children: [] },
        { id: "sec-opposite", name: "相反数", open: false, children: [] },
      ],
    },
    {
      id: "pack-ops",
      name: "有理数的运算",
      subject: "初中数学",
      open: false,
      children: [],
    },
  ];

  let shareTree = [];
  let fileTeacherPack = createTeacherPack();
  let shareSelectedId = "";
  let shareComposer = null;
  let shareSeq = 1;
  let fileShareScheme = "a";

  function fileShareChecked(value) {
    return !!document.querySelector(`#res-share-library input[name="share-to"][value="${value}"]`)?.checked;
  }

  function applyResShareLocks() {
    $$('#res-share-library input[name="share-to"]').forEach((el) => {
      // 拓展学习允许再次进入修改分享对象 / 取消分享，不锁定
      if (el.value === "xiaoben") {
        el.disabled = false;
        el.closest("label")?.classList.remove("is-locked");
        return;
      }
      const locked = !!resShareMarks[el.value];
      el.checked = locked;
      el.disabled = locked;
      el.closest("label")?.classList.toggle("is-locked", locked);
    });
  }

  function collectLearnerKeys(root) {
    if (!root) return [];
    return learnerStudentInputs(root)
      .filter((el) => el.checked)
      .map(learnerStudentKey)
      .filter(Boolean);
  }

  function applyLearnerKeys(root, keys) {
    if (!root) return;
    const selected = new Set(Array.isArray(keys) ? keys : []);
    learnerStudentInputs(root).forEach((input) => {
      input.checked = selected.has(learnerStudentKey(input));
      input.indeterminate = false;
    });
    syncLearnerBottomUp(root);
  }

  function captureXiaobenShareSnap() {
    const picker = document.querySelector("#res-share-modal [data-upload-share-learner-list]");
    const list = picker && learnerStudentInputs(picker).length ? picker : $("#res-share-learner-list");
    resShareXiaobenSnap = {
      shared: true,
      mode: fileShareMode(),
      selectedPackId: shareSelectedId || "",
      learnerKeys: collectLearnerKeys(list),
      placeId: resSharePlace?.placeId?.() || resShareXiaobenSnap.placeId || "",
    };
  }

  function applyXiaobenShareSnapToUi() {
    const mode = $("#res-share-mode");
    const modeValue = resShareXiaobenSnap.mode === "pack" ? "pack" : "learner";
    if (mode) mode.value = modeValue;
    document.querySelectorAll("#res-share-modal [data-upload-share-mode]").forEach((el) => {
      el.checked = el.value === modeValue;
    });
    if (!shareTree.length) resetShareTree();
    else {
      shareComposer = null;
      renderShareTree();
    }
    shareSelectedId = resShareXiaobenSnap.selectedPackId || "";
    if (shareSelectedId && !findShareNode(shareSelectedId)) shareSelectedId = "";
    renderShareTree();
    const list = $("#res-share-learner-list");
    prepareLearnerTree(list);
    applyLearnerKeys(list, resShareXiaobenSnap.learnerKeys);
    updateShareLearnerCount(list);
  }

  function restoreXiaobenShareOnOpen() {
    const xb = document.querySelector('#res-share-library input[name="share-to"][value="xiaoben"]');
    if (!xb) return;
    if (!resShareMarks.xiaoben) {
      xb.checked = false;
      return;
    }
    xb.checked = true;
    applyXiaobenShareSnapToUi();
  }

  function hasXiaobenShareHistory() {
    return !!(
      resShareXiaobenSnap.shared ||
      (resShareXiaobenSnap.learnerKeys || []).length ||
      resShareXiaobenSnap.selectedPackId ||
      resShareXiaobenSnap.mode === "pack"
    );
  }

  function fileShareAppIsXiaoben() {
    return $("#res-share-app")?.value === "xiaoben";
  }

  function fileShareLegacyLibrary() {
    return fileShareScheme !== "a" && !fileShareAppIsXiaoben();
  }

  function fileShareLibraryFieldsVisible() {
    if (fileShareLegacyLibrary()) return true;
    return (
      fileShareScheme === "a" &&
      (fileShareChecked("school") || fileShareChecked("leke") || fileShareChecked("region"))
    );
  }

  function fileSharePlaceVisible() {
    return fileShareScheme === "a" && fileShareChecked("xiaoben");
  }

  function fileShareMode() {
    const radio = document.querySelector("#res-share-modal [data-upload-share-mode]:checked");
    if (radio) return radio.value === "pack" ? "pack" : "learner";
    return $("#res-share-mode")?.value === "pack" ? "pack" : "learner";
  }

  function fileShareUsesTeacherPack() {
    return fileShareScheme === "c" && fileShareAppIsXiaoben();
  }

  function syncSharePick() {
    if (fileShareUsesTeacherPack()) {
      if (!shareSelectedId || !findShareNode(shareSelectedId, shareTree)) shareSelectedId = "pack-teacher";
    } else if (shareSelectedId === "pack-teacher") {
      shareSelectedId = "";
    }
  }

  function shareEscape(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/"/g, "&quot;");
  }

  function shareRoots() {
    return fileShareUsesTeacherPack() && fileTeacherPack ? [fileTeacherPack, ...shareTree] : shareTree;
  }

  function findShareNode(id, nodes = shareRoots()) {
    for (const node of nodes) {
      if (node.id === id) return node;
      const found = findShareNode(id, node.children || []);
      if (found) return found;
    }
    return null;
  }

  function findShareParent(id, nodes = shareRoots(), parent = null) {
    for (const node of nodes) {
      if (node.id === id) return parent;
      const found = findShareParent(id, node.children || [], node);
      if (found) return found;
    }
    return null;
  }

  function placeNewPackButton(button, bar, radios, schemeB, picking, packSlot) {
    if (!button) return;
    const slot = packSlot || $("#res-share-pack-slot");
    if (schemeB && slot) {
      if (button.parentElement !== slot) slot.appendChild(button);
      button.hidden = false;
      if (bar) bar.hidden = true;
      return;
    }
    if (schemeB) {
      if (bar && button.parentElement !== bar) bar.appendChild(button);
      if (bar) bar.hidden = false;
      button.hidden = false;
      return;
    }
    if (radios && button.parentElement !== radios) radios.appendChild(button);
    if (bar) bar.hidden = true;
    button.hidden = !picking;
  }

  function shareTargetMode() {
    return document.querySelector('input[name="xb-share-to"]:checked')?.value || "default";
  }

  function syncShareTarget() {
    syncSharePick();
    const library = $("#res-share-library");
    const xiaoben = $("#res-share-xiaoben");
    const appRow = $("#res-share-app-row");
    const place = fileSharePlaceVisible();
    const byPack = place && fileShareMode() === "pack";
    const byLearner = place && !byPack;
    const legacyXiaoben = fileShareScheme !== "a" && fileShareAppIsXiaoben();
    const teacherLayout = fileShareUsesTeacherPack();
    const showXiaoben = place || legacyXiaoben;
    const showLibrary = fileShareScheme === "a" || fileShareLegacyLibrary();
    const libraryFields = $("#res-share-library-fields");
    const xbOpt = document.querySelector("#res-share-library .res-share-check--xiaoben");
    if (appRow) appRow.hidden = fileShareScheme === "a";
    if (library) library.hidden = !showLibrary;
    if (xbOpt) xbOpt.hidden = fileShareScheme !== "a";
    if (libraryFields) libraryFields.hidden = !fileShareLibraryFieldsVisible();
    const groupRow = $("#res-share-group-row");
    const showGroup = fileShareScheme === "a" && fileShareLibraryFieldsVisible() && fileShareChecked("school");
    if (groupRow) groupRow.hidden = !showGroup;
    if (!showGroup) setShareGroupOpen(false);
    if (xiaoben) xiaoben.hidden = !showXiaoben;
    const picking = fileShareScheme === "b" && legacyXiaoben && shareTargetMode() === "pick";
    const shareTo = document.querySelector("#res-share-xiaoben [data-share-to-row]");
    if (shareTo) shareTo.hidden = place || teacherLayout;
    const wrap = $("#res-share-tree-wrap");
    const uploadXb = $("#res-share-xb-upload");
    if (uploadXb) uploadXb.hidden = !place;
    if (wrap) wrap.hidden = place || !(picking || teacherLayout);
    const modeRow = $("#res-share-mode-row");
    const learnerPanel = $("#res-share-learner-panel");
    const packSlot = $("#res-share-pack-slot");
    const tree = $("#res-share-tree");
    if (modeRow) modeRow.hidden = !place;
    if (learnerPanel) learnerPanel.hidden = place || !byLearner;
    if (packSlot) packSlot.hidden = place || !byPack;
    if (tree) tree.hidden = place || byLearner;
    $("#res-share-modal")?.classList.toggle("is-learner-pick", place);
    if (byLearner) {
      prepareLearnerTree($("#res-share-learner-list"));
      updateShareLearnerCount();
    }
    const labelText = document.querySelector("[data-share-tree-label]");
    const label = $("#res-share-tree-label");
    if (labelText) labelText.textContent = place ? "拓展学习分享方式" : "存放位置";
    label?.classList.toggle("is-wide", place);
    placeNewPackButton(
      $("#res-share-new-pack-group"),
      document.querySelector("#res-share-xiaoben [data-share-pack-bar]"),
      document.querySelector("#res-share-xiaoben .res-share-radios"),
      byPack || teacherLayout,
      picking
    );
    xiaoben?.classList.toggle("is-scheme-b", teacherLayout);
    xiaoben?.classList.toggle("is-xb-place", byPack);
    const ok = $("#res-share-ok");
    if (ok) {
      if (place) {
        ok.disabled = false;
      } else if (picking || teacherLayout) {
        ok.disabled = !shareSelectedId;
      } else {
        ok.disabled = false;
      }
    }
  }

  function setFileShareScheme() {
    fileShareScheme = "a";
    $$("#res-share-schemes [data-file-scheme]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.fileScheme === fileShareScheme);
    });
    syncShareTarget();
    renderShareTree();
  }

  function setShareGroupOpen(open) {
    const drop = $("#res-share-group");
    const panel = drop?.querySelector(".res-share-drop__panel");
    const btn = drop?.querySelector(".res-share-drop__btn");
    if (!drop || !panel || !btn) return;
    drop.classList.toggle("is-open", open);
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function syncResShareApp() {
    syncShareTarget();
    renderShareTree();
  }

  function renderShareComposer(depth, placeholder) {
    const pad = 30 + depth * 18;
    const draft = shareEscape(shareComposer?.draft || "");
    const err = shareComposer?.error
      ? `<p class="res-share-compose__err">请输入名称</p>`
      : "";
    return `<div class="res-share-compose" style="padding-left:${pad}px">
      <input class="res-share-compose__input" type="text" placeholder="${placeholder}" value="${draft}" />
      <button type="button" class="res-share-compose__ok" data-share-compose="ok">确定</button>
      <button type="button" class="res-share-compose__cancel" data-share-compose="cancel">取消</button>
      ${err}
    </div>`;
  }

  function renderShareFiles(files, depth, dirId) {
    return (files || [])
      .map(
        (file, index) => `<div class="res-file" draggable="true" data-file-dir="${shareEscape(dirId)}" data-file-index="${index}" style="padding-left:${30 + depth * 18}px" title="按住拖动调整顺序">
          <span class="res-file__grip" aria-hidden="true"></span>
          ${resFileTypeMark(file.type, shareEscape(file.label))}
          <span class="res-file__name">${shareEscape(file.name)}</span>
        </div>`
      )
      .join("");
  }

  function renderShareNodes(nodes, depth) {
    return nodes
      .map((node) => {
        const isPack = depth === 0;
        const selected = node.id === shareSelectedId ? " is-selected" : "";
        const hasKids = node.children.length > 0;
        const hasFiles = (node.files || []).length > 0;
        const kind = isPack ? "res-node__row--pack" : "res-node__row--sec";
        const icon = isPack
          ? `<span class="res-node__icon res-node__icon--pack" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M1.5 3.4A1.4 1.4 0 0 1 2.9 2h3.1l1.2 1.4H13a1.4 1.4 0 0 1 1.4 1.4v7.3A1.4 1.4 0 0 1 13 13.5H2.9a1.4 1.4 0 0 1-1.4-1.4V3.4z"/></svg></span>`
          : `<span class="res-node__icon res-node__icon--sec" aria-hidden="true"><svg viewBox="0 0 16 16"><circle cx="2.4" cy="3.6" r="1.15"/><circle cx="2.4" cy="8" r="1.15"/><circle cx="2.4" cy="12.4" r="1.15"/><path d="M5.2 3.6h8.2M5.2 8h8.2M5.2 12.4h6.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg></span>`;
        const more = `<div class="res-node__more" data-dir-id="${shareEscape(node.id)}" data-node-kind="${
          isPack ? "pack" : "dir"
        }"${node.fixed ? ' data-node-fixed="1"' : ""}>
              <button type="button" class="res-node__more-btn" aria-label="更多" aria-haspopup="menu">
                <i></i><i></i><i></i>
              </button>
            </div>`;
        const info = node.fixed ? teacherPackInfoHtml() : "";
        const packAnchor = node.fixed ? `<span data-req-anchor="myres.teacher-pack"></span>` : "";
        const editing = shareComposer && shareComposer.editId === node.id;
        const editErr = editing && shareComposer.error ? `<p class="res-share-compose__err">请输入名称</p>` : "";
        const nameCell = editing
          ? `<div class="res-node__edit">
              ${icon}
              <input class="res-share-compose__input" type="text" value="${shareEscape(shareComposer.draft ?? node.name)}" aria-label="${
              isPack ? "资源包名称" : "目录名称"
            }" />
              <button type="button" class="res-share-compose__ok" data-share-compose="ok">确定</button>
              <button type="button" class="res-share-compose__cancel" data-share-compose="cancel">取消</button>
              ${editErr}
            </div>`
          : `<button type="button" class="res-node__pick" data-share-pick="${shareEscape(node.id)}">
              ${icon}
              <span class="res-node__name">${shareEscape(node.name)}</span>
            </button>`;
        const composingChild = shareComposer && shareComposer.parentId === node.id;
        const afterComposer =
          shareComposer && shareComposer.afterId === node.id
            ? renderShareComposer(depth, "请输入目录名称")
            : "";
        const empty =
          node.open && !hasKids && !hasFiles && !composingChild
            ? `<div class="res-node__empty" style="padding-left:${30 + (depth + 1) * 18}px">暂无资源</div>`
            : "";
        const kids =
          node.open || composingChild
            ? `<div class="res-node__kids">${
                composingChild ? renderShareComposer(depth + 1, "请输入目录名称") : ""
              }${node.open ? renderShareNodes(node.children, depth + 1) : ""}${
                node.open ? renderShareFiles(node.files, depth + 1, node.id) : ""
              }${empty}</div>`
            : "";
        return `<div class="res-node ${isPack ? "res-node--pack" : "res-node--sec"}">
          <div class="res-node__row ${kind}${node.fixed ? " res-node__row--fixed" : ""}${selected}" style="padding-left:${12 + depth * 18}px">
            <button type="button" class="res-node__toggle" data-share-toggle="${shareEscape(node.id)}" aria-expanded="${
              node.open ? "true" : "false"
            }" aria-label="${node.open ? "收起" : "展开"}">${node.open ? "▾" : "▸"}</button>
            ${nameCell}
            ${editing ? "" : info}
            ${packAnchor}
            ${editing ? "" : more}
          </div>
          ${kids}
        </div>${afterComposer}`;
      })
      .join("");
  }

  function renderShareTree() {
    const root = $("#res-share-tree");
    if (!root) return;
    const menu = $("#res-share-float-menu");
    if (menu) menu.hidden = true;
    const creatingPack = shareComposer && shareComposer.root;
    const composerBox = creatingPack ? renderShareComposer(0, "请输入资源包名称") : "";
    root.innerHTML = fileShareUsesTeacherPack()
      ? `${renderShareNodes([fileTeacherPack], 0)}${composerBox}${renderShareNodes(shareTree, 0)}`
      : `${composerBox}${renderShareNodes(shareTree, 0)}`;
    const input = root.querySelector(".res-share-compose__input");
    if (input) {
      input.focus();
      const end = input.value.length;
      input.setSelectionRange(end, end);
    }
    if (window.refreshReqMarkers) window.refreshReqMarkers();
  }

  function resetShareTree() {
    fileTeacherPack = createTeacherPack();
    shareTree = JSON.parse(JSON.stringify(SHARE_PACK_SEED));
    shareSelectedId = fileShareUsesTeacherPack() ? "pack-teacher" : "";
    shareComposer = null;
    shareSeq = 1;
    renderShareTree();
  }

  function confirmShareCompose() {
    if (!shareComposer) return;
    const input = $("#res-share-tree .res-share-compose__input");
    const raw = input?.value || "";
    const name = raw.trim();
    if (!name) {
      shareComposer.draft = raw;
      shareComposer.error = true;
      renderShareTree();
      return;
    }
    if (shareComposer.editId) {
      const editing = findShareNode(shareComposer.editId);
      if (editing) editing.name = name;
      shareComposer = null;
      renderShareTree();
      return;
    }
    const node = {
      id: `share-${shareSeq++}`,
      name,
      open: true,
      children: [],
      files: [],
    };
    if (shareComposer.root) {
      node.subject = "初中数学";
      shareTree.unshift(node);
    } else if (shareComposer.parentId) {
      const parent = findShareNode(shareComposer.parentId);
      if (parent) {
        parent.open = true;
        parent.children.unshift(node);
      }
    } else if (shareComposer.afterId) {
      const parent = findShareParent(shareComposer.afterId);
      if (parent) {
        const index = parent.children.findIndex((item) => item.id === shareComposer.afterId);
        parent.children.splice(index + 1, 0, node);
      }
    }
    shareSelectedId = node.id;
    shareComposer = null;
    renderShareTree();
    syncShareTarget();
  }

  function moveShareFile(dirId, from, to) {
    const dir = findShareNode(dirId);
    if (!dir?.files || from === to || from < 0 || to < 0) return;
    const [item] = dir.files.splice(from, 1);
    const dest = from < to ? to - 1 : to;
    dir.files.splice(Math.max(0, Math.min(dest, dir.files.length)), 0, item);
  }

  function shareDirHasResources(node) {
    if (!node) return false;
    if ((node.files || []).length) return true;
    return (node.children || []).some((child) => shareDirHasResources(child));
  }

  function removeShareDir(id) {
    if (id === "pack-teacher") return;
    const parent = findShareParent(id);
    if (parent) parent.children = parent.children.filter((item) => item.id !== id);
    else shareTree = shareTree.filter((item) => item.id !== id);
    if (shareSelectedId && !findShareNode(shareSelectedId)) shareSelectedId = "";
    if (
      shareComposer &&
      [shareComposer.afterId, shareComposer.editId, shareComposer.parentId].some((item) => item && !findShareNode(item))
    ) {
      shareComposer = null;
    }
    renderShareTree();
    syncShareTarget();
  }

  function openShareDeleteConfirm(kind) {
    const title = $("#res-share-confirm-title");
    const desc = document.querySelector("#res-share-confirm .res-share-confirm__desc");
    const ok = $("#res-share-confirm-ok");
    if (kind === "pack") {
      if (title) title.textContent = "确定删除资源包吗？";
      if (desc) desc.textContent = "删除资源包，将同步删除资源包下面的目录和资源";
      if (ok) ok.textContent = "确定";
    } else {
      if (title) title.textContent = "确认删除当前目录吗？";
      if (desc) {
        desc.innerHTML = "删除目录，将同时删除当前目录下的资料，学生端将不可查看当前目录下的资料<br>（资料本身，仍存放在您的个人资源库里）";
      }
      if (ok) ok.textContent = "确认";
    }
    const confirm = $("#res-share-confirm");
    if (confirm) confirm.hidden = false;
  }

  function openResShare() {
    const modal = $("#res-share-modal");
    if (!modal) return;
    const form = $("#res-share-form");
    form?.reset();
    const learnerList = $("#res-share-learner-list");
    $$("#res-share-learner-list input").forEach((el) => {
      el.checked = false;
      el.indeterminate = false;
    });
    prepareLearnerTree(learnerList);
    syncLearnerBottomUp(learnerList);
    updateShareLearnerCount(learnerList);
    const app = $("#res-share-app");
    if (app) app.value = "library";
    fileShareScheme = "a";
    const shareMode = $("#res-share-mode");
    if (shareMode) shareMode.value = "learner";
    $$("#res-share-schemes [data-file-scheme]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.fileScheme === "a");
    });
    if (!shareTree.length) resetShareTree();
    else {
      shareComposer = null;
      shareSelectedId = "";
      renderShareTree();
    }
    resSharePlace?.reset();
    applyResShareLocks();
    restoreXiaobenShareOnOpen();
    syncShareTarget();
    resSharePlace?.sync();
    if (fileShareChecked("xiaoben") && resShareXiaobenSnap.shared) {
      applyLearnerKeys(
        document.querySelector("#res-share-modal [data-upload-share-learner-list]"),
        resShareXiaobenSnap.learnerKeys
      );
      resSharePlace?.sync();
    }
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function showPcHome() {
    state.pcPage = "home";
    hideModulePages();
    hideMyResources();
    hideAddResource();
    closeResShare();
    $$(".pc-role-panel").forEach((panel) => {
      const show = panel.dataset.role === state.role;
      panel.hidden = !show;
      if (show) hydrateImages(panel);
    });
    schedulePersist();
  }

  function openMyResources() {
    if (state.role !== "teacher") {
      showPcHome();
      return;
    }
    state.pcPage = "my-resources";
    closeRoleMenu();
    $$(".pc-role-panel").forEach((panel) => {
      panel.hidden = true;
    });
    hideModulePages();
    hideAddResource();
    const page = $("#pc-teacher-my-resources");
    if (page) {
      page.hidden = false;
      hydrateImages(page);
    }
    window.scrollTo(0, 0);
    schedulePersist();
  }

  function openAddResource() {
    if (state.role !== "teacher") {
      showPcHome();
      return;
    }
    state.pcPage = "add-resource";
    closeRoleMenu();
    $$(".pc-role-panel").forEach((panel) => {
      panel.hidden = true;
    });
    hideModulePages();
    hideMyResources();
    const page = $("#pc-teacher-add-resource");
    if (page) {
      page.hidden = false;
      hydrateImages(page);
    }
    window.scrollTo(0, 0);
    schedulePersist();
  }

  function showManageSubviews() {
    const nav = manageScope === "tc" ? state.tcNav || "manage" : state.jwNav || "manage";
    setJiaowuNav(nav);
    if (nav === "publish") {
      setPublishStep(state.publishStep || 1);
      applyScheduleModeUI();
    }
    if (nav === "learners" || nav === "learners-import" || nav === "learners-add") {
      renderLearnersTable();
    }
    if (nav === "learn-data") renderLearnDataPage();
    if (nav === "teacher-data") renderTeacherDataPage();
  }

  function openPcModule() {
    state.pcPage = "module";
    closeRoleMenu();
    $$(".pc-role-panel").forEach((p) => (p.hidden = true));
    hideModulePages();
    hideMyResources();

    if (state.role === "teacher") {
      manageScope = "tc";
      $("#pc-teacher-lib")?.classList.add("is-active");
      showManageSubviews();
    } else {
      manageScope = "jw";
      $("#pc-jiaowu-lib")?.classList.add("is-active");
      showManageSubviews();
    }
    refreshCourseViews();
    schedulePersist();
  }

  let padXbSubject = "数学";
  let padXbGrade = "七年级";
  let padXbResourceSource = "teacher"; // teacher | school
  let padXbListScrollTop = 0;
  const PAD_XB_STUDENT_GRADE = "七年级";
  const PAD_XB_GRADES = ["一年级", "二年级", "三年级", "四年级", "五年级", "六年级", "七年级", "八年级", "九年级"];
  let padXbCourseId = null;
  let padXbTeacherInboxId = null; // 教师命名包二级页当前入口
  let padXbPlaceDirId = null; // 教师目录下当前打开的文件夹；空表示停在老师名称这一层
  let padXbFromTeacherInbox = false; // 从教师命名包二级页进入详情/单资源
  let padXbStandalonePlay = false; // 单份视频播放（无选集）
  let padXbInboxTypeFilter = "ware"; // ware | video | paper | pack
  let padXbInboxStatusFilter = "all"; // 课件/视频: all|todo|learning|done；试卷: all|answer|grade|report
  let padXbHwStep = 0;
  let padXbHwStatus = "unsubmitted"; // unsubmitted | pending | graded
  let padXbDetailFrom = "report"; // report | hw
  let padXbFocusLesson = "l1";
  let padXbCourseScheme = "b"; // a = 现状 | b/c = 目录优先（C 由 B 全量复制）
  let padXbBFocusId = null;
  let padXbBPlayMode = false; // 方案B/C：左侧整页视频播放
  let padXbSearchQuery = "";
  let padXbSearchOpen = false;

  function isPadXbCatalogScheme(scheme = padXbCourseScheme) {
    return scheme === "b" || scheme === "c";
  }

  function padXbSchemeLayoutKey(scheme = padXbCourseScheme) {
    return scheme === "c" ? "c" : "b";
  }

  function padXbSchemeEl(suffix, scheme = padXbCourseScheme) {
    const key = padXbSchemeLayoutKey(scheme);
    return $(`#pad-xb-course-${key}-${suffix}`);
  }

  function padXbSchemeRoot(scheme = padXbCourseScheme) {
    const key = padXbSchemeLayoutKey(scheme);
    return $(`#pad-xb-course-${key}`);
  }

  function padXbUiPrefix(scheme = padXbCourseScheme) {
    return `xb-pad-course-${padXbSchemeLayoutKey(scheme)}`;
  }

  function padXbAdaptUiHtml(html, scheme = padXbCourseScheme) {
    if (padXbSchemeLayoutKey(scheme) === "c") {
      return String(html || "").replace(/xb-pad-course-b/g, "xb-pad-course-c");
    }
    return html;
  }

  const PAD_XB_SUBJECTS = ["语文", "数学", "英语", "科学", "综合"];

  const PAD_XB_TEACHERS = {
    一年级: { 语文: "林晓", 数学: "周宁", 英语: "陈雪", 科学: "吴芳", 综合: "郑敏" },
    二年级: { 语文: "何静", 数学: "马丽", 英语: "孙悦", 科学: "钱程", 综合: "冯雪" },
    三年级: { 语文: "韩梅", 数学: "丁磊", 英语: "曹颖", 科学: "许诺", 综合: "邓琳" },
    四年级: { 语文: "潘婷", 数学: "高远", 英语: "罗欣", 科学: "谢安", 综合: "袁圆" },
    五年级: { 语文: "贾玲", 数学: "沈浩", 英语: "谭薇", 科学: "彭飞", 综合: "崔茜" },
    六年级: { 语文: "张静", 数学: "刘洋", 英语: "陈晨", 科学: "黄丽", 综合: "吴敏" },
    七年级: { 语文: "李慧", 数学: "蒋雯", 英语: "王蕾", 科学: "赵阳", 综合: "孙倩" },
  };

  function padXbTeacherResources(subject, grade) {
    const names = {
      语文: {
        videos: ["朗读指导：静夜思", "古诗意境赏析微课", "古诗背诵示范"],
        wares: [
          { title: "古诗词常见意象梳理", fileKind: "ppt" },
          { title: "第一单元生字词表", fileKind: "word" },
          { title: "课文朗读材料", fileKind: "pdf" },
          { title: "诗词配图赏析", fileKind: "image" },
        ],
      },
      数学: {
        videos: ["正数和负数的应用", "数轴认识微课", "有理数运算微课"],
        wares: [
          { title: "正数和负数的定义", fileKind: "ppt" },
          { title: "有理数学习笔记", fileKind: "word" },
          { title: "数轴专题讲义", fileKind: "pdf" },
          { title: "数轴示意图", fileKind: "image" },
        ],
      },
      英语: {
        videos: ["日常对话跟读", "Unit 1 听力精听", "发音纠错示范"],
        wares: [
          { title: "Unit 1 词汇清单", fileKind: "ppt" },
          { title: "对话文本整理", fileKind: "word" },
          { title: "单元语法讲义", fileKind: "pdf" },
          { title: "场景配图卡", fileKind: "image" },
        ],
      },
      科学: {
        videos: ["观察实验：种子发芽", "植物生长延时摄影", "实验步骤讲解"],
        wares: [
          { title: "植物的生长过程", fileKind: "ppt" },
          { title: "实验记录表", fileKind: "word" },
          { title: "探究指南", fileKind: "pdf" },
          { title: "实验照片", fileKind: "image" },
        ],
      },
      综合: {
        videos: ["主题班会微课", "校园安全情景剧", "实践活动回顾"],
        wares: [
          { title: "校园安全须知", fileKind: "ppt" },
          { title: "实践任务单", fileKind: "word" },
          { title: "活动手册", fileKind: "pdf" },
          { title: "活动现场照片", fileKind: "image" },
        ],
      },
    };
    const pack = names[subject] || names.数学;
    const papers = PAD_XB_TEACHER_PAPERS[subject] || PAD_XB_TEACHER_PAPERS.数学;
    const prefix = `tch-${grade}-${subject}`;
    const videoStatuses = [
      { status: "todo", statusLabel: "未学习" },
      { status: "learning", statusLabel: "学习中" },
      { status: "done", statusLabel: "已学习" },
    ];
    const videoMetas = ["总时长:12分06秒", "总时长:8分40秒", "总时长:10分15秒"];
    const wareStatuses = [
      { status: "todo", statusLabel: "未学习" },
      { status: "learning", statusLabel: "学习中" },
      { status: "done", statusLabel: "已学习" },
      { status: "todo", statusLabel: "未学习" },
    ];
    const videos = (pack.videos || []).map((title, index) => ({
      id: `${prefix}-video-${index}`,
      type: "video",
      title,
      meta: videoMetas[index] || "总时长:8分40秒",
      actionLabel: "去学习",
      ...(videoStatuses[index] || videoStatuses[0]),
    }));
    const wares = (pack.wares || []).map((item, index) => ({
      id: `${prefix}-ware-${index}`,
      type: "ware",
      standalone: true,
      title: item.title,
      fileKind: item.fileKind || "ppt",
      actionLabel: "去学习",
      ...(wareStatuses[index] || wareStatuses[0]),
    }));
    return [
      ...videos,
      ...wares,
      ...papers.map((paper, index) => padXbTeacherPaper(prefix, index, paper)),
    ];
  }

  function padXbTeacherInboxPacks(subject, grade) {
    const courses = (PAD_XB_COURSES[subject] || []).filter(
      (course) => (course.grade || PAD_XB_STUDENT_GRADE) === grade
    );
    const packs = courses.slice(0, 2).map((course) => ({
      kind: "pack",
      id: course.id,
      title: course.title,
      cover: course.cover,
      learned: course.learned,
      total: course.total,
    }));
    // 在现有数据上再补一条「已学习」资源包
    const doneSource = courses[2] || courses[0];
    if (doneSource) {
      const total = Number(doneSource.total) || 8;
      packs.push({
        kind: "pack",
        id: courses[2] ? doneSource.id : `${doneSource.id}-done`,
        title: courses[2] ? doneSource.title : `${doneSource.title}·巩固复习`,
        cover: doneSource.cover,
        learned: total,
        total,
      });
    }
    return packs;
  }

  const PAD_XB_TEACHER_PAPERS = {
    语文: [
      { title: "第一单元字词检测", kind: "answer" },
      { title: "古诗词默写练习", kind: "grade" },
      { title: "朗读评价作业", kind: "report", mark: "88分" },
    ],
    数学: [
      { title: "正数和负数的综合检测", kind: "answer" },
      { title: "有理数运算练习", kind: "grade" },
      { title: "数轴应用小测", kind: "report", mark: "92分" },
    ],
    英语: [
      { title: "单元听力小测", kind: "answer" },
      { title: "Unit 1 词汇听写", kind: "grade" },
      { title: "日常对话口语评价", kind: "report", mark: "85分" },
    ],
    科学: [
      { title: "科学探究小测验", kind: "answer" },
      { title: "种子发芽观察记录", kind: "grade" },
      { title: "植物生长实验报告", kind: "report", mark: "90分" },
    ],
    综合: [
      { title: "综合实践记录", kind: "answer" },
      { title: "校园安全知识检测", kind: "grade" },
      { title: "主题实践评价", kind: "report", mark: "86分" },
    ],
  };

  function padXbTeacherPaper(prefix, index, paper) {
    const title = paper.title;
    const id = `${prefix}-paper-${index}`;
    if (paper.kind === "grade") {
      return {
        id,
        type: "paper",
        standalone: true,
        title,
        actionLabel: "去自批",
        actionKind: "grade",
        card: {
          status: "待自批",
          statusTone: "muted",
          title,
          time: "提交时间: 2026年10月16日 11:01",
          action: "去自批",
          actionKind: "grade",
        },
      };
    }
    if (paper.kind === "report") {
      return {
        id,
        type: "paper",
        standalone: true,
        title,
        actionLabel: "查看报告",
        actionKind: "report",
        card: {
          status: "已批改",
          statusTone: "success",
          title,
          time: "提交时间: 2026年10月16日 10:59",
          mark: paper.mark || "92分",
          action: "查看报告",
          actionKind: "report",
        },
      };
    }
    return {
      id,
      type: "paper",
      standalone: true,
      title,
      actionLabel: "答题",
      actionKind: "answer",
      card: {
        status: "未提交",
        statusTone: "danger",
        title,
        time: "提交时间: --",
        action: "答题",
        actionKind: "answer",
      },
    };
  }

  function padXbPlaceFileTag(item) {
    if (item.type === "video") return { key: "video", label: "视频" };
    if (item.type === "paper") return { key: "paper", label: "试卷" };
    if (item.fileKind === "word") return { key: "word", label: "Word" };
    if (item.fileKind === "pdf") return { key: "pdf", label: "PDF" };
    if (item.fileKind === "image") return { key: "img", label: "图片" };
    return { key: "ppt", label: "PPT" };
  }

  function padXbPlaceFileIcon(key) {
    const icons = {
      ppt: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2.2" width="20" height="12.6" rx="1.6" fill="currentColor"/><rect x="4.2" y="4.3" width="7.4" height="1.7" rx=".6" fill="#fff"/><circle cx="5.1" cy="8.4" r=".7" fill="#fff"/><rect x="7" y="7.7" width="10.2" height="1.3" rx=".5" fill="#fff"/><circle cx="5.1" cy="11.4" r=".7" fill="#fff"/><rect x="7" y="10.7" width="7.2" height="1.3" rx=".5" fill="#fff"/><path d="M12 14.8v4.2M8.4 21.2h7.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
      video: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="6" width="13.5" height="12" rx="2.2" fill="currentColor"/><path d="M16 10.2 21.2 7.5v9L16 13.8z" fill="currentColor"/><path d="M7.6 9.5v5l4.2-2.5z" fill="#fff"/></svg>`,
      paper: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.6" y="2.2" width="16.8" height="19.6" rx="1.8" fill="currentColor"/><rect x="6.2" y="4.6" width="11.4" height="1.7" rx=".6" fill="#fff"/><circle cx="7.5" cy="9.4" r="1.15" fill="none" stroke="#fff" stroke-width="1.15"/><circle cx="7.5" cy="9.4" r=".42" fill="#fff"/><rect x="9.8" y="8.8" width="7.4" height="1.25" rx=".5" fill="#fff"/><circle cx="7.5" cy="13.2" r="1.15" fill="none" stroke="#fff" stroke-width="1.15"/><rect x="9.8" y="12.6" width="6.2" height="1.25" rx=".5" fill="#fff" opacity=".9"/><circle cx="7.5" cy="17" r="1.15" fill="none" stroke="#fff" stroke-width="1.15"/><rect x="9.8" y="16.4" width="5" height="1.25" rx=".5" fill="#fff" opacity=".9"/></svg>`,
      pdf: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 2.2h8.6L20.2 8.6V21.2A1.4 1.4 0 0 1 18.8 22.6H5A1.4 1.4 0 0 1 3.6 21.2V3.6A1.4 1.4 0 0 1 5 2.2z"/><path fill="#fff" d="M13.4 2.6V8.8h6.2z"/><text x="12" y="17.8" text-anchor="middle" fill="#fff" font-size="8" font-weight="700" font-family="Arial, sans-serif">PDF</text></svg>`,
      img: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.2" fill="currentColor"/><circle cx="8.4" cy="9.2" r="1.5" fill="#fff"/><path fill="#fff" d="M5 16.4 9.2 12.6l2.6 2.2 2.2-1.8L19 16.4z"/></svg>`,
      word: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 3.2h8.1L19.2 8.2V20.6a1.2 1.2 0 0 1-1.2 1.2H6A1.2 1.2 0 0 1 4.8 20.6V4.4A1.2 1.2 0 0 1 6 3.2z"/><path fill="#fff" d="M13.8 3.6v4.8h4.8z" opacity=".9"/><rect x="8" y="11.4" width="8" height="1.4" rx=".7" fill="#fff"/><rect x="8" y="14.3" width="8" height="1.4" rx=".7" fill="#fff"/><rect x="8" y="17.2" width="5" height="1.4" rx=".7" fill="#fff"/></svg>`,
    };
    return icons[key] || icons.ppt;
  }

  function resFileTypeMark(type, labelHtml) {
    const key = ["ppt", "video", "paper", "pdf", "img", "word"].includes(type) ? type : "ppt";
    return `<span class="res-file__type res-file__type--${key}">${padXbPlaceFileIcon(key)}<span class="res-file__type-text">${labelHtml}</span></span>`;
  }

  function padXbPlaceIconKey(item) {
    if (item?.type === "video") return "video";
    if (item?.type === "paper") return "paper";
    if (item?.fileKind === "word") return "word";
    if (item?.fileKind === "pdf") return "pdf";
    if (item?.fileKind === "image") return "img";
    return "ppt";
  }

  function padXbCollectPlaceFiles(node) {
    return [...(node?.files || []), ...(node?.dirs || []).flatMap(padXbCollectPlaceFiles)];
  }

  function padXbFlattenPlace(place) {
    return padXbCollectPlaceFiles(place);
  }

  function padXbFindPlaceDir(node, id, parentId = null) {
    for (const dir of node?.dirs || []) {
      if (dir.id === id) return { dir, parentId };
      const nested = padXbFindPlaceDir(dir, id, dir.id);
      if (nested) return nested;
    }
    return null;
  }

  function padXbMathPlace(prefix) {
    const papers = PAD_XB_TEACHER_PAPERS.数学;
    return {
      dirs: [
        { id: `${prefix}-dir-nov`, name: "11月自主学习资料", open: false, files: [] },
        {
          id: `${prefix}-dir-oct`,
          name: "10月自主学习资料",
          open: true,
          dirs: [
            {
              id: `${prefix}-dir-oct-holiday`,
              name: "10月国庆节自主学习资料",
              open: false,
              files: [
                padXbTeacherPaper(prefix, 3, { title: "一次函数专项练习", kind: "answer" }),
                padXbTeacherPaper(prefix, 4, { title: "一次函数的应用", kind: "answer" }),
              ],
            },
          ],
          files: [
            {
              id: `${prefix}-ppt-pos`,
              type: "ware",
              standalone: true,
              fileKind: "ppt",
              title: "正数和负数",
              actionLabel: "去学习",
              status: "todo",
              statusLabel: "未学习",
            },
            padXbTeacherPaper(prefix, 0, { ...papers[0], title: "正数和负数的综合练习" }),
            padXbTeacherPaper(prefix, 1, papers[1]),
            padXbTeacherPaper(prefix, 2, papers[2]),
            {
              id: `${prefix}-video-freq`,
              type: "video",
              title: "正数和负数的考频考点精讲",
              meta: "总时长:12分06秒",
              actionLabel: "去学习",
              status: "learning",
              statusLabel: "学习中",
            },
            {
              id: `${prefix}-pdf-cmp`,
              type: "ware",
              standalone: true,
              fileKind: "pdf",
              title: "有理数的比较",
              actionLabel: "去学习",
              status: "todo",
              statusLabel: "未学习",
            },
            {
              id: `${prefix}-img-card`,
              type: "ware",
              standalone: true,
              fileKind: "image",
              title: "有理数知识卡片",
              actionLabel: "去学习",
              status: "done",
              statusLabel: "已学习",
            },
            {
              id: `${prefix}-word-know`,
              type: "ware",
              standalone: true,
              fileKind: "word",
              title: "有理数的认识",
              actionLabel: "去学习",
              status: "todo",
              statusLabel: "未学习",
            },
          ],
        },
      ],
      files: [
        {
          id: `${prefix}-ppt-linear`,
          type: "ware",
          standalone: true,
          fileKind: "ppt",
          title: "一次函数的应用",
          actionLabel: "去学习",
          status: "todo",
          statusLabel: "未学习",
        },
      ],
    };
  }

  function padXbGenericPlace(subject, grade) {
    const prefix = `tch-${grade}-${subject}`;
    const resources = padXbTeacherResources(subject, grade);
    const loose = resources.find((item) => item.type === "ware");
    const nested = resources.filter((item) => item !== loose);
    return {
      dirs: [
        { id: `${prefix}-dir-nov`, name: "11月自主学习资料", open: false, files: [] },
        { id: `${prefix}-dir-oct`, name: "10月自主学习资料", open: true, files: nested },
      ],
      files: loose ? [loose] : [],
    };
  }

  function padXbPlaceLearnState(item) {
    if (item.type === "paper") {
      if (item.actionKind === "report") return { key: "done", label: "已学习" };
      if (item.actionKind === "grade") return { key: "learning", label: "学习中" };
      return { key: "todo", label: "未学习" };
    }
    if (item.status === "done") return { key: "done", label: "已学习" };
    if (item.status === "learning") return { key: "learning", label: "学习中" };
    return { key: "todo", label: "未学习" };
  }

  function renderPadXbPlaceFile(item) {
    const tag = padXbPlaceFileTag(item);
    const learn = padXbPlaceLearnState(item);
    let attrs = `data-pad-inbox-ware="${escapeAttr(item.id)}"`;
    let action = learn.key === "done" ? "去回顾" : item.actionLabel || "去学习";
    let score = "";
    if (item.type === "video") {
      attrs = `data-pad-inbox-video="${escapeAttr(item.id)}"`;
      action = learn.key === "done" ? "去回顾" : item.actionLabel || "去学习";
    } else if (item.type === "paper") {
      attrs = `data-pad-inbox-paper="${escapeAttr(item.actionKind || "answer")}" data-pad-inbox-item="${escapeAttr(
        item.id
      )}"`;
      action = item.actionLabel || item.card?.action || "答题";
      if (item.card?.mark) {
        score = `<span class="xb-pad-place__score" aria-label="得分 ${escapeAttr(item.card.mark)}">${escapeAttr(
          item.card.mark
        )}</span>`;
      }
    }
    return `<button type="button" class="xb-pad-place__file is-${learn.key}" ${attrs}>
      <span class="xb-pad-place__type xb-pad-place__type--${tag.key}">${padXbPlaceFileIcon(tag.key)}<span class="xb-pad-place__type-text">${escapeAttr(tag.label)}</span></span>
      <span class="xb-pad-place__main">
        <span class="xb-pad-place__name">${escapeAttr(item.title || "")}</span>
        <span class="xb-pad-place__status is-${learn.key}">${escapeAttr(learn.label)}</span>
      </span>
      ${score}
      <span class="xb-pad-place__action">${escapeAttr(action)}</span>
    </button>`;
  }

  function renderPadXbPlaceDir(dir) {
    return `<button type="button" class="xb-pad-place__dir-row" data-pad-place-dir="${escapeAttr(dir.id)}">
        <span class="xb-pad-place__folder" aria-hidden="true">
          <svg viewBox="0 0 16 16"><path d="M1.5 3.4A1.4 1.4 0 0 1 2.9 2h3.1l1.2 1.4H13a1.4 1.4 0 0 1 1.4 1.4v7.3A1.4 1.4 0 0 1 13 13.5H2.9a1.4 1.4 0 0 1-1.4-1.4V3.4z"/></svg>
        </span>
        <span class="xb-pad-place__name">${escapeAttr(dir.name || "")}</span>
        <span class="xb-pad-place__enter" aria-hidden="true">›</span>
      </button>`;
  }

  function renderPadXbPlace(place) {
    const dirs = (place?.dirs || []).map(renderPadXbPlaceDir).join("");
    const files = (place?.files || []).map(renderPadXbPlaceFile).join("");
    return `<div class="xb-pad-place">${dirs}${files}</div>`;
  }

  function padXbTeacherPlaceTitle(course) {
    return course?.subject && course?.title ? `${course.subject}·${course.title}` : course?.title || "教师资源";
  }

  function padXbTeacherCourse(subject, grade) {
    const currentRank = PAD_XB_GRADES.indexOf(PAD_XB_STUDENT_GRADE);
    const gradeRank = PAD_XB_GRADES.indexOf(grade);
    if (gradeRank < 0 || gradeRank > currentRank) return null;
    const name = PAD_XB_TEACHERS[grade]?.[subject];
    if (!name) return null;
    const studied = PAD_XB_GRADES.indexOf(grade) >= PAD_XB_GRADES.indexOf("四年级");
    const prefix = `tch-${grade}-${subject}`;
    const place = subject === "数学" ? padXbMathPlace(prefix) : padXbGenericPlace(subject, grade);
    const resources = padXbFlattenPlace(place);
    const learnedSingles = resources.filter((item) => item.status === "done" || item.actionKind === "report").length;
    return {
      id: prefix,
      title: name,
      grade,
      subject,
      teacherPack: true,
      cover: "./assets/pad/covers/cover-school-2.svg",
      place,
      resources,
      packs: [],
      inbox: resources,
      learned: studied ? learnedSingles : 0,
      total: resources.length,
      lastLesson: studied ? resources.find((item) => item.type === "video")?.title || "" : "",
    };
  }

  // 七年级数学使用产品确认的 PAD 展示样例；不修改管理端资源及其发布状态。
  const PAD_XB_MATH_TEACHER_DEMO = [
    { id: "tpub-demo-all", title: "蒋雯老师教的七年级3个班全体学生", total: 8 },
    { id: "tpub-6", title: "函数（3个班的尖子生）", total: 5 },
    { id: "tpub-7", title: "代数（3个班的尖子生）", total: 7 },
  ];
  const PAD_XB_MATH_SCHOOL_DEMO_IDS = new Set(["shu-1", "shu-2", "shu-3"]);

  function padXbTeacherPublishedCourses(subject, grade) {
    const teacher = padXbTeacherCourse(subject, grade);
    if (!teacher) return [];
    if (subject === "数学" && grade === "七年级") {
      return PAD_XB_MATH_TEACHER_DEMO.map((row) => ({
        ...row,
        grade,
        subject,
        teacherName: teacher.title,
        cover: "./assets/pad/covers/cover-school-1.svg",
        learned: 0,
      }));
    }
    // 其他年级学科沿用原先已上架的任课教师模拟资源包。
    return manageCourseList
      .filter((row) =>
        row.source === "teacher" &&
        row.status === "on" &&
        row.grade === grade &&
        row.subject === subject &&
        row.teacherName === teacher.title
      )
      .map((row) => ({
        id: `tpub-${row.id}`,
        title: row.title,
        grade,
        subject,
        teacherName: row.teacherName,
        cover: "./assets/pad/covers/cover-school-1.svg",
        learned: 0,
        total: Math.max(0, Number(row.lessons) || 0),
      }));
  }

  function padXbCoursesFor(subject, grade, source = padXbResourceSource) {
    if (source === "teacher") {
      const teacher = padXbTeacherCourse(subject, grade);
      // 七年级数学仅展示确认的三个普通教师资源包，不再单列蒋雯姓名包。
      const published = padXbTeacherPublishedCourses(subject, grade);
      if (subject === "数学" && grade === "七年级") return published;
      return [...(teacher ? [teacher] : []), ...published];
    }
    return (PAD_XB_COURSES[subject] || []).filter((course) =>
      (course.grade || PAD_XB_STUDENT_GRADE) === grade &&
      (subject !== "数学" || grade !== "七年级" || PAD_XB_MATH_SCHOOL_DEMO_IDS.has(course.id))
    );
  }

  const PAD_XB_COURSES = {
    语文: [
      {
        id: "yu-1",
        title: "一年级语文基础巩固训练营",
        grade: "七年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-school-1.svg",
        validTo: "2027-10-15",
        learned: 2,
        total: 8,
      },
      {
        id: "yu-2",
        title: "校本阅读拓展 · 四季与自然",
        grade: "七年级",
        tag: "mix",
        tagLabel: "混排",
        cover: "./assets/pad/covers/cover-mix-1.svg",
        validTo: "2027-06-30",
        learned: 0,
        total: 5,
      },
      {
        id: "yu-3",
        title: "古诗词诵读专项",
        grade: "八年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-school-3.svg",
        validTo: "2026-12-31",
        learned: 5,
        total: 5,
        expired: true,
      },
      {
        id: "yu-4",
        title: "议论文写作进阶课",
        grade: "九年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-school-1.svg",
        validTo: "2027-10-15",
        learned: 1,
        total: 6,
      },
    ],
    数学: [
      {
        id: "shu-1",
        title: "开通拓展学习的全部学生",
        grade: "七年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-school-2.svg",
        validTo: "2027-10-15",
        learned: 1,
        total: 9,
      },
      {
        id: "shu-2",
        title: "数列（冲刺班）",
        grade: "七年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-mix-1.svg",
        validTo: "2027-10-15",
        learned: 0,
        total: 8,
      },
      {
        id: "shu-3",
        title: "立体几何（冲刺班）",
        grade: "七年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-school-2.svg",
        validTo: "2027-10-15",
        learned: 2,
        total: 10,
      },
      {
        id: "shu-4",
        title: "一元一次方程",
        grade: "七年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-school-3.svg",
        validTo: "2027-10-15",
        learned: 0,
        total: 6,
      },
      {
        id: "shu-5",
        title: "几何图形初步",
        grade: "七年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-school-1.svg",
        validTo: "2027-10-15",
        learned: 3,
        total: 12,
      },
      {
        id: "shu-6",
        title: "相交线与平行线",
        grade: "七年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-mix-1.svg",
        validTo: "2027-10-15",
        learned: 0,
        total: 8,
      },
    ],
    英语: [
      {
        id: "en-1",
        title: "二年级英语口语校本营",
        grade: "七年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-school-1.svg",
        validTo: "2027-10-15",
        learned: 3,
        total: 10,
      },
      {
        id: "en-2",
        title: "Unit 词汇巩固课",
        grade: "八年级",
        tag: "live",
        tagLabel: "直播",
        cover: "./assets/pad/covers/cover-live-1.svg",
        validTo: "2027-03-01",
        learned: 0,
        total: 3,
      },
    ],
    科学: [
      {
        id: "sci-1",
        title: "四年级科学探究拓展学习",
        grade: "七年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-school-2.svg",
        validTo: "2027-10-15",
        learned: 0,
        total: 7,
      },
      {
        id: "sci-2",
        title: "物理力学入门课",
        grade: "九年级",
        tag: "school",
        tagLabel: "校本",
        cover: "./assets/pad/covers/cover-school-3.svg",
        validTo: "2027-10-15",
        learned: 0,
        total: 5,
      },
    ],
    综合: [],
  };

  function setPadPortrait(on) {
    $(".pad-device")?.classList.toggle("is-portrait", !!on);
  }

  function hidePadXbCoursePage() {
    $("#pad-xb-teacher-inbox")?.setAttribute("hidden", "");
    $("#pad-xb-course")?.setAttribute("hidden", "");
    $("#pad-xb-course-b")?.setAttribute("hidden", "");
    $("#pad-xb-course-c")?.setAttribute("hidden", "");
    $("#pad-xb-ware")?.setAttribute("hidden", "");
    $("#pad-xb-video")?.setAttribute("hidden", "");
    $("#pad-xb-video-notes")?.setAttribute("hidden", "");
    $("#pad-xb-hw")?.setAttribute("hidden", "");
    $("#pad-xb-hw-grade")?.setAttribute("hidden", "");
    $("#pad-xb-hw-report")?.setAttribute("hidden", "");
    $("#pad-xb-hw-detail")?.setAttribute("hidden", "");
    $("#pad-xb-hw-status")?.setAttribute("hidden", "");
    setPadPortrait(false);
  }

  function syncPadXbHomeSearchUI() {
    const home = $("#pad-xb-home");
    const bar = $("#pad-xb-search-bar");
    const input = $("#pad-xb-search-input");
    const clearBtn = $("#pad-xb-search-clear");
    home?.classList.toggle("is-searching", !!padXbSearchOpen);
    if (bar) bar.hidden = !padXbSearchOpen;
    if (input && input.value !== padXbSearchQuery) input.value = padXbSearchQuery;
    if (clearBtn) clearBtn.hidden = !String(padXbSearchQuery || "").trim();
  }

  function openPadXbHomeSearch() {
    padXbSearchOpen = true;
    syncPadXbHomeSearchUI();
    renderPadXbCourses();
    requestAnimationFrame(() => $("#pad-xb-search-input")?.focus());
  }

  function closePadXbHomeSearch() {
    padXbSearchOpen = false;
    padXbSearchQuery = "";
    resetPadXbListScroll();
    syncPadXbHomeSearchUI();
    renderPadXbCourses();
  }

  function syncPadXbStandalonePlayUi() {
    const standalone = !!padXbStandalonePlay;
    ["b", "c"].forEach((key) => {
      const episodesBtn = $(`#pad-xb-course-${key}-episodes`);
      if (episodesBtn) episodesBtn.hidden = standalone;
      const exitBtn = $(`#pad-xb-course-${key}-exit-play`);
      if (exitBtn) exitBtn.hidden = standalone;
      const playerBar = $(`#pad-xb-course-${key}-player .xb-pad-course-${key}__player-bar`);
      if (playerBar) playerBar.hidden = standalone;
      const metaEl = $(`#pad-xb-course-${key}-meta`);
      if (metaEl && standalone) metaEl.hidden = true;
    });
    if (standalone) {
      const item = findPadXbBItem(padXbBFocusId);
      const titleEl = padXbSchemeEl("title");
      if (titleEl) titleEl.textContent = item?.title || "视频播放";
      const metaEl = padXbSchemeEl("meta");
      if (metaEl) metaEl.hidden = true;
    }
  }

  function padXbInboxFileKindLabel(fileKind) {
    if (fileKind === "word") return "Word";
    if (fileKind === "pdf") return "PDF";
    if (fileKind === "image") return "图片";
    if (fileKind === "ppt") return "PPT";
    return "课件";
  }

  function padXbInboxTypeKey(item) {
    if (item.kind === "pack") return "pack";
    if (item.type === "video") return "video";
    if (item.type === "paper") return "paper";
    return "ware";
  }

  function padXbInboxStatusInfo(item) {
    if (item.kind === "pack") {
      const learned = Number(item.learned) || 0;
      const total = Number(item.total) || 0;
      if (total > 0 && learned >= total) return { key: "done", label: "已学习" };
      if (learned > 0) return { key: "learning", label: "学习中" };
      return { key: "todo", label: "未学习" };
    }
    if (item.type === "paper") {
      if (item.actionKind === "report") return { key: "report", label: "查看报告" };
      if (item.actionKind === "grade") return { key: "grade", label: "待自批" };
      return { key: "answer", label: "未提交" };
    }
    if (item.status === "done") return { key: "done", label: item.statusLabel || "已学习" };
    if (item.status === "learning") return { key: "learning", label: item.statusLabel || "学习中" };
    return { key: "todo", label: item.statusLabel || "未学习" };
  }

  function padXbInboxTypeLabel(item) {
    const key = padXbInboxTypeKey(item);
    if (key === "pack") return "资源包";
    if (key === "video") return "视频";
    if (key === "paper") return "试卷";
    return padXbInboxFileKindLabel(item.fileKind);
  }

  function padXbInboxCoverIcon(typeKey) {
    if (typeKey === "video") {
      return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" stroke="currentColor" stroke-width="1.7"/><path d="M10 9.2v5.6l5-2.8-5-2.8z" fill="currentColor"/></svg>`;
    }
    if (typeKey === "paper") {
      return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M8 8h8M8 12h8M8 16h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`;
    }
    if (typeKey === "pack") {
      return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5v-7z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 12v8M4 8.5l8 3.5 8-3.5" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 3.5h8.2L18.5 7.8V20a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 20V5A1.5 1.5 0 0 1 6 3.5z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M14.2 3.6V7.5H18" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  }

  function padXbInboxTabDefs() {
    return [
      { key: "ware", label: "课件" },
      { key: "video", label: "视频" },
      { key: "paper", label: "试卷" },
      { key: "pack", label: "资源包" },
    ];
  }

  function padXbInboxIsSingleTab(typeKey = padXbInboxTypeFilter) {
    return typeKey === "ware" || typeKey === "video" || typeKey === "paper";
  }

  function renderPadXbInboxTabs() {
    const host = $("#pad-xb-inbox-tabs");
    if (!host) return;
    host.innerHTML = padXbInboxTabDefs()
      .map((tab) => {
        return `<button type="button" class="xb-pad-teacher-inbox__tab${
          padXbInboxTypeFilter === tab.key ? " is-active" : ""
        }" data-pad-inbox-tab="${tab.key}"><span class="xb-pad-teacher-inbox__tab-text">${tab.label}<span class="xb-pad-teacher-inbox__tab-line" aria-hidden="true"></span></span></button>`;
      })
      .join("");
  }

  function padXbInboxStatusOptions(typeKey = padXbInboxTypeFilter) {
    if (typeKey === "paper") {
      return [
        { value: "all", label: "全部" },
        { value: "answer", label: "未提交" },
        { value: "grade", label: "待自批" },
        { value: "report", label: "查看报告" },
      ];
    }
    return [
      { value: "all", label: "全部" },
      { value: "todo", label: "未学习" },
      { value: "learning", label: "学习中" },
      { value: "done", label: "已学习" },
    ];
  }

  function syncPadXbInboxToolbar() {
    const toolbar = $("#pad-xb-inbox-toolbar");
    const select = $("#pad-xb-inbox-status");
    const labelEl = $(".xb-pad-teacher-inbox__status-label");
    const showStatus = padXbInboxIsSingleTab();
    if (toolbar) toolbar.hidden = !showStatus;
    if (!showStatus) return;
    const isPaper = padXbInboxTypeFilter === "paper";
    if (labelEl) labelEl.textContent = isPaper ? "试卷状态" : "学习状态";
    if (select) {
      select.setAttribute("aria-label", isPaper ? "试卷状态筛选" : "学习状态筛选");
      const options = padXbInboxStatusOptions();
      const allowed = new Set(options.map((opt) => opt.value));
      if (!allowed.has(padXbInboxStatusFilter)) padXbInboxStatusFilter = "all";
      select.innerHTML = options
        .map(
          (opt) =>
            `<option value="${escapeAttr(opt.value)}"${
              padXbInboxStatusFilter === opt.value ? " selected" : ""
            }>${escapeAttr(opt.label)}</option>`
        )
        .join("");
    }
  }

  function filterPadXbInboxItems(items) {
    return (items || []).filter((item) => {
      const typeKey = padXbInboxTypeKey(item);
      if (typeKey !== padXbInboxTypeFilter) return false;
      if (padXbInboxIsSingleTab() && padXbInboxStatusFilter !== "all") {
        const status = padXbInboxStatusInfo(item);
        if (status.key !== padXbInboxStatusFilter) return false;
      }
      return true;
    });
  }

  function renderPadXbInboxItem(item) {
    const typeKey = padXbInboxTypeKey(item);
    const typeLabel = padXbInboxTypeLabel(item);
    const status = padXbInboxStatusInfo(item);
    const statusHtml = `<span class="xb-pad-inbox-card__status is-${escapeAttr(status.key)}">${escapeAttr(
      status.label
    )}</span>`;

    if (item.kind === "pack") {
      const ratio =
        item.total > 0 ? Math.min(100, Math.round((item.learned / item.total) * 100)) : 0;
      const packAction = status.key === "done" ? "去回顾" : "进入学习";
      return `<button type="button" class="xb-pad-inbox-card" data-pad-inbox-pack="${escapeAttr(item.id)}">
        <div class="xb-pad-inbox-card__cover is-pack">
          <img class="xb-pad-inbox-card__cover-img" src="${escapeAttr(
            item.cover || "./assets/pad/covers/cover-school-1.svg"
          )}" alt="" />
          <span class="xb-pad-inbox-card__type">${escapeAttr(typeLabel)}</span>
          ${statusHtml}
        </div>
        <div class="xb-pad-inbox-card__body">
          <div class="xb-pad-inbox-card__title">${escapeAttr(item.title || "")}</div>
          <div class="xb-pad-inbox-card__meta">
            <span>已学 ${item.learned || 0}/${item.total || 0} 份</span>
            <span class="xb-pad-inbox-card__action">${packAction}</span>
          </div>
          <span class="xb-pad-inbox-card__bar" aria-hidden="true"><span style="width:${ratio}%"></span></span>
        </div>
      </button>`;
    }

    let attrs = `data-pad-inbox-ware="${escapeAttr(item.id)}"`;
    let action = item.actionLabel || "去学习";
    let meta = padXbInboxFileKindLabel(item.fileKind);
    let badgeHtml = statusHtml;
    if (item.type === "ware" && status.key === "done") {
      action = "去回顾";
    } else if (item.type === "video") {
      attrs = `data-pad-inbox-video="${escapeAttr(item.id)}"`;
      meta = item.meta || "视频资源";
      action = status.key === "done" ? "去回顾" : item.actionLabel || "去学习";
    } else if (item.type === "paper") {
      const data = item.card || {};
      attrs = `data-pad-inbox-paper="${escapeAttr(item.actionKind || "answer")}" data-pad-inbox-item="${escapeAttr(
        item.id
      )}"`;
      action = item.actionLabel || data.action || "答题";
      // 试卷不用「未学习/学习中/已学习」角标；已批改改显示红色手写分
      if (data.mark) {
        badgeHtml = `<span class="xb-pad-inbox-card__score" aria-label="得分 ${escapeAttr(data.mark)}">
          <span class="xb-pad-inbox-card__score-text">${escapeAttr(data.mark)}</span>
          <svg class="xb-pad-inbox-card__score-lines" viewBox="0 0 72 14" preserveAspectRatio="none" aria-hidden="true">
            <path d="M1.5 3.2 C18 1.4, 36 2.6, 52 4.1 C58 4.7, 66 3.2, 70.5 2.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
            <path d="M4 9.6 C20 8.1, 38 9.4, 54 10.8 C60 11.3, 65 10.2, 68.5 9.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
          </svg>
        </span>`;
        meta = data.time || "试卷资源";
      } else {
        badgeHtml = "";
        meta = data.status || data.time || "试卷资源";
      }
    }

    return `<button type="button" class="xb-pad-inbox-card" ${attrs}>
      <div class="xb-pad-inbox-card__cover is-${escapeAttr(typeKey)}">
        <span class="xb-pad-inbox-card__cover-mark">${padXbInboxCoverIcon(typeKey)}</span>
        <span class="xb-pad-inbox-card__type">${escapeAttr(typeLabel)}</span>
        ${badgeHtml}
      </div>
      <div class="xb-pad-inbox-card__body">
        <div class="xb-pad-inbox-card__title">${escapeAttr(item.title || "")}</div>
        <div class="xb-pad-inbox-card__meta">
          <span>${escapeAttr(meta)}</span>
          <span class="xb-pad-inbox-card__action">${escapeAttr(action)}</span>
        </div>
      </div>
    </button>`;
  }

  function renderPadXbTeacherInbox() {
    const course = findPadXbCourse(padXbTeacherInboxId);
    const listEl = $("#pad-xb-teacher-inbox-list");
    const emptyEl = $("#pad-xb-teacher-inbox-empty");
    const titleEl = $("#pad-xb-teacher-inbox-title");
    const place = course?.place;
    const found = padXbPlaceDirId ? padXbFindPlaceDir(place, padXbPlaceDirId) : null;
    const dir = found?.dir || null;
    if (padXbPlaceDirId && !dir) padXbPlaceDirId = null;
    if (titleEl) titleEl.textContent = dir ? dir.name || "文件夹" : padXbTeacherPlaceTitle(course);
    const head = document.querySelector("#pad-xb-teacher-inbox .xb-pad-teacher-inbox__sheet-head");
    if (head) head.hidden = true;
    if (!listEl) return;
    listEl.classList.add("is-place");
    const emptyText = emptyEl?.querySelector("p");
    if (dir) {
      const hasRows = (dir.dirs || []).length || (dir.files || []).length;
      if (!hasRows) {
        listEl.innerHTML = "";
        if (emptyText) emptyText.textContent = "暂无资料";
        if (emptyEl) emptyEl.hidden = false;
        return;
      }
      if (emptyEl) emptyEl.hidden = true;
      listEl.innerHTML = renderPadXbPlace(dir);
      return;
    }
    const hasRows = (place?.dirs || []).length || (place?.files || []).length;
    if (!hasRows) {
      listEl.innerHTML = "";
      if (emptyText) emptyText.textContent = "暂无符合条件的资源";
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    if (emptyEl) emptyEl.hidden = true;
    listEl.innerHTML = renderPadXbPlace(place);
  }

  function openPadXbTeacherInbox(courseId, options = {}) {
    const course = findPadXbCourse(courseId);
    if (!course?.teacherPack) {
      showToast("未找到教师资源包");
      return;
    }
    padXbTeacherInboxId = course.id;
    if (options.root) padXbPlaceDirId = null;
    padXbFromTeacherInbox = true;
    padXbStandalonePlay = false;
    padXbCourseId = course.id;
    state.padPage = "teacher-inbox";
    $("#pad-home")?.setAttribute("hidden", "");
    $("#pad-inner-placeholder")?.setAttribute("hidden", "");
    $("#pad-xb-home")?.setAttribute("hidden", "");
    hidePadXbCoursePage();
    setPadPortrait(false);
    $("#pad-inner")?.classList.add("is-active");
    renderPadXbTeacherInbox();
    $("#pad-xb-teacher-inbox")?.removeAttribute("hidden");
    syncPadXbStandalonePlayUi();
    schedulePersist();
  }

  function backPadXbTeacherInbox() {
    if (padXbPlaceDirId) {
      const course = findPadXbCourse(padXbTeacherInboxId);
      const found = padXbFindPlaceDir(course?.place, padXbPlaceDirId);
      padXbPlaceDirId = found?.parentId || null;
      renderPadXbTeacherInbox();
      schedulePersist();
      return;
    }
    padXbTeacherInboxId = null;
    padXbPlaceDirId = null;
    padXbFromTeacherInbox = false;
    padXbStandalonePlay = false;
    syncPadXbStandalonePlayUi();
    openPadModule("xiaoben");
  }

  function returnPadXbToTeacherInboxOrCourse(tab) {
    const course = findPadXbCourse(padXbCourseId);
    if (padXbFromTeacherInbox && padXbTeacherInboxId && course?.teacherPack) {
      openPadXbTeacherInbox(padXbTeacherInboxId);
      return;
    }
    if (padXbCourseId) {
      openPadXbCourse(padXbCourseId, {
        tab: tab || (isPadXbCatalogScheme() ? "notes" : "notes"),
        fromTeacherInbox: padXbFromTeacherInbox,
        teacherInboxId: padXbTeacherInboxId,
        allowTeacherCatalog: !!course?.teacherPack,
      });
      return;
    }
    openPadModule("xiaoben");
  }

  function openPadXbStandaloneFromInbox(itemId, kind, paperKind = "answer") {
    if (!padXbTeacherInboxId) return;
    padXbFromTeacherInbox = true;
    padXbCourseId = padXbTeacherInboxId;
    padXbBFocusId = itemId;
    if (kind === "video") {
      padXbStandalonePlay = true;
      padXbBPlayMode = true;
      openPadXbVideoPlay();
      return;
    }
    padXbStandalonePlay = false;
    syncPadXbStandalonePlayUi();
    if (kind === "ware") {
      openPadXbCourseware();
      return;
    }
    if (kind === "paper") {
      handlePadXbHwCardAction(paperKind || "answer");
    }
  }

  function syncPadSchemeSwitchUI() {
    $$("[data-pad-scheme]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.padScheme === padXbCourseScheme);
    });
  }

  function setPadXbCourseScheme(scheme, options = {}) {
    const next = scheme === "a" ? "a" : scheme === "c" ? "c" : "b";
    if (padXbCourseScheme === next && !options.force) {
      syncPadSchemeSwitchUI();
      return;
    }
    padXbCourseScheme = next;
    syncPadSchemeSwitchUI();
    schedulePersist();
    if (options.reopen !== false && padXbCourseId && state.padPage === "course-detail") {
      openPadXbCourse(padXbCourseId, { tab: options.tab });
    }
  }

  function hidePadXbOverlayPages() {
    $("#pad-xb-ware")?.setAttribute("hidden", "");
    $("#pad-xb-video")?.setAttribute("hidden", "");
    $("#pad-xb-video-notes")?.setAttribute("hidden", "");
    $("#pad-xb-hw")?.setAttribute("hidden", "");
    $("#pad-xb-hw-grade")?.setAttribute("hidden", "");
    $("#pad-xb-hw-report")?.setAttribute("hidden", "");
    $("#pad-xb-hw-detail")?.setAttribute("hidden", "");
    $("#pad-xb-hw-status")?.setAttribute("hidden", "");
  }

  function setPadCourseTab(tabKey) {
    const key = tabKey || "notes";
    $$("[data-pad-course-tab]").forEach((item) => {
      item.classList.toggle("is-active", item.dataset.padCourseTab === key);
    });
    $$("[data-pad-course-panel]").forEach((panel) => {
      const active = panel.dataset.padCoursePanel === key;
      panel.classList.toggle("is-active", active);
      panel.hidden = !active;
    });
    const fab = $("#pad-xb-course-add-note");
    if (fab) fab.hidden = key !== "notes";
  }

  function findPadXbCourse(courseId) {
    const id = String(courseId || "");
    for (const grade of PAD_XB_GRADES) {
      for (const subject of PAD_XB_SUBJECTS) {
        const teacher = padXbTeacherCourse(subject, grade);
        if (teacher && teacher.id === id) return teacher;
        if (id.startsWith("tpub-")) {
          const published = padXbTeacherPublishedCourses(subject, grade).find((item) => item.id === id);
          if (published) return published;
        }
      }
    }
    for (const subject of PAD_XB_SUBJECTS) {
      const hit = (PAD_XB_COURSES[subject] || []).find((item) => String(item.id) === id);
      if (hit) return { ...hit, subject };
    }
    return null;
  }

  function showPadHome() {
    state.padPage = "home";
    padXbCourseId = null;
    padXbTeacherInboxId = null;
    padXbPlaceDirId = null;
    padXbFromTeacherInbox = false;
    padXbStandalonePlay = false;
    syncPadXbStandalonePlayUi();
    $("#pad-inner")?.classList.remove("is-active");
    $("#pad-xb-home")?.setAttribute("hidden", "");
    hidePadXbCoursePage();
    $("#pad-inner-placeholder")?.setAttribute("hidden", "");
    $("#pad-home")?.removeAttribute("hidden");
    schedulePersist();
  }

  function renderPadXbSubjects() {
    const nav = $("#pad-xb-subjects");
    if (!nav) return;
    nav.innerHTML = PAD_XB_SUBJECTS.map(
      (subject) =>
        `<button type="button" class="xb-pad-home__subject${
          subject === padXbSubject ? " is-active" : ""
        }" data-pad-xb-subject="${escapeAttr(subject)}">${escapeAttr(subject)}</button>`
    ).join("");
  }

  function syncPadXbGradeSelect() {
    const select = $("#pad-xb-grade");
    if (!select) return;
    if (!PAD_XB_GRADES.includes(padXbGrade)) padXbGrade = "七年级";
    select.value = padXbGrade;
  }

  function syncPadXbResourceSourceUI() {
    $$("#pad-xb-resource-sources [data-pad-xb-source]").forEach((btn) => {
      const selected = btn.dataset.padXbSource === padXbResourceSource;
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-selected", String(selected));
    });
    $("#pad-xb-course-grid")?.setAttribute("aria-labelledby", `pad-xb-source-${padXbResourceSource}`);
  }

  function resetPadXbListScroll() {
    padXbListScrollTop = 0;
    const grid = $("#pad-xb-course-grid");
    if (grid) grid.scrollTop = 0;
  }

  function openPadXbHomeFresh() {
    padXbResourceSource = "teacher";
    padXbSearchOpen = false;
    padXbSearchQuery = "";
    resetPadXbListScroll();
    openPadModule("xiaoben");
  }

  function renderPadXbCourses() {
    const grid = $("#pad-xb-course-grid");
    const empty = $("#pad-xb-empty");
    const query = String(padXbSearchQuery || "").trim().toLowerCase();
    const sourceLabel = padXbResourceSource === "teacher" ? "教师资源" : "学校资源";
    let list = padXbCoursesFor(padXbSubject, padXbGrade);
    if (padXbSearchOpen && query) {
      list = list.filter((course) => String(course.title || "").toLowerCase().includes(query));
    }
    if (!grid) return;
    if (!list.length) {
      grid.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        const tip = empty.querySelector("p");
        if (tip) {
          tip.textContent =
            padXbSearchOpen && query ? "未找到相关资源包" : `暂无${sourceLabel}`;
        }
      }
      return;
    }
    if (empty) {
      empty.hidden = true;
      const tip = empty.querySelector("p");
      if (tip) tip.textContent = `暂无${sourceLabel}`;
    }
    grid.innerHTML = list
      .map((course, index) => {
        const ratio =
          course.total > 0
            ? Math.min(100, Math.round((course.learned / course.total) * 100))
            : 0;
        const cover =
          course.cover || "./assets/pad/covers/cover-school-1.svg";
        const pin =
          padXbResourceSource === "school" && padXbSubject === PAD_XB_SUBJECTS[0] && padXbGrade === "七年级" && index === 0
            ? `<span class="proto-diff-pin proto-diff-pin--cover" data-diff-pin="pad-course-list" role="button" tabindex="0" title="查看此处改动说明">改</span>`
            : "";
        return `<button type="button" class="xb-pad-course" data-pad-xb-course="${escapeAttr(
          course.id
        )}">
          <div class="xb-pad-course__cover">
            <img class="xb-pad-course__cover-img" src="${escapeAttr(cover)}" alt="" />
            ${pin}
          </div>
          <div class="xb-pad-course__body">
            <span class="xb-pad-course__title">${escapeAttr(course.title)}</span>
            <div class="xb-pad-course__progress">
              <span class="xb-pad-course__progress-text">已学：${course.learned}/${
          course.total
        } 份</span>
              <span class="xb-pad-course__bar"><span class="xb-pad-course__bar-fill" style="width:${ratio}%"></span></span>
            </div>
          </div>
        </button>`;
      })
      .join("");
    grid.scrollTop = padXbListScrollTop;
  }

  function renderPadXbHome() {
    syncPadXbGradeSelect();
    syncPadXbHomeSearchUI();
    renderPadXbSubjects();
    syncPadXbResourceSourceUI();
    renderPadXbCourses();
  }

  function resetPadXbHomeworkState() {
    padXbHwStep = 0;
    padXbHwStatus = "unsubmitted";
    padXbFocusLesson = "l1";
    renderPadXbHwCard();
    renderPadXbCourseCatalog();
  }

  function getPadXbPaperCatalogAction() {
    if (padXbHwStatus === "pending") {
      return { label: "去批改", kind: "grade" };
    }
    if (padXbHwStatus === "graded") {
      return { label: "查看报告", kind: "report" };
    }
    return { label: "去提交", kind: "answer" };
  }

  function openPadModule(kind) {
    state.padPage = kind;
    padXbCourseId = null;
    if (kind !== "teacher-inbox") {
      padXbTeacherInboxId = null;
      padXbPlaceDirId = null;
      padXbFromTeacherInbox = false;
      padXbStandalonePlay = false;
      syncPadXbStandalonePlayUi();
    }
    if (kind !== "xiaoben") {
      padXbSearchOpen = false;
      padXbSearchQuery = "";
    }
    resetPadXbHomeworkState();
    $("#pad-home")?.setAttribute("hidden", "");
    const inner = $("#pad-inner");
    if (!inner) return;
    inner.classList.add("is-active");

    const xbHome = $("#pad-xb-home");
    const placeholder = $("#pad-inner-placeholder");
    hidePadXbCoursePage();

    if (kind === "xiaoben") {
      placeholder?.setAttribute("hidden", "");
      xbHome?.removeAttribute("hidden");
      renderPadXbHome();
      schedulePersist();
      return;
    }

    xbHome?.setAttribute("hidden", "");
    placeholder?.removeAttribute("hidden");
    $("#pad-inner-title").textContent = "精选资源";
    $("#pad-inner-desc").textContent =
      "由原「资源中心」改名。小节/章节等内容结构不变，本迭代主要为入口更名。";
    schedulePersist();
  }

  const PAD_XB_LESSONS = [
    {
      id: "l1",
      status: "done",
      statusLabel: "已学完",
      title: "第1节 wmv：儿童歌曲 - 小龙人",
      meta: "总时长:1分7秒",
      papers: [
        {
          title: "2026-10-14 【验证公式图片压缩】数学试卷04",
          mode: "button",
          label: "查看报告",
          kind: "report",
        },
      ],
      wares: [{ title: "《第一组 感受自然》试卷(学生用卷)(2)", action: "去学习" }],
      card: {
        status: "已批改",
        statusTone: "success",
        title: "2026-10-14 【验证公式图片压缩】...",
        time: "提交时间: 2026年10月16日 10:59",
        mark: "4分",
        actions: [
          { label: "报告", kind: "report" },
          { label: "查看", kind: "view" },
        ],
      },
    },
    {
      id: "l2",
      status: "learning",
      statusLabel: "学习中",
      title: "第2节 wmv：儿童歌曲 - 小龙人",
      metaHtml: "上次已看至:<em>0分3秒</em>/1分7秒 | 累计时长:0分3秒",
      papers: [
        {
          title: "2026-10-14 【验证公式图片压缩】数学试卷04",
          mode: "text",
          label: "待批改",
        },
      ],
      wares: [],
      card: {
        status: "待批改",
        statusTone: "success",
        title: "2026-10-14 【验证公式图片压缩】...",
        time: "提交时间: 2026年10月16日 11:01",
        mark: "3分",
        action: "去批改",
        actionKind: "grade",
      },
    },
    {
      id: "l3",
      status: "todo",
      statusLabel: "待学习",
      title: "第3节 预习报告第3题",
      meta: "总时长:4秒",
      papers: [
        {
          title: "验证错题挑题重组题干完整性",
          mode: "button",
          label: "去提交",
          kind: "answer",
        },
      ],
      wares: [],
      card: {
        status: "未提交",
        statusTone: "danger",
        title: "验证错题挑题重组题干完整性",
        time: "提交时间: --",
        percent: "--%",
        action: "答题",
        actionKind: "answer",
      },
    },
  ];

  const PAD_XB_HW_STEPS = [
    { src: "./assets/pad/ref-hw-q1.png", alt: "题目1", next: true, prev: false },
    { src: "./assets/pad/ref-hw-q2.png", alt: "题目2", next: true, prev: true },
    { src: "./assets/pad/ref-hw-q3.png", alt: "题目3", next: true, prev: true, submit: true },
    { src: "./assets/pad/ref-hw-submitted.png", alt: "题目提交后", next: false, prev: false, done: true },
  ];

  /**
   * 方案B目录：
   * - video + attach[]：视频课时，其下挂配套试卷/课件
   * - paper / ware（顶层）：独立小节（本小节只有试卷或只有课件）
   */
  const PAD_XB_B_UNITS = [
    {
      title: "第1章 一次函数基础知识学习",
      items: [
        {
          id: "b-w1",
          type: "ware",
          standalone: true,
          status: "done",
          statusLabel: "已查看",
          title: "第1节 一次函数与正比例函数——基础知识梳理",
          actionLabel: "去学习",
          previewUrl: "./assets/courseware/yi-ci-zhengbili.pdf",
          fileUrl: "./assets/courseware/yi-ci-zhengbili.pptx",
        },
        {
          id: "b-w2",
          type: "ware",
          standalone: true,
          status: "todo",
          statusLabel: "待学习",
          title: "第2节 一次函数的图象与绘制方法",
          actionLabel: "去学习",
        },
      ],
    },
    {
      title: "第2章 一次函数专项巩固练习",
      items: [
        {
          id: "b-p1",
          type: "paper",
          standalone: true,
          statusLabel: "待学习",
          title: "第1节 一次函数基础概念与性质——达标测试",
          actionLabel: "答题",
          actionKind: "answer",
          card: {
            status: "未提交",
            statusTone: "danger",
            title: "一次函数基础概念与性质——达标测试",
            time: "提交时间: --",
            percent: "--%",
            action: "答题",
            actionKind: "answer",
          },
        },
        {
          id: "b-p2",
          type: "paper",
          standalone: true,
          statusLabel: "待学习",
          title: "第2节 一次函数图象与系数关系——专项练习",
          actionLabel: "答题",
          actionKind: "answer",
          card: {
            status: "未提交",
            statusTone: "danger",
            title: "一次函数图象与系数关系——专项练习",
            time: "提交时间: --",
            percent: "--%",
            action: "答题",
            actionKind: "answer",
          },
        },
      ],
    },
    {
      title: "第3章 一次函数综合应用与提升",
      items: [
        {
          id: "b-v1",
          type: "video",
          status: "done",
          statusLabel: "已学完",
          title: "第1节 一次函数解析式的典型例题精讲",
          meta: "总时长:22分50秒",
          attach: [
            {
              id: "b-p3",
              type: "paper",
              title: "一次函数解析式综合应用——能力提升测试",
              actionLabel: "查看报告",
              actionKind: "report",
              card: {
                status: "已批改",
                statusTone: "success",
                title: "一次函数解析式综合应用——能力提升测试",
                time: "提交时间: 2026年10月16日 10:59",
                mark: "4分",
                action: "查看报告",
                actionKind: "report",
              },
            },
            {
              id: "b-w3",
              type: "ware",
              title: "一次函数解析式的求解方法与解题技巧",
              actionLabel: "去学习",
              status: "done",
              statusLabel: "已查看",
            },
          ],
        },
        {
          id: "b-v2",
          type: "video",
          status: "learning",
          statusLabel: "学习中",
          title: "第2节 一次函数在实际生活中的应用",
          metaHtml: "上次已看至:<em>3分12秒</em>/15分38秒 | 累计时长:3分12秒",
          attach: [
            {
              id: "b-p4",
              type: "paper",
              title: "一次函数实际应用——专项巩固练习",
              actionLabel: "去批改",
              actionKind: "grade",
              card: {
                status: "待批改",
                statusTone: "muted",
                title: "一次函数实际应用——专项巩固练习",
                time: "提交时间: 2026年10月16日 11:01",
                action: "去批改",
                actionKind: "grade",
              },
            },
            {
              id: "b-w4",
              type: "ware",
              title: "一次函数实际应用题——建模方法与例题解析",
              actionLabel: "去学习",
              status: "todo",
              statusLabel: "待学习",
            },
          ],
        },
      ],
    },
  ];

  // 全体学生演示包不按目录组织，保留原有资源及配套资源、学习状态和动作。
  function isPadFlatDemoPack(course) {
    return course?.id === "tpub-demo-all";
  }

  function stripDemoSectionPrefix(title) {
    return String(title || "").replace(/^第[一二三四五六七八九十\d]+节\s*/, "");
  }

  function padDemoFlatItems() {
    return PAD_XB_B_UNITS.flatMap((unit) => unit.items || []).map((item) => ({
      ...item,
      title: stripDemoSectionPrefix(item.title),
    }));
  }

  function walkPadXbBItems(visitor) {
    const course = findPadXbCourse(padXbCourseId);
    const units = course?.teacherPack
      ? [{ items: course.resources || [] }]
      : isPadFlatDemoPack(course) ? [{ items: padDemoFlatItems() }] : PAD_XB_B_UNITS;
    for (const unit of units) {
      for (const item of unit.items || []) {
        if (visitor(item, null) === false) return;
        for (const child of item.attach || []) {
          if (visitor(child, item) === false) return;
        }
      }
    }
  }

  function findPadXbBItem(itemId) {
    let found = null;
    walkPadXbBItems((item, parent) => {
      if (item.id === itemId) {
        found = { ...item, parentId: parent?.id || null, isAttach: !!parent };
        return false;
      }
      return undefined;
    });
    return found;
  }

  function isPadXbSchemeC() {
    return padXbCourseScheme === "c";
  }

  function getPadXbPaperActionKind(item) {
    const data = item?.card || {};
    if (data.actions?.some((act) => act.kind === "report")) return "report";
    return data.actionKind || item?.actionKind || "answer";
  }

  function renderPadXbBPaperActions(item) {
    if (isPadXbSchemeC()) return "";
    const data = item.card || {};
    // 可查看报告时只保留一个「查看报告」按钮
    if (data.actions?.length) {
      const hasReport = data.actions.some((act) => act.kind === "report");
      if (hasReport) {
        return `<button type="button" class="xb-pad-course-b__item-action is-btn" data-pad-hw-action="report">查看报告</button>`;
      }
      return `<div class="xb-pad-course-b__paper-actions">${data.actions
        .map(
          (act) =>
            `<button type="button" class="xb-pad-course-b__item-action is-btn" data-pad-hw-action="${escapeAttr(
              act.kind
            )}">${escapeAttr(act.label)}</button>`
        )
        .join("")}</div>`;
    }
    const kind = data.actionKind || item.actionKind || "answer";
    const label =
      kind === "report"
        ? "查看报告"
        : data.action || item.actionLabel || "去提交";
    return `<button type="button" class="xb-pad-course-b__item-action is-btn" data-pad-hw-action="${escapeAttr(
      kind
    )}">${escapeAttr(label)}</button>`;
  }

  /** 方案C：名称后印章式状态 */
  function renderPadXbCState(_typeLabel, status, statusLabel, tone) {
    if (!statusLabel) return "";
    const kind = tone
      ? tone
      : status === "learning"
        ? "learning"
        : status === "todo"
          ? "todo"
          : status === "done"
            ? "done"
            : "done";
    return `<span class="xb-pad-course-b__chip is-${escapeAttr(kind)}" aria-label="${escapeAttr(
      statusLabel
    )}"><span class="xb-pad-course-b__chip-inner">${escapeAttr(statusLabel)}</span></span>`;
  }

  function renderPadXbCPaperMeta(item) {
    const data = item.card || {};
    const chip = renderPadXbCState(
      "试卷",
      null,
      data.status || item.statusLabel || "",
      data.statusTone || "danger"
    );
    const score = data.mark
      ? `<span class="xb-pad-course-b__score-chip"><span class="xb-pad-course-b__chip-inner">${escapeAttr(
          data.mark
        )}</span></span>`
      : "";
    return `${chip}${score}`;
  }

  function renderPadXbCWareState(item) {
    const status = item.status || (item.statusLabel === "已查看" || item.statusLabel === "已学完" ? "done" : "todo");
    const label = item.statusLabel || (status === "done" ? "已查看" : "待学习");
    return renderPadXbCState("课件", status, label);
  }

  /** 试卷信息直接呈现在目录行（不再中转） */
  function renderPadXbBPaperRow(item, variant) {
    const data = item.card || {};
    const current = item.id === padXbBFocusId ? " is-current" : "";
    const mark =
      !isPadXbSchemeC() && data.mark
        ? `<span class="xb-pad-course-b__paper-mark">${escapeAttr(data.mark)}</span>`
        : "";
    const actionKind = getPadXbPaperActionKind(item);
    const cAttrs = isPadXbSchemeC()
      ? ` data-pad-b-open-paper="${escapeAttr(actionKind)}" role="button" tabindex="0"`
      : "";
    const nameMeta = isPadXbSchemeC() ? renderPadXbCPaperMeta(item) : "";
    const right = isPadXbSchemeC() ? "" : `${mark}${renderPadXbBPaperActions(item)}`;
    const isStandalone = variant === "standalone";
    return `<div class="xb-pad-course-b__item xb-pad-course-b__item--${variant} xb-pad-course-b__paper${current}" data-pad-b-item="${escapeAttr(
      item.id
    )}"${cAttrs}>
      ${renderPadXbBTypeIcon(item, { prominent: isStandalone })}
      <div class="xb-pad-course-b__item-main">
        <div class="xb-pad-course-b__item-row">
          <span class="xb-pad-course-b__item-name">${escapeAttr(item.title || data.title || "")}</span>
          ${nameMeta}
        </div>
        ${
          data.time
            ? `<div class="xb-pad-course-b__item-sub">${escapeAttr(data.time)}</div>`
            : ""
        }
      </div>
      ${right}
    </div>`;
  }

  function renderPadXbBStatusBadge(status, statusLabel) {
    if (!statusLabel) return "";
    const badgeClass =
      status === "learning"
        ? "xb-pad-course-lesson__badge xb-pad-course-lesson__badge--learning"
        : status === "todo"
          ? "xb-pad-course-lesson__badge xb-pad-course-lesson__badge--todo"
          : status === "done"
            ? "xb-pad-course-lesson__badge xb-pad-course-lesson__badge--done"
            : "xb-pad-course-lesson__badge";
    return `<span class="${badgeClass}">${escapeAttr(statusLabel)}</span>`;
  }

  function renderPadXbBTypeIcon(item, options = {}) {
    const source = typeof item === "string" ? { type: item } : item || {};
    const key = padXbPlaceIconKey(source);
    const prominent = !!options.prominent;
    const wrapClass = `xb-pad-course-b__ico xb-pad-course-b__ico--${key}${prominent ? " is-prominent" : ""}`;
    return `<span class="${wrapClass}" aria-hidden="true">${padXbPlaceFileIcon(key)}</span>`;
  }

  /** 视频课时：整卡外框；上视频标题，下分隔后放配套资源 */
  function renderPadXbBVideoBlock(item) {
    const hasAttach = (item.attach || []).length > 0;
    const videoCurrent = item.id === padXbBFocusId && padXbBPlayMode ? " is-current" : "";
    const sub = item.metaHtml || escapeAttr(item.meta || "");
    const attachHtml = (item.attach || []).map((child) => renderPadXbBAttachRow(child)).join("");
    const statusNearName = isPadXbSchemeC()
      ? renderPadXbCState(null, item.status, item.statusLabel)
      : renderPadXbBStatusBadge(item.status, item.statusLabel);
    const learnBtn = `<span class="xb-pad-course-b__item-action is-btn">${escapeAttr(item.actionLabel || "去学习")}</span>`;
    return `<div class="xb-pad-course-b__lesson${hasAttach ? " has-attach" : ""}${videoCurrent}">
      <button type="button" class="xb-pad-course-b__item xb-pad-course-b__item--lesson${videoCurrent}" data-pad-b-open-video="${escapeAttr(
        item.id
      )}">
        ${renderPadXbBTypeIcon(item)}
        <div class="xb-pad-course-b__item-main">
          <div class="xb-pad-course-b__item-row">
            ${isPadXbSchemeC() ? "" : statusNearName}
            <span class="xb-pad-course-b__item-name">${escapeAttr(item.title || "")}</span>
            ${isPadXbSchemeC() ? statusNearName : ""}
          </div>
          ${sub ? `<div class="xb-pad-course-b__item-sub">${sub}</div>` : ""}
        </div>
        ${learnBtn}
      </button>
      ${attachHtml ? `<div class="xb-pad-course-b__attach">${attachHtml}</div>` : ""}
    </div>`;
  }

  /** 视频配套：试卷展示状态信息；课件点击直达预览 */
  function renderPadXbBAttachRow(item) {
    if (item.type === "paper") return renderPadXbBPaperRow(item, "attach");
    const nameMeta = isPadXbSchemeC() ? renderPadXbCWareState(item) : "";
    const right = `<span class="xb-pad-course-b__item-action is-btn">去学习</span>`;
    return `<button type="button" class="xb-pad-course-b__item xb-pad-course-b__item--attach" data-pad-b-open-ware="${escapeAttr(
      item.id
    )}">
      ${renderPadXbBTypeIcon(item)}
      <div class="xb-pad-course-b__item-main">
        <div class="xb-pad-course-b__item-row">
          <span class="xb-pad-course-b__item-name">${escapeAttr(item.title || "")}</span>
          ${nameMeta}
        </div>
      </div>
      ${right}
    </button>`;
  }

  /** 独立试卷/课件课时 */
  function renderPadXbBStandaloneItem(item) {
    if (item.type === "paper") return renderPadXbBPaperRow(item, "standalone");
    const nameMeta = isPadXbSchemeC() ? renderPadXbCWareState(item) : "";
    const right = `<span class="xb-pad-course-b__item-action is-btn">${escapeAttr(item.actionLabel || "去学习")}</span>`;
    return `<button type="button" class="xb-pad-course-b__item xb-pad-course-b__item--standalone" data-pad-b-open-ware="${escapeAttr(
      item.id
    )}">
      ${renderPadXbBTypeIcon(item, { prominent: true })}
      <div class="xb-pad-course-b__item-main">
        <div class="xb-pad-course-b__item-row">
          <span class="xb-pad-course-b__item-name">${escapeAttr(item.title || "")}</span>
          ${nameMeta}
        </div>
      </div>
      ${right}
    </button>`;
  }

  function renderPadXbBTopItem(item) {
    if (item.type === "video") return renderPadXbBVideoBlock(item);
    return renderPadXbBStandaloneItem(item);
  }

  function renderPadXbBCatalogHtml() {
    const course = findPadXbCourse(padXbCourseId);
    const html = course?.teacherPack
      ? (course.resources || []).map(renderPadXbBTopItem).join("")
      : isPadFlatDemoPack(course)
        ? padDemoFlatItems().map(renderPadXbBTopItem).join("")
        : PAD_XB_B_UNITS.map(
          (unit) =>
            `<div class="xb-pad-course-b__unit">${escapeAttr(unit.title)}</div>${(unit.items || [])
              .map(renderPadXbBTopItem)
              .join("")}`
        ).join("");
    return padXbAdaptUiHtml(html);
  }

  function renderPadXbBCatalog() {
    const course = findPadXbCourse(padXbCourseId);
    const html = renderPadXbBCatalogHtml();
    const listEl = padXbSchemeEl("catalog");
    if (listEl) {
      listEl.innerHTML = html;
      listEl.parentElement?.classList.toggle("is-teacher-pack", !!course?.teacherPack);
    }
    const episodeList = padXbSchemeEl("episode-list");
    if (episodeList) episodeList.innerHTML = html;
  }

  function setPadXbBEpisodeSheet(open) {
    const sheet = padXbSchemeEl("episode-sheet");
    if (!sheet) return;
    sheet.hidden = !open;
  }

  function exitPadXbBVideoPlay() {
    if (padXbStandalonePlay && padXbFromTeacherInbox && padXbTeacherInboxId) {
      padXbBPlayMode = false;
      padXbStandalonePlay = false;
      setPadXbBEpisodeSheet(false);
      const exitBtn = padXbSchemeEl("exit-play");
      if (exitBtn) exitBtn.textContent = "返回目录";
      syncPadXbStandalonePlayUi();
      openPadXbTeacherInbox(padXbTeacherInboxId);
      return;
    }
    padXbBPlayMode = false;
    padXbStandalonePlay = false;
    setPadXbBEpisodeSheet(false);
    const browse = padXbSchemeEl("browse");
    const player = padXbSchemeEl("player");
    if (browse) browse.hidden = false;
    if (player) player.hidden = true;
    padXbSchemeEl("main")?.classList.remove("is-playing");
    const exitBtn = padXbSchemeEl("exit-play");
    if (exitBtn) exitBtn.textContent = "返回目录";
    syncPadXbStandalonePlayUi();
    renderPadXbBCatalog();
    schedulePersist();
  }

  function enterPadXbBVideoPlay(itemId) {
    const item = findPadXbBItem(itemId);
    if (!item || item.type !== "video") return;
    padXbBFocusId = item.id;
    padXbBPlayMode = true;
    setPadXbBEpisodeSheet(false);
    openPadXbVideoPlay();
  }

  function padXbCourseDetailTitle(course) {
    if (course?.teacherPack && course.subject && course.title) return `${course.subject}·${course.title}`;
    return course?.title || "自适应学习2";
  }

  function renderPadXbCoursePageB(course) {
    const title = padXbCourseDetailTitle(course);
    const titleEl = padXbSchemeEl("title");
    const metaEl = padXbSchemeEl("meta");
    if (titleEl) titleEl.textContent = title;
    if (metaEl) metaEl.hidden = true;
    if (padXbBFocusId && !findPadXbBItem(padXbBFocusId)) padXbBFocusId = null;
    padXbBPlayMode = false;
    setPadXbBEpisodeSheet(false);
    const browse = padXbSchemeEl("browse");
    const player = padXbSchemeEl("player");
    if (browse) browse.hidden = false;
    if (player) player.hidden = true;
    padXbSchemeEl("main")?.classList.remove("is-playing");
    renderPadXbBCatalog();
    syncPadSchemeSwitchUI();
  }

  const PAD_XB_HW_CARD = {
    unsubmitted: {
      status: "未提交",
      statusTone: "danger",
      title: "2026-10-14 【验证公式图片压缩】...",
      time: "提交时间: --",
      percent: "--%",
      action: "答题",
      actionKind: "answer",
    },
    pending: {
      status: "待批改",
      statusTone: "muted",
      title: "2026-10-14 【验证公式图片压缩】...",
      time: "提交时间: 2026年10月15日 17:11",
      mark: "4分",
      action: "去批改",
      actionKind: "grade",
    },
    graded: {
      status: "已批改",
      statusTone: "success",
      title: "2026-10-14 【验证公式图片压缩】...",
      time: "提交时间: 2026年10月15日 17:11",
      mark: "33分",
      actions: [
        { label: "报告", kind: "report" },
        { label: "查看", kind: "view" },
      ],
    },
  };

  function padXbClockIcon() {
    return `<span class="xb-pad-course-lesson__clock" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="13" height="13">
        <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.3" />
        <path d="M8 4.5V8l2.4 1.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
      </svg>
    </span>`;
  }

  function padXbLockIcon() {
    return `<span class="xb-pad-course-lesson__lock" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="14" height="14">
        <rect x="3.5" y="7" width="9" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3" />
        <path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
      </svg>
    </span>`;
  }

  function getPadXbFocusLesson() {
    return PAD_XB_LESSONS.find((item) => item.id === padXbFocusLesson) || PAD_XB_LESSONS[0];
  }

  function renderPadXbLessonBlock(lesson) {
    const learning = lesson.status === "learning";
    const todo = lesson.status === "todo";
    const done = lesson.status === "done";
    const badgeClass = learning
      ? "xb-pad-course-lesson__badge xb-pad-course-lesson__badge--learning"
      : todo
        ? "xb-pad-course-lesson__badge xb-pad-course-lesson__badge--todo"
        : done
          ? "xb-pad-course-lesson__badge xb-pad-course-lesson__badge--done"
          : "xb-pad-course-lesson__badge";
    const metaHtml = lesson.metaHtml || escapeAttr(lesson.meta || "");
    const papers = (lesson.papers || [])
      .map((paper) => {
        const actionHtml =
          paper.mode === "text"
            ? `<span class="xb-pad-course-resource__plain">${escapeAttr(paper.label || "")}</span>`
            : `<button type="button" class="xb-pad-course-resource__action" data-pad-hw-action="${escapeAttr(
                paper.kind || "answer"
              )}">${escapeAttr(paper.label || "")}</button>`;
        return `<div class="xb-pad-course-resource">
          <div class="xb-pad-course-resource__main">
            <span class="xb-pad-course-resource__title">${escapeAttr(paper.title)}</span>
            <span class="xb-pad-course-resource__tag">试卷</span>
          </div>
          ${actionHtml}
        </div>`;
      })
      .join("");
    const wares = (lesson.wares || [])
      .map(
        (ware) => `<div class="xb-pad-course-resource" data-pad-open-ware="1">
          <div class="xb-pad-course-resource__main">
            <span class="xb-pad-course-resource__title">${escapeAttr(ware.title)}</span>
            <span class="xb-pad-course-resource__tag">课件</span>
          </div>
          <button type="button" class="xb-pad-course-resource__action" data-pad-open-ware="1">${escapeAttr(
            ware.action || "去学习"
          )}</button>
        </div>`
      )
      .join("");
    return `<div class="xb-pad-course-block${
      lesson.id === padXbFocusLesson ? " is-current" : ""
    }" data-pad-focus="${escapeAttr(lesson.id)}">
      <div class="xb-pad-course-lesson${learning ? " is-learning" : ""}${todo ? " is-todo" : ""}${
        done ? " is-done" : ""
      }">
        <div class="xb-pad-course-lesson__main">
          <div class="xb-pad-course-lesson__row">
            <span class="${badgeClass}">${escapeAttr(lesson.statusLabel || "")}</span>
            <span class="xb-pad-course-lesson__name">${escapeAttr(lesson.title)}</span>
          </div>
          <div class="xb-pad-course-lesson__sub">
            ${padXbClockIcon()}
            <span>${metaHtml}</span>
          </div>
        </div>
        <button type="button" class="xb-pad-course-resource__action" data-pad-resource-action="去学习">去学习</button>
      </div>
      ${papers}
      ${wares}
    </div>`;
  }

  function renderPadXbTeacherSchemeAItem(item) {
    if (item.type === "paper") {
      const data = item.card || {};
      const kind = data.actionKind || item.actionKind || "answer";
      const label = data.action || item.actionLabel || "答题";
      const mark = data.mark
        ? `<span class="xb-pad-course-resource__score">${escapeAttr(data.mark)}</span>`
        : "";
      return `<div class="xb-pad-course-resource">
        <div class="xb-pad-course-resource__main">
          <span class="xb-pad-course-resource__title">${escapeAttr(item.title || "")}</span>
          <span class="xb-pad-course-resource__tag">试卷</span>
        </div>
        ${mark}
        <button type="button" class="xb-pad-course-resource__action" data-pad-hw-action="${escapeAttr(
          kind
        )}">${escapeAttr(label)}</button>
      </div>`;
    }
    const tag = item.type === "video" ? "视频" : "课件";
    const actionAttr =
      item.type === "ware" ? ` data-pad-open-ware="1"` : ` data-pad-resource-action="去学习"`;
    return `<div class="xb-pad-course-resource">
      <div class="xb-pad-course-resource__main">
        <span class="xb-pad-course-resource__title">${escapeAttr(item.title || "")}</span>
        <span class="xb-pad-course-resource__tag">${tag}</span>
      </div>
      <button type="button" class="xb-pad-course-resource__action"${actionAttr}>去学习</button>
    </div>`;
  }

  function renderPadXbCourseCatalog() {
    const listEl = $("#pad-xb-course-catalog");
    if (!listEl) return;
    const course = findPadXbCourse(padXbCourseId);
    listEl.parentElement?.classList.toggle("is-teacher-pack", !!course?.teacherPack);
    if (course?.teacherPack) {
      listEl.innerHTML = (course.resources || []).map(renderPadXbTeacherSchemeAItem).join("");
      return;
    }
    if (isPadFlatDemoPack(course)) {
      listEl.innerHTML = PAD_XB_LESSONS.map((lesson) =>
        renderPadXbLessonBlock({ ...lesson, title: stripDemoSectionPrefix(lesson.title) })
      ).join("");
      return;
    }
    listEl.innerHTML = `<div class="xb-pad-course-catalog__unit">第1章 默认单元</div>${PAD_XB_LESSONS.map(
      renderPadXbLessonBlock
    ).join("")}`;
  }

  function setPadXbFocusLesson(lessonId) {
    if (!PAD_XB_LESSONS.some((item) => item.id === lessonId)) return;
    padXbFocusLesson = lessonId;
    $$("[data-pad-focus]").forEach((el) => {
      el.classList.toggle("is-current", el.dataset.padFocus === lessonId);
    });
    renderPadXbHwCard();
  }

  function renderPadXbCoursePage(course) {
    const title = padXbCourseDetailTitle(course);
    const rawLastLesson = course?.lastLesson || "第2节 一次函数在实际生活中的应用";
    const lastLesson = isPadFlatDemoPack(course) ? stripDemoSectionPrefix(rawLastLesson) : rawLastLesson;
    const titleEl = $("#pad-xb-course-title");
    const metaEl = $("#pad-xb-course-meta");
    const lastEl = $("#pad-xb-course-last");
    if (titleEl) titleEl.textContent = title;
    if (metaEl) metaEl.hidden = true;
    const showRecent = !course?.teacherPack || !!course.lastLesson;
    const continueBtn = $("#pad-xb-course-continue");
    if (lastEl) {
      lastEl.hidden = !showRecent;
      if (showRecent) lastEl.textContent = `最近学习到：${course?.teacherPack ? course.lastLesson : lastLesson}`;
    }
    if (continueBtn) continueBtn.hidden = !showRecent;
    renderPadXbCourseCatalog();
  }

  function ensurePadXbCourseId() {
    if (padXbCourseId) return true;
    const fallback = findPadXbCourse("yu-1") || findPadXbCourse((PAD_XB_COURSES["语文"] || [])[0]?.id);
    if (fallback) {
      padXbCourseId = fallback.id;
      return true;
    }
    showToast("未找到资源");
    return false;
  }

  function openPadXbCourse(courseId, options = {}) {
    const course = findPadXbCourse(courseId);
    if (!course) {
      showToast("未找到资源");
      return;
    }
    if (course.teacherPack && !options.allowTeacherCatalog) {
      openPadXbTeacherInbox(course.id, { root: true });
      return;
    }
    padXbCourseId = course.id;
    if (options.fromTeacherInbox) {
      padXbFromTeacherInbox = true;
      padXbTeacherInboxId = options.teacherInboxId || padXbTeacherInboxId || null;
    } else {
      padXbFromTeacherInbox = false;
      padXbTeacherInboxId = null;
      padXbPlaceDirId = null;
    }
    padXbStandalonePlay = false;
    syncPadXbStandalonePlayUi();
    state.padPage = "course-detail";
    $("#pad-home")?.setAttribute("hidden", "");
    $("#pad-inner-placeholder")?.setAttribute("hidden", "");
    $("#pad-xb-home")?.setAttribute("hidden", "");
    $("#pad-xb-teacher-inbox")?.setAttribute("hidden", "");
    hidePadXbOverlayPages();
    setPadPortrait(false);
    const inner = $("#pad-inner");
    inner?.classList.add("is-active");
    $("#pad-xb-course")?.setAttribute("hidden", "");
    $("#pad-xb-course-b")?.setAttribute("hidden", "");
    $("#pad-xb-course-c")?.setAttribute("hidden", "");
    syncPadSchemeSwitchUI();
    if (isPadXbCatalogScheme()) {
      renderPadXbCoursePageB(course);
      padXbSchemeRoot()?.removeAttribute("hidden");
    } else {
      renderPadXbCoursePage(course);
      renderPadXbHwCard();
      setPadCourseTab(options.tab || "notes");
      $("#pad-xb-course")?.removeAttribute("hidden");
    }
    schedulePersist();
  }

  function resolvePadXbWarePreviewUrl(_wareId) {
    return "";
  }

  function syncPadXbWarePage(wareId) {
    const page = $("#pad-xb-ware");
    if (!page) return;
    const previewUrl = resolvePadXbWarePreviewUrl(wareId);
    const img = page.querySelector(".xb-pad-ware-page__img");
    const frame = page.querySelector(".xb-pad-ware-page__frame");
    const hit = findPadXbBItem(wareId || padXbBFocusId);
    const title = hit?.title || "课件预览";
    if (previewUrl && frame) {
      frame.hidden = false;
      frame.src = previewUrl;
      frame.title = title;
      if (img) img.hidden = true;
      page.classList.add("is-pdf");
      return;
    }
    if (frame) {
      frame.hidden = true;
      frame.removeAttribute("src");
    }
    if (img) {
      img.hidden = false;
      img.alt = title;
    }
    page.classList.remove("is-pdf");
  }

  function openPadXbCourseware() {
    if (!preparePadXbInnerPage("course-ware", false)) return;
    syncPadXbWarePage(padXbBFocusId);
    $("#pad-xb-ware")?.removeAttribute("hidden");
    schedulePersist();
  }

  function backPadXbCourseware() {
    returnPadXbToTeacherInboxOrCourse(isPadXbCatalogScheme() ? "notes" : "ware");
  }

  function openPadXbVideoPlay() {
    if (!preparePadXbInnerPage("course-video", false)) return;
    const page = $("#pad-xb-video");
    const img = page?.querySelector(".xb-pad-ware-page__img");
    const hit = findPadXbBItem(padXbBFocusId);
    if (img) img.alt = hit?.title || "视频播放";
    page?.removeAttribute("hidden");
    schedulePersist();
  }

  function backPadXbVideoPlay() {
    $("#pad-xb-video")?.setAttribute("hidden", "");
    $("#pad-xb-video-notes")?.setAttribute("hidden", "");
    if (padXbStandalonePlay && padXbFromTeacherInbox && padXbTeacherInboxId) {
      padXbStandalonePlay = false;
      padXbBPlayMode = false;
      syncPadXbStandalonePlayUi();
      openPadXbTeacherInbox(padXbTeacherInboxId);
      return;
    }
    padXbStandalonePlay = false;
    padXbBPlayMode = false;
    syncPadXbStandalonePlayUi();
    if (padXbCourseId) {
      openPadXbCourse(padXbCourseId, {
        fromTeacherInbox: padXbFromTeacherInbox,
        teacherInboxId: padXbTeacherInboxId,
        allowTeacherCatalog: true,
      });
      return;
    }
    openPadModule("xiaoben");
  }

  function openPadXbVideoNotes() {
    if (!preparePadXbInnerPage("course-video-notes", false)) return;
    const page = $("#pad-xb-video-notes");
    const img = page?.querySelector(".xb-pad-ware-page__img");
    const hit = findPadXbBItem(padXbBFocusId);
    if (img) img.alt = `${hit?.title || "视频"} · 笔记`;
    page?.removeAttribute("hidden");
    schedulePersist();
  }

  function backPadXbVideoNotes() {
    $("#pad-xb-video-notes")?.setAttribute("hidden", "");
    openPadXbVideoPlay();
  }

  function renderPadXbHwCard() {
    const host = $("#pad-xb-hw-card");
    if (!host) return;
    const lesson = getPadXbFocusLesson();
    const data = lesson?.card;
    if (!data) {
      host.innerHTML = "";
      return;
    }
    const status = lesson.id;
    const markHtml = data.mark
      ? `<span class="xb-pad-course-hw-card__mark" aria-hidden="true">${escapeAttr(data.mark)}</span>`
      : "";
    const percentHtml =
      data.percent != null
        ? `<span class="xb-pad-course-hw-card__score">${escapeAttr(data.percent)}</span>`
        : "";
    let actionsHtml = "";
    if (data.actions) {
      actionsHtml = `<div class="xb-pad-course-hw-card__actions">${data.actions
        .map(
          (item) =>
            `<button type="button" class="xb-pad-course-hw-card__ghost" data-pad-hw-action="${escapeAttr(
              item.kind
            )}">${escapeAttr(item.label)}</button>`
        )
        .join("")}</div>`;
    } else if (data.action) {
      actionsHtml = `<button type="button" class="xb-pad-course-hw-card__action" data-pad-hw-action="${escapeAttr(
        data.actionKind || "answer"
      )}">${escapeAttr(data.action)}</button>`;
    }
    host.innerHTML = `<article class="xb-pad-course-hw-card is-${escapeAttr(status)}">
      <div class="xb-pad-course-hw-card__top">
        <div class="xb-pad-course-hw-card__meta">
          <span class="xb-pad-course-hw-card__author">蒋雯</span>
          <span class="xb-pad-course-hw-card__tag">学生自批</span>
        </div>
        <span class="xb-pad-course-hw-card__status is-${escapeAttr(data.statusTone || "danger")}">${escapeAttr(
          data.status
        )}</span>
      </div>
      <div class="xb-pad-course-hw-card__body">
        <div class="xb-pad-course-hw-card__main">
          <div class="xb-pad-course-hw-card__mid">
            <span class="xb-pad-course-hw-card__title">${escapeAttr(data.title)}</span>
            ${percentHtml}
          </div>
          <div class="xb-pad-course-hw-card__time">${escapeAttr(data.time)}</div>
        </div>
        ${markHtml}
      </div>
      <div class="xb-pad-course-hw-card__foot">${actionsHtml}</div>
    </article>`;
  }

  function renderPadXbHwStep() {
    const step = PAD_XB_HW_STEPS[padXbHwStep] || PAD_XB_HW_STEPS[0];
    const img = $("#pad-xb-hw-img");
    const page = $("#pad-xb-hw");
    if (img) {
      img.src = step.src;
      img.alt = step.alt || "作业题目";
    }
    if (page) page.classList.toggle("is-done", !!step.done);
    setPadPortrait(!!step.done);
  }

  function openPadXbHomework(stepIndex = 0) {
    padXbHwStep = Math.max(0, Math.min(Number(stepIndex) || 0, PAD_XB_HW_STEPS.length - 1));
    if (!preparePadXbInnerPage("course-hw", false)) return;
    renderPadXbHwStep();
    $("#pad-xb-hw")?.removeAttribute("hidden");
    schedulePersist();
  }

  function openPadXbHwGrade() {
    if (!preparePadXbInnerPage("course-hw-grade", true)) return;
    $("#pad-xb-hw-grade")?.removeAttribute("hidden");
    schedulePersist();
  }

  function returnPadXbHwTab(nextStatus) {
    if (nextStatus) padXbHwStatus = nextStatus;
    renderPadXbHwCard();
    renderPadXbCourseCatalog();
    if (isPadXbCatalogScheme()) {
      renderPadXbBCatalog();
    }
    returnPadXbToTeacherInboxOrCourse(isPadXbCatalogScheme() ? "notes" : "hw");
  }

  function backPadXbHomework() {
    const step = PAD_XB_HW_STEPS[padXbHwStep] || PAD_XB_HW_STEPS[0];
    if (step.done) {
      returnPadXbHwTab("pending");
      return;
    }
    returnPadXbHwTab();
  }

  function padXbHwNext() {
    if (padXbHwStep >= PAD_XB_HW_STEPS.length - 1) return;
    padXbHwStep += 1;
    renderPadXbHwStep();
    schedulePersist();
  }

  function padXbHwPrev() {
    if (padXbHwStep <= 0) return;
    padXbHwStep -= 1;
    renderPadXbHwStep();
    schedulePersist();
  }

  function padImgPagePos(page, e) {
    if (!page || page.hasAttribute("hidden")) return null;
    const rect = page.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
  }

  function setPadImgPageCursor(page, clickable) {
    if (!page) return;
    page.style.cursor = clickable ? "pointer" : "default";
  }

  function getPadXbHwHotspot(x, y, step) {
    if (step.done) {
      if (y <= 0.1 && x <= 0.35) return "back";
      if (y >= 0.365 && y <= 0.45 && x >= 0.28 && x <= 0.72) return "skip-grade";
      if (y >= 0.295 && y < 0.365 && x >= 0.18 && x <= 0.82) return "self-grade";
      return null;
    }
    if (y <= 0.1 && x <= 0.22) return "back";
    if (y < 0.84) return null;
    if (step.prev && step.next) {
      if (x >= 0.62) return "next";
      if (x >= 0.42) return "prev";
      return null;
    }
    if (step.next && x >= 0.45) return "next";
    return null;
  }

  function getPadXbHwGradeHotspot(x, y) {
    if (y <= 0.1 && x <= 0.35) return "back";
    if (y >= 0.82 && x >= 0.68) return "finish";
    return null;
  }

  function getPadXbWareHotspot(x, y) {
    if (y <= 0.12 && x <= 0.12) return "back";
    return null;
  }

  function getPadXbVideoHotspot(x, y) {
    if (y <= 0.12 && x <= 0.1) return "back";
    if (y <= 0.12 && x >= 0.78) return "notes";
    return null;
  }

  function getPadXbVideoNotesHotspot(x, y) {
    if (y <= 0.12 && x <= 0.12) return "back";
    if (y >= 0.06 && y <= 0.16 && x >= 0.92) return "close";
    return null;
  }

  function handlePadXbVideoClick(e) {
    if (e.target.closest("#pad-xb-video-back")) {
      backPadXbVideoPlay();
      return;
    }
    if (e.target.closest("#pad-xb-video-notes-btn")) {
      openPadXbVideoNotes();
      return;
    }
    const page = $("#pad-xb-video");
    const pos = padImgPagePos(page, e);
    if (!pos) return;
    const hit = getPadXbVideoHotspot(pos.x, pos.y);
    if (hit === "back") backPadXbVideoPlay();
    else if (hit === "notes") openPadXbVideoNotes();
  }

  function handlePadXbVideoMove(e) {
    const page = $("#pad-xb-video");
    if (e.target.closest("#pad-xb-video-back") || e.target.closest("#pad-xb-video-notes-btn")) {
      setPadImgPageCursor(page, true);
      return;
    }
    const pos = padImgPagePos(page, e);
    if (!pos) {
      setPadImgPageCursor(page, false);
      return;
    }
    setPadImgPageCursor(page, !!getPadXbVideoHotspot(pos.x, pos.y));
  }

  function handlePadXbVideoNotesClick(e) {
    if (e.target.closest("#pad-xb-video-notes-back") || e.target.closest("#pad-xb-video-notes-close")) {
      backPadXbVideoNotes();
      return;
    }
    const page = $("#pad-xb-video-notes");
    const pos = padImgPagePos(page, e);
    if (!pos) return;
    const hit = getPadXbVideoNotesHotspot(pos.x, pos.y);
    if (hit === "back" || hit === "close") backPadXbVideoNotes();
  }

  function handlePadXbVideoNotesMove(e) {
    const page = $("#pad-xb-video-notes");
    if (e.target.closest("#pad-xb-video-notes-back") || e.target.closest("#pad-xb-video-notes-close")) {
      setPadImgPageCursor(page, true);
      return;
    }
    const pos = padImgPagePos(page, e);
    if (!pos) {
      setPadImgPageCursor(page, false);
      return;
    }
    setPadImgPageCursor(page, !!getPadXbVideoNotesHotspot(pos.x, pos.y));
  }

  function handlePadXbHwPageClick(e) {
    const page = $("#pad-xb-hw");
    const pos = padImgPagePos(page, e);
    if (!pos) return;
    const step = PAD_XB_HW_STEPS[padXbHwStep] || PAD_XB_HW_STEPS[0];
    const hit = getPadXbHwHotspot(pos.x, pos.y, step);
    if (!hit) return;

    if (step.done) {
      if (hit === "back" || hit === "skip-grade") {
        returnPadXbHwTab("pending");
        return;
      }
      if (hit === "self-grade") {
        if (padXbHwStatus === "unsubmitted") padXbHwStatus = "pending";
        openPadXbHwGrade();
      }
      return;
    }

    if (hit === "back") {
      returnPadXbHwTab();
      return;
    }
    if (hit === "next") {
      padXbHwNext();
      return;
    }
    if (hit === "prev") {
      padXbHwPrev();
    }
  }

  function handlePadXbHwPageMove(e) {
    const page = $("#pad-xb-hw");
    const pos = padImgPagePos(page, e);
    if (!pos) {
      setPadImgPageCursor(page, false);
      return;
    }
    const step = PAD_XB_HW_STEPS[padXbHwStep] || PAD_XB_HW_STEPS[0];
    setPadImgPageCursor(page, !!getPadXbHwHotspot(pos.x, pos.y, step));
  }

  function handlePadXbHwGradeClick(e) {
    const page = $("#pad-xb-hw-grade");
    const pos = padImgPagePos(page, e);
    if (!pos) return;
    const hit = getPadXbHwGradeHotspot(pos.x, pos.y);
    if (hit === "back") {
      returnPadXbHwTab("pending");
      return;
    }
    if (hit === "finish") {
      padXbHwStatus = "graded";
      renderPadXbHwCard();
      renderPadXbCourseCatalog();
      if (isPadXbCatalogScheme()) renderPadXbBCatalog();
      openPadXbHwReport();
    }
  }

  function handlePadXbHwGradeMove(e) {
    const page = $("#pad-xb-hw-grade");
    const pos = padImgPagePos(page, e);
    if (!pos) {
      setPadImgPageCursor(page, false);
      return;
    }
    setPadImgPageCursor(page, !!getPadXbHwGradeHotspot(pos.x, pos.y));
  }

  function handlePadXbWareClick(e) {
    if (e.target.closest("#pad-xb-ware-back")) {
      backPadXbCourseware();
      return;
    }
    const page = $("#pad-xb-ware");
    const pos = padImgPagePos(page, e);
    if (!pos) return;
    if (getPadXbWareHotspot(pos.x, pos.y) === "back") {
      backPadXbCourseware();
    }
  }

  function handlePadXbWareMove(e) {
    const page = $("#pad-xb-ware");
    if (e.target.closest("#pad-xb-ware-back")) {
      setPadImgPageCursor(page, true);
      return;
    }
    const pos = padImgPagePos(page, e);
    if (!pos) {
      setPadImgPageCursor(page, false);
      return;
    }
    setPadImgPageCursor(page, !!getPadXbWareHotspot(pos.x, pos.y));
  }

  function preparePadXbInnerPage(padPage, portrait) {
    if (!ensurePadXbCourseId()) return false;
    state.padPage = padPage;
    $("#pad-home")?.setAttribute("hidden", "");
    $("#pad-inner-placeholder")?.setAttribute("hidden", "");
    $("#pad-xb-home")?.setAttribute("hidden", "");
    $("#pad-xb-teacher-inbox")?.setAttribute("hidden", "");
    $("#pad-xb-course")?.setAttribute("hidden", "");
    $("#pad-xb-course-b")?.setAttribute("hidden", "");
    $("#pad-xb-course-c")?.setAttribute("hidden", "");
    hidePadXbOverlayPages();
    const inner = $("#pad-inner");
    inner?.classList.add("is-active");
    setPadPortrait(!!portrait);
    return true;
  }

  function openPadXbHwReport() {
    if (!preparePadXbInnerPage("course-hw-report", false)) return;
    $("#pad-xb-hw-report")?.removeAttribute("hidden");
    schedulePersist();
  }

  function openPadXbHwDetail(from) {
    padXbDetailFrom = from === "hw" ? "hw" : "report";
    if (!preparePadXbInnerPage("course-hw-detail", false)) return;
    $("#pad-xb-hw-detail")?.removeAttribute("hidden");
    schedulePersist();
  }

  function openPadXbHwStatus() {
    if (!preparePadXbInnerPage("course-hw-status", false)) return;
    $("#pad-xb-hw-status")?.removeAttribute("hidden");
    schedulePersist();
  }

  function getPadXbReportHotspot(x, y) {
    if (y <= 0.1 && x <= 0.14) return "back";
    // 题目分析：题目圆点区域
    if (y >= 0.5 && y <= 0.9 && x >= 0.05 && x <= 0.95) return "question";
    return null;
  }

  function getPadXbDetailHotspot(x, y) {
    if (y <= 0.1 && x <= 0.14) return "back";
    // 右上角表格式 icon → 答题情况
    if (y <= 0.11 && x >= 0.9) return "status";
    return null;
  }

  function getPadXbStatusHotspot(x, y) {
    // 弹层右上角关闭
    if (y >= 0.12 && y <= 0.22 && x >= 0.8 && x <= 0.92) return "close";
    // 顶栏返回（背景页）
    if (y <= 0.1 && x <= 0.14) return "back";
    return null;
  }

  function handlePadXbHwReportClick(e) {
    if (e.target.closest(".xb-pad-hw-tip")) return;
    const page = $("#pad-xb-hw-report");
    const pos = padImgPagePos(page, e);
    if (!pos) return;
    const hit = getPadXbReportHotspot(pos.x, pos.y);
    if (hit === "back") {
      returnPadXbHwTab("graded");
      return;
    }
    if (hit === "question") {
      openPadXbHwDetail();
    }
  }

  function handlePadXbHwReportMove(e) {
    const page = $("#pad-xb-hw-report");
    const pos = padImgPagePos(page, e);
    if (!pos) {
      setPadImgPageCursor(page, false);
      return;
    }
    setPadImgPageCursor(page, !!getPadXbReportHotspot(pos.x, pos.y));
  }

  function handlePadXbHwDetailClick(e) {
    if (e.target.closest(".xb-pad-hw-tip")) return;
    const page = $("#pad-xb-hw-detail");
    const pos = padImgPagePos(page, e);
    if (!pos) return;
    const hit = getPadXbDetailHotspot(pos.x, pos.y);
    if (hit === "back") {
      if (padXbDetailFrom === "hw") {
        returnPadXbHwTab("graded");
        return;
      }
      openPadXbHwReport();
      return;
    }
    if (hit === "status") {
      openPadXbHwStatus();
    }
  }

  function handlePadXbHwDetailMove(e) {
    const page = $("#pad-xb-hw-detail");
    if (e.target.closest(".xb-pad-hw-tip")) {
      setPadImgPageCursor(page, true);
      return;
    }
    const pos = padImgPagePos(page, e);
    if (!pos) {
      setPadImgPageCursor(page, false);
      return;
    }
    setPadImgPageCursor(page, !!getPadXbDetailHotspot(pos.x, pos.y));
  }

  function handlePadXbHwStatusClick(e) {
    if (e.target.closest(".xb-pad-hw-tip")) return;
    const page = $("#pad-xb-hw-status");
    const pos = padImgPagePos(page, e);
    if (!pos) return;
    const hit = getPadXbStatusHotspot(pos.x, pos.y);
    if (hit === "close" || hit === "back") {
      openPadXbHwDetail();
    }
  }

  function handlePadXbHwStatusMove(e) {
    const page = $("#pad-xb-hw-status");
    if (e.target.closest(".xb-pad-hw-tip")) {
      setPadImgPageCursor(page, true);
      return;
    }
    const pos = padImgPagePos(page, e);
    if (!pos) {
      setPadImgPageCursor(page, false);
      return;
    }
    setPadImgPageCursor(page, !!getPadXbStatusHotspot(pos.x, pos.y));
  }

  function handlePadXbHwCardAction(kind) {
    if (kind === "answer") {
      openPadXbHomework(0);
      return;
    }
    if (kind === "grade") {
      openPadXbHwGrade();
      return;
    }
    if (kind === "report") {
      openPadXbHwReport();
      return;
    }
    if (kind === "view") {
      openPadXbHwDetail("hw");
    }
  }

  function backPadXbCourseToList() {
    if (isPadXbCatalogScheme() && padXbBPlayMode) {
      exitPadXbBVideoPlay();
      return;
    }
    if (padXbFromTeacherInbox && padXbTeacherInboxId) {
      openPadXbTeacherInbox(padXbTeacherInboxId);
      return;
    }
    openPadModule("xiaoben");
  }

  function restorePadView() {
    if (state.padPage === "course-hw-status" && padXbCourseId) {
      openPadXbHwStatus();
      return;
    }
    if (state.padPage === "course-hw-detail" && padXbCourseId) {
      openPadXbHwDetail();
      return;
    }
    if (state.padPage === "course-hw-report" && padXbCourseId) {
      openPadXbHwReport();
      return;
    }
    if (state.padPage === "course-hw-grade" && padXbCourseId) {
      openPadXbHwGrade();
      return;
    }
    if (state.padPage === "course-hw" && padXbCourseId) {
      openPadXbHomework(padXbHwStep);
      return;
    }
    if (state.padPage === "course-ware" && padXbCourseId) {
      openPadXbCourseware();
      return;
    }
    if (state.padPage === "course-video-notes" && padXbCourseId) {
      openPadXbVideoNotes();
      return;
    }
    if (state.padPage === "course-video" && padXbCourseId) {
      openPadXbVideoPlay();
      return;
    }
    if (state.padPage === "course-detail" && padXbCourseId) {
      openPadXbCourse(padXbCourseId, {
        fromTeacherInbox: padXbFromTeacherInbox,
        teacherInboxId: padXbTeacherInboxId,
        allowTeacherCatalog: true,
      });
      return;
    }
    if (state.padPage === "teacher-inbox" && padXbTeacherInboxId) {
      openPadXbTeacherInbox(padXbTeacherInboxId);
      return;
    }
    if (state.padPage === "xiaoben" || state.padPage === "jingxuan") {
      openPadModule(state.padPage);
      return;
    }
    showPadHome();
  }

  /**
   * 按「终端 × 身份」维护改动对照。
   * items[] 可继续追加：每项 = 一张原页截图 + 对应改动说明。
   */
  const DIFF_NOTES = {
    "pc:teacher": {
      label: "PC · 老师",
      title: "相对原点播课改动 · 老师",
      items: [
        {
          id: "pc-teacher-lib",
          src: "./assets/ref/pc-teacher-course-list.png",
          caption: "原教师端资源列表",
          changes: [
            { text: "左上角的 icon 和名称需要进行更换；", kind: "rename" },
            { text: "左侧的导航栏去掉；", kind: "remove" },
            { text: "右侧面板左上角的【点播库】文案去掉；", kind: "remove" },
            "除此之外，老师在这个项目里的所有操作能力，均和原点播课能力保持一致。",
          ],
        },
        {
          id: "pc-teacher-video",
          src: "./assets/ref/pc-teacher-video-preview.png",
          caption: "原点播课视频预览（拓展学习视频预览）",
          changes: [
            {
              text: "左上角的 icon 和「空中课堂」，需要更换为拓展学习和对应的 icon。",
              kind: "rename",
            },
          ],
        },
        {
          id: "pc-teacher-make",
          src: "./assets/ref/pc-teacher-make-note.png",
          caption: "原制作视频页（制作视频1）",
          changes: [
            {
              text: "左上角的 icon 和「空中课堂」，需要更换为拓展学习和对应的 icon。",
              kind: "rename",
            },
            {
              text: "审核不通过的数据，下拉选项里需要有【编辑】按钮；点击后弹出的弹窗与首次添加该条资源数据时点击【编辑】的弹窗一致，支持编辑视频名称、学段学科、资源分组。",
              kind: "add",
            },
          ],
        },
      ],
    },
    "pc:jiaowu": {
      label: "PC · 教务",
      title: "相对原点播课改动 · 教务",
      items: [
        {
          id: "pc-jw-lib",
          src: "./assets/ref/pc-jiaowu-course-list.png",
          caption: "原教务端点播课列表",
          changes: [
            { text: "左上角的 icon 和名称需要与教师端一致进行更换；", kind: "rename" },
            {
              text: "左侧导航仅保留「点播库」「资源管理」，并分别改名为「资源库」「资源管理」；",
              kind: "rename",
            },
            {
              text: "资源库详情页改动",
              children: [
                { text: "右侧面板左上角的【点播库】文案去掉；", kind: "remove" },
                { text: "审核通过的数据，原来的【打包】操作按钮去掉；", kind: "remove" },
                {
                  text: "审核不通过的数据，下拉选项里需要有【编辑】按钮；点击后弹出的弹窗与首次添加该条资源数据时点击【编辑】的弹窗一致，支持编辑视频名称、学段学科、资源分组。",
                  kind: "add",
                },
                "其余能力和教务身份原来在点播库tab栏的能力全部保持一致。",
              ],
            },
          ],
        },
        {
          id: "pc-jw-manage",
          src: "./assets/ref/pc-jiaowu-vod-list.png",
          caption: "原点播课列表",
          changes: [
            "左上角 icon 和名称、左侧导航，与资源库一致；",
            {
              text: "资源管理详情页改动",
              children: [
                { text: "右侧面板左上角【资源管理】标题去掉；", kind: "remove" },
                {
                  text: "右上角【学习设置】【切换成旧版本】去掉，保留【发布资源包】；",
                  kind: "remove",
                },
                { text: "筛选区【开课日期】去掉；", kind: "remove" },
                { text: "【直播课 / 点播课 / 资源包组合】tab 栏去掉；", kind: "remove" },
                {
                  text: "资源信息仅保留封面和名称：封面角标（如「点播」）和价格（如 ¥0）去掉；",
                  kind: "remove",
                },
                { text: "列表【开课日期】列去掉；", kind: "remove" },
                { text: "操作列【分享】去掉；", kind: "remove" },
                { text: "【报名人数】字段调整为【学习人数】；", kind: "rename" },
                { text: "【上课名单】字段调整为【学习名单】。", kind: "rename" },
              ],
            },
          ],
        },
        {
          id: "pc-jw-publish",
          src: "./assets/ref/pc-jiaowu-publish-basic.png",
          caption: "原发布资源包-基本信息",
          changes: [
            { text: "面包屑【发布混排课】调整为【发布资源包】；", kind: "rename" },
            {
              text: "资源信息模块改动",
              children: [
                {
                  text: "【学习有效期】【直播录播资源时间】【资源老师】去掉；",
                  kind: "remove",
                },
              ],
            },
            { text: "整块【资源费用】【资源报名】去掉；", kind: "remove" },
            {
              text: "其他模块改动",
              children: [
                { text: "【点播课进度条】调整为【视频进度条】；", kind: "rename" },
                {
                  text: "学习方式、视频进度条说明气泡去掉文案中的「学员」；",
                  kind: "rename",
                },
                { text: "试卷批改仅保留【学生自批】（其余批改方式去掉）；", kind: "remove" },
                { text: "【直播课实时巡课】【直播课资源录像】去掉。", kind: "remove" },
              ],
            },
          ],
        },
        {
          id: "pc-jw-publish-confirm",
          src: "./assets/ref/pc-jiaowu-publish-confirm-original.png",
          caption: "原发布确认弹窗（基本信息【立即发布】/ 添加资源【发布】共用，红框去掉）",
          changes: [
            {
              text: "去掉底部灰色小字「当前直播课单价已低于底价15.0元」；",
              kind: "remove",
            },
            "其余保留：标题「确定发布此资源吗？」及【取消】【确定】按钮。",
          ],
        },
        {
          id: "pc-jw-schedule",
          src: "./assets/ref/pc-jiaowu-schedule-empty.png",
          caption: "原添加资源-空数据",
          changes: [
            { text: "面包屑【发布混排课】调整为【发布资源包】；", kind: "rename" },
            {
              text: "去掉提示文案「对课时进行的修改，发布后均会同步给所有已报名学生，请您谨慎修改！」；",
              kind: "remove",
            },
            { text: "去掉【助教设置】【设置结课认证】按钮；", kind: "remove" },
            "其余能力保持不变：步骤条、【添加单元】、空态引导、【上一步】【保存并退出】【发布】。",
          ],
        },
        {
          id: "pc-jw-unit",
          src: "./assets/ref/pc-jiaowu-schedule-unit1.png?v=20261022",
          caption: "原添加资源-单元1",
          changes: [
            {
              text: "去掉【设置单元学习计划】字段；",
              kind: "remove",
            },
            {
              text: "去掉批量导入功能，原因是原批量导入功能主要是导入资源名称。",
              kind: "remove",
            },
            {
              text: "去掉添加资源时选择点播课和直播课的操作按钮，调整为点击后，直接进入到添加点播课的页面。",
              kind: "rename",
            },
          ],
        },
        {
          id: "pc-jw-add-course",
          src: "./assets/ref/pc-jiaowu-add-course-original.png",
          caption: "原添加资源弹窗（红框去掉）",
          changes: [
            { text: "去掉【授课老师】字段；", kind: "remove" },
            { text: "去掉【资源类型】字段；", kind: "remove" },
            {
              text: "去掉【开播时间】及相关提示「在该时间前学员无法观看视频」；",
              kind: "remove",
            },
            "其余保留：标题【添加课时】、【选择资源视频】双栏选择区、【取消】【确定】。",
          ],
        },
        {
          id: "pc-jw-lesson-row",
          src: "./assets/ref/pc-jiaowu-lesson-row-original.png",
          caption: "原添加资源课时行（红框去掉）",
          changes: [
            {
              text: "课时信息去掉「老师姓名」和「资源类型」（上一步添加资源弹窗已去掉对应设置项）；",
              kind: "remove",
            },
            {
              text: "去掉右侧编辑 icon（原会重新打开添加资源弹窗编辑开播时间、视频类型、授课教师，相关字段已去掉）；",
              kind: "remove",
            },
            "其余保留：第N节标题、时长、删除、拖拽排序。",
          ],
        },
        {
          id: "pc-jw-schedule-edit",
          src: "./assets/ref/pc-jiaowu-schedule-edit-original.png",
          caption: "原已上架资源【添加资源】编辑页（红框去掉）",
          changes: [
            {
              text: "去掉顶部提示「对课时进行的修改，发布后均会同步给所有已报名学生，请您谨慎修改！」；",
              kind: "remove",
            },
            { text: "去掉【助教设置】【设置结课认证】；", kind: "remove" },
            { text: "单元行去掉【批量导入】；", kind: "remove" },
            {
              text: "课时信息去掉「老师姓名」「资源类型」；",
              kind: "remove",
            },
            {
              text: "课时行去掉编辑 icon；",
              kind: "remove",
            },
            "底部为【取消】【发布】：默认【发布】置灰，仅当本页数据有增、删操作后才高亮可点。",
          ],
        },
        {
          id: "pc-jw-modify",
          src: "./assets/ref/pc-jiaowu-modify-basic-original.png",
          caption: "原列表【修改】进入的基本信息页（字段对齐拓展学习发布页）",
          changes: [
            {
              text: "中间字段与已实现的【发布资源包】基础信息保持一致：去掉【学习有效期】【直播资源时间】【资源老师】、整块【资源费用】【资源报名】；试卷批改仅保留【学生自批】；【点播课进度条】改为【视频进度条】等（同发布页）；",
              kind: "remove",
            },
            { text: "无顶部步骤条；面包屑为【资源包管理 > 基本信息】；", kind: "rename" },
            { text: "【年级学科】置灰不可编辑；", kind: "rename" },
            "底部为【取消】【保存】。",
          ],
        },
        {
          id: "pc-jw-off",
          src: "./assets/ref/pc-jiaowu-off-confirm-original.png",
          caption: "原列表【下架】确认弹窗（橙框文案调整）",
          changes: [
            {
              text: "提示文案由「下架后，已报名的学生可继续上课，未报名的学生将不可再购课」调整为「下架后，学生将不可查看」；",
              kind: "rename",
            },
            "其余保留：标题「确认将资源下架吗？」、【以后不再弹窗提醒，直接下架】勾选、【取消】【下架】。",
          ],
        },
        {
          id: "pc-jw-learners",
          src: "./assets/ref/pc-jiaowu-learners-empty.png",
          caption: "原上课名单-空数据",
          changes: [
            { text: "面包屑【上课名单】调整为【学习名单】；", kind: "rename" },
            { text: "筛选区【状态】【账号状态】去掉；", kind: "remove" },
            {
              text: "去掉注释「注：已移除的学生，若要重新上课，需手动恢复。」；",
              kind: "remove",
            },
            { text: "列表【联系电话】【所属学校】列去掉；", kind: "remove" },
            { text: "【报名时间】调整为【添加时间】；", kind: "rename" },
            { text: "操作列【移除】调整为绿色；", kind: "rename" },
            { text: "【批量移除】按钮常态为红色描边。", kind: "rename" },
          ],
        },
        {
          id: "pc-jw-import",
          src: "./assets/ref/pc-jiaowu-learners-import-original.png",
          caption: "原学习名单【批量导入】页（橙框改名 / 后续页去掉）",
          extraShots: [
            {
              src: "./assets/ref/pc-jiaowu-learners-import-template.png",
              caption: "原下载模板",
            },
            {
              src: "./assets/ref/pc-jiaowu-import-restore-original.png",
              caption: "原再次导入已被移除学生时的恢复提示弹窗（红框去掉 / 橙框改名）",
            },
            {
              src: "./assets/ref/pc-jiaowu-import-settle-original.png",
              caption: "原【开始导入】后的结算页（整页去掉）",
            },
            {
              src: "./assets/ref/pc-jiaowu-import-pay-success-original.png",
              caption: "原结算提交后的支付成功页（整页去掉）",
            },
          ],
          changes: [
            {
              text: "面包屑【上课名单】调整为【学习名单】；",
              kind: "rename",
            },
            {
              text: "若导入名单中含已被移除的学生，仍保留「学习名单是否恢复」校验弹窗：标题与正文中的【上课名单】改为【学习名单】，【购买】改为【导入】；去掉「或者取消勾选移除人员后继续购买」；",
              kind: "rename",
            },
            {
              text: "线上原流程：【开始导入】→（若有移除人员则恢复弹窗）→ 结算页 →【提交订单】→ 支付成功页 → 返回名单；本项目去掉结算页与支付成功页，确认导入后直接回到学习名单并 toast「导入成功」；",
              kind: "remove",
            },
            "其余步骤与按钮逻辑保持不变：上传文件常态高亮、上传后置灰；【开始导入】常态置灰、上传文件后高亮（演示默认已上传态）。",
          ],
        },
        {
          id: "pc-jw-add-learner",
          src: "./assets/ref/pc-jiaowu-add-learner-original.png?v=add-stu",
          caption: "原添加学生",
          extraShots: [
            {
              src: "./assets/ref/pc-jiaowu-add-learner-restore-original.png",
              caption: "原再次添加已被移除学生时的恢复提示弹窗（红框去掉 / 橙框改名）",
            },
            {
              src: "./assets/ref/pc-jiaowu-add-learner-settle-original.png",
              caption: "原【添加】后的结算页（整页去掉）",
            },
            {
              src: "./assets/ref/pc-jiaowu-add-learner-pay-success-original.png",
              caption: "原结算提交后的支付成功页（整页去掉）",
            },
          ],
          changes: [
            {
              text: "面包屑【上课名单】调整为【学习名单】；",
              kind: "rename",
            },
            {
              text: "添加方式去掉【选择分层班学生添加】；",
              kind: "remove",
            },
            {
              text: "【选择学生添加】展示的本校学生数据，需为已开通拓展学习的学生名单，不能是全校学生名单；该名单由中台获取；",
              kind: "rename",
            },
            {
              text: "若添加名单中含已被移除的学生，仍保留「学习名单是否恢复」校验弹窗：标题与正文中的【上课名单】改为【学习名单】，【购买】改为【导入】；去掉「或者取消勾选移除人员后继续购买」；",
              kind: "rename",
            },
            {
              text: "线上原流程：【添加】→（若有移除人员则恢复弹窗）→ 结算页 →【提交订单】→ 支付成功页 → 返回名单；本项目去掉结算页与支付成功页，确认添加后直接回到学习名单并 toast「添加成功」；",
              kind: "remove",
            },
            "其余能力与交互保持不变：添加方式（本校学生 / 输入乐号）、选择学员双栏、【添加】【取消】。",
          ],
        },
        {
          id: "pc-jw-export",
          src: "./assets/ref/pc-jiaowu-learner-export-filename.png",
          caption: "原导出文件命名（橙框改名 / 红框去掉）",
          changes: [
            {
              text: "导出文件名中【上课名单】调整为【学习名单】；",
              kind: "rename",
            },
            {
              text: "导出文件名去掉「导出」二字；最终命名为「资源名称+学科+学习名单」，例如「自适应性学习语文学习名单」。",
              kind: "remove",
            },
          ],
        },
        {
          id: "pc-jw-learn-data",
          src: "./assets/ref/pc-jiaowu-learn-data-summary-orig.png",
          caption: "原学习数据汇总",
          extraShots: [
            {
              src: "./assets/ref/pc-jiaowu-learn-data-tip-avg-ratio.png",
              caption: "原【生均学习时长比例】说明气泡（字段已去掉）",
            },
            {
              src: "./assets/ref/pc-jiaowu-learn-data-tip-learn-rate.png",
              caption: "原【学习完成率】说明气泡（橙框改名）",
            },
            {
              src: "./assets/ref/pc-jiaowu-learn-data-tip-hw-rate.png",
              caption: "原说明气泡（现改为【试卷完成率】）",
            },
            {
              src: "./assets/ref/pc-jiaowu-learn-data-class-dim.png",
              caption: "原【班级】维度汇总表（红框去掉 / 橙框改名，字段同资源维度）",
            },
            {
              src: "./assets/ref/pc-jiaowu-learn-data-detail-1.png",
              caption: "原【学生明细】页左段（红框去掉）",
            },
            {
              src: "./assets/ref/pc-jiaowu-learn-data-detail-2.png",
              caption: "原【学生明细】页右段（红框去掉）",
            },
            {
              src: "./assets/ref/pc-jiaowu-learn-data-gc-cascade.png",
              caption: "原【年级/班级】级联筛选（去掉学校层级）",
            },
            {
              src: "./assets/ref/pc-jiaowu-learn-data-tip-total-duration.png",
              caption: "原【总资源时长】说明气泡（保留）",
            },
            {
              src: "./assets/ref/pc-jiaowu-learn-data-tip-study-duration.png",
              caption: "原【累计学习时长】说明气泡（保留）",
            },
            {
              src: "./assets/ref/pc-jiaowu-learn-data-tip-study-progress.png",
              caption: "原【学习进度】说明气泡（去掉「点播」）",
            },
            {
              src: "./assets/ref/pc-jiaowu-learn-data-tip-hw-status.png",
              caption: "原说明气泡（现改为【试卷完成情况】，去掉「点播」）",
            },
          ],
          changes: [
            {
              text: "辅助信息【报名人数】调整为【学习人数】；",
              kind: "rename",
            },
            { text: "汇总统计查看维度去掉【学科】；", kind: "remove" },
            { text: "汇总查看维度保留【学校】【班级】（去掉【学科】），顺序为【学校】【班级】；", kind: "rename" },
            {
              text: "学校维度表头去掉【学校】名称列，并去掉【点播课】分类表头（本项目无直播/点播类型区分）；",
              kind: "remove",
            },
            {
              text: "班级维度字段与学校维度一致，仅在【学生数】前增加【班级】列；同样去掉【点播课】分类，并保留【试卷完成率】；",
              kind: "rename",
            },
            { text: "汇总统计和学生明细不再展示课时总数列，保留【已上架课时数】；", kind: "remove" },
            {
              text: "去掉【生均学习时长比例】字段；",
              kind: "remove",
            },
            {
              text: "在【学习完成率】后新增【试卷完成率】；",
              kind: "add",
            },
            {
              text: "【学习完成率】说明调整为「视频观看时长达到90%的课时数/已上架课时数*100%」（去掉「点播」）；",
              kind: "rename",
            },
            {
              text: "【试卷完成率】说明调整为「已完成试卷数/试卷总数*100%」；",
              kind: "rename",
            },
            {
              text: "汇总统计【查看详情】进入【学生明细】：资源维度进入时【年级/班级】定位「全部」；班级维度进入时选中对应班级；",
              kind: "add",
            },
            {
              text: "学生明细表去掉【学校】【总体学习进度】列，并去掉【点播课】分类表头；",
              kind: "remove",
            },
            {
              text: "学生明细表在【班级】列后保留【学科】列（单资源 / 多资源一致）；",
              kind: "add",
            },
            {
              text: "学生明细筛选区在【年级/班级】后增加【学科】下拉（默认「全部」，选项来自当前查看资源）；",
              kind: "add",
            },
            {
              text: "【年级/班级】筛选去掉学校层级，仅保留年级、班级两级；",
              kind: "remove",
            },
            {
              text: "学生明细【总资源时长】【累计学习时长】说明文案保持与线上一致；",
              kind: "rename",
            },
            {
              text: "【学习进度】说明去掉「点播」，调整为「视频观看时长达到90%的课时数/已上架课时数」；",
              kind: "rename",
            },
            {
              text: "【试卷完成情况】说明去掉「点播」，调整为「已完成试卷数 / 试卷总数」；",
              kind: "rename",
            },
            {
              text: "资源管理勾选多门课后【查看数据】进入多资源统计：标题为「多资源统计 - 资源名1、资源名2…」；汇总维度先与单资源一致（学校/班级），学生明细与单资源一致。",
              kind: "add",
            },
          ],
        },
        {
          id: "pc-jw-learn-multi",
          src: "./assets/ref/pc-jiaowu-multi-course-data.png",
          caption: "原多资源数据",
          changes: [
            {
              text: "将【学科】维度，文案给调整为【资源】。",
              kind: "rename",
            },
            "其他列的字段信息和本期单资源查看保持一致。",
          ],
        },
      ],
    },
    pad: {
      label: "PAD",
      title: "相对原点播课改动 · PAD",
      items: [
        {
          id: "pad-home",
          src: "./assets/pad-student-home1.jpg",
          caption: "原学生 PAD 首页（宫格含「预习」「更多」等）",
          changes: [
            {
              text: "首页底图更换为最新学生 PAD 截图；",
              kind: "rename",
            },
            {
              text: "在「更多」图标右侧新增【拓展学习】入口（青绿渐变圆角图标 + 书桌书本符号，风格对齐宫格）；保留原【预习】不改名。",
              kind: "add",
            },
          ],
        },
        {
          id: "pad-course-list",
          src: "./assets/pad/ref-course-list.png",
          caption: "原点播课资源列表（我的资源）",
          changes: [
            {
              text: "拓展学习资源列表按此原图的卡片结构对照。",
              kind: "rename",
            },
            {
              text: "去掉卡片上的【有效期至】以及「已过期」标识。",
              kind: "remove",
            },
            {
              text: "去掉资源类型的标签。",
              kind: "remove",
            },
          ],
        },
        {
          id: "pad-course-validity",
          src: "./assets/pad/ref-course-detail.png",
          caption: "原点播课资源详情（含资源有效时间）",
          changes: [
            {
              text: "资源信息行去掉【资源有效时间】。",
              kind: "remove",
            },
            "资源详情页的其他功能、操作、交互，完全和点播课查看视频保持一致。",
          ],
        },
        {
          id: "pad-answer-analysis",
          src: "./assets/pad/ref-hw-answer-detail.png",
          caption: "原点播课答题详情（答案解析为空）",
          changes: [
            {
              text: "本次需要做逻辑调整：支持点播课作业在完成批改后，可直接查看这份作业的答案解析。",
              kind: "add",
            },
          ],
        },
        {
          id: "pad-class-avg",
          src: "./assets/pad/ref-hw-answer-status.png",
          caption: "原点播课答题情况（班级平均分）",
          changes: [
            {
              text: "「班级平均分」后增加警示标识。悬停说明：当前统计的是资源包内学生平均分，不是行政班，需确认该字段是去掉、改文案、加提示，还是暂不处理。",
              kind: "add",
            },
          ],
        },
      ],
      emptyText: "PAD 端可按身份继续追加多张原页截图及对应改动说明。",
    },
  };

  function getDiffKey() {
    if (state.terminal === "pad") return "pad";
    return `pc:${state.role}`;
  }

  function getDiffData() {
    return DIFF_NOTES[getDiffKey()] || DIFF_NOTES.pad;
  }

  function closeDiffDrawer() {
    const drawer = $("#proto-diff-drawer");
    if (drawer) drawer.hidden = true;
  }

  function openDiffDrawer(focusId) {
    const drawer = $("#proto-diff-drawer");
    if (drawer) drawer.hidden = false;
    updateDiffNotes();
    $$(".proto-diff-card.is-focus").forEach((card) => card.classList.remove("is-focus"));
    if (!focusId) return;
    const card = document.querySelector(`[data-diff-id="${focusId}"]`);
    if (!card) return;
    card.classList.add("is-focus");
    card.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function closeLightbox() {
    const box = $("#proto-lightbox");
    if (!box) return;
    box.hidden = true;
    const img = $("#proto-lightbox-img");
    if (img) img.removeAttribute("src");
  }

  function changeKindClass(kind) {
    if (kind === "remove") return "proto-diff-kind proto-diff-kind--remove";
    if (kind === "rename") return "proto-diff-kind proto-diff-kind--rename";
    if (kind === "add") return "proto-diff-kind proto-diff-kind--add";
    return "";
  }

  function changeKindRank(line) {
    const kind = line && typeof line === "object" ? line.kind : "";
    if (kind === "remove") return 0;
    if (kind === "rename") return 1;
    if (kind === "add") return 2;
    return 3;
  }

  function sortChangeLines(changes) {
    return (changes || []).slice().sort((a, b) => changeKindRank(a) - changeKindRank(b));
  }

  function renderChangeLine(line) {
    if (line && typeof line === "object") {
      const cls = changeKindClass(line.kind);
      const kids = sortChangeLines(line.children).map(renderChangeLine).join("");
      return `<li class="${cls}">${line.text || ""}${
        kids ? `<ol class="proto-diff-sublist">${kids}</ol>` : ""
      }</li>`;
    }
    return `<li>${line}</li>`;
  }

  function renderChangeItems(changes) {
    return sortChangeLines(changes).map(renderChangeLine).join("");
  }

  let lightboxState = { shots: [], index: 0, changes: [] };

  function renderLightboxShot() {
    const box = $("#proto-lightbox");
    const img = $("#proto-lightbox-img");
    const cap = $("#proto-lightbox-caption");
    const list = $("#proto-lightbox-list");
    const prev = $("#proto-lightbox-prev");
    const next = $("#proto-lightbox-next");
    const shots = lightboxState.shots || [];
    const shot = shots[lightboxState.index];
    if (!box || !img || !shot) return;
    const total = shots.length;
    const multi = total > 1;
    img.src = shot.src;
    img.alt = shot.caption || "原点播课截图大图";
    if (cap) {
      cap.textContent = multi
        ? `${shot.caption || "原页截图"}（${lightboxState.index + 1}/${total}）`
        : shot.caption || "";
    }
    if (list) {
      const lines = lightboxState.changes || [];
      list.innerHTML = lines.length
        ? renderChangeItems(lines)
        : `<li class="proto-lightbox__list-empty">暂无改动说明</li>`;
    }
    if (prev) {
      prev.hidden = !multi;
      prev.disabled = lightboxState.index <= 0;
    }
    if (next) {
      next.hidden = !multi;
      next.disabled = lightboxState.index >= total - 1;
    }
    box.hidden = false;
  }

  function stepLightbox(delta) {
    const total = lightboxState.shots.length;
    if (total < 2) return;
    const nextIndex = lightboxState.index + delta;
    if (nextIndex < 0 || nextIndex >= total) return;
    lightboxState.index = nextIndex;
    renderLightboxShot();
  }

  function openLightbox(src, caption, changes, shots, startIndex) {
    const list = shots && shots.length ? shots : [{ src, caption: caption || "原页截图" }];
    const index = Number.isFinite(startIndex) ? startIndex : 0;
    lightboxState = {
      shots: list,
      index: Math.min(Math.max(index, 0), list.length - 1),
      changes: changes || [],
    };
    renderLightboxShot();
  }

  function getDiffItemShots(item) {
    const shots = [{ src: item.src, caption: item.caption || "原页截图" }];
    (item.extraShots || []).forEach((shot) => {
      if (shot?.src) shots.push({ src: shot.src, caption: shot.caption || item.caption || "原页截图" });
    });
    return shots;
  }

  function renderDiffCards(data) {
    const wrap = $("#proto-diff-cards");
    if (!wrap) return;
    const items = data.items || [];
    if (!items.length) {
      wrap.innerHTML = `<div class="proto-diff-empty">${data.emptyText || "暂无改动说明"}</div>`;
      return;
    }
    wrap.innerHTML = items
      .map((item, index) => {
        const changes = renderChangeItems(item.changes);
        const shots = getDiffItemShots(item);
        const thumbs = shots
          .map(
            (shot, shotIndex) => `<button type="button" class="proto-diff-card__thumb" data-shot-index="${index}" data-shot-sub="${shotIndex}" title="点击查看大图">
            <img src="${shot.src}" alt="${shot.caption || "原页截图"}" />
            <span class="proto-diff-card__thumb-tip">${
              shots.length > 1 ? `图${shotIndex + 1} · 点击查看大图` : "点击查看大图"
            }</span>
          </button>`
          )
          .join("");
        return `<article class="proto-diff-card${shots.length > 1 ? " proto-diff-card--multi" : ""}" data-diff-id="${
          item.id || `diff-${index}`
        }">
          <div class="proto-diff-card__thumbs">${thumbs}</div>
          <div class="proto-diff-card__meta">
            <h3><span class="proto-diff-card__no">${index + 1}</span>${item.caption || `原页截图 ${index + 1}`}</h3>
            <ol class="proto-diff-card__list">${changes}</ol>
          </div>
        </article>`;
      })
      .join("");
  }

  function findDiffPinItem(pinId) {
    const items = getDiffData().items || [];
    const index = items.findIndex((item) => item.id === pinId);
    if (index < 0) return null;
    return { item: items[index], index };
  }

  function syncDiffPinLabels(root) {
    const pins =
      root && root.nodeType === 1 && root.matches?.("[data-diff-pin]")
        ? [root]
        : Array.from((root || document).querySelectorAll?.("[data-diff-pin]") || []);
    pins.forEach((pin) => {
      const found = findDiffPinItem(pin.dataset.diffPin || "");
      pin.textContent = found ? `改${found.index + 1}` : "改";
    });
  }

  function ensureDiffPinTip() {
    let tip = $("#proto-diff-pin-tip");
    if (tip) return tip;
    tip = document.createElement("div");
    tip.id = "proto-diff-pin-tip";
    tip.className = "proto-diff-pin-tip";
    tip.hidden = true;
    document.body.appendChild(tip);
    return tip;
  }

  let pinTipTimer = null;

  function cancelHideDiffPinTip() {
    if (!pinTipTimer) return;
    clearTimeout(pinTipTimer);
    pinTipTimer = null;
  }

  function hideDiffPinTip() {
    cancelHideDiffPinTip();
    const tip = $("#proto-diff-pin-tip");
    if (tip) tip.hidden = true;
  }

  function scheduleHideDiffPinTip() {
    cancelHideDiffPinTip();
    pinTipTimer = setTimeout(() => {
      pinTipTimer = null;
      const tip = $("#proto-diff-pin-tip");
      if (tip) tip.hidden = true;
    }, 220);
  }

  function openDiffPin(pinId) {
    const found = findDiffPinItem(pinId);
    hideDiffPinTip();
    if (!found) {
      openDiffDrawer(pinId);
      return;
    }
    const shots = getDiffItemShots(found.item);
    const shot = shots[0];
    if (!shot) {
      openDiffDrawer(pinId);
      return;
    }
    openLightbox(shot.src, shot.caption, found.item.changes, shots, 0);
  }

  function updateDiffNotes() {
    const data = getDiffData();
    const tag = $("#proto-diff-tag");
    const title = $("#proto-diff-title");
    if (tag) tag.textContent = data.label;
    if (title) title.textContent = data.title;
    const drawer = $("#proto-diff-drawer");
    if (drawer && !drawer.hidden) renderDiffCards(data);
    syncDiffPinLabels();
  }

  /** 本期「新增」字段业务逻辑说明（悬停展示） */
  const ADD_NOTES = {
    "add-1": {
      no: 1,
      title: "资源类型",
      items: [
        "本期在添加资源时新增【资源类型】字段，下拉可切换选择：视频 / 试卷 / 课件。",
        "默认选中的选项为【课件】。",
        "<strong>选「视频」：</strong>完全复用点播课现有能力。可直接选择老师上传的视频资源（视频资源可能包含配套的课件或试卷）；也可由当前添加资源的人自己新选视频（从资源库选择，或本地上传）。",
        "<strong>选「试卷」：</strong>下方选择字段改为「选择试卷」。下方列表展示老师上传的试卷资源。添加资源的人可点【添加】，进入个人试卷 / 个人收藏试卷列表；选中后点确定，试卷回显到老师上传的试卷资源列表，并为选中状态。",
        "<strong>选「课件」：</strong>下方选择字段改为「选择课件」。下方列表展示老师上传的课件资源。添加资源的人可点【添加】，先进入「从资源库选择 / 本地上传」中间页：若走资源库，需在中间页再点一次【添加】，打开个人课件 / 个人收藏课件列表，选中确定后先回显到中间页，再点中间页【确定】才回显到老师上传的课件资源列表并选中；若走本地上传，上传并完成必填后点【确定】，课件回显到老师上传的课件资源列表并选中。",
      ],
    },
    "add-2": {
      no: 2,
      title: "名单维护方式",
      items: [
        "该字段有无，取决于该校在中台开通拓展学习时选择的开通方式：若校方只选「按设备使用」或只选「按人员使用」，则无该字段；若校方同时选择「按设备使用」和「按人员使用」，才有该字段。",
        "当没有该字段，且校方选择的是「按设备使用」时：用户发布的课包，只要学生用自己的账号登录本校已支持的设备，即可查看对应的拓展学习资源。",
        "当没有该字段，且校方选择的是「按人员使用」时：用户发布的课包，仅名单内学生账号登录平板后可查看对应拓展学习资源；其他学生账号登录平板时，不会看到拓展学习资源。",
        "当存在该字段时，按用户在页面上选择的维护方式，分别按上述两种情况实现（典型场景：学校既有自习室，也有学生个人购买拓展学习）。",
        "<strong>交互：</strong>右上角为复选框「名单学生可学习」「开通设备可学习」，可同时勾选。勾选「名单学生可学习」后，可再选「全部名单 / 自定义名单」。",
        "<strong>全部名单（默认）：</strong>开通了拓展学习服务的全部学生可学习；进入页面即展示全部学生数据，不提供手工添加 / 导入 / 移除。",
        "<strong>自定义名单：</strong>仅下发给开通服务的部分学生。从全部名单切到自定义时，先弹窗确认「切换后需手动维护学生名单，当前学生数据将被清空」；确定后清空名单，再由用户手工维护。",
        "<strong>开通设备可学习：</strong>仅教务端提供。仅勾选该项时，不展示名单表格与操作区，仅展示说明文案：「学生登录本校已开通【拓展学习】的设备后，即可学习资源」。设备说明也可通过选项后的问号悬浮查看。教师端学习名单不提供该选项，只保留「名单学生可学习」。",
        "<strong>切换校验：</strong>取消勾选某方式时，若该方式下已有维护数据，弹出确认后清空对应数据；至少保留一种方式。",
      ],
    },
    "add-3": {
      no: 3,
      title: "课件查看率",
      items: [
        "学习数据汇总表（单资源 / 多资源，学校、班级等各查看维度）在相关学情指标后新增【课件查看率】。",
        "<strong>计算方式：</strong>全部学生已查看课件数之和 ÷ 全部学生应查看课件数之和 × 100%。",
        "<strong>指标含义：</strong>关注课件是否被使用。",
      ],
    },
    "add-4": {
      no: 4,
      title: "课件内容查看率",
      items: [
        "在【课件查看率】后新增【课件内容查看率】；单资源 / 多资源、各汇总维度均展示。",
        "<strong>计算方式：</strong>全部学生已查看的课件去重页数之和 ÷ 全部学生应查看课件总页数之和 × 100%。",
        "<strong>指标含义：</strong>关注资源内容被查看了多少。",
      ],
    },
    "add-5": {
      no: 5,
      title: "视频观看时长占比",
      items: [
        "学习数据汇总表（单资源 / 多资源，学校、班级等各查看维度）新增【视频观看时长占比】（由原「生均学习时长比例」调整而来）。",
        "<strong>计算方式：</strong>全部学生各课时有效观看时长之和 ÷ 全部学生对应课时总时长之和。",
        "<strong>指标含义：</strong>反应整体视频内容的观看比例，关注实际观看程度。",
      ],
    },
  };

  function findAddNote(id) {
    return ADD_NOTES[id] || null;
  }

  function showAddPinTip(pin) {
    cancelHideDiffPinTip();
    const note = findAddNote(pin.dataset.addPin || "");
    if (!note) return;
    const tip = ensureDiffPinTip();
    tip.classList.add("is-add");
    tip.innerHTML = `<p class="proto-diff-pin-tip__title">新增${note.no} ${escapeAttr(
      note.title || ""
    )}</p><ul class="proto-diff-pin-tip__body">${(note.items || [])
      .map((item) => `<li>${item}</li>`)
      .join("")}</ul>`;
    tip.hidden = false;
    const pinRect = pin.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    let left = pinRect.right + 8;
    let top = pinRect.top;
    if (left + tipRect.width > window.innerWidth - 8) left = pinRect.left - tipRect.width - 8;
    if (top + tipRect.height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - tipRect.height - 8);
    if (left < 8) left = 8;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function showDiffPinTip(pin) {
    cancelHideDiffPinTip();
    const found = findDiffPinItem(pin.dataset.diffPin || "");
    if (!found) return;
    const tip = ensureDiffPinTip();
    tip.classList.remove("is-add");
    const changes = renderChangeItems(found.item.changes);
    tip.innerHTML = `<p class="proto-diff-pin-tip__title">改${found.index + 1} ${escapeAttr(
      found.item.caption || ""
    )}</p><ol class="proto-diff-card__list">${
      changes || `<li>暂无改动说明</li>`
    }</ol>`;
    tip.hidden = false;
    const pinRect = pin.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    let left = pinRect.right + 8;
    let top = pinRect.top;
    if (left + tipRect.width > window.innerWidth - 8) left = pinRect.left - tipRect.width - 8;
    if (top + tipRect.height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - tipRect.height - 8);
    if (left < 8) left = 8;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  /** 原图对照（非改动序号）：悬停预览 / 点击大图 */
  const REF_SHOTS = {
    "learners-import-tpl": {
      src: "./assets/ref/pc-jiaowu-learners-import-template.png",
      caption: "原下载模板",
    },
  };

  function findRefShot(id) {
    return REF_SHOTS[id] || null;
  }

  function openRefShot(id) {
    const shot = findRefShot(id);
    if (!shot) return;
    hideDiffPinTip();
    openLightbox(shot.src, shot.caption, [], [shot], 0);
  }

  function showRefShotTip(anchor) {
    cancelHideDiffPinTip();
    const shot = findRefShot(anchor.dataset.refShot || "");
    if (!shot) return;
    const tip = ensureDiffPinTip();
    tip.classList.remove("is-add");
    tip.classList.add("is-shot");
    tip.innerHTML = `<p class="proto-diff-pin-tip__title">${escapeAttr(
      shot.caption || "原图"
    )}</p><img class="proto-diff-pin-tip__shot" src="${escapeAttr(
      shot.src
    )}" alt="${escapeAttr(shot.caption || "原图")}" data-ref-shot-open="${escapeAttr(
      anchor.dataset.refShot || ""
    )}" /><span class="proto-diff-pin-tip__shot-hint">点击图片查看大图</span>`;
    tip.hidden = false;
    const pinRect = anchor.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    let left = pinRect.right + 8;
    let top = pinRect.top;
    if (left + tipRect.width > window.innerWidth - 8) left = pinRect.left - tipRect.width - 8;
    if (top + tipRect.height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - tipRect.height - 8);
    if (left < 8) left = 8;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function isDiffPinTipZone(node) {
    if (!node || !node.closest) return false;
    return !!(
      node.closest("[data-diff-pin]") ||
      node.closest("[data-add-pin]") ||
      node.closest("[data-ref-shot]") ||
      node.closest("#proto-diff-pin-tip")
    );
  }

  function bindDiffNotes() {
    document.addEventListener(
      "click",
      (e) => {
        const openFromTip = e.target.closest?.("[data-ref-shot-open]");
        if (openFromTip) {
          e.preventDefault();
          e.stopPropagation();
          openRefShot(openFromTip.dataset.refShotOpen || "");
          return;
        }
        const refPin = e.target.closest?.("[data-ref-shot]");
        if (refPin && !refPin.matches("#jw-import-download")) {
          e.preventDefault();
          e.stopPropagation();
          openRefShot(refPin.dataset.refShot || "");
          return;
        }
        const pin = e.target.closest("[data-diff-pin]");
        if (!pin) return;
        e.preventDefault();
        e.stopPropagation();
        openDiffPin(pin.dataset.diffPin || "");
      },
      true
    );
    document.addEventListener("mouseover", (e) => {
      const addPin = e.target.closest?.("[data-add-pin]");
      if (addPin) {
        showAddPinTip(addPin);
        return;
      }
      const refShot = e.target.closest?.("[data-ref-shot]");
      if (refShot) {
        showRefShotTip(refShot);
        return;
      }
      const pin = e.target.closest?.("[data-diff-pin]");
      if (pin) {
        showDiffPinTip(pin);
        return;
      }
      if (e.target.closest?.("#proto-diff-pin-tip")) cancelHideDiffPinTip();
    });
    document.addEventListener("mouseout", (e) => {
      const inZone =
        e.target.closest?.("[data-diff-pin]") ||
        e.target.closest?.("[data-add-pin]") ||
        e.target.closest?.("[data-ref-shot]") ||
        e.target.closest?.("#proto-diff-pin-tip");
      if (!inZone) return;
      if (isDiffPinTipZone(e.relatedTarget)) return;
      scheduleHideDiffPinTip();
    });
    const pinObserver = new MutationObserver((records) => {
      const needsSync = records.some((record) =>
        Array.from(record.addedNodes).some(
          (node) =>
            node.nodeType === 1 &&
            (node.matches?.("[data-diff-pin]") || node.querySelector?.("[data-diff-pin]"))
        )
      );
      if (needsSync) syncDiffPinLabels();
    });
    pinObserver.observe(document.body, { childList: true, subtree: true });
    window.addEventListener(
      "scroll",
      (e) => {
        if (e.target?.closest?.("#proto-diff-pin-tip")) return;
        hideDiffPinTip();
      },
      true
    );
    window.addEventListener("resize", hideDiffPinTip);
    $("#proto-diff-open")?.addEventListener("click", () => openDiffDrawer());
    $$("[data-close-diff]").forEach((el) => {
      el.addEventListener("click", closeDiffDrawer);
    });
    $("#proto-diff-cards")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-shot-index]");
      if (!btn) return;
      const data = getDiffData();
      const item = (data.items || [])[Number(btn.dataset.shotIndex)];
      if (!item) return;
      const shots = getDiffItemShots(item);
      const shot = shots[Number(btn.dataset.shotSub) || 0] || shots[0];
      if (!shot) return;
      openLightbox(shot.src, shot.caption, item.changes, shots, Number(btn.dataset.shotSub) || 0);
    });
    $$("[data-close-lightbox]").forEach((el) => {
      el.addEventListener("click", closeLightbox);
    });
    $("#proto-lightbox-prev")?.addEventListener("click", () => stepLightbox(-1));
    $("#proto-lightbox-next")?.addEventListener("click", () => stepLightbox(1));
    document.addEventListener("keydown", (e) => {
      const box = $("#proto-lightbox");
      if (!box || box.hidden) return;
      if (e.key === "ArrowLeft") stepLightbox(-1);
      if (e.key === "ArrowRight") stepLightbox(1);
    });
  }

  function setProtoMarkersHidden(hidden) {
    const on = Boolean(hidden);
    document.body.classList.toggle("is-proto-markers-off", on);
    const btn = $("#proto-markers-toggle");
    if (btn) {
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.title = on ? "显示改动标记" : "隐藏改动标记";
      btn.setAttribute("aria-label", btn.title);
      const iconOn = btn.querySelector(".proto-markers-toggle__icon--on");
      const iconOff = btn.querySelector(".proto-markers-toggle__icon--off");
      if (iconOn) iconOn.hidden = on;
      if (iconOff) iconOff.hidden = !on;
    }
    if (on) {
      closeDiffDrawer();
      const tip = $("#proto-diff-pin-tip");
      if (tip) tip.hidden = true;
      // 隐藏备注时固定展示方案 B（学生 PAD 正式观感）
      if (padXbCourseScheme !== "b") {
        setPadXbCourseScheme("b", { force: true });
      }
    }
  }

  let flowMermaidReady = false;
  const FLOW_MERMAID_SOURCE = String.raw`flowchart TD
  subgraph T["老师"]
    direction TB
    T1[上传视频 / 试卷 / 课件]
  end

  subgraph J1g["教务"]
    direction TB
    J1[审核资源]
    J2[发布资源包 · 添加资源]
    J3[维护学习名单]
  end

  subgraph S["学生"]
    direction TB
    S1[进入拓展学习]
    S2[看视频 / 课件 / 做试卷]
  end

  subgraph J2g["教务"]
    direction TB
    J4[查看学习数据]
  end

  T1 --> J1
  J1 --> J2
  J2 --> J3
  J3 --> S1
  S1 --> S2
  S2 --> J4`;

  function styleFlowClusterHeaders(host) {
    const HEADER_H = 42;
    const PAD_X = 14;
    host.querySelectorAll(".cluster").forEach((cluster) => {
      if (cluster.dataset.headerStyled === "1") return;
      const rect = cluster.querySelector(":scope > rect:not(.cluster-header-bg)");
      const label = cluster.querySelector(":scope > .cluster-label");
      if (!rect || !label) return;

      const x = Number(rect.getAttribute("x")) || 0;
      const y = Number(rect.getAttribute("y")) || 0;
      const w = Number(rect.getAttribute("width")) || 0;

      rect.setAttribute("fill", "#25282e");
      rect.setAttribute("stroke", "#a0a7b0");
      rect.setAttribute("stroke-width", "1.25");
      rect.setAttribute("rx", "0");
      rect.setAttribute("ry", "0");

      const headerBg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      headerBg.setAttribute("class", "cluster-header-bg");
      headerBg.setAttribute("x", String(x));
      headerBg.setAttribute("y", String(y));
      headerBg.setAttribute("width", String(w));
      headerBg.setAttribute("height", String(HEADER_H));
      headerBg.setAttribute("fill", "#2f333a");
      headerBg.setAttribute("stroke", "none");
      cluster.insertBefore(headerBg, label);

      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("class", "cluster-header-line");
      line.setAttribute("x1", String(x));
      line.setAttribute("y1", String(y + HEADER_H));
      line.setAttribute("x2", String(x + w));
      line.setAttribute("y2", String(y + HEADER_H));
      line.setAttribute("stroke", "#a0a7b0");
      line.setAttribute("stroke-width", "1.25");
      cluster.insertBefore(line, label);

      const fo = label.querySelector("foreignObject");
      const foH = fo ? Number(fo.getAttribute("height")) || 30 : 30;
      const labelY = y + Math.max(0, (HEADER_H - foH) / 2);
      label.setAttribute("transform", `translate(${x + PAD_X}, ${labelY})`);

      label.querySelectorAll("div, span, p").forEach((el) => {
        el.style.color = "#f3f5f7";
        el.style.fontWeight = "600";
        el.style.fontSize = "24px";
        el.style.lineHeight = "1.2";
        el.style.textAlign = "left";
        el.style.margin = "0";
      });

      cluster.dataset.headerStyled = "1";
    });
  }

  // 自上而下：老师 / 教务建课 / 学生 / 教务学情
  const FLOW_CLUSTER_SPECS = [
    { pad: 55, gap: 56, contentH: 174 },
    { pad: 55, gap: 56, contentH: 415 },
    { pad: 55, gap: 56, contentH: 294 },
    { pad: 55, gap: 56, contentH: 174 },
  ];
  const FLOW_HEADER_H = 42;
  const FLOW_CLUSTER_GAP = 64;
  const FLOW_SIDE_PAD = 18;

  function getFlowNodeBox(node) {
    const shape = node.querySelector("rect");
    if (!shape) return null;
    const t = node.getAttribute("transform") || "";
    const m = /translate\(([-\d.]+)(?:[,\s]+)([-\d.]+)/.exec(t);
    const tx = m ? Number(m[1]) : 0;
    const ty = m ? Number(m[2]) : 0;
    const x = (Number(shape.getAttribute("x")) || 0) + tx;
    const y = (Number(shape.getAttribute("y")) || 0) + ty;
    const w = Number(shape.getAttribute("width")) || 0;
    const h = Number(shape.getAttribute("height")) || 0;
    return { node, shape, tx, ty, x, y, w, h, bottom: y + h, cx: x + w / 2, cy: y + h / 2 };
  }

  function setFlowNodeTy(node, ty) {
    const t = node.getAttribute("transform") || "";
    const m = /translate\(([-\d.]+)(?:[,\s]+)([-\d.]+)/.exec(t);
    const tx = m ? m[1] : "0";
    node.setAttribute("transform", `translate(${tx}, ${ty})`);
  }

  function reconnectFlowEdges(host) {
    const byShort = new Map();
    [...host.querySelectorAll(".node")]
      .map(getFlowNodeBox)
      .filter(Boolean)
      .forEach((b) => {
        const short = (b.node.id || "").replace(/^.*?flowchart-/, "").replace(/-\d+$/, "");
        if (short) byShort.set(short, b);
      });

    const edgeGroup = host.querySelector(".edgePaths");
    const nodeGroup = host.querySelector(".nodes");
    // 连线画在节点之上，避免被挡住
    if (edgeGroup && nodeGroup && nodeGroup.parentNode) {
      nodeGroup.parentNode.appendChild(edgeGroup);
    }

    host.querySelectorAll(".edgePaths > path, path.flowchart-link").forEach((path) => {
      const id = path.id || "";
      const m = /L_([A-Za-z0-9]+)_([A-Za-z0-9]+)(?:_|$)/.exec(id);
      if (!m) return;
      const from = byShort.get(m[1]);
      const to = byShort.get(m[2]);
      if (!from || !to) return;

      const x1 = +from.cx.toFixed(2);
      const y1 = +(from.bottom + 0.5).toFixed(2);
      const x2 = +to.cx.toFixed(2);
      const y2 = +(to.y - 0.5).toFixed(2);
      if (y2 <= y1) return;

      // 纵向流程：从上节点底边中点连到下节点顶边中点
      if (Math.abs(x1 - x2) < 0.5) {
        path.setAttribute("d", `M${x1},${y1}L${x2},${y2}`);
      } else {
        const midY = +((y1 + y2) / 2).toFixed(2);
        path.setAttribute("d", `M${x1},${y1}L${x1},${midY}L${x2},${midY}L${x2},${y2}`);
      }
      path.setAttribute("fill", "none");
      path.style.stroke = "#b0b7c0";
      path.style.strokeWidth = "1.75px";
      path.style.fill = "none";
    });
  }

  function applyFlowClusterMetrics(host) {
    const svg = host.querySelector("svg");
    if (!svg || svg.dataset.metricsApplied === "1") return;

    const clusterEls = [...host.querySelectorAll(".cluster")]
      .map((cluster) => {
        const rect = cluster.querySelector(":scope > rect:not(.cluster-header-bg)");
        if (!rect) return null;
        return {
          cluster,
          rect,
          x: Number(rect.getAttribute("x")) || 0,
          y: Number(rect.getAttribute("y")) || 0,
          w: Number(rect.getAttribute("width")) || 0,
          h: Number(rect.getAttribute("height")) || 0,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.y - b.y);

    const allNodes = [...host.querySelectorAll(".node")]
      .map(getFlowNodeBox)
      .filter(Boolean);

    // 先按原始容器命中节点
    clusterEls.forEach((c, idx) => {
      c.spec = FLOW_CLUSTER_SPECS[idx] || FLOW_CLUSTER_SPECS[0];
      c.nodes = allNodes
        .filter(
          (n) =>
            n.cx >= c.x - 2 &&
            n.cx <= c.x + c.w + 2 &&
            n.cy >= c.y - 2 &&
            n.cy <= c.y + c.h + 2
        )
        .sort((a, b) => a.y - b.y);
    });

    let cursorY = clusterEls.length ? clusterEls[0].y : 0;
    const nodeDy = new Map();

    clusterEls.forEach((c) => {
      const spec = c.spec;
      const frameY = cursorY;
      const contentTop = frameY + FLOW_HEADER_H;
      let y = contentTop + spec.pad;

      c.nodes.forEach((n, i) => {
        const targetTy = n.ty + (y - n.y);
        const dy = targetTy - n.ty;
        setFlowNodeTy(n.node, targetTy);
        nodeDy.set(n.node.id, (nodeDy.get(n.node.id) || 0) + dy);
        n.y = y;
        n.bottom = y + n.h;
        n.ty = targetTy;
        y = n.bottom + (i < c.nodes.length - 1 ? spec.gap : 0);
      });

      const frameH = FLOW_HEADER_H + spec.contentH;
      const frameX = c.x - FLOW_SIDE_PAD;
      const frameW = c.w + FLOW_SIDE_PAD * 2;
      c.rect.setAttribute("x", String(frameX));
      c.rect.setAttribute("y", String(frameY));
      c.rect.setAttribute("width", String(frameW));
      c.rect.setAttribute("height", String(frameH));

      const headerBg = c.cluster.querySelector(".cluster-header-bg");
      const headerLine = c.cluster.querySelector(".cluster-header-line");
      const label = c.cluster.querySelector(":scope > .cluster-label");
      if (headerBg) {
        headerBg.setAttribute("x", String(frameX));
        headerBg.setAttribute("y", String(frameY));
        headerBg.setAttribute("width", String(frameW));
        headerBg.setAttribute("height", String(FLOW_HEADER_H));
      }
      if (headerLine) {
        headerLine.setAttribute("x1", String(frameX));
        headerLine.setAttribute("x2", String(frameX + frameW));
        headerLine.setAttribute("y1", String(frameY + FLOW_HEADER_H));
        headerLine.setAttribute("y2", String(frameY + FLOW_HEADER_H));
      }
      if (label) {
        const fo = label.querySelector("foreignObject");
        const foH = fo ? Number(fo.getAttribute("height")) || 30 : 30;
        label.setAttribute(
          "transform",
          `translate(${frameX + 14}, ${frameY + Math.max(0, (FLOW_HEADER_H - foH) / 2)})`
        );
      }

      c.frameY = frameY;
      c.frameH = frameH;
      c.frameBottom = frameY + frameH;
      cursorY = c.frameBottom + FLOW_CLUSTER_GAP;
    });

    // 按最新节点位置重拉所有连线（容器内 + 跨容器）
    reconnectFlowEdges(host);

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    clusterEls.forEach((c) => {
      const x = Number(c.rect.getAttribute("x")) || 0;
      const y = Number(c.rect.getAttribute("y")) || 0;
      const w = Number(c.rect.getAttribute("width")) || 0;
      const h = Number(c.rect.getAttribute("height")) || 0;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + w);
      maxY = Math.max(maxY, y + h);
    });
    const vb = (svg.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb.every((n) => Number.isFinite(n))) {
      const pad = 24;
      const x0 = Math.min(vb[0], minX - pad);
      const y0 = Math.min(vb[1], minY - pad);
      const x1 = Math.max(vb[0] + vb[2], maxX + pad);
      const y1 = Math.max(vb[1] + vb[3], maxY + pad);
      svg.setAttribute("viewBox", `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
    }
    svg.dataset.metricsApplied = "1";
  }

  function finalizeFlowSvg(host) {
    styleFlowClusterHeaders(host);
    applyFlowClusterMetrics(host);
    const svg = host.querySelector("svg");
    if (!svg) return;
    const vb = (svg.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb.every((n) => Number.isFinite(n))) {
      const w = Math.ceil(vb[2]);
      const h = Math.ceil(vb[3]);
      svg.setAttribute("width", String(w));
      svg.setAttribute("height", String(h));
      svg.style.width = `${w}px`;
      svg.style.height = `${h}px`;
      svg.style.maxWidth = "none";
    }
  }

  let mermaidLoadPromise = null;
  function loadMermaid() {
    if (typeof mermaid !== "undefined") return Promise.resolve();
    if (mermaidLoadPromise) return mermaidLoadPromise;
    mermaidLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "./js/vendor/mermaid.min.js";
      script.onload = () => resolve();
      script.onerror = () => {
        mermaidLoadPromise = null;
        reject(new Error("mermaid load failed"));
      };
      document.body.appendChild(script);
    });
    return mermaidLoadPromise;
  }

  function renderFlowMermaid() {
    const host = $("#proto-flow-diagram");
    if (!host) return;
    if (typeof mermaid === "undefined") {
      loadMermaid().then(() => renderFlowMermaid()).catch(() => {});
      return;
    }
    if (flowMermaidReady && host.querySelector("svg")) {
      styleFlowClusterHeaders(host);
      return;
    }
    try {
      host.removeAttribute("data-processed");
      host.textContent = FLOW_MERMAID_SOURCE;
      mermaid.initialize({
        startOnLoad: false,
        theme: "dark",
        securityLevel: "loose",
        flowchart: {
          htmlLabels: true,
          curve: "basis",
          padding: 16,
          nodeSpacing: 44,
          rankSpacing: 56,
          wrappingWidth: 360,
          subGraphTitleMargin: {
            top: 10,
            bottom: 10,
          },
        },
        themeVariables: {
          darkMode: true,
          background: "#18191c",
          primaryColor: "#3a3d44",
          primaryTextColor: "#f3f5f7",
          primaryBorderColor: "#8b919a",
          lineColor: "#9aa3ad",
          secondaryColor: "#2c2f36",
          tertiaryColor: "#23252a",
          clusterBkg: "#25282e",
          clusterBorder: "#a0a7b0",
          titleColor: "#f3f5f7",
          fontFamily: '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif',
          fontSize: "24px",
        },
      });
      mermaid.run({ nodes: [host] }).then(() => {
        finalizeFlowSvg(host);
        flowMermaidReady = true;
      }).catch(() => {
        /* ignore render errors in demo shell */
      });
    } catch {
      /* ignore */
    }
  }

  function setProtoMode(mode) {
    const next = mode === "proto" ? "proto" : "flow";
    state.protoMode = next;
    document.body.dataset.mode = next;
    const flow = $("#proto-flow");
    if (flow) flow.hidden = next !== "flow";
    if (next === "flow") {
      closeRoleMenu();
      closeDiffDrawer();
      closeLightbox();
      window.scrollTo(0, 0);
      renderFlowMermaid();
      flow?.focus?.();
    }
    schedulePersist();
  }

  function enterProductPrototype() {
    setProtoMode("proto");
    // 进入方案页时默认隐藏「改 / 新增」改动标记
    setProtoMarkersHidden(true);
    // 定位到老师端「应用入口」首页（非拓展学习方案内页）
    setTerminal("pc");
    state.pcPage = "home";
    setRole("teacher");
    showPcHome();
  }

  function showBusinessFlow() {
    setProtoMode("flow");
  }

  function bind() {
    ["click", "change", "input", "keydown", "mouseover", "mouseout", "dragover", "drop", "focusin", "focusout"].forEach(
      (type) => {
        document.addEventListener(type, syncManageScopeFromEvent, true);
      }
    );
    $("#proto-flow-enter")?.addEventListener("click", enterProductPrototype);
    $("#proto-flow-back")?.addEventListener("click", showBusinessFlow);

    $$(".seg__btn[data-terminal]").forEach((btn) => {
      btn.addEventListener("click", () => setTerminal(btn.dataset.terminal));
    });

    $("#proto-markers-toggle")?.addEventListener("click", () => {
      setProtoMarkersHidden(!document.body.classList.contains("is-proto-markers-off"));
    });

    $$(".pc-role-hotspot").forEach((hot) => {
      hot.addEventListener("click", (e) => {
        e.stopPropagation();
        const menu = $(".role-menu");
        if (menu?.classList.contains("is-open")) closeRoleMenu();
        else openRoleMenu(hot);
      });
    });

    $$("[data-role-switch]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const menu = $(".role-menu");
        if (menu?.classList.contains("is-open")) closeRoleMenu();
        else openRoleMenu(btn);
      });
    });

    $$(".role-menu__item[data-role]").forEach((item) => {
      item.addEventListener("click", () => setRole(item.dataset.role));
    });

    $(".backdrop")?.addEventListener("click", closeRoleMenu);

    $$("[data-action='open-pc-module']").forEach((el) => {
      el.addEventListener("click", () => {
        if (state.role === "jiaowu") state.jwNav = "manage";
        else state.tcNav = "manage";
        openPcModule();
      });
    });

    $$("[data-action='open-my-resources']").forEach((el) => {
      el.addEventListener("click", () => openMyResources());
    });

    $$("[data-action='open-add-resource']").forEach((el) => {
      el.addEventListener("click", () => openAddResource());
    });

    $$("[data-action='close-add-resource']").forEach((el) => {
      el.addEventListener("click", () => openMyResources());
    });

    uploadCwShare = mountUploadSharePlace($("#res-upload-cw-modal"));
    uploadVideoShare = mountUploadSharePlace($("#res-upload-video-modal"));
    resSharePlace = mountUploadSharePlace($("#res-share-modal"));
    $$("[data-action='open-upload-cw']").forEach((el) => {
      el.addEventListener("click", () => openUploadCw());
    });
    $("#res-upload-cw-modal .res-upload-file-btn")?.addEventListener("click", () => {
      const picked = $("#res-upload-cw-modal .res-upload-picked");
      if (picked) picked.hidden = false;
    });
    $$("[data-action='open-upload-video']").forEach((el) => {
      el.addEventListener("click", () => openUploadVideo());
    });
    $$("[data-close-upload-cw]").forEach((el) => {
      el.addEventListener("click", () => closeUploadCw());
    });
    $$("[data-close-upload-video]").forEach((el) => {
      el.addEventListener("click", () => closeUploadVideo());
    });
    function applyUploadCwResult() {
      const modal = $("#res-upload-cw-modal");
      if (!modal) return;
      const on = (value) =>
        !!modal.querySelector(`input[name="upload-share-to"][value="${value}"]`)?.checked;
      resShareMarks.school = on("school");
      resShareMarks.leke = on("leke");
      resShareMarks.region = on("region");
      const xiaoben = on("xiaoben");
      resShareMarks.xiaoben = xiaoben;
      if (xiaoben) {
        const mode =
          modal.querySelector("[data-upload-share-mode]:checked")?.value === "pack" ? "pack" : "learner";
        resShareXiaobenSnap.shared = true;
        resShareXiaobenSnap.mode = mode;
        if (mode === "learner") {
          resShareXiaobenSnap.learnerKeys = collectLearnerKeys(
            modal.querySelector("[data-upload-share-learner-list]")
          );
          resShareXiaobenSnap.placeId = uploadCwShare?.placeId?.() || "";
        }
      } else {
        resShareXiaobenSnap.shared = false;
      }
    }
    $$("[data-upload-ok]").forEach((el) => {
      el.addEventListener("click", () => {
        if (el.dataset.uploadOk === "cw") {
          applyUploadCwResult();
          openMyResources();
          renderResShareTags();
          return;
        }
        closeUploadVideo();
      });
    });
    $$("#res-upload-cw-form, #res-upload-video-form").forEach((form) => {
      form.addEventListener("submit", (event) => event.preventDefault());
    });

    $$("[data-action='open-res-share']").forEach((el) => {
      el.addEventListener("click", () => openResShare());
    });
    $$("[data-action='open-res-del']").forEach((el) => {
      el.addEventListener("click", () => openResDelete());
    });
    $$("[data-close-res-del]").forEach((el) => {
      el.addEventListener("click", () => closeResDelete());
    });
    $("#res-del-ok")?.addEventListener("click", () => closeResDelete());

    $$("[data-file-scheme]").forEach((btn) => {
      btn.addEventListener("click", () => setFileShareScheme(btn.dataset.fileScheme));
    });
    $$("#res-xb-modal [data-xb-scheme]").forEach((btn) => {
      btn.addEventListener("click", () => setXbShareScheme(btn.dataset.xbScheme));
    });
    $("#res-share-mode")?.addEventListener("change", () => {
      if (shareSelectedId === "pack-teacher") shareSelectedId = "";
      syncShareTarget();
      renderShareTree();
    });
    const learnerList = $("#res-share-learner-list");
    learnerList?.addEventListener("click", toggleLearnerNode);
    learnerList?.addEventListener("change", (event) => {
      changeLearnerNode(event);
      updateShareLearnerCount(learnerList);
      syncShareTarget();
    });
    const packLearnerTree = $("#res-pack-learners-tree");
    packLearnerTree?.addEventListener("click", toggleLearnerNode);
    packLearnerTree?.addEventListener("change", (event) => {
      changeLearnerNode(event);
      updatePackLearnerCount(packLearnerTree);
    });
    prepareLearnerTree(learnerList);
    updateShareLearnerCount(learnerList);
    $$('#res-share-library input[name="share-to"]').forEach((el) => {
      el.addEventListener("change", () => {
        if (el.value === "xiaoben" && el.checked && hasXiaobenShareHistory()) {
          applyXiaobenShareSnapToUi();
        }
        if (fileShareUsesTeacherPack()) {
          if (!shareSelectedId || !findShareNode(shareSelectedId, shareTree)) shareSelectedId = "pack-teacher";
        } else if (shareSelectedId === "pack-teacher") {
          shareSelectedId = "";
        }
        syncShareTarget();
        renderShareTree();
      });
    });
    $("#res-share-group")?.querySelector(".res-share-drop__btn")?.addEventListener("click", (event) => {
      event.stopPropagation();
      const drop = $("#res-share-group");
      setShareGroupOpen(!drop?.classList.contains("is-open"));
    });
    document.addEventListener("click", (event) => {
      if (event.target.closest("#res-share-group")) return;
      setShareGroupOpen(false);
    });

    const usagePage = $("#pc-teacher-my-resources");
    let usageTimer = null;
    const showUsageShot = () => {
      clearTimeout(usageTimer);
      usagePage?.classList.add("is-usage-open");
    };
    const hideUsageShotSoon = () => {
      clearTimeout(usageTimer);
      usageTimer = setTimeout(() => {
        if ($("#res-use-modal")?.classList.contains("is-open")) return;
        if ($("#res-xb-modal")?.classList.contains("is-open")) return;
        usagePage?.classList.remove("is-usage-open");
      }, 200);
    };
    $(".res-usage-hotspot")?.addEventListener("mouseenter", showUsageShot);
    $(".res-usage-hotspot")?.addEventListener("mouseleave", hideUsageShotSoon);
    $(".res-usage-panel")?.addEventListener("mouseenter", showUsageShot);
    $(".res-usage-panel")?.addEventListener("mouseleave", hideUsageShotSoon);
    $$("[data-action='open-res-use']").forEach((el) => {
      el.addEventListener("click", () => openResUse());
    });
    const xbShare = mountXbShare();
    $$("[data-action='open-xb-share']").forEach((el) => {
      el.addEventListener("click", () => xbShare?.open());
    });
    $$("[data-close-use]").forEach((el) => {
      el.addEventListener("click", () => closeResUse());
    });

    $("#res-share-app")?.addEventListener("change", syncResShareApp);
    $("#res-share-form")?.addEventListener("submit", (event) => event.preventDefault());
    $$('input[name="xb-share-to"]').forEach((el) => {
      el.addEventListener("change", syncShareTarget);
    });
    $("#res-share-new-pack")?.addEventListener("click", () => {
      if (shareComposer?.root) {
        $("#res-share-tree .res-share-compose__input")?.focus();
        return;
      }
      shareComposer = { root: true, draft: "", error: false };
      renderShareTree();
    });
    $("#res-share-ok")?.addEventListener("click", () => {
      if ($("#res-share-ok")?.disabled) return;
      if (fileShareScheme === "a" || !fileShareAppIsXiaoben()) {
        if (fileShareChecked("school")) resShareMarks.school = true;
        if (fileShareChecked("leke")) resShareMarks.leke = true;
        if (fileShareChecked("region")) resShareMarks.region = true;
        if (fileShareScheme === "a") {
          if (fileShareChecked("xiaoben")) {
            resShareMarks.xiaoben = true;
            captureXiaobenShareSnap();
          } else {
            resShareMarks.xiaoben = false;
            resShareXiaobenSnap.shared = false;
          }
        }
      } else {
        resShareMarks.xiaoben = true;
        captureXiaobenShareSnap();
      }
      renderResShareTags();
      closeResShare();
      schedulePersist();
    });
    $("#res-share-tree")?.addEventListener("click", (event) => {
      const toggle = event.target.closest("[data-share-toggle]");
      const pick = event.target.closest("[data-share-pick]");
      const composeOk = event.target.closest('[data-share-compose="ok"]');
      const composeCancel = event.target.closest('[data-share-compose="cancel"]');
      if (toggle) {
        const node = findShareNode(toggle.dataset.shareToggle);
        if (node) node.open = !node.open;
        renderShareTree();
        return;
      }
      if (pick) {
        shareSelectedId = pick.dataset.sharePick;
        renderShareTree();
        syncShareTarget();
        return;
      }
      if (composeOk) confirmShareCompose();
      if (composeCancel) {
        shareComposer = null;
        renderShareTree();
      }
    });

    let shareFileDrag = null;
    const shareTreeEl = $("#res-share-tree");

    function clearShareFileDropMarks() {
      shareTreeEl?.querySelectorAll(".res-file.is-drop-before, .res-file.is-drop-after, .res-file.is-dragging").forEach((el) => {
        el.classList.remove("is-drop-before", "is-drop-after", "is-dragging");
      });
    }

    shareTreeEl?.addEventListener("dragstart", (event) => {
      const row = event.target.closest(".res-file");
      if (!row) return;
      shareFileDrag = { dirId: row.dataset.fileDir, index: Number(row.dataset.fileIndex) };
      row.classList.add("is-dragging");
      $("#res-share-float-menu")?.setAttribute("hidden", "");
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(shareFileDrag.index));
      }
    });
    shareTreeEl?.addEventListener("dragover", (event) => {
      const row = event.target.closest(".res-file");
      if (!row || !shareFileDrag || row.dataset.fileDir !== shareFileDrag.dirId) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      const after = event.clientY > row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2;
      clearShareFileDropMarks();
      document.querySelector(`.res-file[data-file-index="${shareFileDrag.index}"][data-file-dir="${shareFileDrag.dirId}"]`)?.classList.add("is-dragging");
      row.classList.add(after ? "is-drop-after" : "is-drop-before");
    });
    shareTreeEl?.addEventListener("drop", (event) => {
      const row = event.target.closest(".res-file");
      if (!row || !shareFileDrag || row.dataset.fileDir !== shareFileDrag.dirId) return;
      event.preventDefault();
      const from = shareFileDrag.index;
      const rect = row.getBoundingClientRect();
      let to = Number(row.dataset.fileIndex);
      if (event.clientY > rect.top + rect.height / 2) to += 1;
      moveShareFile(shareFileDrag.dirId, from, to);
      shareFileDrag = null;
      renderShareTree();
    });
    shareTreeEl?.addEventListener("dragend", () => {
      shareFileDrag = null;
      clearShareFileDropMarks();
    });

    let shareDirId = "";
    let shareNodeKind = "dir";
    let shareDeleteId = "";
    let shareMenuTimer = null;
    const shareFloatMenu = $("#res-share-float-menu");

    function placeShareDirMenu(more) {
      if (!shareFloatMenu || !more) return;
      clearTimeout(shareMenuTimer);
      shareDirId = more.dataset.dirId || "";
      shareNodeKind = more.dataset.nodeKind === "pack" ? "pack" : "dir";
      syncPackFloatMenu(shareFloatMenu, shareNodeKind, more.dataset.nodeFixed === "1");
      const btn = more.querySelector(".res-node__more-btn");
      const host = $("#res-share-modal .xb-modal__dialog");
      if (!btn || !host) return;
      shareFloatMenu.hidden = false;
      const rect = btn.getBoundingClientRect();
      const box = host.getBoundingClientRect();
      const menuWidth = shareFloatMenu.offsetWidth || 112;
      shareFloatMenu.style.left = `${Math.max(8, rect.right - box.left - menuWidth)}px`;
      shareFloatMenu.style.top = `${rect.bottom - box.top + 4}px`;
    }

    function hideShareDirMenuSoon() {
      clearTimeout(shareMenuTimer);
      shareMenuTimer = setTimeout(() => {
        if (shareFloatMenu) shareFloatMenu.hidden = true;
        shareDirId = "";
      }, 160);
    }

    $("#res-share-tree")?.addEventListener("mouseover", (event) => {
      const more = event.target.closest(".res-node__more");
      if (more) placeShareDirMenu(more);
    });
    $("#res-share-tree")?.addEventListener("mouseout", (event) => {
      const more = event.target.closest(".res-node__more");
      if (!more) return;
      if (more.contains(event.relatedTarget) || shareFloatMenu?.contains(event.relatedTarget)) return;
      hideShareDirMenuSoon();
    });
    shareFloatMenu?.addEventListener("mouseenter", () => clearTimeout(shareMenuTimer));
    shareFloatMenu?.addEventListener("mouseleave", hideShareDirMenuSoon);
    shareFloatMenu?.addEventListener("click", (event) => {
      const id = shareDirId;
      if (!id) return;
      if (event.target.closest("[data-share-learners]")) {
        const node = findShareNode(id);
        shareFloatMenu.hidden = true;
        shareDirId = "";
        openPackLearners(node?.name || "");
        return;
      }
      if (event.target.closest("[data-share-add-dir]")) {
        if (shareNodeKind === "pack") {
          const node = findShareNode(id);
          if (node) node.open = true;
          shareComposer = { parentId: id, draft: "", error: false };
        } else {
          shareComposer = { afterId: id, draft: "", error: false };
        }
        shareFloatMenu.hidden = true;
        shareDirId = "";
        renderShareTree();
        return;
      }
      if (event.target.closest("[data-share-edit-dir]")) {
        const node = findShareNode(id);
        shareComposer = { editId: id, draft: node?.name || "", error: false };
        shareFloatMenu.hidden = true;
        shareDirId = "";
        renderShareTree();
        return;
      }
      if (!event.target.closest("[data-share-del-dir]")) return;
      const node = findShareNode(id);
      const kind = shareNodeKind;
      shareFloatMenu.hidden = true;
      shareDirId = "";
      const needsConfirm = kind === "pack" ? (node?.children || []).length > 0 : shareDirHasResources(node);
      if (needsConfirm) {
        shareDeleteId = id;
        openShareDeleteConfirm(kind);
        return;
      }
      removeShareDir(id);
    });

    function closeShareDeleteConfirm() {
      shareDeleteId = "";
      const confirm = $("#res-share-confirm");
      if (confirm) confirm.hidden = true;
    }

    $$("[data-share-confirm-cancel]").forEach((el) => {
      el.addEventListener("click", closeShareDeleteConfirm);
    });
    $("#res-share-confirm-ok")?.addEventListener("click", () => {
      const id = shareDeleteId;
      closeShareDeleteConfirm();
      if (id) removeShareDir(id);
    });

    $("#res-share-tree")?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target.classList.contains("res-share-compose__input")) {
        event.preventDefault();
        confirmShareCompose();
      }
    });

    $$("[data-close-share]").forEach((el) => {
      el.addEventListener("click", () => closeResShare());
    });

    $$("[data-action='back-pc-home']").forEach((el) => {
      el.addEventListener("click", () => showPcHome());
    });

    $("#pc-back")?.addEventListener("click", showPcHome);
    $("#pc-jiaowu-back")?.addEventListener("click", showPcHome);

    $$("[data-action='open-pad-xiaoben']").forEach((el) => {
      el.addEventListener("click", openPadXbHomeFresh);
    });
    $$("[data-action='open-pad-xb-math']").forEach((el) => {
      el.addEventListener("click", () => {
        padXbSubject = "数学";
        padXbGrade = PAD_XB_STUDENT_GRADE;
        openPadXbHomeFresh();
      });
    });

    $$("[data-action='open-pad-jingxuan']").forEach((el) => {
      el.addEventListener("click", () => openPadModule("jingxuan"));
    });

    $$("[data-pad-back]").forEach((el) => {
      el.addEventListener("click", showPadHome);
    });

    $("#pad-xb-subjects")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pad-xb-subject]");
      if (!btn) return;
      padXbSubject = btn.dataset.padXbSubject || "语文";
      resetPadXbListScroll();
      renderPadXbHome();
      schedulePersist();
    });

    $("#pad-xb-grade")?.addEventListener("change", (e) => {
      const next = e.target.value || "七年级";
      padXbGrade = PAD_XB_GRADES.includes(next) ? next : "七年级";
      resetPadXbListScroll();
      renderPadXbHome();
      schedulePersist();
    });

    $("#pad-xb-resource-sources")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pad-xb-source]");
      if (!btn) return;
      const next = btn.dataset.padXbSource;
      if ((next !== "teacher" && next !== "school") || next === padXbResourceSource) return;
      padXbResourceSource = next;
      resetPadXbListScroll();
      syncPadXbResourceSourceUI();
      renderPadXbCourses();
      schedulePersist();
    });

    $("#pad-xb-search-open")?.addEventListener("click", () => openPadXbHomeSearch());
    $("#pad-xb-search-cancel")?.addEventListener("click", () => closePadXbHomeSearch());
    $("#pad-xb-search-clear")?.addEventListener("click", () => {
      padXbSearchQuery = "";
      resetPadXbListScroll();
      const input = $("#pad-xb-search-input");
      if (input) {
        input.value = "";
        input.focus();
      }
      syncPadXbHomeSearchUI();
      renderPadXbCourses();
    });
    $("#pad-xb-search-input")?.addEventListener("input", (e) => {
      padXbSearchQuery = e.target.value || "";
      resetPadXbListScroll();
      syncPadXbHomeSearchUI();
      renderPadXbCourses();
    });
    $("#pad-xb-search-input")?.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closePadXbHomeSearch();
    });

    $("#pad-xb-course-grid")?.addEventListener("click", (e) => {
      const card = e.target.closest("[data-pad-xb-course]");
      if (!card) return;
      padXbListScrollTop = $("#pad-xb-course-grid")?.scrollTop || 0;
      openPadXbCourse(card.dataset.padXbCourse || "");
    });

    $("#pad-xb-teacher-inbox-back")?.addEventListener("click", backPadXbTeacherInbox);
    $("#pad-xb-inbox-tabs")?.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-pad-inbox-tab]");
      if (!tab) return;
      padXbInboxTypeFilter = tab.dataset.padInboxTab || "ware";
      if (!padXbInboxIsSingleTab()) padXbInboxStatusFilter = "all";
      renderPadXbTeacherInbox();
      schedulePersist();
    });
    $("#pad-xb-inbox-status")?.addEventListener("change", (e) => {
      padXbInboxStatusFilter = e.target.value || "all";
      renderPadXbTeacherInbox();
      schedulePersist();
    });
    $("#pad-xb-teacher-inbox-list")?.addEventListener("click", (e) => {
      const dirBtn = e.target.closest("[data-pad-place-dir]");
      if (dirBtn) {
        padXbPlaceDirId = dirBtn.dataset.padPlaceDir || "";
        renderPadXbTeacherInbox();
        schedulePersist();
        return;
      }
      const pack = e.target.closest("[data-pad-inbox-pack]");
      if (pack) {
        openPadXbCourse(pack.dataset.padInboxPack || "", {
          fromTeacherInbox: true,
          teacherInboxId: padXbTeacherInboxId,
        });
        return;
      }
      const video = e.target.closest("[data-pad-inbox-video]");
      if (video) {
        openPadXbStandaloneFromInbox(video.dataset.padInboxVideo || "", "video");
        return;
      }
      const ware = e.target.closest("[data-pad-inbox-ware]");
      if (ware) {
        openPadXbStandaloneFromInbox(ware.dataset.padInboxWare || "", "ware");
        return;
      }
      const paper = e.target.closest("[data-pad-inbox-paper]");
      if (paper) {
        openPadXbStandaloneFromInbox(
          paper.dataset.padInboxItem || "",
          "paper",
          paper.dataset.padInboxPaper || "answer"
        );
      }
    });

    $("#pad-xb-course-back")?.addEventListener("click", backPadXbCourseToList);
    $$("#pad-xb-course-b-back, #pad-xb-course-c-back").forEach((el) => {
      el.addEventListener("click", backPadXbCourseToList);
    });
    $("#pad-xb-course-continue")?.addEventListener("click", () => {
      showToast("继续学习（原型示意）");
    });
    $("#pad-xb-course-cache")?.addEventListener("click", () => {
      showToast("缓存资源（原型示意）");
    });
    $$("#pad-xb-course-b-cache, #pad-xb-course-c-cache").forEach((el) => {
      el.addEventListener("click", () => showToast("缓存资源（原型示意）"));
    });
    $("#pad-xb-course-add-note")?.addEventListener("click", () => {
      showToast("添加笔记（原型示意）");
    });
    $$("#pad-xb-course-b-exit-play, #pad-xb-course-c-exit-play").forEach((el) => {
      el.addEventListener("click", () => exitPadXbBVideoPlay());
    });
    $$("#pad-xb-course-b-episodes, #pad-xb-course-c-episodes").forEach((el) => {
      el.addEventListener("click", () => {
        const sheet = padXbSchemeEl("episode-sheet");
        setPadXbBEpisodeSheet(!!sheet?.hidden);
        if (sheet && !sheet.hidden) renderPadXbBCatalog();
      });
    });
    $$("#pad-xb-course-b-episode-close, #pad-xb-course-c-episode-close").forEach((el) => {
      el.addEventListener("click", () => setPadXbBEpisodeSheet(false));
    });
    $$("[data-pad-course-tab]").forEach((tab) => {
      tab.addEventListener("click", () => {
        setPadCourseTab(tab.dataset.padCourseTab || "notes");
      });
    });
    document.addEventListener("click", (e) => {
      const schemeBtn = e.target.closest("[data-pad-scheme]");
      if (!schemeBtn) return;
      if (!schemeBtn.closest("#pad-xb-course, #pad-xb-course-b, #pad-xb-course-c")) return;
      setPadXbCourseScheme(schemeBtn.dataset.padScheme || "b", { force: true, reopen: true });
    });

    $("#pad-xb-course")?.addEventListener("click", (e) => {
      const focusBlock = e.target.closest("[data-pad-focus]");
      if (focusBlock) setPadXbFocusLesson(focusBlock.dataset.padFocus || "l1");
      if (e.target.closest("[data-pad-open-ware]")) {
        openPadXbCourseware();
        return;
      }
      const hwAction = e.target.closest("[data-pad-hw-action]");
      if (hwAction) {
        handlePadXbHwCardAction(hwAction.dataset.padHwAction || "answer");
        return;
      }
      const actionBtn = e.target.closest("[data-pad-resource-action]");
      if (!actionBtn) return;
      showToast(`${actionBtn.dataset.padResourceAction || "操作"}（原型示意）`);
    });

    const handlePadXbCatalogSchemeClick = (e) => {
      if (e.target.closest("#pad-xb-course-b-play, #pad-xb-course-c-play")) {
        showToast("视频播放中（原型示意）");
        return;
      }
      const hwAction = e.target.closest("[data-pad-hw-action]");
      if (hwAction) {
        e.preventDefault();
        e.stopPropagation();
        handlePadXbHwCardAction(hwAction.dataset.padHwAction || "answer");
        return;
      }
      const openPaper = e.target.closest("[data-pad-b-open-paper]");
      if (openPaper) {
        const paperId = openPaper.dataset.padBItem;
        if (paperId) padXbBFocusId = paperId;
        handlePadXbHwCardAction(openPaper.dataset.padBOpenPaper || "answer");
        return;
      }
      const openWare = e.target.closest("[data-pad-b-open-ware], [data-pad-open-ware]");
      if (openWare) {
        const wareId = openWare.dataset.padBOpenWare;
        if (wareId) padXbBFocusId = wareId;
        openPadXbCourseware();
        return;
      }
      const openVideo = e.target.closest("[data-pad-b-open-video]");
      if (openVideo) {
        enterPadXbBVideoPlay(openVideo.dataset.padBOpenVideo || "");
        return;
      }
    };
    $("#pad-xb-course-b")?.addEventListener("click", handlePadXbCatalogSchemeClick);
    $("#pad-xb-course-c")?.addEventListener("click", handlePadXbCatalogSchemeClick);

    $("#pad-xb-ware")?.addEventListener("click", handlePadXbWareClick);
    $("#pad-xb-ware")?.addEventListener("mousemove", handlePadXbWareMove);
    $("#pad-xb-ware")?.addEventListener("mouseleave", () => setPadImgPageCursor($("#pad-xb-ware"), false));
    $("#pad-xb-video")?.addEventListener("click", handlePadXbVideoClick);
    $("#pad-xb-video")?.addEventListener("mousemove", handlePadXbVideoMove);
    $("#pad-xb-video")?.addEventListener("mouseleave", () => setPadImgPageCursor($("#pad-xb-video"), false));
    $("#pad-xb-video-notes")?.addEventListener("click", handlePadXbVideoNotesClick);
    $("#pad-xb-video-notes")?.addEventListener("mousemove", handlePadXbVideoNotesMove);
    $("#pad-xb-video-notes")?.addEventListener("mouseleave", () => setPadImgPageCursor($("#pad-xb-video-notes"), false));
    $("#pad-xb-hw")?.addEventListener("click", handlePadXbHwPageClick);
    $("#pad-xb-hw")?.addEventListener("mousemove", handlePadXbHwPageMove);
    $("#pad-xb-hw")?.addEventListener("mouseleave", () => setPadImgPageCursor($("#pad-xb-hw"), false));
    $("#pad-xb-hw-grade")?.addEventListener("click", handlePadXbHwGradeClick);
    $("#pad-xb-hw-grade")?.addEventListener("mousemove", handlePadXbHwGradeMove);
    $("#pad-xb-hw-grade")?.addEventListener("mouseleave", () => setPadImgPageCursor($("#pad-xb-hw-grade"), false));
    $("#pad-xb-hw-report")?.addEventListener("click", handlePadXbHwReportClick);
    $("#pad-xb-hw-report")?.addEventListener("mousemove", handlePadXbHwReportMove);
    $("#pad-xb-hw-report")?.addEventListener("mouseleave", () => setPadImgPageCursor($("#pad-xb-hw-report"), false));
    $("#pad-xb-hw-detail")?.addEventListener("click", handlePadXbHwDetailClick);
    $("#pad-xb-hw-detail")?.addEventListener("mousemove", handlePadXbHwDetailMove);
    $("#pad-xb-hw-detail")?.addEventListener("mouseleave", () => setPadImgPageCursor($("#pad-xb-hw-detail"), false));
    $("#pad-xb-hw-status")?.addEventListener("click", handlePadXbHwStatusClick);
    $("#pad-xb-hw-status")?.addEventListener("mousemove", handlePadXbHwStatusMove);
    $("#pad-xb-hw-status")?.addEventListener("mouseleave", () => setPadImgPageCursor($("#pad-xb-hw-status"), false));

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!$("#proto-lightbox")?.hidden) {
          closeLightbox();
          return;
        }
        if (!$("#proto-diff-drawer")?.hidden) {
          closeDiffDrawer();
          return;
        }
        if ($("#jw-review-modal")?.classList.contains("is-open")) {
          closeReviewModal();
          return;
        }
        if ($("#xb-edit-modal")?.classList.contains("is-open")) {
          closeEditModal();
          return;
        }
        if ($("#xb-move-modal")?.classList.contains("is-open")) {
          closeMoveModal();
          return;
        }
        if ($("#xb-audit-modal")?.classList.contains("is-open")) {
          closeAuditModal();
          return;
        }
        if ($("#xb-withdraw-modal")?.classList.contains("is-open")) {
          closeWithdrawModal();
          return;
        }
        if ($("#xb-submit-modal")?.classList.contains("is-open")) {
          closeSubmitModal();
          return;
        }
        if ($("#xb-del-modal")?.classList.contains("is-open")) {
          closeDelModal();
          return;
        }
        if ($("#jw-manage-del-modal")?.classList.contains("is-open")) {
          closeManageDelModal();
          return;
        }
        if ($("#jw-learner-remove-modal")?.classList.contains("is-open")) {
          closeLearnerRemoveModal();
          return;
        }
        if ($("#jw-learners-mode-modal")?.classList.contains("is-open")) {
          closeLearnersModeConfirmModal();
          return;
        }
        if ($("#jw-student-detail-modal")?.classList.contains("is-open")) {
          closeStudentDetailModal();
          return;
        }
        if ($("#jw-publish-now-modal")?.classList.contains("is-open")) {
          closePublishNowModal();
          return;
        }
        if ($("#jw-manage-off-modal")?.classList.contains("is-open")) {
          closeManageOffModal();
          return;
        }
        if ($("#jw-import-restore-modal")?.classList.contains("is-open")) {
          closeImportRestoreModal();
          return;
        }
        if ($("#jw-add-course-modal")?.classList.contains("is-open")) {
          closeAddCourseModal();
          return;
        }
        if ($("#xb-cw-modal")?.classList.contains("is-open")) {
          closeCwModal();
          return;
        }
        if ($("#xb-hw-modal")?.classList.contains("is-open")) {
          closeHwModal();
          return;
        }
        if ($("#xb-pick-modal")?.classList.contains("is-open")) {
          closePickModal();
          return;
        }
        closeAddModal();
        closeRoleMenu();
      }
    });

    bindDiffNotes();
    updateDiffNotes();
    bindTeacherListChecks();
    bindJiaowuLib();
    bindPublishPage();
    bindAddModal();
    bindPickModal();
    bindHwModal();
    bindCwModal();
    bindDelModal();
    bindManageDelModal();
    bindPublishNowModal();
    bindManageOffModal();
    bindLearnersPage();
    bindAddCourseModal();
    bindSubmitModal();
    bindWithdrawModal();
    bindAuditModal();
    bindReviewModal();
    bindGroupAndMove();
    bindEditModal();
  }

  const PREVIEW = {
    video: "https://www.letaoedu.com/page/lt/weike/preview?cwId=42290&_t=1791535954387",
    paper: "https://www.letaoedu.com/proxy/paper/auth/common/paper/view.htm?paperId=4978646",
    // 原型演示：默认课件预览走本地真实资源（PDF 便于浏览器内直接查看）
    courseware: "./assets/courseware/yi-ci-hanshu-ke1.pdf",
    coursewareFile: "./assets/courseware/yi-ci-hanshu-ke1.ppt",
  };

  function makePageUrl(videoName) {
    return `./make.html?title=${encodeURIComponent(videoName || "未命名视频")}`;
  }

  function escapeHref(url) {
    return String(url).replace(/&/g, "&amp;");
  }

  function openExternalUrl(url) {
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function resolveCwCatalogItem(cw) {
    if (cw == null) return null;
    if (typeof cw === "number") return CW_ITEMS[cw] || null;
    if (typeof cw.cwIndex === "number" && CW_ITEMS[cw.cwIndex]) return CW_ITEMS[cw.cwIndex];
    if (cw.name) {
      const idx = CW_ITEMS.findIndex((item) => item.name === cw.name);
      if (idx >= 0) return CW_ITEMS[idx];
    }
    return null;
  }

  function getCwPreviewUrl(cw) {
    const item = resolveCwCatalogItem(cw);
    return item?.previewUrl || PREVIEW.courseware;
  }

  function getCwDownloadUrl(cw) {
    const item = resolveCwCatalogItem(cw);
    return item?.fileUrl || PREVIEW.coursewareFile || PREVIEW.courseware;
  }

  let courseListSeq = 1;
  const courseList = [
    {
      id: courseListSeq++,
      subject: "数学",
      stageSubject: "初中数学",
      videoName: "一次函数的图像",
      resourceType: "courseware",
      groupName: "函数",
      maker: "蒋雯",
      homeworks: [],
      coursewares: [
        { key: "seed-cw-1", name: "一次函数的图像", cwIndex: 2 },
      ],
      audit: "无",
      createdAt: "2026-10-10 10:01:58",
      updatedAt: "2026-10-10 10:01:58",
      status: "reviewing",
      action: "移动",
      auditRecords: [],
    },
    {
      id: courseListSeq++,
      subject: "数学",
      stageSubject: "初中数学",
      videoName: "一次函数的性质",
      resourceType: "paper",
      groupName: "函数",
      maker: "蒋雯",
      homeworks: [
        { key: "seed-hw-1", name: "一次函数的性质", paperIndex: 3 },
      ],
      coursewares: [],
      audit: "无",
      createdAt: "2026-10-09 17:06:33",
      updatedAt: "2026-10-10 09:19:05",
      status: "passed",
      action: "移动",
      auditRecords: [
        {
          time: "2026-10-10 09:19:05",
          reviewer: "蒋雯",
          opinion: "无",
          result: "pass",
        },
      ],
    },
    {
      id: courseListSeq++,
      subject: "数学",
      stageSubject: "初中数学",
      videoName: "一次函数在实际生活中的应用",
      resourceType: "video",
      groupName: "函数",
      maker: "蒋雯",
      homeworks: [
        {
          key: "seed-hw-2",
          name: "一次函数与实际问题——应用专项练习",
          paperIndex: 7,
        },
      ],
      coursewares: [
        { key: "seed-cw-2", name: "一次函数与实际问题", cwIndex: 7 },
      ],
      audit: "视频不达标",
      createdAt: "2026-10-09 16:52:14",
      updatedAt: "2026-10-10 09:17:50",
      status: "rejected",
      action: "制作",
      auditRecords: [
        {
          time: "2026-10-10 09:17:50",
          reviewer: "蒋雯",
          opinion: "视频不达标",
          result: "reject",
        },
      ],
    },
  ];

  const MANAGE_SEED_TITLE_RENAMES = {
    有理数及其运算: "蒋雯老师教的七年级3个班全体学生",
    整式的加减: "函数（3个班的尖子生）",
    一元一次方程: "函数（3个班的中等生）",
    几何图形初步: "函数（3个班吊车尾的宝贝）",
    相交线与平行线: "代数（3个班的尖子生）",
  };

  const TEACHER_SEED_PATCHES = {
    一次函数专项训练: { title: "函数（3个班的尖子生）", teacherName: "蒋雯", subject: "数学" },
    英语听说专项训练: { title: "函数（3个班的中等生）", teacherName: "蒋雯", subject: "数学" },
    古诗文诵读指导: { title: "立体几何（2个班的尖子生）", teacherName: "李慧", subject: "数学" },
  };

  const JW_SEED_TITLES = {
    1: "开通拓展学习的全部学生",
    2: "数列（冲刺班）",
    3: "数列（实验班）",
    4: "数列（平行班）",
    5: "立体几何（冲刺班）",
  };

  let manageListSeq = 1;
  const manageCourseList = [
    {
      id: manageListSeq++,
      title: "蒋雯老师教的七年级3个班全体学生",
      tags: ["vod", "insert"],
      source: "jw",
      grade: "七年级",
      subject: "数学",
      lessons: 8,
      learners: 28,
      publishedAt: "2026-09-20",
      status: "on",
    },
    {
      id: manageListSeq++,
      title: "函数（3个班的尖子生）",
      tags: ["live"],
      source: "jw",
      grade: "七年级",
      subject: "数学",
      lessons: 10,
      learners: 19,
      publishedAt: "2026-10-01",
      status: "on",
    },
    {
      id: manageListSeq++,
      title: "函数（3个班的中等生）",
      tags: ["vod"],
      source: "jw",
      grade: "七年级",
      subject: "数学",
      lessons: 6,
      learners: 15,
      publishedAt: "2026-10-05",
      status: "off",
    },
    {
      id: manageListSeq++,
      title: "函数（3个班吊车尾的宝贝）",
      tags: ["vod"],
      source: "jw",
      grade: "七年级",
      subject: "数学",
      lessons: 12,
      learners: 36,
      publishedAt: "2026-09-12",
      status: "on",
    },
    {
      id: manageListSeq++,
      title: "代数（3个班的尖子生）",
      tags: ["vod"],
      source: "jw",
      grade: "七年级",
      subject: "数学",
      lessons: null,
      learners: null,
      publishedAt: null,
      status: "draft",
    },
    {
      id: manageListSeq++,
      title: "函数（3个班的尖子生）",
      source: "teacher",
      teacherName: "蒋雯",
      grade: "七年级",
      stage: "初中",
      subject: "数学",
      lessons: 5,
      learners: 24,
      publishedAt: "2026-11-02",
      status: "on",
    },
    {
      id: manageListSeq++,
      title: "函数（3个班的中等生）",
      source: "teacher",
      teacherName: "蒋雯",
      grade: "七年级",
      stage: "初中",
      subject: "数学",
      lessons: 7,
      learners: 18,
      publishedAt: "2026-10-18",
      status: "on",
    },
    {
      id: manageListSeq++,
      title: "立体几何（2个班的尖子生）",
      source: "teacher",
      teacherName: "李慧",
      grade: "七年级",
      stage: "初中",
      subject: "数学",
      lessons: 4,
      learners: 21,
      publishedAt: "2026-09-28",
      status: "off",
    },
  ];
  manageCourseList.forEach((row) => {
    if (JW_SEED_TITLES[row.id]) row.jwTitle = JW_SEED_TITLES[row.id];
  });

  function isTeacherPublishedPack(row) {
    return row?.source === "teacher";
  }

  /** 教师名称目录（如「蒋雯」）不给教务看；学习数据按单份资源包查看 */
  function isTeacherNameDirectory(row) {
    if (!row || !isTeacherPublishedPack(row)) return false;
    if (row.teacherNamed) return true;
    const name = String(row.teacherName || "").trim();
    return !!name && String(row.title || "").trim() === name;
  }

  function manageRowsForScope(scope) {
    if (scope === "tc") {
      return manageCourseList.filter((row) => !isTeacherPublishedPack(row));
    }
    if (jwManageSourceTab === "teacher") {
      return manageCourseList.filter(
        (row) => isTeacherPublishedPack(row) && !isTeacherNameDirectory(row)
      );
    }
    return manageCourseList.filter((row) => !isTeacherPublishedPack(row));
  }

  const JW_MANAGE_STAGE_OPTIONS = ["全部", "小学", "初中", "高中"];

  function manageStageLabel(row) {
    if (!row) return "--";
    if (row.stage) return row.stage;
    const grade = String(row.grade || "");
    if (/^[一二三四五六]年级$/.test(grade) || grade === "小学") return "小学";
    if (/^[七八九]年级$/.test(grade) || grade === "初中" || /^初[一二三]$/.test(grade)) return "初中";
    if (/高[一二三]/.test(grade) || grade === "高中") return "高中";
    return grade || "--";
  }

  function syncJwManageSourceTabUI() {
    const teacherTab = manageScope === "jw" && jwManageSourceTab === "teacher";
    $$("[data-jw-manage-source]").forEach((btn) => {
      const active = btn.dataset.jwManageSource === jwManageSourceTab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    const publishBtn = $("#jw-publish-btn");
    if (publishBtn) publishBtn.hidden = teacherTab;
    const teacherCol = $("#jw-manage-teacher-col");
    if (teacherCol) teacherCol.hidden = !teacherTab;
    const nameLabel = $("#jw-manage-name-label");
    const nameInput = $("#jw-manage-name-input");
    const nameField = teacherTab ? "教师名称" : "资源包名称";
    const namePlaceholder = teacherTab ? "请输入教师名称" : "请输入资源包名称";
    if (nameLabel) nameLabel.textContent = `${nameField}:`;
    if (nameInput) {
      nameInput.placeholder = namePlaceholder;
      nameInput.setAttribute("aria-label", nameField);
    }
    const gradeLabel = $("#jw-manage-grade-label");
    const gradeSelect = $("#jw-manage-grade-select");
    const gradeCol = $("#jw-manage-grade-col");
    if (gradeLabel) gradeLabel.textContent = "学段:";
    if (gradeCol) gradeCol.textContent = "学段";
    if (gradeSelect && gradeSelect.options.length !== JW_MANAGE_STAGE_OPTIONS.length) {
      const prev = gradeSelect.value || "全部";
      gradeSelect.setAttribute("aria-label", "学段");
      gradeSelect.innerHTML = JW_MANAGE_STAGE_OPTIONS.map((item) => `<option>${escapeAttr(item)}</option>`).join("");
      gradeSelect.value = JW_MANAGE_STAGE_OPTIONS.includes(prev) ? prev : "全部";
    }
    const manageCard = document.querySelector('#pc-jiaowu-lib [data-jw-panel="manage"]');
    manageCard?.classList.toggle("is-teacher-source", teacherTab);
  }

  function setJwManageSourceTab(tab) {
    jwManageSourceTab = tab === "teacher" ? "teacher" : "jw";
    syncJwManageSourceTabUI();
    renderManageTable();
    schedulePersist();
  }

  function refreshCourseViews() {
    renderCourseTable();
    renderJiaowuTable();
    renderManageTable();
  }

  function manageEmptyText(value) {
    if (value === null || value === undefined || value === "" || value === "—") {
      return `<span class="jw-empty">--</span>`;
    }
    return escapeAttr(String(value));
  }

  function manageStatusHtml(status) {
    if (status === "on") return `<span class="jw-status jw-status--on">已上架</span>`;
    if (status === "off") return `<span class="jw-status jw-status--off">已下架</span>`;
    return `<span class="jw-status jw-status--draft">待发布</span>`;
  }

  function isTeacherNamedPack() {
    // 老师 PC 端已去掉置顶的老师命名默认资源包
    return false;
  }

  function buildManageOpHtml(row) {
    if (manageScope === "jw" && isTeacherPublishedPack(row)) {
      return `<div class="jw-manage-ops">
        <button type="button" class="jw-link" data-manage-op="学习数据">学习数据</button>
      </div>`;
    }
    const lockShelf = manageScope === "tc" && isTeacherNamedPack(row);
    const status = lockShelf ? "on" : row.status;
    if (status === "draft") {
      return `<div class="jw-manage-ops">
        <button type="button" class="jw-link" data-manage-op="继续编辑">继续编辑</button>
        <button type="button" class="jw-link" data-manage-op="删除">删除</button>
      </div>`;
    }
    const moreBtn = `<div class="jw-manage-more">
        <button type="button" class="jw-manage-more__btn" data-manage-more aria-label="更多操作">⋯</button>
        <div class="jw-manage-more__menu" hidden>
          ${
            lockShelf
              ? `<button type="button" data-manage-op="学习数据">学习数据</button>
                 <button type="button" data-manage-op="修改">修改</button>`
              : status === "off"
              ? `<button type="button" data-manage-op="学习数据">学习数据</button>
                 <button type="button" data-manage-op="修改">修改</button>`
              : `<button type="button" data-manage-op="学习数据">学习数据</button>
                 <button type="button" data-manage-op="下架">下架</button>
                 <button type="button" data-manage-op="删除">删除</button>
                 <button type="button" data-manage-op="修改">修改</button>`
          }
        </div>
      </div>`;
    if (status === "off") {
      return `<div class="jw-manage-ops">
        <button type="button" class="jw-link" data-manage-op="排课">添加资源</button>
        <button type="button" class="jw-link" data-manage-op="学习名单">学习名单</button>
        <button type="button" class="jw-link" data-manage-op="上架">上架</button>
        ${moreBtn}
      </div>`;
    }
    return `<div class="jw-manage-ops">
      <button type="button" class="jw-link" data-manage-op="排课">添加资源</button>
      <button type="button" class="jw-link" data-manage-op="学习名单">学习名单</button>
      ${moreBtn}
    </div>`;
  }

  function currentTeacherName() {
    const spans = document.querySelectorAll("#pc-teacher-lib .xb-user span");
    for (const span of spans) {
      const text = span.textContent || "";
      if (text.includes("|")) return text.split("|")[0].trim();
    }
    return "蒋雯";
  }

  function manageCourseTitle(row) {
    if (!row) return "";
    if (manageScope === "jw" && row.jwTitle) return row.jwTitle;
    return row.title || "";
  }

  function renderManageTable() {
    const prevScope = manageScope;
    syncJwManageSourceTabUI();
    [
      ["jw", "#jw-manage-tbody", "#jw-manage-record-count"],
      ["tc", "#tc-manage-tbody", "#tc-manage-record-count"],
    ].forEach(([scope, tbodySel, countSel]) => {
      manageScope = scope;
      const rows = manageRowsForScope(scope);
      const countText = `共${rows.length}条记录`;
      const tbody = document.querySelector(tbodySel);
      const countEl = document.querySelector(countSel);
      const showTeacherCol = scope === "jw" && jwManageSourceTab === "teacher";
      if (tbody) {
        tbody.innerHTML = rows
          .map((row) => {
            const title = manageCourseTitle(row);
            const gradeText = manageStageLabel(row);
            const teacherCell = showTeacherCol
              ? `<td class="col-teacher">${escapeAttr(row.teacherName || "--")}</td>`
              : "";
            return `<tr data-manage-id="${row.id}" data-manage-source="${escapeAttr(row.source || "jw")}">
          <td class="col-check"><input class="xb-check" type="checkbox" aria-label="选择行" /></td>
          <td class="col-minfo">
            <div class="jw-course-cell">
              <span class="jw-course-thumb jw-course-thumb--placeholder" aria-hidden="true"></span>
              <div class="jw-course-meta">
                <div class="jw-course-title" title="${escapeAttr(title)}">${escapeAttr(title)}</div>
              </div>
            </div>
          </td>
          ${teacherCell}
          <td class="col-grade">${escapeAttr(gradeText)}</td>
          <td class="col-subject">${escapeAttr(row.subject)}</td>
          <td class="col-learners">${manageEmptyText(row.learners)}</td>
          <td class="col-publish">${manageEmptyText(row.publishedAt)}</td>
          <td class="col-mstatus">${manageStatusHtml(
            (scope === "tc" && isTeacherNamedPack(row)) || row.teacherNamed ? "on" : row.status
          )}</td>
          <td class="col-maction">${buildManageOpHtml(row)}</td>
        </tr>`;
          })
          .join("");
      }
      if (countEl) countEl.textContent = countText;
      if (scope === "jw") syncManageChecks();
    });
    manageScope = prevScope;
    schedulePersist();
  }

  function syncManageChecks() {
    const checkAll = $("#jw-manage-check-all");
    const rows = $$("#jw-manage-tbody .xb-check");
    const checkedCount = rows.filter((c) => c.checked).length;
    if (checkAll) {
      checkAll.checked = rows.length > 0 && checkedCount === rows.length;
      checkAll.indeterminate = checkedCount > 0 && checkedCount < rows.length;
    }
    const viewBtn = $("#jw-view-data-btn");
    if (viewBtn) {
      const multiSelected = checkedCount >= 2;
      viewBtn.disabled = !multiSelected;
      viewBtn.classList.toggle("xb-btn--muted", !multiSelected);
    }
  }

  let learnersCourseId = null;
  let learnDataCourseId = null;
  let learnDataCourseIds = [];
  const learnersByCourse = {};
  const removedLearnersByCourse = {};
  const devicesByCourse = {};
  const removedDevicesByCourse = {};
  const learnersMaintainModeByCourse = {};
  let learnersListKeyword = "";
  let addDeviceMatchedSerial = null;
  let pendingLearnersMaintainFlags = null;
  let pendingLearnersMaintainClear = null;
  let pendingPersonScopeAction = null;

  function normalizeLearnersMaintainFlags(raw) {
    let person = true;
    let device = true;
    let personScope = "all";
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      person = !!raw.person;
      device = !!raw.device;
      personScope = raw.personScope === "custom" ? "custom" : "all";
      if (!person && !device) {
        person = true;
        device = true;
      }
    } else if (raw === "device") {
      person = false;
      device = true;
    } else if (raw === "both") {
      person = true;
      device = true;
    } else if (raw === "person") {
      person = true;
      device = false;
    }
    return { person, device, personScope };
  }

  function getLearnersMaintainFlags(courseId = learnersCourseId) {
    if (courseId == null) {
      return manageScope === "tc"
        ? { person: true, device: false, personScope: "all" }
        : { person: true, device: true, personScope: "all" };
    }
    const key = learnersKey(courseId);
    const flags = normalizeLearnersMaintainFlags(learnersMaintainModeByCourse[key]);
    learnersMaintainModeByCourse[key] = flags;
    if (manageScope === "tc") {
      return { person: true, device: false, personScope: flags.personScope };
    }
    return { ...flags };
  }

  function isLearnersDeviceMode() {
    const flags = getLearnersMaintainFlags();
    return !!flags.device && !flags.person;
  }

  function isLearnersAllRosterMode() {
    const flags = getLearnersMaintainFlags();
    return !!flags.person && flags.personScope !== "custom";
  }

  function getLearnersMaintainMode() {
    const flags = getLearnersMaintainFlags();
    if (flags.person && flags.device) return "both";
    if (flags.device) return "device";
    return "person";
  }

  function getRosterCountForFlag(flag) {
    if (learnersCourseId == null) return 0;
    return flag === "device"
      ? getDevicesForCourse(learnersCourseId).length
      : getLearnersForCourse(learnersCourseId).length;
  }

  function clearLearnersRosterDataByFlag(flag) {
    if (learnersCourseId == null) return;
    if (flag === "device") {
      getDevicesForCourse(learnersCourseId).length = 0;
      getRemovedDevicesForCourse(learnersCourseId).length = 0;
    } else {
      getLearnersForCourse(learnersCourseId).length = 0;
      getRemovedLearnersForCourse(learnersCourseId).length = 0;
    }
    syncCourseLearnerCount(learnersCourseId);
  }

  // 在 schoolTreeData 定义后赋值，避免取到空名单
  let getAllServiceLearnerSeed = () => [];

  function fillAllRosterLearners(courseId) {
    if (courseId == null) return;
    const list = getLearnersForCourse(courseId);
    const seed = getAllServiceLearnerSeed();
    list.length = 0;
    seed.forEach((item) => list.push({ ...item }));
    getRemovedLearnersForCourse(courseId).length = 0;
    syncCourseLearnerCount(courseId);
  }

  function ensureLearnersRosterForFlags(courseId, flags) {
    if (courseId == null || !flags?.person) return;
    if (flags.personScope === "custom") return;
    // 全部名单：与「添加学生」页同源，展示开通拓展学习服务的全部学生
    fillAllRosterLearners(courseId);
  }

  function applyLearnersMaintainFlags(flags) {
    if (learnersCourseId == null) return;
    const prev = normalizeLearnersMaintainFlags(
      learnersMaintainModeByCourse[learnersKey(learnersCourseId)]
    );
    const next = normalizeLearnersMaintainFlags(flags);
    if (manageScope === "tc") next.device = prev.device;
    learnersMaintainModeByCourse[learnersKey(learnersCourseId)] = next;
    if (next.person && next.personScope !== "custom") {
      fillAllRosterLearners(learnersCourseId);
    }
    learnersListKeyword = "";
    const keywordInput = $("#jw-learners-keyword");
    if (keywordInput) keywordInput.value = "";
    addDeviceMatchedSerial = null;
    syncLearnersMaintainModeUI();
    renderLearnersTable();
    schedulePersist();
  }

  function setLearnersModeModalCopy(title, desc) {
    const titleEl = $("#jw-learners-mode-title");
    const descEl = $("#jw-learners-mode-desc");
    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = desc;
  }

  function openLearnersModeConfirmModal(nextFlags, clearFlag) {
    pendingPersonScopeAction = null;
    pendingLearnersMaintainFlags = normalizeLearnersMaintainFlags(nextFlags);
    pendingLearnersMaintainClear = clearFlag === "device" ? "device" : "person";
    setLearnersModeModalCopy(
      "确认更换名单维护方式吗？",
      "更换后，已维护的数据将清空，需重新添加才能恢复"
    );
    const modal = $("#jw-learners-mode-modal");
    if (!modal) return;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function openPersonScopeConfirmModal() {
    pendingLearnersMaintainFlags = null;
    pendingLearnersMaintainClear = null;
    pendingPersonScopeAction = "custom";
    setLearnersModeModalCopy(
      "确认切换为自定义名单吗？",
      "切换后需手动维护学生名单，当前页面上的学生数据将被清空"
    );
    const modal = $("#jw-learners-mode-modal");
    if (!modal) return;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeLearnersModeConfirmModal() {
    const modal = $("#jw-learners-mode-modal");
    if (!modal) return;
    pendingLearnersMaintainFlags = null;
    pendingLearnersMaintainClear = null;
    pendingPersonScopeAction = null;
    modal.classList.remove("is-open");
    modal.hidden = true;
    // 取消时把勾选 / 单选状态回正
    syncLearnersMaintainModeUI();
  }

  function confirmLearnersMaintainModeSwitch() {
    if (learnersCourseId == null) {
      closeLearnersModeConfirmModal();
      return;
    }
    if (pendingPersonScopeAction === "custom") {
      clearLearnersRosterDataByFlag("person");
      pendingPersonScopeAction = null;
      const modal = $("#jw-learners-mode-modal");
      if (modal) {
        modal.classList.remove("is-open");
        modal.hidden = true;
      }
      const current = getLearnersMaintainFlags();
      applyLearnersMaintainFlags({ ...current, person: true, personScope: "custom" });
      showToast("已切换为自定义名单");
      return;
    }
    if (!pendingLearnersMaintainFlags) {
      closeLearnersModeConfirmModal();
      return;
    }
    const next = pendingLearnersMaintainFlags;
    const clearFlag = pendingLearnersMaintainClear;
    if (clearFlag) clearLearnersRosterDataByFlag(clearFlag);
    pendingLearnersMaintainFlags = null;
    pendingLearnersMaintainClear = null;
    const modal = $("#jw-learners-mode-modal");
    if (modal) {
      modal.classList.remove("is-open");
      modal.hidden = true;
    }
    applyLearnersMaintainFlags(next);
    showToast("已更换名单维护方式");
  }

  function setLearnersMaintainFlag(flag, enabled) {
    if (learnersCourseId == null) return;
    const key = flag === "device" ? "device" : "person";
    const current = getLearnersMaintainFlags();
    if (!!current[key] === !!enabled) return;
    const next = { ...current, [key]: !!enabled };
    if (!next.person && !next.device) {
      showToast("请至少选择一种维护方式", "warn");
      syncLearnersMaintainModeUI();
      return;
    }
    if (!enabled && getRosterCountForFlag(key) > 0) {
      openLearnersModeConfirmModal(next, key);
      return;
    }
    applyLearnersMaintainFlags(next);
  }

  function setPersonScope(scope) {
    if (learnersCourseId == null) return;
    const nextScope = scope === "custom" ? "custom" : "all";
    const current = getLearnersMaintainFlags();
    if (!current.person) {
      syncLearnersMaintainModeUI();
      return;
    }
    if (current.personScope === nextScope) return;
    if (nextScope === "custom") {
      openPersonScopeConfirmModal();
      return;
    }
    applyLearnersMaintainFlags({ ...current, personScope: "all" });
  }

  function isLearnDataMulti() {
    return learnDataCourseIds.length > 1;
  }

  function getLearnDataCourses() {
    const ids = learnDataCourseIds.length
      ? learnDataCourseIds
      : learnDataCourseId != null
        ? [learnDataCourseId]
        : [];
    return ids
      .map((id) => manageCourseList.find((item) => item.id === id))
      .filter(Boolean);
  }

  function getLearnDataLearnersMerged() {
    const courses = getLearnDataCourses();
    const byLehao = new Map();
    courses.forEach((course) => {
      getLearnersForCourse(course.id).forEach((student) => {
        const key = String(student.lehao || student.id);
        if (!byLehao.has(key)) byLehao.set(key, { ...student });
      });
    });
    return Array.from(byLehao.values());
  }

  function getSelectedManageCourseIds() {
    return $$("#jw-manage-tbody tr[data-manage-id]")
      .filter((tr) => tr.querySelector(".xb-check")?.checked)
      .map((tr) => Number(tr.dataset.manageId))
      .filter((id) => Number.isFinite(id));
  }

  function learnersKey(courseId) {
    return String(courseId);
  }

  function getLearnersForCourse(courseId) {
    const key = learnersKey(courseId);
    if (!learnersByCourse[key]) learnersByCourse[key] = [];
    return learnersByCourse[key];
  }

  function getRemovedLearnersForCourse(courseId) {
    const key = learnersKey(courseId);
    if (!removedLearnersByCourse[key]) removedLearnersByCourse[key] = [];
    return removedLearnersByCourse[key];
  }

  function getDevicesForCourse(courseId) {
    const key = learnersKey(courseId);
    if (!devicesByCourse[key]) devicesByCourse[key] = [];
    return devicesByCourse[key];
  }

  function getRemovedDevicesForCourse(courseId) {
    const key = learnersKey(courseId);
    if (!removedDevicesByCourse[key]) removedDevicesByCourse[key] = [];
    return removedDevicesByCourse[key];
  }

  function upsertDevice(list, device) {
    const idx = list.findIndex(
      (item) => String(item.serial) === String(device.serial) || Number(item.id) === Number(device.id)
    );
    if (idx >= 0) list[idx] = { ...list[idx], ...device };
    else list.push(device);
  }

  function resolveLearnersCourseId() {
    if (learnersCourseId != null) return learnersCourseId;
    const title = ($("#jw-import-course-name")?.textContent || "").trim();
    if (title && title !== "—") {
      const byTitle = manageCourseList.find((item) => manageCourseTitle(item) === title);
      if (byTitle) return byTitle.id;
    }
    const onShelf = manageCourseList.find((item) => item.status === "on" || item.status === "off");
    return onShelf ? onShelf.id : null;
  }

  function upsertLearner(list, student) {
    const idx = list.findIndex(
      (item) => String(item.lehao) === String(student.lehao) || Number(item.id) === Number(student.id)
    );
    if (idx >= 0) list[idx] = { ...list[idx], ...student };
    else list.push(student);
  }

  function syncCourseLearnerCount(courseId) {
    const course = manageCourseList.find((item) => item.id === courseId);
    if (!course) return;
    const flags = getLearnersMaintainFlags(courseId);
    course.learners =
      flags.person || !flags.device
        ? getLearnersForCourse(courseId).length
        : getDevicesForCourse(courseId).length;
  }

  function syncLearnersMaintainModeUI() {
    const flags = getLearnersMaintainFlags();
    const deviceOnly = !!flags.device && !flags.person;
    const allRoster = !!flags.person && flags.personScope !== "custom";
    $$("[data-learners-mode]").forEach((input) => {
      const key = input.dataset.learnersMode === "device" ? "device" : "person";
      input.checked = !!flags[key];
    });
    const scopeSelect = $("#jw-person-scope");
    if (scopeSelect) {
      scopeSelect.value = flags.personScope === "custom" ? "custom" : "all";
      scopeSelect.hidden = !flags.person;
      scopeSelect.disabled = !flags.person;
    }
    $$("[data-person-scope-wrap]").forEach((el) => {
      if (el === scopeSelect) return;
      el.hidden = !flags.person;
    });
    $$("[data-learners-person-panel]").forEach((el) => {
      el.hidden = deviceOnly;
    });
    $$("[data-learners-device-panel]").forEach((el) => {
      el.hidden = !deviceOnly;
    });
    $$(".jw-learners-actions").forEach((el) => {
      el.classList.toggle("is-all-roster", allRoster);
    });
    const keywordInput = $("#jw-learners-keyword");
    if (keywordInput) {
      keywordInput.placeholder = "乐号/姓名";
      keywordInput.setAttribute("aria-label", "学生");
    }
    const addBtn = $("#jw-learners-add-btn");
    if (addBtn) {
      addBtn.textContent = "添加学生";
      addBtn.dataset.learnersAct = "添加学生";
    }
    const step3 = $("#jw-import-step3-title");
    if (step3) step3.textContent = "上传学生名单";
    const crumb = $("#jw-add-learner-crumb");
    if (crumb) crumb.textContent = "添加学生";
    const modeRow = $("#jw-add-learner-mode-row");
    if (modeRow) modeRow.hidden = false;
  }

  function ensureDemoRemovedLearner(courseId) {
    if (courseId == null) return;
    const list = getLearnersForCourse(courseId);
    const removed = getRemovedLearnersForCourse(courseId);
    const demoRemoved = {
      id: 63174,
      lehao: "63174",
      name: "钟白",
      gender: "保密",
      klass: "一年级(2)班",
      addedAt: "2026-10-10 09:30:00",
    };
    const inActive = list.some(
      (item) => String(item.lehao) === demoRemoved.lehao || Number(item.id) === demoRemoved.id
    );
    const inRemoved = removed.some(
      (item) => String(item.lehao) === demoRemoved.lehao || Number(item.id) === demoRemoved.id
    );
    if (!inActive && !inRemoved) removed.push(demoRemoved);
  }

  function applyDemoImportedLearners() {
    const courseId = resolveLearnersCourseId();
    if (courseId == null) return null;
    learnersCourseId = courseId;
    const list = getLearnersForCourse(courseId);
    const demo = {
      id: 7277620,
      lehao: "7277620",
      name: "文祥云",
      gender: "保密",
      klass: "一年级(2)班",
      addedAt: "2026-10-14 11:02:06",
    };
    upsertLearner(list, demo);
    syncCourseLearnerCount(courseId);
    schedulePersist();
    return demo;
  }

  let restoreContinueAction = "import"; // import | add
  let pendingAddStudents = [];
  let pendingRestoreStudents = [];

  function applyDemoImportedDevices() {
    const courseId = resolveLearnersCourseId();
    if (courseId == null) return null;
    learnersCourseId = courseId;
    const list = getDevicesForCourse(courseId);
    const demo = {
      id: Date.now(),
      serial: "SN20260109",
      addedAt: nowText(),
    };
    upsertDevice(list, demo);
    syncCourseLearnerCount(courseId);
    schedulePersist();
    return demo;
  }

  function finishImportSuccess() {
    applyDemoImportedLearners();
    setJiaowuNav("learners");
    renderLearnersTable();
    showToast("导入成功");
    schedulePersist();
  }

  function finishAddLearnersSuccess(students) {
    const courseId = resolveLearnersCourseId();
    if (courseId == null) return;
    learnersCourseId = courseId;
    const list = getLearnersForCourse(courseId);
    const now = nowText();
    (students || []).forEach((item) => {
      upsertLearner(list, {
        id: Number(item.lehao) || item.id || Date.now(),
        lehao: String(item.lehao || ""),
        name: item.name,
        gender: item.gender || "保密",
        klass: item.klass || "--",
        addedAt: item.addedAt || now,
      });
    });
    syncCourseLearnerCount(courseId);
    setJiaowuNav("learners");
    renderLearnersTable();
    showToast("添加成功");
    schedulePersist();
  }

  function finishAddDeviceSuccess(serial) {
    const courseId = resolveLearnersCourseId();
    if (courseId == null) return;
    learnersCourseId = courseId;
    const list = getDevicesForCourse(courseId);
    upsertDevice(list, {
      id: Date.now(),
      serial: String(serial || ""),
      addedAt: nowText(),
    });
    addDeviceMatchedSerial = null;
    syncCourseLearnerCount(courseId);
    setJiaowuNav("learners");
    renderLearnersTable();
    showToast("添加成功");
    schedulePersist();
  }

  function renderImportRestoreList(removed) {
    const listEl = $("#jw-import-restore-list");
    const countEl = $("#jw-import-restore-count");
    if (countEl) countEl.textContent = `${removed.length}人被移除`;
    if (!listEl) return;
    listEl.innerHTML = removed
      .map((item) => {
        const lehao = item.lehao ? String(item.lehao) : "";
        const shortLehao = lehao.length > 6 ? `${lehao.slice(0, 5)}...` : lehao;
        return `<li class="jw-restore-dialog__item">
          <span class="jw-restore-dialog__name">${escapeAttr(item.name || "--")}${
          shortLehao ? ` (${escapeAttr(shortLehao)})` : ""
        }</span>
          <span class="jw-restore-dialog__meta">${escapeAttr(item.klass || "--")}</span>
        </li>`;
      })
      .join("");
  }

  function openImportRestoreModal(listOverride) {
    const courseId = resolveLearnersCourseId();
    if (courseId == null) return false;
    const removed = Array.isArray(listOverride)
      ? listOverride
      : getRemovedLearnersForCourse(courseId);
    if (!removed.length) return false;
    pendingRestoreStudents = removed.slice();
    const row = manageCourseList.find((item) => item.id === courseId);
    const courseEl = $("#jw-import-restore-course");
    if (courseEl) {
      const title = manageCourseTitle(row) || "未命名资源";
      const subject = row?.subject || "语文";
      courseEl.textContent = `${title}（${subject}）`;
    }
    renderImportRestoreList(removed);
    const modal = $("#jw-import-restore-modal");
    if (!modal) return false;
    modal.hidden = false;
    modal.classList.add("is-open");
    return true;
  }

  function closeImportRestoreModal() {
    const modal = $("#jw-import-restore-modal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
    pendingRestoreStudents = [];
    pendingAddStudents = [];
  }

  function confirmImportRestore() {
    const courseId = resolveLearnersCourseId();
    if (courseId == null) {
      closeImportRestoreModal();
      return;
    }
    learnersCourseId = courseId;
    const list = getLearnersForCourse(courseId);
    const removed = getRemovedLearnersForCourse(courseId);
    const action = restoreContinueAction;
    const pendingAdd = pendingAddStudents.slice();
    const restoreList = pendingRestoreStudents.length
      ? pendingRestoreStudents.slice()
      : removed.slice();
    const restoreIds = new Set(restoreList.map((item) => String(item.lehao || item.id)));
    const keep = [];
    removed.forEach((item) => {
      const key = String(item.lehao || item.id);
      if (restoreIds.has(key)) upsertLearner(list, item);
      else keep.push(item);
    });
    removed.length = 0;
    removed.push(...keep);
    restoreContinueAction = "import";
    pendingAddStudents = [];
    pendingRestoreStudents = [];
    const modal = $("#jw-import-restore-modal");
    if (modal) {
      modal.classList.remove("is-open");
      modal.hidden = true;
    }
    if (action === "add") finishAddLearnersSuccess(pendingAdd);
    else finishImportSuccess();
  }

  function getVisibleLearnersList() {
    if (learnersCourseId == null) return [];
    const keyword = (learnersListKeyword || "").trim().toLowerCase();
    if (isLearnersDeviceMode()) {
      return getDevicesForCourse(learnersCourseId).filter((row) => {
        if (!keyword) return true;
        return String(row.serial || "")
          .toLowerCase()
          .includes(keyword);
      });
    }
    const klassFilter = ($("#jw-learners-class")?.value || "全部").trim();
    return getLearnersForCourse(learnersCourseId).filter((row) => {
      if (klassFilter && klassFilter !== "全部") {
        const klass = String(row.klass || "").replace(/[()]/g, "");
        const target = klassFilter.replace(/[()]/g, "");
        if (!klass.includes(target) && !klass.includes(target.replace(/班$/, ""))) return false;
      }
      if (!keyword) return true;
      return (
        String(row.name || "")
          .toLowerCase()
          .includes(keyword) ||
        String(row.lehao || "")
          .toLowerCase()
          .includes(keyword)
      );
    });
  }

  function renderLearnersBreadcrumb() {
    const crumb = $("#jw-learners-crumb-current");
    if (!crumb) return;
    const row = manageCourseList.find((item) => item.id === learnersCourseId);
    const name = manageCourseTitle(row);
    crumb.textContent = name ? `学习名单——${name}` : "学习名单";
  }

  function renderLearnersTable() {
    renderLearnersBreadcrumb();
    const tbody = $("#jw-learners-tbody");
    const thead = $("#jw-learners-thead");
    const countEl = $("#jw-learners-record-count");
    if (learnersCourseId != null) {
      ensureLearnersRosterForFlags(learnersCourseId, getLearnersMaintainFlags(learnersCourseId));
    }
    syncLearnersMaintainModeUI();
    if (isLearnersDeviceMode()) {
      if (tbody) tbody.innerHTML = "";
      if (countEl) countEl.textContent = "共0条记录";
      return;
    }
    if (!tbody) return;
    const allRoster = isLearnersAllRosterMode();
    if (thead) {
      thead.innerHTML = allRoster
        ? `<tr>
            <th>班级</th>
            <th>姓名</th>
            <th>性别</th>
            <th>乐号</th>
            <th>添加时间</th>
          </tr>`
        : `<tr>
            <th class="col-check">
              <input class="xb-check" type="checkbox" id="jw-learners-check-all" aria-label="全选" />
            </th>
            <th>班级</th>
            <th>姓名</th>
            <th>性别</th>
            <th>乐号</th>
            <th>添加时间</th>
            <th class="col-maction">操作</th>
          </tr>`;
    }
    const list = getVisibleLearnersList();
    const colSpan = allRoster ? 5 : 7;
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="${colSpan}"><div class="jw-learners-empty">暂无数据</div></td></tr>`;
    } else if (allRoster) {
      tbody.innerHTML = list
        .map(
          (row) => `<tr data-learner-id="${escapeAttr(String(row.id))}">
            <td>${escapeAttr(row.klass || "--")}</td>
            <td>${escapeAttr(row.name || "--")}</td>
            <td>${escapeAttr(row.gender || "--")}</td>
            <td>${escapeAttr(row.lehao || "--")}</td>
            <td>${escapeAttr(row.addedAt || "--")}</td>
          </tr>`
        )
        .join("");
    } else {
      tbody.innerHTML = list
        .map(
          (row) => `<tr data-learner-id="${escapeAttr(String(row.id))}">
            <td class="col-check"><input class="xb-check" type="checkbox" aria-label="选择学生" /></td>
            <td>${escapeAttr(row.klass || "--")}</td>
            <td>${escapeAttr(row.name || "--")}</td>
            <td>${escapeAttr(row.gender || "--")}</td>
            <td>${escapeAttr(row.lehao || "--")}</td>
            <td>${escapeAttr(row.addedAt || "--")}</td>
            <td class="col-maction">
              <button type="button" class="jw-link--remove" data-learner-remove="${escapeAttr(String(row.id))}">移除</button>
            </td>
          </tr>`
        )
        .join("");
    }
    if (countEl) countEl.textContent = `共${list.length}条记录`;
    const checkAll = $("#jw-learners-check-all");
    if (checkAll) {
      checkAll.checked = false;
      checkAll.indeterminate = false;
      checkAll.disabled = false;
    }
  }

  function openLearnersPage(row) {
    if (!row) return;
    learnersCourseId = row.id;
    learnersListKeyword = "";
    const keywordInput = $("#jw-learners-keyword");
    if (keywordInput) keywordInput.value = "";
    const flags = getLearnersMaintainFlags(row.id);
    ensureLearnersRosterForFlags(row.id, flags);
    syncLearnersMaintainModeUI();
    setJiaowuNav("learners");
    renderLearnersTable();
  }

  function formatLearnDataMetaValue(value, suffix) {
    if (value === null || value === undefined || value === "" || value === "—") {
      return "--";
    }
    return suffix ? `${value}${suffix}` : String(value);
  }

  let learnDataTab = "summary";
  let learnDataDim = "course";

  function renderLearnDataHeader() {
    const titleEl = $("#jw-learn-data-title");
    const metaEl = $("#jw-learn-data-meta");
    if (!titleEl || !metaEl) return;
    const courses = getLearnDataCourses();
    const learnPin = $("#pc-diff-learn-pin");
    if (learnPin) learnPin.dataset.diffPin = isLearnDataMulti() ? "pc-jw-learn-multi" : "pc-jw-learn-data";
    if (isLearnDataMulti()) {
      const names = courses.map((item) => manageCourseTitle(item) || "未命名资源").join("、");
      titleEl.textContent = `多资源统计 - ${names || "未命名资源"}`;
      metaEl.hidden = false;
      metaEl.innerHTML = `
        ${learnDataSourceMeta(courses)}
        ${learnDataTeacherMeta(courses)}
        ${learnDataStageMeta(courses)}
        ${learnDataCountMeta(courses)}
      `;
      return;
    }
    metaEl.hidden = false;
    const course = courses[0];
    const name = manageCourseTitle(course) || "未命名资源";
    titleEl.textContent = `${name}-学习数据`;
    const grade = formatLearnDataMetaValue(manageStageLabel(course));
    metaEl.innerHTML = `
      ${learnDataSourceMeta(courses)}
      ${learnDataTeacherMeta(courses)}
      <span>学段：${escapeAttr(grade)}</span>
      ${learnDataCountMeta(courses)}
    `;
  }

  function learnDataStageMeta(courses) {
    const stages = [
      ...new Set(
        courses
          .map((item) => manageStageLabel(item))
          .filter((stage) => stage && stage !== "--")
      ),
    ];
    return stages.length === 1 ? `<span>学段：${escapeAttr(stages[0])}</span>` : "";
  }

  function learnDataCountMeta(courses) {
    const packMetrics = learnDataAggregateMetrics(courses);
    return `<span>已下发资源数：${escapeAttr(
      formatLearnDataMetaValue(packMetrics.publishedLessons, "份")
    )}</span>
      <span>学习总人数：${escapeAttr(
        formatLearnDataMetaValue(packMetrics.students, "人")
      )}</span>`;
  }

  function learnDataSourceMeta(courses) {
    if (manageScope !== "jw" || !courses.length) return "";
    const sources = new Set(courses.map((item) => (isTeacherPublishedPack(item) ? "teacher" : "jw")));
    if (sources.size !== 1) return "";
    return sources.has("teacher")
      ? `<span>来源：教师发布</span>`
      : `<span>来源：教务发布</span>`;
  }

  function learnDataTeacherMeta(courses) {
    if (manageScope !== "jw" || !courses.length || !courses.every(isTeacherPublishedPack)) return "";
    const names = [
      ...new Set(courses.map((item) => String(item.teacherName || "").trim()).filter(Boolean)),
    ];
    return names.length === 1 ? `<span>教师：${escapeAttr(names[0])}</span>` : "";
  }

  function learnDataRateHtml(percent) {
    const value = Math.max(0, Math.min(100, Number(percent) || 0));
    return `<span class="jw-learn-data-rate">
      <span class="jw-learn-data-rate__bar"><span class="jw-learn-data-rate__fill" style="width:${value}%"></span></span>
      <span>${value}%</span>
    </span>`;
  }

  function isLearnDataSummaryMetrics() {
    return learnDataDim === "course" || learnDataDim === "lesson";
  }

  function learnDataShowsPublishedLessons() {
    return isLearnDataSummaryMetrics();
  }

  function learnDataMetricHeadersHtml() {
    const studentsHeader = `<th class="col-ld-students">${
      isLearnDataSummaryMetrics() ? "学习总人数" : "学习人数"
    }</th>`;
    const publishedHeader = learnDataShowsPublishedLessons()
      ? `<th class="col-ld-published">已下发资源数</th>`
      : "";
    const leadingHeaders = isLearnDataSummaryMetrics()
      ? `${publishedHeader}
      ${studentsHeader}`
      : `${studentsHeader}
      ${publishedHeader}`;
    const learnRateLabel = "视频学习完成率";
    return `${leadingHeaders}
      <th class="col-ld-rate">
        <span class="jw-th-with-tip">
          视频观看时长占比
          <button type="button" class="jw-tip-btn" data-tip="avg-ratio" aria-label="视频观看时长占比说明">?</button>
          <span class="proto-add-pin proto-add-pin--inline" data-add-pin="add-5" title="查看新增说明">新增5</span>
        </span>
      </th>
      <th class="col-ld-rate">
        <span class="jw-th-with-tip">
          ${learnRateLabel}
          <button type="button" class="jw-tip-btn" data-tip="learn-rate" aria-label="${learnRateLabel}说明">?</button>
        </span>
      </th>
      <th class="col-ld-rate">
        <span class="jw-th-with-tip">
          试卷完成率
          <button type="button" class="jw-tip-btn" data-tip="hw-rate" aria-label="试卷完成率说明">?</button>
        </span>
      </th>
      <th class="col-ld-rate">
        <span class="jw-th-with-tip">
          课件查看率
          <button type="button" class="jw-tip-btn" data-tip="cw-view-rate" aria-label="课件查看率说明">?</button>
          <span class="proto-add-pin proto-add-pin--inline" data-add-pin="add-3" title="查看新增说明">新增3</span>
        </span>
      </th>
      <th class="col-ld-rate">
        <span class="jw-th-with-tip">
          课件内容查看率
          <button type="button" class="jw-tip-btn" data-tip="cw-content-rate" aria-label="课件内容查看率说明">?</button>
          <span class="proto-add-pin proto-add-pin--inline" data-add-pin="add-4" title="查看新增说明">新增4</span>
        </span>
      </th>
      <th class="col-ld-action">操作</th>`;
  }

  function learnDataMetricCellsHtml(row) {
    const klassAttr = row.klass ? ` data-learn-data-klass="${escapeAttr(row.klass)}"` : "";
    const gradeAttr =
      row.grade && !row.klass ? ` data-learn-data-grade="${escapeAttr(row.grade)}"` : "";
    const subjectAttr =
      row.detailSubject && !row.klass && !row.grade
        ? ` data-learn-data-subject="${escapeAttr(row.detailSubject)}"`
        : "";
    const publishedCell = learnDataShowsPublishedLessons()
      ? `<td class="col-ld-published">${escapeAttr(String(row.publishedLessons))}</td>`
      : "";
    const studentsCell = `<td class="col-ld-students">${escapeAttr(String(row.students))}</td>`;
    const leadingCells = isLearnDataSummaryMetrics()
      ? `${publishedCell}
      ${studentsCell}`
      : `${studentsCell}
      ${publishedCell}`;
    return `${leadingCells}
      <td class="col-ld-rate">${learnDataRateHtml(row.avgRatio)}</td>
      <td class="col-ld-rate">${learnDataRateHtml(row.learnRate)}</td>
      <td class="col-ld-rate">${learnDataRateHtml(row.homeworkRate)}</td>
      <td class="col-ld-rate">${learnDataRateHtml(row.coursewareViewRate)}</td>
      <td class="col-ld-rate">${learnDataRateHtml(row.coursewareContentRate)}</td>
      <td class="col-ld-action"><button type="button" class="jw-link" data-learn-data-detail${klassAttr}${gradeAttr}${subjectAttr}>查看详情</button></td>`;
  }

  function learnDataRateMetricDefaults() {
    return {
      avgRatio: 0,
      learnRate: 0,
      homeworkRate: 0,
      coursewareViewRate: 0,
      coursewareContentRate: 0,
    };
  }

  function learnDataMetricDefaults(course) {
    return {
      totalLessons: course?.lessons ?? 0,
      publishedLessons: course?.lessons ?? 0,
      ...learnDataRateMetricDefaults(),
    };
  }

  function learnDataAggregateMetrics(courses) {
    const list = courses || [];
    const totalLessons = list.reduce((sum, item) => sum + (Number(item.lessons) || 0), 0);
    const students = isLearnDataMulti()
      ? getLearnDataLearnersMerged().length ||
        list.reduce((sum, item) => sum + (Number(item.learners) || 0), 0)
      : list[0]?.learners ?? 0;
    return {
      students,
      totalLessons,
      publishedLessons: totalLessons,
      ...learnDataRateMetricDefaults(),
    };
  }

  function getLearnDataCourseRows() {
    const courses = getLearnDataCourses();
    if (!courses.length) return [];
    return [learnDataAggregateMetrics(courses)];
  }

  function getLearnDataClassRows() {
    const courses = getLearnDataCourses();
    if (!courses.length) return [];
    const metrics = learnDataAggregateMetrics(courses);
    const list = getLearnDataLearnersMerged();
    const grouped = new Map();
    list.forEach((student) => {
      const klass = student.klass || "--";
      if (!grouped.has(klass)) {
        grouped.set(klass, {
          klass,
          students: 0,
          totalLessons: metrics.totalLessons,
          publishedLessons: metrics.publishedLessons,
          ...learnDataRateMetricDefaults(),
        });
      }
      grouped.get(klass).students += 1;
    });
    if (grouped.size) return Array.from(grouped.values());
    return [
      { klass: "一年级(2)班", students: 2, ...metrics },
      { klass: "一年级(5)班", students: 1, ...metrics },
    ];
  }

  function getLearnDataGradeRows() {
    const courses = getLearnDataCourses();
    if (!courses.length) return [];
    const metrics = learnDataAggregateMetrics(courses);
    const list = getLearnDataLearnersMerged();
    const grouped = new Map();
    list.forEach((student) => {
      const grade =
        inferGradeFromKlass(student.klass) || courses[0]?.grade || "未分年级";
      if (!grouped.has(grade)) {
        grouped.set(grade, {
          grade,
          students: 0,
          totalLessons: metrics.totalLessons,
          publishedLessons: metrics.publishedLessons,
          ...learnDataRateMetricDefaults(),
        });
      }
      grouped.get(grade).students += 1;
    });
    if (grouped.size) return Array.from(grouped.values());
    return [
      { grade: "一年级", students: 3, ...metrics },
      { grade: "二年级", students: 2, ...metrics },
    ];
  }

  function getLearnDataLessonRows() {
    const courses = getLearnDataCourses();
    if (!courses.length) return [];
    return courses.map((course) => {
      const learnerCount =
        getLearnersForCourse(course.id).length || Number(course.learners) || 0;
      return {
        title: manageCourseTitle(course) || "未命名资源",
        subject: course.subject || "--",
        detailSubject: course.subject || "",
        students: learnerCount,
        totalLessons: course.lessons ?? 0,
        publishedLessons: course.lessons ?? 0,
        ...learnDataRateMetricDefaults(),
      };
    });
  }

  /** 教师端，或教务查看教师发布的资源包：维度与教师自己看到的一致 */
  function isLearnDataTeacherView() {
    if (manageScope === "tc") return true;
    const courses = getLearnDataCourses();
    return courses.length > 0 && courses.every(isTeacherPublishedPack);
  }

  function defaultLearnDataDim() {
    return isLearnDataTeacherView() && isLearnDataMulti() ? "lesson" : "course";
  }

  function syncLearnDataDimBar() {
    const multi = isLearnDataMulti();
    const teacher = isLearnDataTeacherView();
    if (teacher && (learnDataDim === "grade" || (multi && learnDataDim === "course"))) {
      learnDataDim = defaultLearnDataDim();
    }
    if (!multi && (learnDataDim === "grade" || learnDataDim === "lesson")) {
      learnDataDim = defaultLearnDataDim();
    }
    const jwDims = document.querySelector("#pc-jiaowu-lib .jw-learn-data-dims");
    if (jwDims) {
      const courseBtn = jwDims.querySelector('[data-learn-data-dim="course"]');
      const lessonBtn = jwDims.querySelector('[data-learn-data-dim="lesson"]');
      const classBtn = jwDims.querySelector('[data-learn-data-dim="class"]');
      if (courseBtn) courseBtn.textContent = teacher ? "资源包" : "学校";
      if (lessonBtn && classBtn) {
        if (teacher) jwDims.insertBefore(lessonBtn, classBtn);
        else jwDims.insertBefore(lessonBtn, classBtn.nextSibling);
      }
    }
    $$("[data-learn-data-dim]").forEach((btn) => {
      const dim = btn.dataset.learnDataDim;
      const teacherDims = teacher || !!btn.closest("#pc-teacher-lib");
      if (teacherDims && (dim === "grade" || (multi && dim === "course"))) {
        btn.hidden = true;
      } else if (dim === "grade" || dim === "lesson") {
        btn.hidden = !multi;
      } else if (dim === "course") {
        btn.hidden = false;
      }
      btn.classList.toggle("is-active", dim === learnDataDim);
    });
  }

  function renderLearnDataSummaryTable() {
    const thead = $("#jw-learn-data-thead");
    const tbody = $("#jw-learn-data-tbody");
    const countEl = $("#jw-learn-data-record-count");
    if (!thead || !tbody) return;

    syncLearnDataDimBar();

    const isClassDim = learnDataDim === "class";
    const isGradeDim = learnDataDim === "grade";
    const isLessonDim = learnDataDim === "lesson";
    const leadLabel = isClassDim ? "班级" : isGradeDim ? "年级" : "";
    const metricCols = learnDataShowsPublishedLessons() ? 8 : 7;
    const colSpan = isLessonDim ? metricCols + 2 : leadLabel ? metricCols + 1 : metricCols;
    thead.innerHTML = `<tr>
      ${
        isLessonDim
          ? `<th class="col-ld-title">资源包名称</th><th class="col-ld-subject">学科</th>`
          : leadLabel
            ? `<th class="col-ld-lead">${leadLabel}</th>`
            : ""
      }
      ${learnDataMetricHeadersHtml()}
    </tr>`;

    const rows = isClassDim
      ? getLearnDataClassRows()
      : isGradeDim
        ? getLearnDataGradeRows()
        : isLessonDim
          ? getLearnDataLessonRows()
          : getLearnDataCourseRows();
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="${colSpan}"><div class="jw-learners-empty">暂无数据</div></td></tr>`;
    } else {
      tbody.innerHTML = rows
        .map((row) => {
          const title = row.title || "--";
          const leadCell = isLessonDim
            ? `<td class="col-ld-title"><span class="jw-ld-title" title="${escapeAttr(
                title
              )}">${escapeAttr(title)}</span></td><td class="col-ld-subject">${escapeAttr(
                row.subject || "--"
              )}</td>`
            : isClassDim
              ? `<td class="col-ld-lead">${escapeAttr(row.klass || "--")}</td>`
              : isGradeDim
                ? `<td class="col-ld-lead">${escapeAttr(row.grade || "--")}</td>`
                : "";
          return `<tr>${leadCell}${learnDataMetricCellsHtml(row)}</tr>`;
        })
        .join("");
    }
    if (countEl) countEl.textContent = `共${rows.length}条记录`;
  }

  let learnDataDetailGrade = null;
  let learnDataDetailKlass = null;
  let learnDataDetailSubject = null;
  let learnDataGcOpen = false;

  function getLearnDataSubjectOptions() {
    const subjects = [];
    getLearnDataCourses().forEach((course) => {
      if (course.subject && !subjects.includes(course.subject)) {
        subjects.push(course.subject);
      }
    });
    return subjects.length ? subjects : ["语文"];
  }

  function syncLearnDataSubjectFilter() {
    const select = $("#jw-learn-data-subject");
    if (!select) return;
    const options = getLearnDataSubjectOptions();
    const current = learnDataDetailSubject;
    select.innerHTML = [
      `<option value="">全部</option>`,
      ...options.map(
        (subject) =>
          `<option value="${escapeAttr(subject)}">${escapeAttr(subject)}</option>`
      ),
    ].join("");
    if (current && options.includes(current)) {
      select.value = current;
      return;
    }
    learnDataDetailSubject = null;
    select.value = "";
  }

  function inferGradeFromKlass(klass) {
    if (!klass) return null;
    const match = String(klass).match(/^(.+?年级)/);
    return match ? match[1] : null;
  }

  function getLearnDataGradeClassTree() {
    const courses = getLearnDataCourses();
    const course = courses[0];
    const list = getLearnDataLearnersMerged();
    const tree = new Map();
    list.forEach((student) => {
      const klass = student.klass || "--";
      const grade = inferGradeFromKlass(klass) || course?.grade || "未分年级";
      if (!tree.has(grade)) tree.set(grade, new Set());
      tree.get(grade).add(klass);
    });
    if (!tree.size) {
      const grade = course?.grade || "一年级";
      tree.set(grade, new Set(["一年级(2)班", "一年级(5)班"]));
    }
    return Array.from(tree.entries()).map(([grade, classes]) => ({
      grade,
      classes: Array.from(classes),
    }));
  }

  function getLearnDataSubjectsForStudent(student) {
    const courses = getLearnDataCourses();
    if (!courses.length) return "--";
    if (!isLearnDataMulti()) return courses[0]?.subject || "--";
    const subjects = [];
    courses.forEach((course) => {
      const hit = getLearnersForCourse(course.id).some(
        (item) =>
          String(item.lehao) === String(student.lehao) ||
          Number(item.id) === Number(student.id)
      );
      if (hit && course.subject && !subjects.includes(course.subject)) {
        subjects.push(course.subject);
      }
    });
    if (subjects.length) return subjects.join("、");
    return (
      courses
        .map((course) => course.subject)
        .filter(Boolean)
        .filter((subject, index, arr) => arr.indexOf(subject) === index)
        .join("、") || "--"
    );
  }

  function getLearnDataDetailStudents() {
    const courses = getLearnDataCourses();
    const metrics = learnDataAggregateMetrics(courses);
    const list = getLearnDataLearnersMerged();
    let students = list.map((item) => ({
      lehao: item.lehao || "--",
      name: item.name || "--",
      klass: item.klass || "--",
      subject: getLearnDataSubjectsForStudent(item),
      totalLessons: metrics.totalLessons,
      publishedLessons: metrics.publishedLessons,
      totalDuration: 0,
      studyDuration: 0,
      progress: "0/0",
      homework: "0/0",
      courseware: "0/0",
    }));
    if (!students.length) {
      const fallbackSubject = getLearnDataSubjectsForStudent({});
      students = [
        {
          lehao: "7277620",
          name: "文祥云",
          klass: "一年级(2)班",
          subject: fallbackSubject,
          totalLessons: metrics.totalLessons,
          publishedLessons: metrics.publishedLessons,
          totalDuration: 0,
          studyDuration: 0,
          progress: "0/0",
          homework: "0/0",
          courseware: "0/0",
        },
        {
          lehao: "63174",
          name: "钟白",
          klass: "一年级(2)班",
          subject: fallbackSubject,
          totalLessons: metrics.totalLessons,
          publishedLessons: metrics.publishedLessons,
          totalDuration: 0,
          studyDuration: 0,
          progress: "0/0",
          homework: "0/0",
          courseware: "0/0",
        },
        {
          lehao: "7278405",
          name: "洪新慧",
          klass: "一年级(5)班",
          subject: fallbackSubject,
          totalLessons: metrics.totalLessons,
          publishedLessons: metrics.publishedLessons,
          totalDuration: 0,
          studyDuration: 0,
          progress: "0/0",
          homework: "0/0",
          courseware: "0/0",
        },
      ];
    }
    const keyword = ($("#jw-learn-data-keyword")?.value || "").trim();
    return students.filter((row) => {
      if (learnDataDetailKlass && row.klass !== learnDataDetailKlass) return false;
      if (learnDataDetailGrade && !learnDataDetailKlass) {
        const grade = inferGradeFromKlass(row.klass);
        if (grade !== learnDataDetailGrade) return false;
      }
      if (learnDataDetailSubject) {
        const subjects = String(row.subject || "")
          .split("、")
          .map((item) => item.trim())
          .filter(Boolean);
        if (!subjects.includes(learnDataDetailSubject)) return false;
      }
      if (keyword) {
        const hit =
          String(row.name).includes(keyword) || String(row.lehao).includes(keyword);
        if (!hit) return false;
      }
      return true;
    });
  }

  function syncLearnDataGcLabel() {
    const label = $("#jw-learn-data-gc-label");
    if (!label) return;
    if (learnDataDetailKlass) {
      label.textContent = learnDataDetailGrade
        ? `${learnDataDetailGrade} / ${learnDataDetailKlass}`
        : learnDataDetailKlass;
      return;
    }
    if (learnDataDetailGrade) {
      label.textContent = `${learnDataDetailGrade} / 全部`;
      return;
    }
    label.textContent = "全部";
  }

  function closeLearnDataGcPanel() {
    learnDataGcOpen = false;
    const wrap = $("#jw-learn-data-gc");
    const panel = $("#jw-learn-data-gc-panel");
    const trigger = $("#jw-learn-data-gc-trigger");
    wrap?.classList.remove("is-open");
    if (panel) panel.hidden = true;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  }

  function renderLearnDataGcPanel() {
    const gradeCol = $("#jw-learn-data-gc-grades");
    const classCol = $("#jw-learn-data-gc-classes");
    if (!gradeCol || !classCol) return;
    const tree = getLearnDataGradeClassTree();
    const activeGrade = learnDataDetailGrade;
    gradeCol.innerHTML = [
      `<button type="button" class="jw-gc-cascade__item${
        !activeGrade ? " is-active" : ""
      }" data-gc-grade="">全部<span class="jw-gc-cascade__arrow">›</span></button>`,
      ...tree.map(
        (item) => `<button type="button" class="jw-gc-cascade__item${
          activeGrade === item.grade ? " is-active" : ""
        }" data-gc-grade="${escapeAttr(item.grade)}">${escapeAttr(
          item.grade
        )}<span class="jw-gc-cascade__arrow">›</span></button>`
      ),
    ].join("");

    const gradeNode = tree.find((item) => item.grade === activeGrade);
    const classes = gradeNode?.classes || [];
    if (!activeGrade) {
      classCol.innerHTML = `<button type="button" class="jw-gc-cascade__item is-active" data-gc-class="">全部</button>`;
    } else {
      classCol.innerHTML = [
        `<button type="button" class="jw-gc-cascade__item${
          !learnDataDetailKlass ? " is-active" : ""
        }" data-gc-class="">全部</button>`,
        ...classes.map(
          (klass) => `<button type="button" class="jw-gc-cascade__item${
            learnDataDetailKlass === klass ? " is-active" : ""
          }" data-gc-class="${escapeAttr(klass)}">${escapeAttr(klass)}</button>`
        ),
      ].join("");
    }
    syncLearnDataGcLabel();
  }

  function openLearnDataGcPanel() {
    learnDataGcOpen = true;
    const wrap = $("#jw-learn-data-gc");
    const panel = $("#jw-learn-data-gc-panel");
    const trigger = $("#jw-learn-data-gc-trigger");
    wrap?.classList.add("is-open");
    if (panel) panel.hidden = false;
    if (trigger) trigger.setAttribute("aria-expanded", "true");
    renderLearnDataGcPanel();
  }

  function setLearnDataDetailFilter({ grade = null, klass = null } = {}) {
    learnDataDetailGrade = grade || null;
    learnDataDetailKlass = klass || null;
    if (learnDataDetailKlass && !learnDataDetailGrade) {
      learnDataDetailGrade = inferGradeFromKlass(learnDataDetailKlass);
    }
    syncLearnDataGcLabel();
    renderLearnDataDetailTable();
  }

  function openLearnDataDetailFromSummary(klass, grade, subject) {
    learnDataTab = "detail";
    if (klass) {
      setLearnDataDetailFilter({
        grade: inferGradeFromKlass(klass),
        klass,
      });
    } else if (grade) {
      setLearnDataDetailFilter({ grade, klass: null });
    } else {
      setLearnDataDetailFilter({ grade: null, klass: null });
    }
    learnDataDetailSubject = subject || null;
    renderLearnDataPage();
  }

  function learnDataDetailHeadHtml() {
    return `<tr>
        <th>乐号</th>
        <th>姓名</th>
        <th>班级</th>
        <th>学科</th>
        <th>
          <span class="jw-th-with-tip">
            视频累计学习时长（分钟）
            <button type="button" class="jw-tip-btn" data-tip="study-duration" aria-label="视频累计学习时长说明">?</button>
          </span>
        </th>
        <th>
          <span class="jw-th-with-tip">
            视频学习进度
            <button type="button" class="jw-tip-btn" data-tip="study-progress" aria-label="视频学习进度说明">?</button>
          </span>
        </th>
        <th>
          <span class="jw-th-with-tip">
            试卷完成情况
            <button type="button" class="jw-tip-btn" data-tip="hw-status" aria-label="试卷完成情况说明">?</button>
          </span>
        </th>
        <th>
          <span class="jw-th-with-tip">
            课件查看情况
            <button type="button" class="jw-tip-btn" data-tip="cw-status" aria-label="课件查看情况说明">?</button>
          </span>
        </th>
        <th class="col-maction">操作</th>
      </tr>`;
  }

  function learnDataDetailCellsHtml(row) {
    const action = `<td class="col-maction"><button type="button" class="jw-link" data-learn-student-detail data-student-name="${escapeAttr(
      row.name
    )}" data-student-klass="${escapeAttr(row.klass)}" data-student-lehao="${escapeAttr(
      row.lehao
    )}">查看详情</button></td>`;
    return `<td>${escapeAttr(row.lehao)}</td>
      <td>${escapeAttr(row.name)}</td>
      <td>${escapeAttr(row.klass)}</td>
      <td>${escapeAttr(row.subject || "--")}</td>
      <td>${escapeAttr(String(row.studyDuration))}</td>
      <td>${escapeAttr(row.progress)}</td>
      <td>${escapeAttr(row.homework)}</td>
      <td>${escapeAttr(row.courseware || "0/0")}</td>
      ${action}`;
  }

  function renderLearnDataDetailTable() {
    const tbody = $("#jw-learn-data-detail-tbody");
    const countEl = $("#jw-learn-data-detail-count");
    if (!tbody) return;
    const thead = tbody.closest("table")?.querySelector("thead");
    if (thead) thead.innerHTML = learnDataDetailHeadHtml();
    const colSpan = 9;
    const rows = getLearnDataDetailStudents();
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="${colSpan}"><div class="jw-learners-empty">暂无数据</div></td></tr>`;
    } else {
      tbody.innerHTML = rows.map((row) => `<tr>${learnDataDetailCellsHtml(row)}</tr>`).join("");
    }
    if (countEl) countEl.textContent = `共${rows.length}条记录`;
    syncLearnDataSubjectFilter();
    renderLearnDataGcPanel();
  }

  function studentDetailStatusHtml(status) {
    if (status === "done") {
      return `<span class="jw-student-detail__lesson-status jw-student-detail__lesson-status--done">已学习 ✓</span>`;
    }
    if (status === "lock") {
      return `<span class="jw-student-detail__lesson-status jw-student-detail__lesson-status--lock">未解锁 🔒</span>`;
    }
    return `<span class="jw-student-detail__lesson-status jw-student-detail__lesson-status--todo">未学习 ⏱</span>`;
  }

  function getStudentDetailDemoContent(studentName) {
    const courses = getLearnDataCourses();
    const course = courses[0];
    const courseName = isLearnDataMulti()
      ? courses.map((item) => manageCourseTitle(item) || "未命名资源").join("、")
      : manageCourseTitle(course) || "自适应测试";
    const subject = course?.subject || "语文";
    const packUnits = course && !isLearnDataMulti() ? ensureCourseScheduleUnits(course) : [];
    if (packUnits.length) {
      const statuses = ["done", "done", "todo"];
      return {
        subject,
        courseName,
        units: packUnits.map((unit, ui) => ({
          title: unit.customName || "默认单元",
          lessons: (unit.lessons || []).map((lesson, li) => {
            const type = scheduleResourceType(lesson);
            const status = ui === 0 ? statuses[li] || "lock" : "lock";
            const total = type === "video" ? lesson.duration || "0分0秒" : "";
            const learned = status === "done" ? total : status === "todo" ? "3分20秒" : "0分0秒";
            return {
              name: lesson.name,
              status,
              meta:
                type === "video"
                  ? `已学习时长：${learned}/${total} | 点播`
                  : type === "paper"
                    ? `试卷 | ${status === "done" ? "已完成" : "未完成"}`
                    : `课件 | ${status === "done" ? "已查看" : "未查看"}`,
              subs: [
                ...(lesson.homeworks || []).map((name) => ({
                  name,
                  tag: "试卷",
                  state: status === "done" ? "已完成" : "未完成",
                })),
                ...(lesson.coursewares || []).map((name) => ({
                  name,
                  tag: "课件",
                  state: status === "done" ? "已完成" : "未完成",
                })),
              ],
            };
          }),
        })),
      };
    }
    return {
      subject,
      courseName,
      units: [
        {
          title: "默认单元",
          lessons: [
            {
              name: "预习报告第3题",
              status: "done",
              meta: "已学习时长：0分4秒/0分4秒 | 点播",
              subs: [
                { name: "验证错题挑题重组题干完整性", tag: "试卷", state: "已完成" },
                { name: "《第一组 感受自然》试卷(学生用卷)(2)", tag: "课件", state: "已完成" },
              ],
            },
            {
              name: "wmv：儿童歌曲 - 小龙人",
              status: "todo",
              meta: "已学习时长：0分0秒/1分7秒 | 点播",
              subs: [],
            },
            {
              name: studentName === "钟白" ? "2" : "拓展练习",
              status: "lock",
              meta: "已学习时长：0分1秒 | 点播",
              subs: [],
            },
          ],
        },
      ],
    };
  }

  function renderStudentDetailBody(content) {
    const tabs = $("#jw-student-detail-tabs");
    const body = $("#jw-student-detail-body");
    if (!tabs || !body) return;
    tabs.innerHTML = `<button type="button" class="jw-student-detail__tab is-active">${escapeAttr(
      content.subject
    )}</button>`;
    body.innerHTML = `
      <div class="jw-student-detail__course">${escapeAttr(content.courseName)}</div>
      ${(content.units || [])
        .map(
          (unit) => `<section class="jw-student-detail__unit">
            <h3 class="jw-student-detail__unit-title">${escapeAttr(unit.title)}</h3>
            ${(unit.lessons || [])
              .map(
                (lesson) => `<div class="jw-student-detail__lesson">
                  <div class="jw-student-detail__lesson-top">
                    <p class="jw-student-detail__lesson-name">${escapeAttr(lesson.name)}</p>
                    ${studentDetailStatusHtml(lesson.status)}
                  </div>
                  <p class="jw-student-detail__lesson-meta">${escapeAttr(lesson.meta || "")}</p>
                  ${
                    lesson.subs?.length
                      ? `<ul class="jw-student-detail__subs">${lesson.subs
                          .map(
                            (sub) => `<li class="jw-student-detail__sub">
                              <span class="jw-student-detail__sub-name">${escapeAttr(sub.name)}</span>
                              <span class="jw-student-detail__tag">${escapeAttr(sub.tag)}</span>
                              <span class="jw-student-detail__sub-state">${escapeAttr(sub.state)}</span>
                            </li>`
                          )
                          .join("")}</ul>`
                      : ""
                  }
                </div>`
              )
              .join("")}
          </section>`
        )
        .join("")}
    `;
  }

  function openStudentDetailModal(student) {
    const modal = $("#jw-student-detail-modal");
    const title = $("#jw-student-detail-title");
    if (!modal) return;
    const name = student?.name || "学生";
    const klass = student?.klass || "--";
    if (title) title.textContent = `学生详情 - ${name}/${klass}`;
    renderStudentDetailBody(getStudentDetailDemoContent(name));
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeStudentDetailModal() {
    const modal = $("#jw-student-detail-modal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function syncLearnDataTabUI() {
    $$("[data-learn-data-tab]").forEach((btn) => {
      const active = btn.dataset.learnDataTab === learnDataTab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    $$("[data-learn-data-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.learnDataPanel !== learnDataTab;
    });
  }

  function renderLearnDataPage() {
    renderLearnDataHeader();
    syncLearnDataDimBar();
    syncLearnDataTabUI();
    if (learnDataTab === "summary") renderLearnDataSummaryTable();
    if (learnDataTab === "detail") renderLearnDataDetailTable();
  }

  function openLearnDataPage(row) {
    if (!row) return;
    learnDataCourseId = row.id;
    learnDataCourseIds = [row.id];
    learnDataTab = "summary";
    learnDataDim = defaultLearnDataDim();
    learnDataDetailGrade = null;
    learnDataDetailKlass = null;
    learnDataDetailSubject = null;
    closeLearnDataGcPanel();
    setJiaowuNav("learn-data");
    renderLearnDataPage();
  }

  function openMultiLearnDataPage(courseIds) {
    const ids = (courseIds || []).map(Number).filter((id) => Number.isFinite(id));
    if (ids.length < 2) return;
    learnDataCourseIds = ids;
    learnDataCourseId = ids[0];
    learnDataTab = "summary";
    learnDataDim = defaultLearnDataDim();
    learnDataDetailGrade = null;
    learnDataDetailKlass = null;
    learnDataDetailSubject = null;
    closeLearnDataGcPanel();
    setJiaowuNav("learn-data");
    renderLearnDataPage();
  }

  let pendingLearnerRemoveIds = [];

  function getSelectedLearnerIds() {
    return $$("#jw-learners-tbody tr[data-learner-id]")
      .filter((tr) => tr.querySelector(".xb-check")?.checked)
      .map((tr) => Number(tr.dataset.learnerId))
      .filter((id) => Number.isFinite(id));
  }

  function openLearnerRemoveModal(learnerId) {
    if (learnersCourseId == null) return;
    const isDevice = isLearnersDeviceMode();
    const list = isDevice
      ? getDevicesForCourse(learnersCourseId)
      : getLearnersForCourse(learnersCourseId);
    const row = list.find((item) => Number(item.id) === Number(learnerId));
    if (!row) return;
    pendingLearnerRemoveIds = [Number(learnerId)];
    const title = $("#jw-learner-remove-title");
    const desc = $("#jw-learner-remove-modal .xb-confirm__desc");
    if (title) {
      title.textContent = isDevice
        ? `确定将设备 ${row.serial || "该设备"} 从此资源中移除吗？`
        : `确定将 ${row.name || "该学生"} 从此资源中移除吗？`;
    }
    if (desc) {
      desc.textContent = isDevice
        ? "移除后该设备将无法学习此学科资源"
        : "移除后该学生将无法学习此学科资源";
    }
    const modal = $("#jw-learner-remove-modal");
    if (!modal) return;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function openLearnerBatchRemoveModal(ids) {
    if (learnersCourseId == null || !ids?.length) return;
    pendingLearnerRemoveIds = ids.map(Number);
    const isDevice = isLearnersDeviceMode();
    const title = $("#jw-learner-remove-title");
    const desc = $("#jw-learner-remove-modal .xb-confirm__desc");
    if (title) {
      title.textContent = isDevice
        ? `确定将列表内 ${pendingLearnerRemoveIds.length} 台设备 从此资源中移除吗？`
        : `确定将列表内 ${pendingLearnerRemoveIds.length} 名学生 从此资源中移除吗？`;
    }
    if (desc) {
      desc.textContent = isDevice
        ? "移除后这些设备将无法学习此学科资源"
        : "移除后该学生将无法学习此学科资源";
    }
    const modal = $("#jw-learner-remove-modal");
    if (!modal) return;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeLearnerRemoveModal() {
    const modal = $("#jw-learner-remove-modal");
    if (!modal) return;
    pendingLearnerRemoveIds = [];
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function confirmLearnerRemove() {
    if (learnersCourseId == null || !pendingLearnerRemoveIds.length) {
      closeLearnerRemoveModal();
      return;
    }
    const idSet = new Set(pendingLearnerRemoveIds.map(Number));
    const isDevice = isLearnersDeviceMode();
    const list = isDevice
      ? getDevicesForCourse(learnersCourseId)
      : getLearnersForCourse(learnersCourseId);
    const removedBucket = isDevice
      ? getRemovedDevicesForCourse(learnersCourseId)
      : getRemovedLearnersForCourse(learnersCourseId);
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (!idSet.has(Number(list[i].id))) continue;
      removedBucket.push(list.splice(i, 1)[0]);
    }
    syncCourseLearnerCount(learnersCourseId);
    closeLearnerRemoveModal();
    renderLearnersTable();
    showToast("已移除");
    schedulePersist();
  }

  function handleBatchRemoveLearners() {
    const ids = getSelectedLearnerIds();
    const isDevice = isLearnersDeviceMode();
    if (!ids.length) {
      showToast(isDevice ? "请至少选择一台设备" : "请至少选择一个学生", "warn");
      return;
    }
    if (ids.length === 1) {
      openLearnerRemoveModal(ids[0]);
      return;
    }
    openLearnerBatchRemoveModal(ids);
  }

  function escapeXml(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sanitizeExportFileName(name) {
    return String(name || "未命名")
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, "")
      .trim();
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportLearnersList() {
    if (learnersCourseId == null) {
      showToast("请先进入学习名单", "warn");
      return;
    }
    const course = manageCourseList.find((item) => item.id === learnersCourseId);
    const isDevice = isLearnersDeviceMode();
    const list = isDevice
      ? getDevicesForCourse(learnersCourseId)
      : getLearnersForCourse(learnersCourseId);
    const title = sanitizeExportFileName(manageCourseTitle(course) || "未命名资源");
    const subject = sanitizeExportFileName(course?.subject || "");
    const fileName = `${title}${subject}学习名单.xls`;
    const headers = isDevice ? ["序列号", "添加时间"] : ["班级", "姓名", "性别", "乐号", "添加时间"];
    const headerCells = headers
      .map((h) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
      .join("");
    const dataRows = list
      .map((row) => {
        const values = isDevice
          ? [row.serial, row.addedAt]
          : [row.klass, row.name, row.gender, row.lehao, row.addedAt];
        const cells = values.map(
          (val) =>
            `<Cell><Data ss:Type="String">${escapeXml(val == null || val === "" ? "--" : val)}</Data></Cell>`
        );
        return `<Row>${cells.join("")}</Row>`;
      })
      .join("");
    const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
 <Styles>
  <Style ss:ID="Header">
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
   <Font ss:Bold="1" ss:Color="#000000"/>
   <Interior ss:Color="#00B0F0" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="学习名单">
  <Table>
   <Row>${headerCells}</Row>
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>`;
    const blob = new Blob([`\ufeff${xml}`], {
      type: "application/vnd.ms-excel;charset=utf-8",
    });
    downloadBlob(blob, fileName);
    showToast("导出成功");
  }

  let importHasFile = true;
  const IMPORT_DEMO_FILE_PERSON = "student_append_tpl.xls";

  /** 学习名单批量导入 · 下载模板（样式对齐线上：蓝底表头 + 红星必填 + 示例行） */
  function downloadLearnersImportTemplate() {
    const headerBg = "#00B0F0";
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:x="urn:schemas-microsoft-com:office:excel"
xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8" />
<!--[if gte mso 9]><xml>
 <x:ExcelWorkbook>
  <x:ExcelWorksheets>
   <x:ExcelWorksheet>
    <x:Name>学习名单</x:Name>
    <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
   </x:ExcelWorksheet>
  </x:ExcelWorksheets>
 </x:ExcelWorkbook>
</xml><![endif]-->
<style>
td { font-family: SimSun, "Microsoft YaHei", sans-serif; font-size: 12pt; mso-number-format:"\\@"; }
.hdr { background: ${headerBg}; text-align: center; font-weight: bold; white-space: nowrap; }
.req { color: #FF0000; }
</style>
</head>
<body>
<table border="1" cellspacing="0" cellpadding="4">
 <tr>
  <td class="hdr"><span class="req">*</span>学生乐号 (必填)</td>
  <td class="hdr"><span class="req">*</span>学生姓名 (必填)</td>
 </tr>
 <tr>
  <td>7277620</td>
  <td>文祥云</td>
 </tr>
</table>
</body>
</html>`;
    // Excel 对 UTF-8 中文需 BOM
    const blob = new Blob(["\uFEFF" + html], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "学习名单导入模板.xls";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("模板已下载");
  }
  const IMPORT_DEMO_FILE_DEVICE = "device_append_tpl.xls";

  function syncImportUploadState() {
    const uploadBtn = $("#jw-import-upload");
    const startBtn = $("#jw-import-start");
    const fileBox = $("#jw-import-file");
    const fileName = $("#jw-import-file-name");
    const demoFile = isLearnersDeviceMode() ? IMPORT_DEMO_FILE_DEVICE : IMPORT_DEMO_FILE_PERSON;
    if (uploadBtn) {
      uploadBtn.disabled = !!importHasFile;
      uploadBtn.classList.toggle("xb-btn--muted", !!importHasFile);
      uploadBtn.classList.toggle("xb-btn--primary", !importHasFile);
    }
    if (startBtn) {
      startBtn.disabled = !importHasFile;
      startBtn.classList.toggle("xb-btn--muted", !importHasFile);
      startBtn.classList.toggle("xb-btn--primary", !!importHasFile);
    }
    if (fileBox) fileBox.hidden = !importHasFile;
    if (fileName && importHasFile) fileName.textContent = demoFile;
  }

  function openLearnersImportPage() {
    const row = manageCourseList.find((item) => item.id === learnersCourseId);
    const nameEl = $("#jw-import-course-name");
    const subjectLabel = $("#jw-import-subject-label");
    if (nameEl) nameEl.textContent = manageCourseTitle(row) || "未命名资源";
    if (subjectLabel) subjectLabel.textContent = row?.subject || "语文";
    const subjectCheck = $("#jw-import-subject");
    if (subjectCheck) subjectCheck.checked = true;
    if (!isLearnersDeviceMode()) ensureDemoRemovedLearner(learnersCourseId);
    importHasFile = true;
    syncLearnersMaintainModeUI();
    syncImportUploadState();
    setJiaowuNav("learners-import");
    schedulePersist();
  }

  const ADD_LEARNER_MAX = 1000;
  const ADD_LEARNER_LEHAO_MAP = {
    "7277620": { name: "文祥云", gender: "保密", klass: "一年级(2)班" },
    "63174": { name: "钟白", gender: "保密", klass: "一年级(2)班" },
    "62848": { name: "梁美娟", gender: "女", klass: "一年级(1)班" },
    "10001": { name: "梁美娟", gender: "女", klass: "一年级(1)班" },
  };
  function normalizeDeviceSerial(raw) {
    return String(raw || "")
      .trim()
      .toUpperCase();
  }

  /** 序列号规则：SN + 年份 + 月份 + 日期，如 SN20260109 */
  function matchDeviceSerial(raw) {
    const serial = normalizeDeviceSerial(raw);
    const m = /^SN(\d{4})(\d{2})(\d{2})$/.exec(serial);
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (year < 2000 || year > 2100) return null;
    if (month < 1 || month > 12) return null;
    if (day < 1 || day > 31) return null;
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }
    return serial;
  }

  const schoolTreeData = [
    {
      id: "primary",
      name: "小学",
      open: true,
      children: [
        {
          id: "g1",
          name: "一年级",
          open: true,
          children: [
            {
              id: "g1c1",
              name: "一年级(1)班",
              open: true,
              children: [
                { id: "s1", name: "梁美娟", lehao: "62848", gender: "女", klass: "一年级(1)班", checked: true },
                { id: "s2", name: "蔡靖", lehao: "10002", gender: "男", klass: "一年级(1)班", checked: true },
                { id: "s3", name: "李姝词", lehao: "10003", gender: "女", klass: "一年级(1)班", checked: false },
                { id: "s4", name: "钟白", lehao: "10004", gender: "男", klass: "一年级(1)班", checked: false },
                { id: "s5", name: "zeng", lehao: "10005", gender: "保密", klass: "一年级(1)班", checked: false },
              ],
            },
            {
              id: "g1c2",
              name: "一年级(2)班",
              open: false,
              children: [
                { id: "s6", name: "赵梓墨", lehao: "10006", gender: "男", klass: "一年级(2)班", checked: true },
                { id: "s7", name: "文祥云", lehao: "7277620", gender: "保密", klass: "一年级(2)班", checked: true },
                { id: "s8", name: "钟白", lehao: "63174", gender: "保密", klass: "一年级(2)班", checked: true },
                { id: "s9", name: "李白", lehao: "10009", gender: "男", klass: "一年级(2)班", checked: true },
              ],
            },
            {
              id: "g1c3",
              name: "一年级(3)班",
              open: false,
              children: [
                { id: "s10", name: "小明", lehao: "10010", gender: "男", klass: "一年级(3)班", checked: false },
              ],
            },
          ],
        },
      ],
    },
  ];

  const layerTreeData = [
    {
      id: "l1",
      name: "选修1班",
      open: true,
      children: [{ id: "ls1", name: "钟白", lehao: "63174", gender: "保密", klass: "选修1班", checked: false }],
    },
    { id: "l2", name: "科学1班", open: false, children: [] },
    { id: "l3", name: "选修班物理1", open: false, children: [] },
    { id: "l4", name: "选修班物理2", open: false, children: [] },
    { id: "l5", name: "选修班科学1", open: false, children: [] },
    { id: "l6", name: "历史1", open: false, children: [] },
    { id: "l7", name: "书法", open: false, children: [] },
  ];

  let addLearnerMode = "school";
  let addLearnerSchoolKeyword = "";

  function walkTree(nodes, visitor) {
    (nodes || []).forEach((node) => {
      visitor(node);
      if (node.children?.length) walkTree(node.children, visitor);
    });
  }

  getAllServiceLearnerSeed = function getAllServiceLearnerSeed() {
    const out = [];
    walkTree(schoolTreeData, (node) => {
      if (node.children?.length) return;
      if (!node.lehao && !node.name) return;
      out.push({
        id: Number(node.lehao) || out.length + 1,
        lehao: String(node.lehao || ""),
        name: node.name || "--",
        gender: node.gender || "保密",
        klass: node.klass || "--",
        addedAt: "2026-09-01 08:00:00",
      });
    });
    return out;
  };

  function collectCheckedLeaves(nodes) {
    const leaves = [];
    walkTree(nodes, (node) => {
      if ((!node.children || !node.children.length) && node.checked && node.lehao) {
        leaves.push(node);
      }
    });
    return leaves;
  }

  function syncParentChecks(node) {
    if (!node?.children?.length) return;
    node.children.forEach(syncParentChecks);
    const leafOrGroups = node.children;
    const allChecked = leafOrGroups.every((child) => {
      if (child.children?.length) return child.checked;
      return !!child.checked;
    });
    const someChecked = leafOrGroups.some((child) => {
      if (child.children?.length) return child.checked || child.indeterminate;
      return !!child.checked;
    });
    node.checked = allChecked && leafOrGroups.length > 0;
    node.indeterminate = !allChecked && someChecked;
  }

  function setTreeChecked(node, checked) {
    node.checked = !!checked;
    node.indeterminate = false;
    (node.children || []).forEach((child) => setTreeChecked(child, checked));
  }

  function findTreeNode(nodes, id) {
    for (const node of nodes || []) {
      if (node.id === id) return node;
      const found = findTreeNode(node.children, id);
      if (found) return found;
    }
    return null;
  }

  function syncWholeTreeChecks(nodes) {
    (nodes || []).forEach(syncParentChecks);
  }

  function filterTreeByKeyword(nodes, keyword) {
    if (!keyword) return nodes;
    const kw = keyword.toLowerCase();
    const filterNodes = (list) =>
      (list || [])
        .map((node) => {
          const children = filterNodes(node.children || []);
          const selfMatch = String(node.name || "").toLowerCase().includes(kw);
          if (selfMatch || children.length) {
            return { ...node, children, open: true };
          }
          return null;
        })
        .filter(Boolean);
    return filterNodes(nodes);
  }

  function renderAddLearnerTree(container, nodes, treeKey) {
    if (!container) return;
    const renderNode = (node, depth) => {
      const hasChildren = !!(node.children && node.children.length);
      const isLeaf = !hasChildren && node.lehao;
      const pad = depth * 14;
      const toggle = hasChildren
        ? `<button type="button" class="jw-add-tree-toggle${node.open ? "" : " is-collapsed"}" data-tree-toggle="${treeKey}:${node.id}" aria-label="展开收起">▾</button>`
        : `<span class="jw-add-tree-toggle" style="visibility:hidden">▾</span>`;
      const body = `<div class="jw-add-tree-node" style="padding-left:${pad}px">
        <div class="jw-add-tree-row">
          ${toggle}
          <label class="jw-add-tree-check">
            <input type="checkbox" data-tree-check="${treeKey}:${node.id}" ${node.checked ? "checked" : ""} ${
        node.indeterminate ? "data-indeterminate='1'" : ""
      } />
            <span>${escapeAttr(node.name)}</span>
          </label>
        </div>
        ${
          hasChildren
            ? `<div class="jw-add-tree-children"${node.open ? "" : " hidden"}>${node.children
                .map((child) => renderNode(child, depth + 1))
                .join("")}</div>`
            : ""
        }
      </div>`;
      return isLeaf || hasChildren ? body : body;
    };
    container.innerHTML = (nodes || []).map((node) => renderNode(node, 0)).join("") || `<div class="jw-learners-empty">暂无数据</div>`;
    container.querySelectorAll("input[data-indeterminate='1']").forEach((input) => {
      input.indeterminate = true;
    });
  }

  function renderAddLearnerChosen(listEl, countEl, selected) {
    if (countEl) countEl.textContent = `已选择 (${selected.length} / ${ADD_LEARNER_MAX})`;
    if (!listEl) return;
    if (!selected.length) {
      listEl.innerHTML = `<li class="jw-add-learner-chosen__empty"><span aria-hidden="true">📦</span><span>暂无数据</span></li>`;
      return;
    }
    listEl.innerHTML = selected
      .map(
        (item) => `<li class="jw-add-learner-chip">
        <span>${escapeAttr(item.name)}</span>
        <button type="button" class="jw-add-learner-chip__x" data-add-learner-remove="${escapeAttr(item.id)}" aria-label="移除">×</button>
      </li>`
      )
      .join("");
  }

  function refreshAddLearnerSchoolUI() {
    syncWholeTreeChecks(schoolTreeData);
    const filtered = filterTreeByKeyword(schoolTreeData, addLearnerSchoolKeyword);
    renderAddLearnerTree($("#jw-add-learner-school-tree"), filtered, "school");
    renderAddLearnerChosen(
      $("#jw-add-learner-school-chosen"),
      $("#jw-add-learner-school-count"),
      collectCheckedLeaves(schoolTreeData)
    );
  }

  function refreshAddLearnerLayerUI() {
    syncWholeTreeChecks(layerTreeData);
    renderAddLearnerTree($("#jw-add-learner-layer-tree"), layerTreeData, "layer");
    renderAddLearnerChosen(
      $("#jw-add-learner-layer-chosen"),
      $("#jw-add-learner-layer-count"),
      collectCheckedLeaves(layerTreeData)
    );
  }

  function setAddLearnerMode(mode) {
    addLearnerMode = mode || "school";
    $$('input[name="jw-add-learner-mode"]').forEach((input) => {
      input.checked = input.value === addLearnerMode;
    });
    (manageHost() || document).querySelectorAll("[data-add-learner-pane]").forEach((pane) => {
      pane.hidden = pane.dataset.addLearnerPane !== addLearnerMode;
    });
  }

  function syncAddLearnerLehaoName() {
    const lehao = ($("#jw-add-learner-lehao")?.value || "").trim();
    const nameEl = $("#jw-add-learner-lehao-name");
    if (!nameEl) return;
    const hit = ADD_LEARNER_LEHAO_MAP[lehao];
    nameEl.textContent = hit ? hit.name : "请输入正确的乐号";
    nameEl.style.color = hit ? "#333" : "#999";
  }

  function ensureDemoRemovedForAdd(courseId) {
    if (courseId == null) return;
    const list = getLearnersForCourse(courseId);
    const removed = getRemovedLearnersForCourse(courseId);
    const demo = {
      id: 62848,
      lehao: "62848",
      name: "梁美娟",
      gender: "女",
      klass: "一年级(1)班",
      addedAt: "2026-10-08 10:00:00",
    };
    // 与选择树中梁美娟对齐，便于演示恢复弹窗
    const treeNode = findTreeNode(schoolTreeData, "s1");
    if (treeNode) {
      treeNode.lehao = demo.lehao;
      treeNode.id = "s1";
    }
    const inActiveIdx = list.findIndex(
      (item) => String(item.lehao) === demo.lehao || item.name === demo.name
    );
    if (inActiveIdx >= 0) {
      const [moved] = list.splice(inActiveIdx, 1);
      demo.id = moved.id || demo.id;
    }
    const inRemoved = removed.some(
      (item) => String(item.lehao) === demo.lehao || item.name === demo.name
    );
    if (!inRemoved) removed.push(demo);
    syncCourseLearnerCount(courseId);
  }

  function collectPendingAddStudents() {
    const now = nowText();
    if (addLearnerMode === "lehao") {
      const lehao = ($("#jw-add-learner-lehao")?.value || "").trim();
      const hit = ADD_LEARNER_LEHAO_MAP[lehao];
      if (!hit) return { error: "请输入正确的乐号", students: [] };
      return {
        students: [
          {
            id: Number(lehao) || Date.now(),
            lehao,
            name: hit.name,
            gender: hit.gender,
            klass: hit.klass,
            addedAt: now,
          },
        ],
      };
    }
    const source = addLearnerMode === "layer" ? layerTreeData : schoolTreeData;
    const selected = collectCheckedLeaves(source);
    if (!selected.length) return { error: "请先选择学员", students: [] };
    return {
      students: selected.map((item) => ({
        id: Number(item.lehao) || Date.now(),
        lehao: String(item.lehao || ""),
        name: item.name,
        gender: item.gender || "保密",
        klass: item.klass || item.name,
        addedAt: now,
      })),
    };
  }

  function syncAddDeviceEcho() {
    const echo = $("#jw-add-device-echo");
    if (!echo) return;
    if (addDeviceMatchedSerial) {
      echo.textContent = addDeviceMatchedSerial;
      echo.style.color = "#333";
      return;
    }
    echo.textContent = "请输入正确的序列号";
    echo.style.color = "#999";
  }

  function resetAddDeviceForm() {
    addDeviceMatchedSerial = null;
    const serialInput = $("#jw-add-device-serial");
    if (serialInput) serialInput.value = "";
    syncAddDeviceEcho();
  }

  function openAddLearnerPage() {
    const row = manageCourseList.find((item) => item.id === learnersCourseId);
    const nameEl = $("#jw-add-learner-course-name");
    if (nameEl) nameEl.textContent = manageCourseTitle(row) || "未命名资源";
    syncLearnersMaintainModeUI();
    ensureDemoRemovedForAdd(learnersCourseId);
    setAddLearnerMode("school");
    addLearnerSchoolKeyword = "";
    const search = $("#jw-add-learner-school-search");
    if (search) search.value = "";
    const lehaoInput = $("#jw-add-learner-lehao");
    if (lehaoInput) lehaoInput.value = "";
    syncAddLearnerLehaoName();
    refreshAddLearnerSchoolUI();
    refreshAddLearnerLayerUI();
    setJiaowuNav("learners-add");
    schedulePersist();
  }

  function confirmAddDevice() {
    const courseId = resolveLearnersCourseId();
    if (courseId == null) {
      showToast("未找到资源");
      return;
    }
    learnersCourseId = courseId;
    const serial = normalizeDeviceSerial($("#jw-add-device-serial")?.value);
    if (!serial) {
      showToast("请输入序列号");
      return;
    }
    const matched = matchDeviceSerial(serial);
    if (!matched) {
      addDeviceMatchedSerial = null;
      syncAddDeviceEcho();
      showToast("请输入正确的序列号");
      return;
    }
    // 第一次添加：回显匹配到的序列号；第二次添加：写入名单
    if (!addDeviceMatchedSerial || addDeviceMatchedSerial !== matched) {
      addDeviceMatchedSerial = matched;
      const input = $("#jw-add-device-serial");
      if (input) input.value = matched;
      syncAddDeviceEcho();
      showToast("已匹配设备序列号，请再次点击添加");
      return;
    }
    const list = getDevicesForCourse(courseId);
    if (list.some((item) => normalizeDeviceSerial(item.serial) === matched)) {
      showToast("该设备已在学习名单中");
      return;
    }
    finishAddDeviceSuccess(matched);
  }

  function confirmAddLearners() {
    if (isLearnersDeviceMode()) {
      confirmAddDevice();
      return;
    }
    const courseId = resolveLearnersCourseId();
    if (courseId == null) {
      showToast("未找到资源");
      return;
    }
    learnersCourseId = courseId;
    const collected = collectPendingAddStudents();
    if (collected.error) {
      showToast(collected.error);
      return;
    }
    const pending = collected.students;
    const removed = getRemovedLearnersForCourse(courseId);
    if (removed.length && pending.length) {
      const keep = removed.filter(
        (item) =>
          !pending.some((p) => String(p.lehao) === String(item.lehao) || p.name === item.name)
      );
      removed.length = 0;
      removed.push(...keep);
    }
    finishAddLearnersSuccess(pending);
  }

  function bindAddLearnerPage() {
    document.querySelectorAll('input[name="jw-add-learner-mode"], input[name="tc-add-learner-mode"]').forEach((input) => {
      input.addEventListener("change", () => {
        if (input.checked) setAddLearnerMode(input.value);
      });
    });
    bindManageControl("jw-add-learner-school-search", "input", (e) => {
      addLearnerSchoolKeyword = e.target.value || "";
      refreshAddLearnerSchoolUI();
    });
    bindManageControl("jw-add-learner-school-clear", "click", () => {
      walkTree(schoolTreeData, (node) => {
        node.checked = false;
        node.indeterminate = false;
      });
      refreshAddLearnerSchoolUI();
    });
    bindManageControl("jw-add-learner-layer-clear", "click", () => {
      walkTree(layerTreeData, (node) => {
        node.checked = false;
        node.indeterminate = false;
      });
      refreshAddLearnerLayerUI();
    });
    bindManageControl("jw-add-learner-school-tree", "click", (e) => {
      const toggle = e.target.closest("[data-tree-toggle]");
      if (!toggle) return;
      const id = toggle.dataset.treeToggle.split(":")[1];
      const node = findTreeNode(schoolTreeData, id);
      if (!node) return;
      node.open = !node.open;
      refreshAddLearnerSchoolUI();
    });
    bindManageControl("jw-add-learner-layer-tree", "click", (e) => {
      const toggle = e.target.closest("[data-tree-toggle]");
      if (!toggle) return;
      const id = toggle.dataset.treeToggle.split(":")[1];
      const node = findTreeNode(layerTreeData, id);
      if (!node) return;
      node.open = !node.open;
      refreshAddLearnerLayerUI();
    });
    bindManageControl("jw-add-learner-school-tree", "change", (e) => {
      const input = e.target.closest("[data-tree-check]");
      if (!input) return;
      const id = input.dataset.treeCheck.split(":")[1];
      const node = findTreeNode(schoolTreeData, id);
      if (!node) return;
      setTreeChecked(node, input.checked);
      refreshAddLearnerSchoolUI();
    });
    bindManageControl("jw-add-learner-layer-tree", "change", (e) => {
      const input = e.target.closest("[data-tree-check]");
      if (!input) return;
      const id = input.dataset.treeCheck.split(":")[1];
      const node = findTreeNode(layerTreeData, id);
      if (!node) return;
      setTreeChecked(node, input.checked);
      refreshAddLearnerLayerUI();
    });
    bindManageControl("jw-add-learner-school-chosen", "click", (e) => {
      const btn = e.target.closest("[data-add-learner-remove]");
      if (!btn) return;
      const node = findTreeNode(schoolTreeData, btn.dataset.addLearnerRemove);
      if (node) setTreeChecked(node, false);
      refreshAddLearnerSchoolUI();
    });
    bindManageControl("jw-add-learner-layer-chosen", "click", (e) => {
      const btn = e.target.closest("[data-add-learner-remove]");
      if (!btn) return;
      const node = findTreeNode(layerTreeData, btn.dataset.addLearnerRemove);
      if (node) setTreeChecked(node, false);
      refreshAddLearnerLayerUI();
    });
    bindManageControl("jw-add-learner-lehao", "input", syncAddLearnerLehaoName);
    bindManageControl("jw-add-device-serial", "input", () => {
      addDeviceMatchedSerial = null;
      syncAddDeviceEcho();
    });
    bindManageControl("jw-add-learner-back-manage", "click", () => {
      learnersCourseId = null;
      setJiaowuNav("manage");
    });
    bindManageControl("jw-add-learner-back-list", "click", () => {
      setJiaowuNav("learners");
      renderLearnersTable();
    });
    bindManageControl("jw-add-learner-cancel", "click", () => {
      setJiaowuNav("learners");
      renderLearnersTable();
    });
    bindManageControl("jw-add-learner-ok", "click", confirmAddLearners);
  }

  function bindLearnersPage() {
    bindManageControl("jw-learn-data-back", "click", () => {
      learnDataCourseId = null;
      learnDataCourseIds = [];
      setJiaowuNav("manage");
    });
    $$("[data-learn-data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        learnDataTab = btn.dataset.learnDataTab || "summary";
        if (learnDataTab === "detail" && learnDataDetailGrade == null && learnDataDetailKlass == null) {
          setLearnDataDetailFilter({ grade: null, klass: null });
        }
        closeLearnDataGcPanel();
        renderLearnDataPage();
      });
    });
    $$("[data-learn-data-dim]").forEach((btn) => {
      btn.addEventListener("click", () => {
        learnDataDim = btn.dataset.learnDataDim || "course";
        renderLearnDataSummaryTable();
      });
    });
    bindManageControl("jw-learn-data-export", "click", () => {
      showToast("导出Excel（原型示意）");
    });
    bindManageControl("jw-learn-data-detail-export", "click", () => {
      showToast("导出Excel（原型示意）");
    });
    bindManageControl("jw-learn-data-tbody", "click", (e) => {
      const detailBtn = e.target.closest("[data-learn-data-detail]");
      if (!detailBtn) return;
      const klass = detailBtn.dataset.learnDataKlass || "";
      const grade = detailBtn.dataset.learnDataGrade || "";
      const subject = detailBtn.dataset.learnDataSubject || "";
      openLearnDataDetailFromSummary(klass || null, grade || null, subject || null);
    });
    bindManageControl("jw-learn-data-detail-tbody", "click", (e) => {
      const btn = e.target.closest("[data-learn-student-detail]");
      if (!btn) return;
      openStudentDetailModal({
        name: btn.dataset.studentName || "学生",
        klass: btn.dataset.studentKlass || "--",
        lehao: btn.dataset.studentLehao || "",
      });
    });
    $$("[data-close-student-detail]").forEach((el) => {
      el.addEventListener("click", closeStudentDetailModal);
    });
    bindManageControl("jw-learn-data-gc-trigger", "click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (learnDataGcOpen) closeLearnDataGcPanel();
      else openLearnDataGcPanel();
    });
    bindManageControl("jw-learn-data-gc-panel", "click", (e) => {
      e.stopPropagation();
      const gradeBtn = e.target.closest("[data-gc-grade]");
      if (gradeBtn) {
        const grade = gradeBtn.dataset.gcGrade || null;
        setLearnDataDetailFilter({ grade, klass: null });
        if (!grade) {
          closeLearnDataGcPanel();
          return;
        }
        renderLearnDataGcPanel();
        return;
      }
      const classBtn = e.target.closest("[data-gc-class]");
      if (classBtn) {
        const klass = classBtn.dataset.gcClass || null;
        setLearnDataDetailFilter({
          grade: klass ? learnDataDetailGrade || inferGradeFromKlass(klass) : learnDataDetailGrade,
          klass,
        });
        closeLearnDataGcPanel();
      }
    });
    bindManageControl("jw-learn-data-keyword", "input", () => {
      if (learnDataTab === "detail") renderLearnDataDetailTable();
    });
    bindManageControl("jw-learn-data-subject", "change", () => {
      const select = $("#jw-learn-data-subject");
      learnDataDetailSubject = (select?.value || "").trim() || null;
      if (learnDataTab === "detail") renderLearnDataDetailTable();
    });
    document.addEventListener(
      "click",
      (e) => {
        if (!learnDataGcOpen) return;
        if (e.target.closest("#jw-learn-data-gc")) return;
        closeLearnDataGcPanel();
      },
      true
    );
    bindManageControl("jw-learners-back", "click", () => {
      learnersCourseId = null;
      setJiaowuNav("manage");
    });
    $$("[data-learners-mode]").forEach((input) => {
      input.addEventListener("change", () => {
        setLearnersMaintainFlag(input.dataset.learnersMode, input.checked);
      });
    });
    bindManageControl("jw-person-scope", "change", (e) => {
      setPersonScope(e.target.value);
    });
    $$("[data-close-learners-mode]").forEach((el) => {
      el.addEventListener("click", closeLearnersModeConfirmModal);
    });
    bindManageControl("jw-learners-mode-ok", "click", confirmLearnersMaintainModeSwitch);
    bindManageControl("jw-learners-query", "click", () => {
      learnersListKeyword = ($("#jw-learners-keyword")?.value || "").trim();
      renderLearnersTable();
      showToast("查询完成");
    });
    bindManageControl("jw-learners-keyword", "keydown", (e) => {
      if (e.key !== "Enter") return;
      learnersListKeyword = ($("#jw-learners-keyword")?.value || "").trim();
      renderLearnersTable();
    });
    $$("[data-learners-act]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.learnersAct;
        if (
          isLearnersAllRosterMode() &&
          (act === "批量导入" || act === "添加学生" || act === "添加设备" || act === "批量移除")
        ) {
          showToast("全部名单下无需手动维护学生", "warn");
          return;
        }
        if (act === "批量导入") {
          openLearnersImportPage();
          return;
        }
        if (act === "添加学生" || act === "添加设备") {
          openAddLearnerPage();
          return;
        }
        if (act === "批量移除") {
          handleBatchRemoveLearners();
          return;
        }
        if (act === "导出") {
          exportLearnersList();
          return;
        }
        showToast(`${act}（原型示意）`);
      });
    });
    bindAddLearnerPage();
    bindManageControl("jw-learners-check-all", "change", () => {
      const checked = !!$("#jw-learners-check-all")?.checked;
      $$("#jw-learners-tbody .xb-check").forEach((c) => {
        c.checked = checked;
      });
    });
    bindManageControl("jw-learners-tbody", "click", (e) => {
      const removeBtn = e.target.closest("[data-learner-remove]");
      if (!removeBtn || learnersCourseId == null) return;
      openLearnerRemoveModal(Number(removeBtn.dataset.learnerRemove));
    });
    $$("[data-close-learner-remove]").forEach((el) => {
      el.addEventListener("click", closeLearnerRemoveModal);
    });
    bindManageControl("jw-learner-remove-ok", "click", confirmLearnerRemove);

    bindManageControl("jw-import-back-manage", "click", () => {
      learnersCourseId = null;
      setJiaowuNav("manage");
    });
    bindManageControl("jw-import-back-learners", "click", () => {
      setJiaowuNav("learners");
      renderLearnersTable();
    });
    bindManageControl("jw-import-cancel", "click", () => {
      setJiaowuNav("learners");
      renderLearnersTable();
    });
    bindManageControl("jw-import-download", "click", () => {
      downloadLearnersImportTemplate();
    });
    bindManageControl("jw-import-upload", "click", () => {
      if (importHasFile) return;
      importHasFile = true;
      syncImportUploadState();
      showToast("已上传文件");
    });
    bindManageControl("jw-import-file-remove", "click", () => {
      importHasFile = false;
      syncImportUploadState();
    });
    bindManageControl("jw-import-start", "click", () => {
      if (!importHasFile) return;
      finishImportSuccess();
    });
    $$("[data-close-import-restore]").forEach((el) => {
      el.addEventListener("click", () => {
        restoreContinueAction = "import";
        pendingAddStudents = [];
        closeImportRestoreModal();
      });
    });
    bindManageControl("jw-import-restore-ok", "click", confirmImportRestore);
  }

  function nowText() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  function renderCourseTable() {
    const tbody = $("#xb-course-tbody");
    const countEl = $("#xb-record-count");
    if (!tbody) return;
    tbody.innerHTML = courseList
      .map((row, index) => {
        const isReviewing = row.status === "reviewing";
        const isRejected = row.status === "rejected";
        const isPassed = row.status === "passed";
        const statusHtml = buildStatusHtml(row);
        const { hwHtml, cwHtml, emptyHw, emptyCw, showTitle } = buildRowAttachHtml(row);

        let opHtml = "";
        if (isRejected || (row.action === "制作" && !isPassed && !isReviewing)) {
          const noVideo = getRowResourceType(row) !== "video";
          // 无视频（试卷/课件）：主按钮「提交」；有视频：主按钮「制作」
          const menuItems = isRejected
            ? `${
                noVideo
                  ? ""
                  : `<button type="button" class="xb-op-menu__item" data-op-item="提交" data-submit-row="${row.id}">提交</button>`
              }
                <button type="button" class="xb-op-menu__item" data-op-item="编辑" data-edit-row="${row.id}">编辑</button>
                <button type="button" class="xb-op-menu__item" data-op-item="移动" data-move-row="${row.id}">移动</button>
                <button type="button" class="xb-op-menu__item" data-op-item="审核记录" data-audit-row="${row.id}">审核记录</button>
                <button type="button" class="xb-op-menu__item" data-op-item="删除" data-del-row="${row.id}">删除</button>`
            : `${
                noVideo
                  ? ""
                  : `<button type="button" class="xb-op-menu__item" data-op-item="提交" data-submit-row="${row.id}">提交</button>`
              }
                <button type="button" class="xb-op-menu__item" data-op-item="编辑" data-edit-row="${row.id}">编辑</button>
                <button type="button" class="xb-op-menu__item" data-op-item="移动" data-move-row="${row.id}">移动</button>
                <button type="button" class="xb-op-menu__item" data-op-item="删除" data-del-row="${row.id}">删除</button>`;
          const mainBtn = noVideo
            ? `<button type="button" class="xb-btn xb-btn--sm xb-btn--outline" data-submit-row="${row.id}">提交</button>`
            : `<a class="xb-btn xb-btn--sm xb-btn--outline xb-btn--link" href="${escapeHref(makePageUrl(row.videoName))}" target="_blank" rel="noopener noreferrer" data-row-action="制作">制作</a>`;
          opHtml = `${mainBtn}
              <button type="button" class="xb-op__caret" data-op-caret aria-label="更多操作" aria-expanded="false"></button>
              <div class="xb-op-menu" hidden>
                ${menuItems}
              </div>
              ${
                noVideo
                  ? ""
                  : `<button type="button" class="proto-diff-pin proto-diff-pin--inline" data-diff-pin="pc-teacher-make" title="查看此处改动说明">改</button>`
              }`;
        } else if (isReviewing) {
          opHtml = `<button type="button" class="xb-btn xb-btn--sm xb-btn--outline" data-row-move="${row.id}">移动</button>
              <button type="button" class="xb-op__caret" data-op-caret aria-label="更多操作" aria-expanded="false"></button>
              <div class="xb-op-menu" hidden>
                <button type="button" class="xb-op-menu__item" data-op-item="撤回" data-withdraw-row="${row.id}">撤回</button>
                <button type="button" class="xb-op-menu__item" data-op-item="删除" data-del-row="${row.id}">删除</button>
              </div>`;
        } else if (isPassed) {
          opHtml = `<button type="button" class="xb-btn xb-btn--sm xb-btn--outline" data-row-move="${row.id}">移动</button>
              <button type="button" class="xb-op__caret" data-op-caret aria-label="更多操作" aria-expanded="false"></button>
              <div class="xb-op-menu" hidden>
                <button type="button" class="xb-op-menu__item" data-op-item="审核记录" data-audit-row="${row.id}">审核记录</button>
              </div>`;
        } else {
          opHtml = `<button type="button" class="xb-btn xb-btn--sm xb-btn--outline" data-row-move="${row.id}">移动</button>
              <button type="button" class="xb-op__caret" data-op-caret aria-label="更多操作" aria-expanded="false"></button>`;
        }

        const titleHtml = showTitle
          ? `<div class="xb-course-info__title">
              <a class="xb-preview-link" href="${escapeHref(PREVIEW.video)}" target="_blank" rel="noopener noreferrer">${escapeAttr(row.videoName)}</a>
              ${
                index === 0
                  ? `<button type="button" class="proto-diff-pin proto-diff-pin--inline" data-diff-pin="pc-teacher-video" title="查看此处改动说明">改</button>`
                  : ""
              }
            </div>`
          : "";

        return `<tr data-row-id="${row.id}">
          <td class="col-check"><input class="xb-check" type="checkbox" aria-label="选择行" /></td>
          <td class="col-subject">${row.subject}</td>
          <td class="col-info">
            ${titleHtml}
            ${hwHtml || emptyHw}
            ${cwHtml || emptyCw}
          </td>
          <td class="col-audit">${escapeAttr(row.audit)}</td>
          <td class="col-time">${row.createdAt}</td>
          <td class="col-time">${row.updatedAt}</td>
          <td class="col-status">${statusHtml}</td>
          <td class="col-action">
            <div class="xb-op">
              ${opHtml}
            </div>
          </td>
        </tr>`;
      })
      .join("");
    if (countEl) countEl.textContent = `共${courseList.length}条记录`;
    syncListChecks();
  }

  function getRowResourceType(row) {
    if (row?.resourceType === "paper" || row?.resourceType === "courseware") return row.resourceType;
    return "video";
  }

  function buildRowAttachHtml(row) {
    const isReviewing = row.status === "reviewing";
    const isPassed = row.status === "passed";
    const attachReadonly = isReviewing || isPassed;
    const resourceType = getRowResourceType(row);
    const showHw = resourceType !== "courseware";
    const showCw = resourceType !== "paper";
    // 单份课件/试卷不再提供「+」继续追加；仅视频资源行可加配套试卷/课件
    const allowAttachAdd = resourceType === "video" && !attachReadonly;
    const hwLead =
      allowAttachAdd
        ? `<button type="button" class="xb-list-attach__dot" data-list-add-hw="${row.id}" aria-label="添加试卷">+</button>
              <span class="xb-list-attach__label">试卷:</span>`
        : `<span class="xb-list-attach__label">试卷:</span>`;
    const cwLead =
      allowAttachAdd
        ? `<button type="button" class="xb-list-attach__dot" data-list-add-cw="${row.id}" aria-label="添加课件">+</button>
              <span class="xb-list-attach__label">课件:</span>`
        : `<span class="xb-list-attach__label">课件:</span>`;
    const hwHtml = showHw
      ? (row.homeworks || [])
          .map((hw, idx) =>
            attachReadonly
              ? `<div class="xb-course-info__meta">
            <span class="xb-list-attach xb-list-attach--readonly">
              ${
                idx === 0
                  ? `<span class="xb-list-attach__label">试卷:</span>`
                  : `<span class="xb-list-attach__label xb-list-attach__label--spacer" aria-hidden="true">试卷:</span>`
              }
              <a class="xb-preview-link xb-list-attach__link" href="${escapeHref(PREVIEW.paper)}" target="_blank" rel="noopener noreferrer" title="点击预览">${escapeAttr(hw.name)}</a>
            </span>
          </div>`
              : `<div class="xb-course-info__meta">
            <span class="xb-list-attach">
              ${
                idx === 0
                  ? hwLead
                  : `<span class="xb-list-attach__dot xb-list-attach__dot--spacer" aria-hidden="true"></span>
              <span class="xb-list-attach__label xb-list-attach__label--spacer" aria-hidden="true">试卷:</span>`
              }
              <input class="xb-list-attach__name" type="text" value="${escapeAttr(hw.name)}" data-list-hw-name="${row.id}:${hw.key}" readonly title="点击预览" />
              <span class="xb-list-attach__ops">
                <button type="button" data-list-edit-hw="${row.id}:${hw.key}" aria-label="编辑">${EDIT_ICON}</button>
                <button type="button" data-list-remove-hw="${row.id}:${hw.key}" aria-label="删除">${DEL_ICON}</button>
              </span>
            </span>
          </div>`
          )
          .join("")
      : "";
    const cwHtml = showCw
      ? (row.coursewares || [])
          .map((cw, idx) =>
            attachReadonly
              ? `<div class="xb-course-info__meta">
            <span class="xb-list-attach xb-list-attach--readonly">
              ${
                idx === 0
                  ? `<span class="xb-list-attach__label">课件:</span>`
                  : `<span class="xb-list-attach__label xb-list-attach__label--spacer" aria-hidden="true">课件:</span>`
              }
              <a class="xb-preview-link xb-list-attach__link" href="${escapeHref(getCwPreviewUrl(cw))}" target="_blank" rel="noopener noreferrer" title="点击预览">${escapeAttr(cw.name)}</a>
            </span>
          </div>`
              : `<div class="xb-course-info__meta">
            <span class="xb-list-attach">
              ${
                idx === 0
                  ? cwLead
                  : `<span class="xb-list-attach__dot xb-list-attach__dot--spacer" aria-hidden="true"></span>
              <span class="xb-list-attach__label xb-list-attach__label--spacer" aria-hidden="true">课件:</span>`
              }
              <input class="xb-list-attach__name" type="text" value="${escapeAttr(cw.name)}" data-list-cw-name="${row.id}:${cw.key}" readonly title="点击预览" />
              <span class="xb-list-attach__ops">
                <button type="button" data-list-edit-cw="${row.id}:${cw.key}" aria-label="编辑">${EDIT_ICON}</button>
                <button type="button" data-list-remove-cw="${row.id}:${cw.key}" aria-label="删除">${DEL_ICON}</button>
              </span>
            </span>
          </div>`
          )
          .join("")
      : "";
    const emptyHw =
      showHw && !(row.homeworks || []).length
        ? attachReadonly || !allowAttachAdd
          ? `<div class="xb-course-info__meta">
            <span class="xb-list-attach xb-list-attach--readonly">
              <span class="xb-list-attach__label">试卷:</span>
            </span>
          </div>`
          : `<div class="xb-course-info__meta">
            <span class="xb-list-attach">
              <button type="button" class="xb-list-attach__dot" data-list-add-hw="${row.id}" aria-label="添加试卷">+</button>
              <span class="xb-list-attach__label">试卷:</span>
            </span>
          </div>`
        : "";
    const emptyCw =
      showCw && !(row.coursewares || []).length
        ? attachReadonly || !allowAttachAdd
          ? `<div class="xb-course-info__meta">
            <span class="xb-list-attach xb-list-attach--readonly">
              <span class="xb-list-attach__label">课件:</span>
            </span>
          </div>`
          : `<div class="xb-course-info__meta">
            <span class="xb-list-attach">
              <button type="button" class="xb-list-attach__dot" data-list-add-cw="${row.id}" aria-label="添加课件">+</button>
              <span class="xb-list-attach__label">课件:</span>
            </span>
          </div>`
        : "";
    return { hwHtml, cwHtml, emptyHw, emptyCw, showTitle: resourceType === "video" };
  }

  function buildStatusHtml(row) {
    if (row.status === "making") return `<span class="xb-status--making">制作中</span>`;
    if (row.status === "reviewing") return `<span class="xb-status--review">审核中</span>`;
    if (row.status === "rejected") return `<span class="xb-status--fail">审核不通过</span>`;
    return `<span class="xb-status--ok">审核通过</span>`;
  }

  function buildJiaowuOpHtml(row) {
    const isReviewing = row.status === "reviewing";
    const isRejected = row.status === "rejected";
    const isPassed = row.status === "passed";
    const noVideo = getRowResourceType(row) !== "video";
    if (isRejected) {
      const mainBtn = noVideo
        ? `<button type="button" class="xb-btn xb-btn--sm xb-btn--outline" data-submit-row="${row.id}">提交</button>`
        : `<a class="xb-btn xb-btn--sm xb-btn--outline xb-btn--link" href="${escapeHref(makePageUrl(row.videoName))}" target="_blank" rel="noopener noreferrer">制作</a>`;
      return `${mainBtn}
              <button type="button" class="xb-op__caret" data-op-caret aria-label="更多操作" aria-expanded="false"></button>
              <div class="xb-op-menu" hidden>
                ${
                  noVideo
                    ? ""
                    : `<button type="button" class="xb-op-menu__item" data-op-item="提交" data-submit-row="${row.id}">提交</button>`
                }
                <button type="button" class="xb-op-menu__item" data-op-item="编辑" data-edit-row="${row.id}">编辑</button>
                <button type="button" class="xb-op-menu__item" data-op-item="移动" data-move-row="${row.id}">移动</button>
                <button type="button" class="xb-op-menu__item" data-op-item="审核记录" data-audit-row="${row.id}">审核记录</button>
                <button type="button" class="xb-op-menu__item" data-op-item="删除" data-del-row="${row.id}">删除</button>
              </div>`;
    }
    if (row.status === "making") {
      const mainBtn = noVideo
        ? `<button type="button" class="xb-btn xb-btn--sm xb-btn--outline" data-submit-row="${row.id}">提交</button>`
        : `<a class="xb-btn xb-btn--sm xb-btn--outline xb-btn--link" href="${escapeHref(makePageUrl(row.videoName))}" target="_blank" rel="noopener noreferrer">制作</a>`;
      return `${mainBtn}
              <button type="button" class="xb-op__caret" data-op-caret aria-label="更多操作" aria-expanded="false"></button>
              <div class="xb-op-menu" hidden>
                ${
                  noVideo
                    ? ""
                    : `<button type="button" class="xb-op-menu__item" data-op-item="提交" data-submit-row="${row.id}">提交</button>`
                }
                <button type="button" class="xb-op-menu__item" data-op-item="编辑" data-edit-row="${row.id}">编辑</button>
                <button type="button" class="xb-op-menu__item" data-op-item="移动" data-move-row="${row.id}">移动</button>
                <button type="button" class="xb-op-menu__item" data-op-item="删除" data-del-row="${row.id}">删除</button>
              </div>`;
    }
    if (isReviewing) {
      return `<button type="button" class="xb-btn xb-btn--sm xb-btn--outline" data-jw-review="${row.id}">审核</button>
              <button type="button" class="xb-op__caret" data-op-caret aria-label="更多操作" aria-expanded="false"></button>
              <div class="xb-op-menu" hidden>
                <button type="button" class="xb-op-menu__item" data-op-item="移动" data-move-row="${row.id}">移动</button>
                <button type="button" class="xb-op-menu__item" data-op-item="撤回" data-withdraw-row="${row.id}">撤回</button>
                <button type="button" class="xb-op-menu__item" data-op-item="删除" data-del-row="${row.id}">删除</button>
              </div>`;
    }
    if (isPassed) {
      return `<button type="button" class="xb-btn xb-btn--sm xb-btn--outline" data-row-move="${row.id}">移动</button>
              <button type="button" class="xb-op__caret" data-op-caret aria-label="更多操作" aria-expanded="false"></button>
              <div class="xb-op-menu" hidden>
                <button type="button" class="xb-op-menu__item" data-op-item="审核记录" data-audit-row="${row.id}">审核记录</button>
              </div>`;
    }
    return `<button type="button" class="xb-btn xb-btn--sm xb-btn--outline" data-row-move="${row.id}">移动</button>
              <button type="button" class="xb-op__caret" data-op-caret aria-label="更多操作" aria-expanded="false"></button>`;
  }

  function renderJiaowuTable() {
    const tbody = $("#jw-course-tbody");
    const countEl = $("#jw-record-count");
    if (!tbody) return;
    tbody.innerHTML = courseList
      .map((row) => {
        const { hwHtml, cwHtml, emptyHw, emptyCw, showTitle } = buildRowAttachHtml(row);
        const titleHtml = showTitle
          ? `<div class="xb-course-info__title">
              <a class="xb-preview-link" href="${escapeHref(PREVIEW.video)}" target="_blank" rel="noopener noreferrer">${escapeAttr(row.videoName)}</a>
            </div>`
          : "";
        return `<tr data-row-id="${row.id}">
          <td class="col-check"><input class="xb-check" type="checkbox" aria-label="选择行" /></td>
          <td class="col-subject">${row.subject}</td>
          <td class="col-info">
            ${titleHtml}
            ${hwHtml || emptyHw}
            ${cwHtml || emptyCw}
          </td>
          <td class="col-maker">${escapeAttr(row.maker || "蒋雯")}</td>
          <td class="col-audit">${escapeAttr(row.audit)}</td>
          <td class="col-time">${row.createdAt}</td>
          <td class="col-time">${row.updatedAt}</td>
          <td class="col-status">${buildStatusHtml(row)}</td>
          <td class="col-action">
            <div class="xb-op">${buildJiaowuOpHtml(row)}</div>
          </td>
        </tr>`;
      })
      .join("");
    if (countEl) countEl.textContent = `共${courseList.length}条记录`;
    syncJiaowuChecks();
  }

  function syncJiaowuChecks() {
    const checkAll = $("#jw-check-all");
    const moveBtn = $("#jw-move-btn");
    const rows = $$("#jw-course-tbody .xb-check");
    if (!checkAll || !moveBtn) return;
    const checkedCount = rows.filter((c) => c.checked).length;
    checkAll.checked = rows.length > 0 && checkedCount === rows.length;
    checkAll.indeterminate = checkedCount > 0 && checkedCount < rows.length;
    const anyChecked = checkedCount > 0;
    moveBtn.disabled = !anyChecked;
    moveBtn.classList.toggle("xb-btn--muted", !anyChecked);
    moveBtn.classList.toggle("is-active", anyChecked);
  }

  const TEACHER_SHARE_DATA = [
    {
      name: "蒋雯",
      subjects: [
        { subject: "数学", count: 18 },
        { subject: "科学", count: 6 },
      ],
    },
    {
      name: "王蕾",
      subjects: [
        { subject: "英语", count: 12 },
        { subject: "语文", count: 4 },
      ],
    },
    {
      name: "李慧",
      subjects: [{ subject: "语文", count: 15 }],
    },
    {
      name: "赵阳",
      subjects: [
        { subject: "科学", count: 7 },
        { subject: "综合", count: 3 },
      ],
    },
    {
      name: "周宁",
      subjects: [{ subject: "数学", count: 9 }],
    },
    {
      name: "吴芳",
      subjects: [
        { subject: "科学", count: 4 },
        { subject: "综合", count: 2 },
        { subject: "数学", count: 1 },
      ],
    },
    {
      name: "陈雪",
      subjects: [{ subject: "英语", count: 5 }],
    },
  ];

  let teacherDataDim = "teacher";
  let teacherDataSubject = "数学";
  let teacherDataDateRange = { start: "", end: "" };

  // 原型模拟分享事件：保留原累计数量，固定分布在 2026 年 12 月 1–22 日。
  // 实际开发须使用真实资源分享记录的日期，不使用此模拟分布。
  const TEACHER_SHARE_EVENTS = TEACHER_SHARE_DATA.flatMap((teacher, teacherIndex) =>
    teacher.subjects.flatMap((item, subjectIndex) =>
      Array.from({ length: item.count }, (_, index) => ({
        teacher: teacher.name,
        subject: item.subject,
        date: "2026-12-" + String(1 + (teacherIndex * 5 + subjectIndex * 3 + index * 7) % 22).padStart(2, "0"),
      }))
    )
  );

  function teacherShareRows(range = teacherDataDateRange) {
    const counts = new Map();
    for (const event of TEACHER_SHARE_EVENTS) {
      if (range.start && event.date < range.start) continue;
      if (range.end && event.date > range.end) continue;
      const key = JSON.stringify([event.teacher, event.subject]);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return TEACHER_SHARE_DATA.map((teacher) => {
      const subjects = teacher.subjects
        .map((item) => ({ subject: item.subject, count: counts.get(JSON.stringify([teacher.name, item.subject])) || 0 }))
        .sort((a, b) => b.count - a.count || a.subject.localeCompare(b.subject, "zh"));
      return {
        name: teacher.name,
        shared: subjects.reduce((sum, item) => sum + item.count, 0),
        // 任教学科数是教师属性，不随分享日期变化。
        subjectCount: teacher.subjects.length,
        subjects,
      };
    }).sort((a, b) => b.shared - a.shared || a.name.localeCompare(b.name, "zh"));
  }

  function applyTeacherDataDateRange(reset = false) {
    const startInput = document.getElementById("jw-tdata-date-start");
    const endInput = document.getElementById("jw-tdata-date-end");
    const error = document.getElementById("jw-tdata-date-error");
    if (!startInput || !endInput) return;
    if (reset) {
      startInput.value = "";
      endInput.value = "";
    }
    const start = startInput.value;
    const end = endInput.value;
    const invalid = !!(start && end && start > end);
    if (error) error.hidden = !invalid;
    startInput.setAttribute("aria-invalid", String(invalid));
    endInput.setAttribute("aria-invalid", String(invalid));
    if (invalid) return;
    teacherDataDateRange = { start, end };
    closeTeacherDataDetail();
    renderTeacherDataPage();
  }

  function teacherShareSubjects() {
    const names = [];
    TEACHER_SHARE_DATA.forEach((teacher) => {
      teacher.subjects.forEach((item) => {
        if (!names.includes(item.subject)) names.push(item.subject);
      });
    });
    return names.sort((a, b) => a.localeCompare(b, "zh"));
  }

  function renderTeacherDataPage() {
    const root = document.getElementById("pc-jiaowu-lib");
    if (!root) return;
    root.querySelectorAll("[data-tdata-dim]").forEach((btn) => {
      const active = btn.dataset.tdataDim === teacherDataDim;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    root.querySelectorAll("[data-tdata-pane]").forEach((pane) => {
      pane.hidden = pane.dataset.tdataPane !== teacherDataDim;
    });
    const subjectField = document.getElementById("jw-tdata-subject-field");
    if (subjectField) subjectField.hidden = teacherDataDim !== "subject";
    if (teacherDataDim === "teacher") renderTeacherDataByTeacher();
    else renderTeacherDataBySubject();
  }

  function closeTeacherDataDetail() {
    const modal = document.getElementById("jw-tdata-detail-modal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function openTeacherDataDetail(name) {
    const teacher = teacherShareRows().find((row) => row.name === name);
    const modal = document.getElementById("jw-tdata-detail-modal");
    if (!teacher || !modal) return;
    const title = document.getElementById("jw-tdata-detail-title");
    const tbody = document.getElementById("jw-tdata-detail-tbody");
    const countEl = document.getElementById("jw-tdata-detail-count");
    if (title) title.textContent = `${teacher.name} · 分学科分享`;
    if (tbody) {
      tbody.innerHTML = teacher.subjects
        .map(
          (item) => `<tr>
            <td>${escapeAttr(item.subject)}</td>
            <td>${item.count}</td>
          </tr>`
        )
        .join("");
    }
    if (countEl) countEl.textContent = `共${teacher.subjects.length}条记录`;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function renderTeacherDataByTeacher() {
    const rows = teacherShareRows();
    const tbody = document.getElementById("jw-tdata-teacher-tbody");
    const countEl = document.getElementById("jw-tdata-teacher-count");
    if (tbody) {
      tbody.innerHTML = rows
        .map(
          (row) => `<tr>
            <td>${escapeAttr(row.name)}</td>
            <td>${row.shared}</td>
            <td>${row.subjectCount}</td>
            <td class="col-action"><button type="button" class="jw-link" data-tdata-detail="${escapeAttr(row.name)}">查看详情</button></td>
          </tr>`
        )
        .join("");
    }
    if (countEl) countEl.textContent = `共${rows.length}条记录`;
  }

  function renderTeacherDataBySubject() {
    const select = document.getElementById("jw-tdata-subject");
    const tbody = document.getElementById("jw-tdata-subject-tbody");
    const countEl = document.getElementById("jw-tdata-subject-count");
    const subjects = teacherShareSubjects();
    if (!subjects.includes(teacherDataSubject)) teacherDataSubject = subjects.includes("数学") ? "数学" : subjects[0] || "";
    if (select && select.dataset.ready !== "1") {
      select.innerHTML = subjects
        .map((subject) => `<option value="${escapeAttr(subject)}">${escapeAttr(subject)}</option>`)
        .join("");
      select.dataset.ready = "1";
    }
    if (select) select.value = teacherDataSubject;
    if (!tbody) return;
    if (!teacherDataSubject) {
      tbody.innerHTML = `<tr><td colspan="2"><div class="jw-learners-empty">暂无学科</div></td></tr>`;
      if (countEl) countEl.textContent = "共0条记录";
      return;
    }
    const rows = teacherShareRows()
      .map((teacher) => {
        const hit = teacher.subjects.find((item) => item.subject === teacherDataSubject);
        return hit ? { name: teacher.name, count: hit.count } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh"));
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="2"><div class="jw-learners-empty">该学科暂无已分享资源</div></td></tr>`;
    } else {
      tbody.innerHTML = rows
        .map(
          (row) => `<tr>
            <td>${escapeAttr(row.name)}</td>
            <td>${row.count}</td>
          </tr>`
        )
        .join("");
    }
    if (countEl) countEl.textContent = `共${rows.length}条记录`;
  }

  const TC_CLASS_1 = "七年级（1）班";
  const TC_CLASS_2 = "七年级（2）班";
  const TC_CLASS_3 = "七年级（3）班";
  const TC_SHARED_FILE_NAME = "8.17幂函数的单调性知识卡片(1)";
  let tcPlaceTree = null;
  let tcPlaceSelectedId = "";
  let tcPlaceComposer = null;
  let tcPlaceSeq = 1;
  let tcPlaceMenuId = "";
  let tcPlaceMenuFile = null;
  let tcPlaceMenuTimer = null;
  let tcPlaceDeleteId = "";
  let tcPlaceLearnerFile = null;

  function createTcPlaceTree() {
    const name = currentTeacherName();
    return {
      id: "pack-teacher",
      name,
      fixed: true,
      open: true,
      children: [
        {
          id: "pack-dir-nov",
          name: "11月自主学习资料",
          open: false,
          children: [],
          files: [],
        },
        {
          id: "pack-dir-oct",
          name: "10月自主学习资料",
          open: true,
          children: [],
          files: [
            { type: "ppt", label: "PPT", name: "正数和负数", sampleClasses: [TC_CLASS_1] },
            { type: "paper", label: "试卷", name: "正数和负数的综合练习", sampleClasses: [TC_CLASS_1, TC_CLASS_2] },
            { type: "video", label: "视频", name: "正数和负数的考频考点精讲", sampleClasses: [TC_CLASS_2] },
            { type: "pdf", label: "PDF", name: "有理数的比较", sampleClasses: [TC_CLASS_3] },
            { type: "img", label: "图片", name: "有理数知识卡片", sampleClasses: [TC_CLASS_1, TC_CLASS_3] },
            { type: "word", label: "Word", name: "有理数的认识", sampleClasses: [TC_CLASS_1] },
          ],
        },
      ],
      files: [{ type: "ppt", label: "PPT", name: "一次函数的应用", sampleClasses: [TC_CLASS_1, TC_CLASS_2, TC_CLASS_3] }],
    };
  }

  function syncTcPlaceNav() {
    const name = tcPlaceTree?.customName || currentTeacherName();
    const nav = $("#tc-place-nav");
    const title = $("#tc-place-title");
    if (nav) nav.textContent = name;
    if (title) title.textContent = name;
    if (tcPlaceTree) tcPlaceTree.name = name;
  }

  function tcPlaceFileType(resourceType) {
    if (resourceType === "paper") return { type: "paper", label: "试卷" };
    if (resourceType === "courseware") return { type: "ppt", label: "PPT" };
    return { type: "video", label: "视频" };
  }

  function tcPlaceFilesHtml(files, depth, dirId) {
    return (files || [])
      .map(
        (file, index) => `<div class="res-file tc-place-file" style="padding-left:${30 + depth * 18}px">
          ${resFileTypeMark(file.type, escapeAttr(file.label))}
          <span class="res-file__name">${escapeAttr(file.name)}</span>
          <div class="res-node__more" data-tc-place-file-more="${escapeAttr(dirId)}" data-file-index="${index}">
            <button type="button" class="res-node__more-btn" aria-label="更多" aria-haspopup="menu"><i></i><i></i><i></i></button>
          </div>
        </div>`
      )
      .join("");
  }

  function tcPlaceComposerHtml(depth) {
    const err = tcPlaceComposer?.error ? `<p class="res-share-compose__err">请输入名称</p>` : "";
    return `<div class="res-share-compose" style="padding-left:${30 + depth * 18}px">
      <input class="res-share-compose__input" type="text" placeholder="请输入目录名称" value="${escapeAttr(
        tcPlaceComposer?.draft || ""
      )}" aria-label="目录名称" />
      <button type="button" class="res-share-compose__ok" data-tc-place-compose="ok">确定</button>
      <button type="button" class="res-share-compose__cancel" data-tc-place-compose="cancel">取消</button>
      ${err}
    </div>`;
  }

  function tcPlaceNodesHtml(nodes, depth) {
    const folder = `<span class="res-node__icon res-node__icon--pack" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M1.5 3.4A1.4 1.4 0 0 1 2.9 2h3.1l1.2 1.4H13a1.4 1.4 0 0 1 1.4 1.4v7.3A1.4 1.4 0 0 1 13 13.5H2.9a1.4 1.4 0 0 1-1.4-1.4V3.4z"/></svg></span>`;
    return (nodes || [])
      .map((node) => {
        const id = escapeAttr(node.id);
        const hasKids = (node.children || []).length > 0;
        const hasFiles = (node.files || []).length > 0;
        const composing = tcPlaceComposer && tcPlaceComposer.parentId === node.id;
        const editing = tcPlaceComposer && tcPlaceComposer.editId === node.id;
        const empty =
          node.open && !hasKids && !hasFiles && !composing
            ? `<div class="res-node__empty" style="padding-left:${30 + (depth + 1) * 18}px">暂无资源</div>`
            : "";
        const kids =
          node.open || composing
            ? `<div class="res-node__kids">${composing ? tcPlaceComposerHtml(depth + 1) : ""}${
                node.open ? tcPlaceNodesHtml(node.children || [], depth + 1) : ""
              }${node.open ? tcPlaceFilesHtml(node.files, depth + 1, node.id) : ""}${empty}</div>`
            : "";
        const editErr = editing && tcPlaceComposer.error ? `<p class="res-share-compose__err">请输入名称</p>` : "";
        const nameCell = editing
          ? `<div class="res-node__edit">
              ${folder}
              <input class="res-share-compose__input" type="text" value="${escapeAttr(
                tcPlaceComposer.draft ?? node.name
              )}" aria-label="${node.fixed ? "教师名称" : "目录名称"}" />
              <button type="button" class="res-share-compose__ok" data-tc-place-compose="ok">确定</button>
              <button type="button" class="res-share-compose__cancel" data-tc-place-compose="cancel">取消</button>
              ${editErr}
            </div>`
          : `<span class="res-node__pick">${folder}<span class="res-node__name">${escapeAttr(node.name)}</span></span>`;
        const more = editing
          ? ""
          : `<div class="res-node__more" data-tc-place-more="${id}">
              <button type="button" class="res-node__more-btn" aria-label="更多" aria-haspopup="menu"><i></i><i></i><i></i></button>
            </div>`;
        const selected = node.id === tcPlaceSelectedId ? " is-selected" : "";
        return `<div class="res-node res-node--pack" data-node-id="${id}">
          <div class="res-node__row res-node__row--pack${node.fixed ? " res-node__row--fixed" : ""}${selected}" style="padding-left:${
            12 + depth * 18
          }px" data-tc-place-row="${id}" title="双击展开或收起">
            <button type="button" class="res-node__toggle" data-tc-place-toggle="${id}" aria-expanded="${
              node.open ? "true" : "false"
            }" aria-label="${node.open ? "收起" : "展开"}">${node.open ? "▾" : "▸"}</button>
            ${nameCell}
            ${more}
          </div>
          ${kids}
        </div>`;
      })
      .join("");
  }

  function findTcPlaceNode(id, node = tcPlaceTree) {
    if (!node) return null;
    if (node.id === id) return node;
    for (const child of node.children || []) {
      const hit = findTcPlaceNode(id, child);
      if (hit) return hit;
    }
    return null;
  }

  function findTcPlaceParent(id, node = tcPlaceTree) {
    if (!node) return null;
    for (const child of node.children || []) {
      if (child.id === id) return node;
      const hit = findTcPlaceParent(id, child);
      if (hit) return hit;
    }
    return null;
  }

  function tcPlaceHasResources(node) {
    if (!node) return false;
    if ((node.files || []).length) return true;
    return (node.children || []).some((child) => tcPlaceHasResources(child));
  }

  function tcPlaceHasSharedFile(node) {
    if (!node) return false;
    if ((node.files || []).some((file) => file.shared)) return true;
    return (node.children || []).some((child) => tcPlaceHasSharedFile(child));
  }

  function removeTcSharedFile(node = tcPlaceTree) {
    if (!node) return;
    node.files = (node.files || []).filter((file) => !file.shared);
    (node.children || []).forEach((child) => removeTcSharedFile(child));
  }

  function syncTcSharedFile() {
    if (!tcPlaceTree) return;
    removeTcSharedFile();
    if (!resShareMarks.xiaoben || !resShareXiaobenSnap.shared || resShareXiaobenSnap.mode === "pack") return;
    const target = findTcPlaceNode(resShareXiaobenSnap.placeId) || tcPlaceTree;
    target.files = target.files || [];
    target.files.unshift({ type: "word", label: "Word", name: TC_SHARED_FILE_NAME, shared: true });
  }

  function renderTcPlaceTree() {
    const root = $("#tc-place-tree");
    if (!root) return;
    if (!tcPlaceTree) tcPlaceTree = createTcPlaceTree();
    syncTcPlaceNav();
    syncTcSharedFile();
    if (tcPlaceSelectedId && !findTcPlaceNode(tcPlaceSelectedId)) tcPlaceSelectedId = "";
    const menu = $("#tc-place-menu");
    if (menu) menu.hidden = true;
    tcPlaceMenuId = "";
    tcPlaceMenuFile = null;
    root.innerHTML = tcPlaceNodesHtml([tcPlaceTree], 0);
    const input = root.querySelector(".res-share-compose__input");
    if (input) {
      input.focus();
      const end = input.value.length;
      input.setSelectionRange(end, end);
    }
  }

  function toggleTcPlaceNode(id) {
    const node = findTcPlaceNode(id);
    if (!node) return;
    node.open = !node.open;
    renderTcPlaceTree();
  }

  function selectTcPlaceNode(id) {
    tcPlaceSelectedId = id;
    $$("#tc-place-tree .res-node__row[data-tc-place-row]").forEach((row) => {
      row.classList.toggle("is-selected", row.dataset.tcPlaceRow === id);
    });
  }

  function startTcPlaceNewDir() {
    if (!tcPlaceTree) return;
    const parent = findTcPlaceNode(tcPlaceSelectedId) || tcPlaceTree;
    parent.open = true;
    tcPlaceComposer = { parentId: parent.id, draft: "", error: false };
    renderTcPlaceTree();
  }

  function confirmTcPlaceCompose() {
    if (!tcPlaceComposer) return;
    const input = $("#tc-place-tree .res-share-compose__input");
    const raw = input?.value || "";
    const name = raw.trim();
    if (!name) {
      tcPlaceComposer.draft = raw;
      tcPlaceComposer.error = true;
      renderTcPlaceTree();
      return;
    }
    if (tcPlaceComposer.editId) {
      const node = findTcPlaceNode(tcPlaceComposer.editId);
      if (node) {
        node.name = name;
        if (node.fixed) node.customName = name;
      }
    } else {
      const parent = findTcPlaceNode(tcPlaceComposer.parentId) || tcPlaceTree;
      const node = { id: `tc-place-dir-${tcPlaceSeq++}`, name, open: true, children: [], files: [] };
      parent.open = true;
      parent.children = parent.children || [];
      parent.children.unshift(node);
      tcPlaceSelectedId = node.id;
    }
    tcPlaceComposer = null;
    renderTcPlaceTree();
  }

  function cancelTcPlaceCompose() {
    tcPlaceComposer = null;
    renderTcPlaceTree();
  }

  function removeTcPlaceDir(id) {
    const node = findTcPlaceNode(id);
    const parent = findTcPlaceParent(id);
    if (!node || !parent) return;
    if (tcPlaceHasSharedFile(node)) {
      resShareMarks.xiaoben = false;
      resShareXiaobenSnap.shared = false;
      renderResShareTags();
    }
    parent.children = parent.children.filter((item) => item.id !== id);
    if (tcPlaceComposer && ![tcPlaceComposer.parentId, tcPlaceComposer.editId].some((item) => item && findTcPlaceNode(item))) {
      tcPlaceComposer = null;
    }
    renderTcPlaceTree();
  }

  function placeTcPlaceMenu(more) {
    const menu = $("#tc-place-menu");
    const card = more?.closest(".tc-place-card");
    const btn = more?.querySelector(".res-node__more-btn");
    if (!menu || !card || !btn) return;
    clearTimeout(tcPlaceMenuTimer);
    const isFile = more.dataset.tcPlaceFileMore != null;
    tcPlaceMenuId = isFile ? "" : more.dataset.tcPlaceMore || "";
    tcPlaceMenuFile = isFile ? { dirId: more.dataset.tcPlaceFileMore, index: Number(more.dataset.fileIndex) } : null;
    const node = findTcPlaceNode(tcPlaceMenuId);
    const addRes = menu.querySelector("[data-tc-place-add-res]");
    if (addRes) addRes.hidden = isFile;
    const rename = menu.querySelector("[data-tc-place-rename]");
    const del = menu.querySelector("[data-tc-place-del]");
    const learners = menu.querySelector("[data-tc-place-learners-item]");
    if (rename) rename.hidden = isFile;
    if (del) del.hidden = isFile || !!node?.fixed;
    if (learners) learners.hidden = !isFile;
    menu.hidden = false;
    const rect = btn.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    const menuWidth = menu.offsetWidth || 120;
    menu.style.left = `${Math.max(8, rect.right - box.left - menuWidth)}px`;
    menu.style.top = `${rect.bottom - box.top + 4}px`;
  }

  function hideTcPlaceMenuSoon() {
    clearTimeout(tcPlaceMenuTimer);
    tcPlaceMenuTimer = setTimeout(() => {
      const menu = $("#tc-place-menu");
      if (menu) menu.hidden = true;
      tcPlaceMenuId = "";
      tcPlaceMenuFile = null;
    }, 160);
  }

  function openTcPlaceDelete(id) {
    tcPlaceDeleteId = id;
    const modal = $("#tc-place-del-modal");
    if (!modal) return;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeTcPlaceDelete() {
    tcPlaceDeleteId = "";
    const modal = $("#tc-place-del-modal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function collapseLearnerCards(root) {
    if (!root) return;
    root.querySelectorAll(":scope > .res-learner-node").forEach((node) => {
      const kids = node.querySelector(":scope > .res-learner-node__kids");
      const toggle = node.querySelector(":scope > .res-learner-node__row .res-learner-node__toggle");
      if (kids) kids.hidden = true;
      if (toggle) {
        toggle.textContent = "▸";
        toggle.setAttribute("aria-expanded", "false");
        const name = node.querySelector(":scope > .res-learner-node__row label")?.textContent?.trim() || "";
        toggle.setAttribute("aria-label", `展开${name}`);
      }
      node.querySelectorAll(":scope > .res-learner-node__kids .res-learner-node__kids").forEach((nested) => {
        nested.hidden = false;
      });
      node.querySelectorAll(":scope > .res-learner-node__kids .res-learner-node__toggle").forEach((nestedToggle) => {
        nestedToggle.hidden = true;
        nestedToggle.textContent = "▾";
        nestedToggle.setAttribute("aria-expanded", "true");
      });
    });
  }

  function toggleLearnerCard(event, list) {
    if (event.target.closest("input")) return;
    const row = event.target.closest(".res-learner-node__row");
    if (!row || !list.contains(row)) return;
    const node = row.closest(".res-learner-node");
    if (!node || node.parentElement !== list) return;
    const kids = node.querySelector(":scope > .res-learner-node__kids");
    const toggle = row.querySelector(".res-learner-node__toggle");
    if (!kids || !toggle) return;
    event.preventDefault();
    const open = kids.hidden;
    kids.hidden = !open;
    toggle.textContent = open ? "▾" : "▸";
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    const name = row.querySelector("label")?.textContent?.trim() || "";
    toggle.setAttribute("aria-label", `${open ? "收起" : "展开"}${name}`);
  }

  function updateLearnerCardCounts(list, countEl) {
    if (!list) return;
    const selected = learnerStudentInputs(list).filter((el) => el.checked).length;
    if (countEl) countEl.textContent = `已选 ${selected} 名学生`;
    list.querySelectorAll(":scope > .res-learner-node").forEach((node) => {
      const row = node.querySelector(":scope > .res-learner-node__row");
      if (!row) return;
      const count = learnerStudentInputs(node).filter((el) => el.checked).length;
      let badge = row.querySelector("[data-learner-class-count]");
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "res-learner-class-count";
        badge.dataset.learnerClassCount = "";
        row.appendChild(badge);
      }
      badge.textContent = `已选 ${count} 人`;
    });
  }

  function tcPlaceLearnerList() {
    const list = $("#tc-place-learners-list");
    if (!list) return null;
    if (list.dataset.ready !== "1") {
      const source = $("#res-share-learner-list");
      if (source) {
        prepareLearnerTree(source, { expand: false });
        list.replaceChildren(...[...source.children].map((node) => node.cloneNode(true)));
      }
      decorateLearnerLooseGroups(list);
      list.dataset.ready = "1";
    }
    return list;
  }

  function openTcPlaceLearners(dirId, index) {
    const file = findTcPlaceNode(dirId)?.files?.[index];
    const list = tcPlaceLearnerList();
    const modal = $("#tc-place-learners");
    if (!file || !list || !modal) return;
    if (!file.shared && !Array.isArray(file.learnerKeys)) {
      const classes = new Set(file.sampleClasses || []);
      learnerStudentInputs(list).forEach((input) => {
        input.checked = classes.has(learnerStudentKey(input).split("|")[0]);
      });
      file.learnerKeys = collectLearnerKeys(list);
    }
    tcPlaceLearnerFile = file;
    applyLearnerKeys(list, file.shared ? resShareXiaobenSnap.learnerKeys : file.learnerKeys);
    collapseLearnerCards(list);
    const name = $("#tc-place-learners-name");
    if (name) name.textContent = file.name;
    updateLearnerCardCounts(list, $("#tc-place-learners-count"));
    list.scrollTop = 0;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeTcPlaceLearners() {
    tcPlaceLearnerFile = null;
    const modal = $("#tc-place-learners");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function saveTcPlaceLearners() {
    const file = tcPlaceLearnerFile;
    const keys = collectLearnerKeys($("#tc-place-learners-list"));
    if (!file) return;
    if (!keys.length) {
      showToast("请选择学习对象", "warn");
      return;
    }
    if (file.shared) resShareXiaobenSnap.learnerKeys = keys;
    else file.learnerKeys = keys;
    closeTcPlaceLearners();
    showToast("学习名单已更新");
  }

  function bindTcPlace() {
    const tree = $("#tc-place-tree");
    if (!tree) return;
    tree.addEventListener("click", (event) => {
      const compose = event.target.closest("[data-tc-place-compose]");
      if (compose) {
        if (compose.dataset.tcPlaceCompose === "ok") confirmTcPlaceCompose();
        else cancelTcPlaceCompose();
        return;
      }
      if (event.target.closest(".res-share-compose, .res-node__edit")) return;
      const more = event.target.closest("[data-tc-place-more], [data-tc-place-file-more]");
      if (more) {
        placeTcPlaceMenu(more);
        return;
      }
      const toggle = event.target.closest("[data-tc-place-toggle]");
      if (toggle) {
        toggleTcPlaceNode(toggle.dataset.tcPlaceToggle);
        return;
      }
      const row = event.target.closest("[data-tc-place-row]");
      if (row) selectTcPlaceNode(row.dataset.tcPlaceRow);
    });
    tree.addEventListener("dblclick", (event) => {
      if (
        event.target.closest(
          "[data-tc-place-toggle], [data-tc-place-more], .res-share-compose, .res-node__edit, .res-file"
        )
      ) {
        return;
      }
      const row = event.target.closest("[data-tc-place-row]");
      if (row) toggleTcPlaceNode(row.dataset.tcPlaceRow);
    });
    tree.addEventListener("keydown", (event) => {
      if (!event.target.closest(".res-share-compose__input")) return;
      if (event.key === "Enter") {
        event.preventDefault();
        confirmTcPlaceCompose();
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancelTcPlaceCompose();
      }
    });
    tree.addEventListener("mouseover", (event) => {
      const more = event.target.closest("[data-tc-place-more], [data-tc-place-file-more]");
      if (more) placeTcPlaceMenu(more);
    });
    tree.addEventListener("mouseout", (event) => {
      const more = event.target.closest("[data-tc-place-more], [data-tc-place-file-more]");
      const menu = $("#tc-place-menu");
      if (!more || more.contains(event.relatedTarget) || menu?.contains(event.relatedTarget)) return;
      hideTcPlaceMenuSoon();
    });
    const menu = $("#tc-place-menu");
    menu?.addEventListener("mouseenter", () => clearTimeout(tcPlaceMenuTimer));
    menu?.addEventListener("mouseleave", hideTcPlaceMenuSoon);
    menu?.addEventListener("click", (event) => {
      const file = tcPlaceMenuFile;
      if (file && event.target.closest("[data-tc-place-learners-item]")) {
        menu.hidden = true;
        tcPlaceMenuFile = null;
        openTcPlaceLearners(file.dirId, file.index);
        return;
      }
      const id = tcPlaceMenuId;
      const node = findTcPlaceNode(id);
      if (!node) return;
      menu.hidden = true;
      tcPlaceMenuId = "";
      if (event.target.closest("[data-tc-place-add-res]")) {
        openTcPlaceAddResource(id);
        return;
      }
      if (event.target.closest("[data-tc-place-rename]")) {
        tcPlaceComposer = { editId: id, draft: node.name, error: false };
        renderTcPlaceTree();
        return;
      }
      if (!event.target.closest("[data-tc-place-del]") || node.fixed) return;
      if (tcPlaceHasResources(node)) openTcPlaceDelete(id);
      else removeTcPlaceDir(id);
    });
    $("#tc-place-new-dir")?.addEventListener("click", () => {
      if (tcPlaceComposer) {
        $("#tc-place-tree .res-share-compose__input")?.focus();
        return;
      }
      startTcPlaceNewDir();
    });
    $$("[data-close-tc-place-del]").forEach((el) => el.addEventListener("click", closeTcPlaceDelete));
    $("#tc-place-del-ok")?.addEventListener("click", () => {
      const id = tcPlaceDeleteId;
      closeTcPlaceDelete();
      if (id) removeTcPlaceDir(id);
    });
    const list = tcPlaceLearnerList();
    list?.addEventListener("click", (event) => toggleLearnerCard(event, list));
    list?.addEventListener("change", (event) => {
      changeLearnerNode(event);
      updateLearnerCardCounts(list, $("#tc-place-learners-count"));
    });
    $$("[data-close-tc-place-learners]").forEach((el) => el.addEventListener("click", closeTcPlaceLearners));
    $("#tc-place-learners-ok")?.addEventListener("click", saveTcPlaceLearners);
  }

  function setJiaowuNav(nav) {
    if (manageScope === "tc" ? nav === "lib" || nav === "place" : nav === "lib") nav = "manage";
    if (manageScope === "tc") state.tcNav = nav;
    else state.jwNav = nav;
    const sideNav =
      nav === "publish" ||
      nav === "learners" ||
      nav === "learners-import" ||
      nav === "learners-add" ||
      nav === "learn-data"
        ? "manage"
        : nav;
    const root = manageHost();
    if (!root) return;
    root.querySelectorAll("[data-jw-nav]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.jwNav === sideNav);
    });
    root.querySelectorAll("[data-jw-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.jwPanel !== nav;
    });
    if (nav !== "publish") hidePublishTip();
    if (nav === "teacher-data" && manageScope !== "tc") renderTeacherDataPage();
    if (nav === "place" && manageScope === "tc") renderTcPlaceTree();
    if (nav === "manage") {
      syncJwManageSourceTabUI();
      renderManageTable();
    }
    schedulePersist();
  }

  let editingPublishId = null;

  function resetPublishForm() {
    editingPublishId = null;
    const nameInput = $("#jw-pub-name");
    if (nameInput) {
      nameInput.value = "";
      syncPublishNameCount(nameInput);
    }
    const grade = $("#jw-pub-grade");
    const subject = $("#jw-pub-subject");
    if (grade) grade.value = "初一";
    if (subject) subject.value = "数学";
    applyPublishVideoSettings();
    const self = $('input[name="jw-hw-check"][value="self"]');
    if (self) self.checked = true;
  }

  function fillPublishForm(row) {
    editingPublishId = row.id;
    const nameInput = $("#jw-pub-name");
    if (nameInput) {
      nameInput.value = manageCourseTitle(row) || "";
      syncPublishNameCount(nameInput);
    }
    const grade = $("#jw-pub-grade");
    const subject = $("#jw-pub-subject");
    if (grade && row.grade) grade.value = row.grade;
    if (subject && row.subject) subject.value = row.subject;
    // 已有演示资源包没有独立保存的视频配置，避免沿用上一次打开表单的选项。
    applyPublishVideoSettings();
  }

  function collectPublishForm() {
    const name = ($("#jw-pub-name")?.value || "").trim();
    const grade = $("#jw-pub-grade")?.value || "";
    const subject = $("#jw-pub-subject")?.value || "";
    return {
      title: name || "未命名资源",
      grade: grade || "初一",
      subject: subject || "数学",
      learners: null,
      publishedAt: null,
      status: "draft",
      tags: ["vod"],
    };
  }

  function savePublishDraft() {
    const data = collectPublishForm();
    const units = snapshotUnitsForCourse();
    if (editingPublishId != null) {
      const row = manageCourseList.find((item) => item.id === editingPublishId);
      if (row) assignCourseEdit(row, { ...data, scheduleUnits: units });
    } else {
      manageCourseList.unshift({
        id: manageListSeq++,
        source: "jw",
        ...data,
        scheduleUnits: units,
      });
    }
    editingPublishId = null;
    publishMode = "create";
    scheduleMode = "create";
    scheduleDirty = false;
    setGradeSubjectLocked(false);
    applyScheduleModeUI();
    renderManageTable();
    showToast("已保存，状态为待发布");
    setJiaowuNav("manage");
  }

  function setPublishStep(step) {
    const stepNum = Number(step) === 2 ? 2 : 1;
    state.publishStep = stepNum;
    $$("[data-pub-pane]").forEach((pane) => {
      pane.hidden = Number(pane.dataset.pubPane) !== stepNum;
    });
    $$("[data-pub-step]").forEach((el) => {
      const n = Number(el.dataset.pubStep);
      el.classList.toggle("is-active", n === stepNum);
      el.classList.toggle("is-done", n < stepNum);
    });
    const line = $(".jw-publish-step__line");
    if (line) line.classList.toggle("is-done", stepNum === 2);
    if (stepNum !== 2) hidePublishTip();
    if (stepNum === 2) renderScheduleUnits();
    syncPublishDiffPin();
    schedulePersist();
  }

  const CN_NUM = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  function chapterLabel(index) {
    const n = index + 1;
    if (n <= 10) return `第${CN_NUM[n]}章`;
    if (n < 20) return `第十${CN_NUM[n - 10]}章`;
    return `第${n}章`;
  }

  let scheduleUnitSeq = 1;
  const scheduleUnits = [];
  let publishMode = "create"; // create | modify
  let scheduleMode = "create"; // create | edit
  let scheduleDirty = false;

  function setGradeSubjectLocked(locked) {
    const grade = $("#jw-pub-grade");
    const subject = $("#jw-pub-subject");
    if (grade) grade.disabled = !!locked;
    if (subject) subject.disabled = !!locked;
  }

  function countScheduleResources(units) {
    return (Array.isArray(units) ? units : []).reduce(
      (sum, unit) => sum + (Array.isArray(unit.lessons) ? unit.lessons.length : 0),
      0
    );
  }

  function editingTeacherSystemPack() {
    if (manageScope !== "tc" || editingPublishId == null) return false;
    const row = manageCourseList.find((item) => item.id === editingPublishId);
    return isTeacherNamedPack(row);
  }

  function setSystemPackBasicsLocked(locked) {
    const nameInput = $("#jw-pub-name");
    if (nameInput) nameInput.disabled = !!locked;
    if (!locked || !nameInput) return;
    const row = manageCourseList.find((item) => item.id === editingPublishId);
    if (!row) return;
    nameInput.value = manageCourseTitle(row) || "";
    syncPublishNameCount(nameInput);
  }

  function cloneScheduleUnits(units) {
    return (Array.isArray(units) ? units : []).map((unit) => ({
      id: unit.id,
      customName: unit.customName ?? null,
      ...(unit.rootLevel ? { rootLevel: true } : {}),
      open: unit.open !== false,
      editing: false,
      lessons: Array.isArray(unit.lessons)
        ? unit.lessons.map((lesson) => ({
            name: lesson.name,
            duration: lesson.duration || "0分0秒",
            homeworks: [...(lesson.homeworks || [])],
            coursewares: [...(lesson.coursewares || [])],
            ...(lesson.resourceType === "paper" || lesson.resourceType === "courseware"
              ? { resourceType: lesson.resourceType }
              : {}),
          }))
        : [],
    }));
  }

  function loadScheduleUnits(units) {
    scheduleUnits.length = 0;
    scheduleUnits.push(...cloneScheduleUnits(units));
    const maxId = scheduleUnits.reduce((max, unit) => Math.max(max, Number(unit.id) || 0), 0);
    scheduleUnitSeq = Math.max(scheduleUnitSeq, maxId + 1);
  }

  function snapshotUnitsForCourse() {
    return cloneScheduleUnits(scheduleUnits);
  }

  const PACK_DEMO_UNITS = {
    1: [
      {
        name: "第一章 有理数",
        lessons: [
          ["video", "1.1 正数和负数", "9分12秒", ["1.1 正数和负数 课后练习"], ["1.1 正数和负数 课件"]],
          ["video", "1.2 数轴、相反数与绝对值", "12分36秒", [], ["1.2 数轴与绝对值 课件"]],
          ["courseware", "有理数的加减混合运算"],
          ["paper", "第一章 有理数 单元检测卷"],
        ],
      },
      {
        name: "第二章 整式的加减",
        lessons: [
          ["video", "2.1 用字母表示数", "8分45秒", ["2.1 用字母表示数 基础练习"], []],
          ["video", "2.2 合并同类项", "11分20秒", [], ["2.2 合并同类项 课件"]],
          ["video", "2.3 去括号与添括号", "10分08秒"],
          ["paper", "第二章 整式的加减 单元检测卷"],
        ],
      },
    ],
    2: [
      {
        name: "变量与函数（拔高）",
        lessons: [
          ["video", "从实际情境中抽象函数关系", "14分05秒", ["函数概念辨析 提高题"], ["变量与函数（拔高）讲义"]],
          ["video", "函数自变量取值范围的综合求解", "12分48秒"],
          ["video", "函数图象的识别与信息提取", "15分30秒", ["图象信息题 压轴训练"], []],
          ["courseware", "函数三种表示方法的对比与转化"],
          ["paper", "变量与函数 培优测试卷"],
        ],
      },
      {
        name: "一次函数（培优）",
        lessons: [
          ["video", "一次函数图象与系数 k、b 的关系", "13分16秒", [], ["k、b 对图象的影响 动态演示"]],
          ["video", "待定系数法求一次函数解析式", "11分42秒"],
          ["video", "一次函数与方程、不等式的综合", "16分20秒", ["数形结合综合题"], []],
          ["video", "一次函数中的动点与面积问题", "18分05秒"],
          ["paper", "一次函数 压轴题专项训练卷"],
        ],
      },
    ],
    3: [
      {
        name: "变量与函数",
        lessons: [
          ["video", "认识变量与常量", "9分30秒", [], ["变量与常量 课件"]],
          ["video", "函数的概念与表示方法", "11分15秒", ["函数概念 基础练习"], []],
          ["paper", "变量与函数 课后巩固卷"],
        ],
      },
      {
        name: "一次函数",
        lessons: [
          ["video", "一次函数的图象与性质", "12分40秒"],
          ["courseware", "一次函数图象的画法步骤"],
          ["paper", "一次函数 基础达标卷"],
        ],
      },
    ],
    4: [
      {
        name: "从生活中认识函数",
        lessons: [
          ["video", "生活中的变化量：气温随时间的变化", "7分50秒", [], ["生活中的变量 课件"]],
          ["video", "什么是自变量，什么是因变量", "8分12秒"],
          ["video", "用表格表示两个量的关系", "7分36秒", ["填表小练习（5题）"], []],
          ["video", "用式子表示两个量的关系", "8分25秒"],
          ["courseware", "函数概念图解卡片"],
          ["paper", "函数入门小测（10题）"],
        ],
      },
      {
        name: "一次函数入门",
        lessons: [
          ["video", "手把手教你用描点法画函数图象", "10分18秒", [], ["描点画图步骤 课件"]],
          ["video", "认识正比例函数 y=kx", "8分40秒"],
          ["video", "一次函数 y=kx+b 中 k 和 b 的含义", "9分55秒"],
          ["video", "一次函数图象经过哪些象限", "9分06秒", ["看图选象限（基础10题）"], []],
          ["courseware", "一次函数易错点汇总"],
          ["paper", "一次函数 基础过关卷"],
        ],
      },
    ],
  };

  const JW_PACK_DEMO_UNITS = {
    1: [
      {
        name: "数学思想方法",
        lessons: [
          ["video", "数形结合思想：用图形看懂数量关系", "10分15秒", ["数形结合思想 课后练习"], ["数形结合思想 课件"]],
          ["video", "分类讨论思想：不重不漏地思考问题", "11分02秒", [], ["分类讨论思想 课件"]],
          ["courseware", "转化与化归思想典型例题"],
          ["paper", "数学思想方法 综合练习卷"],
        ],
      },
      {
        name: "数学文化与趣味数学",
        lessons: [
          ["video", "斐波那契数列与黄金分割", "9分40秒", ["斐波那契数列 探究任务单"], []],
          ["video", "高斯求和的故事", "8分26秒", [], ["高斯求和 课件"]],
          ["video", "从勾股定理看数学之美", "10分50秒"],
          ["paper", "趣味数学 闯关测试卷"],
        ],
      },
    ],
    2: [
      {
        name: "数列通项与求和（冲刺）",
        lessons: [
          ["video", "由递推关系求通项的常用方法", "15分20秒", ["递推求通项 提高题"], ["数列递推求通项 讲义"]],
          ["video", "错位相减法求和的规范步骤", "13分35秒"],
          ["video", "裂项相消法求和与放缩技巧", "16分08秒", ["裂项相消 压轴训练"], []],
          ["courseware", "数列求和方法归纳与对比"],
          ["paper", "数列通项与求和 冲刺测试卷"],
        ],
      },
      {
        name: "数列综合（压轴）",
        lessons: [
          ["video", "数列与函数的综合问题", "14分42秒", [], ["数列的函数特性 动态演示"]],
          ["video", "数列不等式的证明策略", "17分10秒"],
          ["video", "数列中的存在性与探究性问题", "15分55秒", ["数列探究题 精选"], []],
          ["video", "数列与数学归纳法", "12分30秒"],
          ["paper", "数列 压轴题专项训练卷"],
        ],
      },
    ],
    3: [
      {
        name: "等差数列",
        lessons: [
          ["video", "等差数列的概念与通项公式", "11分20秒", [], ["等差数列 课件"]],
          ["video", "等差数列的前 n 项和", "12分05秒", ["等差数列求和 基础练习"], []],
          ["paper", "等差数列 课后巩固卷"],
        ],
      },
      {
        name: "等比数列",
        lessons: [
          ["video", "等比数列的概念与通项公式", "11分48秒"],
          ["courseware", "等差数列与等比数列性质对比"],
          ["paper", "等比数列 基础达标卷"],
        ],
      },
    ],
    4: [
      {
        name: "认识数列",
        lessons: [
          ["video", "从生活中的排列认识数列", "7分45秒", [], ["生活中的数列 课件"]],
          ["video", "什么是数列的项与项数", "8分10秒"],
          ["video", "用列表和图象表示数列", "7分58秒", ["数列表示法 小练习（5题）"], []],
          ["video", "数列的通项公式是什么", "8分36秒"],
          ["courseware", "数列基本概念图解卡片"],
          ["paper", "数列入门小测（10题）"],
        ],
      },
      {
        name: "等差数列入门",
        lessons: [
          ["video", "手把手教你找等差数列的公差", "9分12秒", [], ["找公差步骤 课件"]],
          ["video", "等差数列通项公式 an=a1+(n-1)d", "9分30秒"],
          ["video", "等差中项是什么", "8分05秒"],
          ["video", "等差数列求和的基本方法", "10分20秒", ["等差数列求和（基础10题）"], []],
          ["courseware", "等差数列易错点汇总"],
          ["paper", "等差数列 基础过关卷"],
        ],
      },
    ],
  };

  function courseUnitsKey(row) {
    return manageScope === "jw" && row?.jwTitle ? "jwScheduleUnits" : "scheduleUnits";
  }

  function getCourseUnits(row) {
    return row ? row[courseUnitsKey(row)] : undefined;
  }

  function assignCourseEdit(row, patch) {
    const { title, scheduleUnits: units, ...rest } = patch;
    Object.assign(row, rest);
    if (title !== undefined) {
      if (manageScope === "jw" && row.jwTitle) row.jwTitle = title;
      else row.title = title;
    }
    if (units !== undefined) row[courseUnitsKey(row)] = units;
  }

  function buildDemoScheduleUnits(row) {
    const demo = courseUnitsKey(row) === "jwScheduleUnits" ? JW_PACK_DEMO_UNITS : PACK_DEMO_UNITS;
    const units = demo[row?.id] || demo[1];
    return units.map((unit) => ({
      id: scheduleUnitSeq++,
      customName: unit.name,
      open: true,
      editing: false,
      lessons: unit.lessons.map(([type, name, duration, homeworks = [], coursewares = []]) =>
        type === "video"
          ? { name, duration, homeworks, coursewares }
          : { name, duration: "—", homeworks: [], coursewares: [], resourceType: type }
      ),
    }));
  }

  function isLegacyDemoUnits(units) {
    return (units || []).some((unit) =>
      (unit.lessons || []).some((lesson) => /^预习报告第\d+题$/.test(lesson?.name || ""))
    );
  }
  function ensureCourseScheduleUnits(row) {
    if (!row) return [];
    const key = courseUnitsKey(row);
    if (Array.isArray(row[key])) return row[key];
    row[key] = buildDemoScheduleUnits(row);
    return row[key];
  }

  function syncSchedulePublishBtn() {
    const btn = $("#jw-sched-publish");
    if (!btn) return;
    if (scheduleMode === "edit") {
      const enabled = !!scheduleDirty;
      btn.disabled = !enabled;
      btn.classList.toggle("xb-btn--muted", !enabled);
      btn.classList.toggle("xb-btn--primary", enabled);
    } else {
      btn.disabled = false;
      btn.classList.remove("xb-btn--muted");
      btn.classList.add("xb-btn--primary");
    }
  }

  function applyScheduleModeUI() {
    const isSchedEdit = scheduleMode === "edit";
    const isModify = publishMode === "modify";
    const crumb = $("#jw-publish-crumb-current");
    if (crumb) {
      if (isSchedEdit) crumb.textContent = "添加资源";
      else if (isModify) crumb.textContent = "基本信息";
      else crumb.textContent = "发布资源包";
    }
    const steps = $("#jw-publish-steps");
    if (steps) steps.hidden = isSchedEdit || isModify;

    setGradeSubjectLocked(isModify);
    setSystemPackBasicsLocked(isModify && editingTeacherSystemPack());

    const pubCancel = $("#jw-pub-cancel");
    const pubModifySave = $("#jw-pub-modify-save");
    const pubSave = $("#jw-pub-save");
    const pubNow = $("#jw-pub-now");
    const pubNowWrap = $("#jw-pub-now-wrap");
    const pubSchedule = $("#jw-pub-schedule");
    if (pubCancel) pubCancel.hidden = !isModify;
    if (pubModifySave) pubModifySave.hidden = !isModify;
    if (pubSave) pubSave.hidden = isModify;
    if (pubNow) pubNow.hidden = isModify;
    if (pubNowWrap) pubNowWrap.hidden = isModify;
    if (pubSchedule) pubSchedule.hidden = isModify;

    const prev = $("#jw-sched-prev");
    const save = $("#jw-sched-save");
    const cancel = $("#jw-sched-cancel");
    if (prev) prev.hidden = isSchedEdit;
    if (save) save.hidden = isSchedEdit;
    if (cancel) cancel.hidden = !isSchedEdit;
    syncSchedulePublishBtn();
    syncPublishDiffPin();
  }

  function syncPublishDiffPin() {
    const pin = $("#pc-diff-publish-pin");
    if (!pin) return;
    if (scheduleMode === "edit") pin.dataset.diffPin = "pc-jw-schedule-edit";
    else if (publishMode === "modify") pin.dataset.diffPin = "pc-jw-modify";
    else if (state.publishStep === 2) pin.dataset.diffPin = "pc-jw-schedule";
    else pin.dataset.diffPin = "pc-jw-publish";
  }

  function exitModifyBasic() {
    publishMode = "create";
    scheduleMode = "create";
    scheduleDirty = false;
    editingPublishId = null;
    setGradeSubjectLocked(false);
    applyScheduleModeUI();
    setJiaowuNav("manage");
  }

  function saveModifyBasic() {
    if (editingPublishId == null) {
      exitModifyBasic();
      return;
    }
    const row = manageCourseList.find((item) => item.id === editingPublishId);
    if (row) {
      const data = collectPublishForm();
      const systemPack = manageScope === "tc" && isTeacherNamedPack(row);
      if (!systemPack) {
        if (manageScope === "jw" && row.jwTitle) row.jwTitle = data.title;
        else row.title = data.title;
      }
      row.grade = data.grade;
      row.subject = data.subject;
    }
    renderManageTable();
    showToast("已保存");
    exitModifyBasic();
  }

  function openModifyBasic(row) {
    if (!row) return;
    publishMode = "modify";
    scheduleMode = "create";
    scheduleDirty = false;
    fillPublishForm(row);
    if (Array.isArray(getCourseUnits(row))) loadScheduleUnits(getCourseUnits(row));
    setJiaowuNav("publish");
    setPublishStep(1);
    applyScheduleModeUI();
    const nameInput = $("#jw-pub-name");
    if (nameInput) syncPublishNameCount(nameInput);
  }

  function markScheduleDirty() {
    if (scheduleMode !== "edit") {
      schedulePersist();
      return;
    }
    if (!scheduleDirty) {
      scheduleDirty = true;
      syncSchedulePublishBtn();
    }
    schedulePersist();
  }

  function exitScheduleEdit() {
    if (editingPublishId != null) {
      const row = manageCourseList.find((item) => item.id === editingPublishId);
      if (row && Array.isArray(getCourseUnits(row))) loadScheduleUnits(getCourseUnits(row));
    }
    publishMode = "create";
    scheduleMode = "create";
    scheduleDirty = false;
    editingPublishId = null;
    setGradeSubjectLocked(false);
    applyScheduleModeUI();
    setJiaowuNav("manage");
  }

  function openScheduleEdit(row) {
    if (!row) return;
    publishMode = "create";
    scheduleMode = "edit";
    scheduleDirty = false;
    fillPublishForm(row);
    loadScheduleUnits(ensureCourseScheduleUnits(row));
    setJiaowuNav("publish");
    setPublishStep(2);
    applyScheduleModeUI();
  }

  // 教师端第一份全体学生演示包与教务端同 ID 的样例使用不同资源数据。
  function isFlatTeacherDemoSchedule() {
    return manageScope === "tc" && Number(editingPublishId) === 1;
  }

  // 仅迁移旧的全体学生演示包。已有根层标记时不再合并，允许后续新建目录。
  function migrateFlatDemoSchedule() {
    if (!isFlatTeacherDemoSchedule() || scheduleUnits.some((unit) => unit.rootLevel)) return;
    const root = {
      id: scheduleUnits[0]?.id ?? scheduleUnitSeq++,
      rootLevel: true,
      customName: null,
      open: true,
      editing: false,
      lessons: scheduleUnits.flatMap((unit) => unit.lessons || []),
    };
    scheduleUnits.splice(0, scheduleUnits.length, root);
  }

  function ensureRootScheduleUnit() {
    migrateFlatDemoSchedule();
    let root = scheduleUnits.find((unit) => unit.rootLevel);
    if (!root) {
      root = { id: scheduleUnitSeq++, rootLevel: true, customName: null, open: true, editing: false, lessons: [] };
      scheduleUnits.unshift(root);
    }
    return root;
  }

  function addRootScheduleResource() {
    openAddCourseModal(ensureRootScheduleUnit().id);
  }

  function renderScheduleUnits() {
    const list = $("#jw-unit-list");
    const empty = $("#jw-schedule-empty");
    if (!list || !empty) return;
    migrateFlatDemoSchedule();
    // 空根层不显示占位章节；目录独立编号，不因根层资源而偏移。
    const visibleUnits = scheduleUnits.filter((unit) => !unit.rootLevel || unit.lessons?.length);
    const hasUnits = visibleUnits.length > 0;
    empty.hidden = hasUnits;
    list.hidden = !hasUnits;
    if (!hasUnits) {
      list.innerHTML = "";
      return;
    }
    let directoryIndex = 0;
    list.innerHTML = visibleUnits
      .map((unit, index) => {
        const flat = !!unit.rootLevel;
        const chapter = flat ? "" : chapterLabel(directoryIndex++);
        const displayName = unit.customName ? unit.customName : "默认单元";
        const editing = unit.editing;
        const titleHtml = editing
          ? `<span class="jw-unit__chapter">${chapter}</span>
             <input class="jw-unit__name-input" type="text" data-unit-name-input="${unit.id}"
               placeholder="请输入单元名称" value="${escapeAttr(unit.customName || "")}" />`
          : `<span class="jw-unit__chapter">${chapter}</span>
             <span class="jw-unit__name">${escapeAttr(displayName)}</span>`;
        return `<article class="jw-unit${unit.open ? " is-open" : ""}${flat ? " jw-unit--flat" : ""}" data-unit-id="${unit.id}">
          ${flat ? "" : `<div class="jw-unit__head">
            <button type="button" class="jw-unit__toggle" data-unit-toggle="${unit.id}" aria-label="展开收起">∨</button>
            <div class="jw-unit__title-wrap${editing ? " is-editing" : ""}">
              ${titleHtml}
              <button type="button" class="jw-unit__edit" data-unit-edit="${unit.id}" aria-label="编辑单元名称" title="编辑">
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
                  <path d="M11.5 2.5l2 2L5 13H3v-2L11.5 2.5z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
                  <path d="M10.2 3.8l2 2" stroke="currentColor" stroke-width="1.3"/>
                </svg>
              </button>
            </div>
            ${
              index === 0 && scheduleMode !== "edit"
                ? `<button type="button" class="proto-diff-pin proto-diff-pin--inline" data-diff-pin="pc-jw-unit" title="查看此处改动说明">改</button>`
                : ""
            }
            <div class="jw-unit__actions">
              <button type="button" class="jw-unit__link" data-unit-del="${unit.id}">
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
                  <path d="M3.5 4.5h9M6 4.5V3h4v1.5M5 4.5l.6 8h4.8l.6-8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                删除
              </button>
              <button type="button" class="xb-btn xb-btn--ghost jw-unit__add-course" data-unit-add-course="${unit.id}">+ 添加资源</button>
            </div>
          </div>`}
          <div class="jw-unit__body">
            ${
              unit.lessons && unit.lessons.length
                ? `<ul class="jw-unit__lessons">${unit.lessons
                    .map((lesson, li) => {
                      const pinHtml =
                        index === 0 && li === 0
                          ? `<button type="button" class="proto-diff-pin proto-diff-pin--inline" data-diff-pin="pc-jw-lesson-row" title="查看此处改动说明">改</button>`
                          : "";
                      const hasPack =
                        scheduleResourceType(lesson) === "video" &&
                        ((lesson.homeworks || []).length > 0 || (lesson.coursewares || []).length > 0);
                      return `<li class="jw-unit__lesson${hasPack ? "" : " is-single"}" data-unit-id="${unit.id}" data-lesson-index="${li}" draggable="true">
                        <div class="jw-unit__lesson-main">
                          ${renderScheduleLessonHtml(lesson, pinHtml)}
                        </div>
                        <div class="jw-unit__lesson-ops">
                          <button type="button" class="jw-unit__lesson-icon" data-lesson-del="${unit.id}:${li}" aria-label="删除课时" title="删除">
                            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
                              <path d="M3.5 4.5h9M6 4.5V3h4v1.5M5 4.5l.6 8h4.8l.6-8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
                            </svg>
                          </button>
                          <span class="jw-unit__lesson-drag" aria-hidden="true" title="拖拽排序">⋮⋮</span>
                        </div>
                      </li>`;
                    })
                    .join("")}</ul>`
                : `<div class="jw-unit__body-art" aria-hidden="true"></div>
                   <p class="jw-unit__body-text">添加资源内容</p>`
            }
          </div>
        </article>`;
      })
      .join("");

    const editingInput = list.querySelector("[data-unit-name-input]");
    if (editingInput) {
      editingInput.focus();
      editingInput.select();
    }
    schedulePersist();
  }

  function addScheduleUnit() {
    migrateFlatDemoSchedule();
    scheduleUnits.forEach((u) => {
      u.editing = false;
    });
    scheduleUnits.push({
      id: scheduleUnitSeq++,
      customName: null,
      open: true,
      editing: false,
      lessons: [],
    });
    markScheduleDirty();
    renderScheduleUnits();
  }

  let ADD_COURSE_VIDEOS = [
    { name: "第1讲：函数的概念与三种表示方法", duration: "18分32秒", resourceType: "video" },
    { name: "第2讲：正比例函数与一次函数的概念辨析", duration: "16分45秒", resourceType: "video" },
    { name: "第3讲：一次函数的图象绘制方法", duration: "20分18秒", resourceType: "video" },
    { name: "第4讲：一次函数的增减性与图象性质", duration: "17分06秒", resourceType: "video" },
    { name: "第5讲：一次函数图象与系数k、b的关系", duration: "19分21秒", resourceType: "video" },
    { name: "第6讲：待定系数法求一次函数解析式", duration: "21分04秒", resourceType: "video" },
    { name: "第7讲：一次函数解析式的典型例题精讲", duration: "22分50秒", resourceType: "video" },
    { name: "第8讲：一次函数在实际生活中的应用", duration: "15分38秒", resourceType: "video" },
    { name: "第9讲：一次函数综合题型与解题技巧", duration: "24分12秒", resourceType: "video" },
  ];
  const ADD_COURSE_MAX = 20;
  let addCourseUnitId = null;
  let tcPlaceAddDirId = "";
  const addCourseSelected = new Set();
  let dragLessonKey = null;
  let addModalSource = "courseList"; // courseList | jwAddCourse
  let jwAddCourseResourceType = "courseware";

  function mockVideoDuration(name) {
    const n = String(name || "").length;
    const sec = 60 + (n * 17) % 240;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}分${String(s).padStart(2, "0")}秒`;
  }

  function getAddCourseItemType(item) {
    return item?.resourceType === "paper" || item?.resourceType === "courseware"
      ? item.resourceType
      : "video";
  }

  function ensureAddCourseVideo(name, duration, homeworks, coursewares, resourceType) {
    const type =
      resourceType === "paper" || resourceType === "courseware" ? resourceType : "video";
    let idx = ADD_COURSE_VIDEOS.findIndex(
      (item) => item.name === name && getAddCourseItemType(item) === type
    );
    const hw = Array.isArray(homeworks) ? homeworks : [];
    const cw = Array.isArray(coursewares) ? coursewares : [];
    if (idx < 0) {
      ADD_COURSE_VIDEOS.push({
        name,
        duration: type === "video" ? duration || mockVideoDuration(name) : duration || "—",
        homeworks: hw,
        coursewares: cw,
        resourceType: type,
      });
      idx = ADD_COURSE_VIDEOS.length - 1;
    } else {
      const item = ADD_COURSE_VIDEOS[idx];
      item.homeworks = hw.length ? hw : item.homeworks || [];
      item.coursewares = cw.length ? cw : item.coursewares || [];
      item.resourceType = type;
      if (duration) item.duration = duration;
    }
    return idx;
  }

  function collectAttachNames(ids, catalog, fallback) {
    return (ids || [])
      .map((id) => catalog[id]?.name || fallback)
      .filter(Boolean);
  }

  function scheduleResourceType(lesson) {
    if (lesson?.resourceType === "paper" || lesson?.resourceType === "courseware") return lesson.resourceType;
    return "video";
  }

  function scheduleTypeLabel(type) {
    if (type === "paper") return "试卷";
    if (type === "courseware") return "课件";
    return "微课";
  }

  function schedulePreviewHref(type, name) {
    if (type === "paper") return PREVIEW.paper;
    if (type === "courseware") return getCwPreviewUrl({ name });
    return PREVIEW.video;
  }

  function renderScheduleTypeTag(type) {
    return `<span class="jw-res-type jw-res-type--${type}">${scheduleTypeLabel(type)}</span>`;
  }

  function renderSchedulePreviewAnchor(type, name, extraClass) {
    const href = escapeHref(schedulePreviewHref(type, name));
    const cls = extraClass ? `xb-preview-link ${extraClass}` : "xb-preview-link";
    return `<a class="${cls}" href="${href}" target="_blank" rel="noopener noreferrer" title="点击预览">${escapeAttr(name)}</a>`;
  }

  function renderScheduleAttachLines(label, type, names) {
    return (names || [])
      .map(
        (name, idx) => `<div class="xb-course-info__meta">
          <span class="xb-list-attach xb-list-attach--readonly">
            <span class="xb-list-attach__label${idx === 0 ? "" : " xb-list-attach__label--spacer"}"${
              idx === 0 ? "" : ` aria-hidden="true"`
            }>${label}</span>
            ${renderSchedulePreviewAnchor(type, name, "xb-list-attach__link")}
          </span>
        </div>`
      )
      .join("");
  }

  function renderScheduleLessonHtml(lesson, pinHtml) {
    const type = scheduleResourceType(lesson);
    const title = `<div class="xb-course-info__title">
      ${renderScheduleTypeTag(type)}
      ${renderSchedulePreviewAnchor(type, lesson.name || "")}
      ${pinHtml || ""}
    </div>`;
    if (type !== "video") return title;
    const papers = renderScheduleAttachLines("试卷:", "paper", lesson.homeworks || []);
    const wares = renderScheduleAttachLines("课件:", "courseware", lesson.coursewares || []);
    const pack = papers || wares ? `<div class="jw-pack">${papers}${wares}</div>` : "";
    return `${title}${pack}`;
  }

  function selectAddCourseVideo(index) {
    if (index < 0) return;
    if (addCourseSelected.has(index)) return;
    if (addCourseSelected.size >= ADD_COURSE_MAX) {
      showToast(`最多选择${ADD_COURSE_MAX}个`);
      return;
    }
    addCourseSelected.add(index);
  }

  function setJwStackClass(on) {
    ["#xb-add-modal", "#xb-pick-modal", "#xb-hw-modal", "#xb-cw-modal"].forEach((sel) => {
      $(sel)?.classList.toggle("is-above-jw", !!on);
    });
  }

  /** 教务「添加资源」栈内再开配套试卷/课件时，压在添加视频课弹窗之上 */
  function shouldAttachModalAboveJw() {
    return (
      addModalSource === "jwAddCourse" ||
      !!$("#xb-add-modal")?.classList.contains("is-above-jw")
    );
  }

  function applyAttachModalStack(modal) {
    if (!modal) return;
    modal.classList.toggle("is-above-jw", shouldAttachModalAboveJw());
  }

  function jwAddCoursePickLabel(type) {
    if (type === "paper") return "选择试卷";
    if (type === "courseware") return "选择课件";
    return "选择资源视频";
  }

  function syncJwAddCourseTypeUI() {
    const select = $("#jw-add-course-resource-type");
    const label = $("#jw-add-course-pick-label");
    if (select) select.value = jwAddCourseResourceType;
    if (label) {
      label.innerHTML = `<span class="req">*</span>${jwAddCoursePickLabel(jwAddCourseResourceType)}：`;
    }
    const upload = $("#jw-add-course-upload");
    if (upload) upload.hidden = jwAddCourseResourceType === "paper";
  }

  function setJwAddCourseResourceType(type) {
    const next = type === "paper" || type === "courseware" ? type : "video";
    if (next === jwAddCourseResourceType) return;
    jwAddCourseResourceType = next;
    addCourseSelected.clear();
    syncJwAddCourseTypeUI();
    renderAddCoursePicker();
  }

  function getJwAddCourseCatalog() {
    if (jwAddCourseResourceType === "paper") return HW_PAPERS;
    if (jwAddCourseResourceType === "courseware") return CW_ITEMS;
    return null;
  }

  function takenTeacherAddCourseNames() {
    const names = new Set();
    if (tcPlaceAddDirId) {
      const type = tcPlaceFileType(jwAddCourseResourceType).type;
      (findTcPlaceNode(tcPlaceAddDirId)?.files || []).forEach((file) => {
        if (file.type === type) names.add(file.name);
      });
      return names;
    }
    scheduleUnits.forEach((unit) => {
      (unit.lessons || []).forEach((lesson) => {
        if (!lesson?.name) return;
        if (lesson.resourceType && lesson.resourceType !== jwAddCourseResourceType) return;
        names.add(lesson.name);
      });
    });
    return names;
  }

  function filteredAddCourseItems() {
    const keyword = ($("#jw-add-course-search")?.value || "").trim().toLowerCase();
    const catalog = getJwAddCourseCatalog();
    if (catalog) {
      return catalog
        .map((item, index) => ({ name: item.name, index, resourceType: jwAddCourseResourceType }))
        .filter((item) => item.name.toLowerCase().includes(keyword));
    }
    return ADD_COURSE_VIDEOS.map((item, index) => ({ ...item, index })).filter(
      (item) =>
        getAddCourseItemType(item) === "video" && item.name.toLowerCase().includes(keyword)
    );
  }

  function getJwAddCourseSelectedItems() {
    const catalog = getJwAddCourseCatalog();
    if (catalog) {
      return [...addCourseSelected]
        .sort((a, b) => a - b)
        .map((index) => {
          const item = catalog[index];
          if (!item) return null;
          return { name: item.name, index, resourceType: jwAddCourseResourceType };
        })
        .filter(Boolean);
    }
    return ADD_COURSE_VIDEOS.map((item, index) => ({ ...item, index })).filter(
      (item) => addCourseSelected.has(item.index) && getAddCourseItemType(item) === "video"
    );
  }

  function renderAddCoursePicker() {
    const list = $("#jw-add-course-list");
    const chosen = $("#jw-add-course-chosen");
    const count = $("#jw-add-course-count");
    if (!list || !chosen || !count) return;
    const items = filteredAddCourseItems();
    const emptyText =
      jwAddCourseResourceType === "paper"
        ? "暂无试卷资料"
        : jwAddCourseResourceType === "courseware"
          ? "暂无课件资料"
          : "暂无视频资料";
    const taken = manageScope === "tc" ? takenTeacherAddCourseNames() : new Set();
    list.innerHTML = items.length
      ? items
          .map((item) => {
            const disabled = taken.has(item.name);
            return `<li>
          <label class="jw-add-course__item${disabled ? " is-disabled" : ""}">
            <input type="checkbox" data-add-course-id="${item.index}" ${disabled ? "disabled" : ""} ${
              !disabled && addCourseSelected.has(item.index) ? "checked" : ""
            } />
            <span title="${escapeAttr(item.name)}">${escapeAttr(item.name)}</span>
          </label>
        </li>`;
          })
          .join("")
      : `<li class="jw-add-course__list-empty">${emptyText}</li>`;
    const selectedItems = getJwAddCourseSelectedItems();
    count.textContent = `已选择(${selectedItems.length}/${ADD_COURSE_MAX})`;
    chosen.innerHTML = selectedItems.length
      ? selectedItems
          .map(
            (item) => `<li class="jw-add-course__chip">
          <span title="${escapeAttr(item.name)}">${escapeAttr(item.name)}</span>
          <button type="button" class="jw-add-course__remove" data-add-course-remove="${item.index}" aria-label="移除">×</button>
        </li>`
          )
          .join("")
      : `<li class="jw-add-course__chosen-empty">暂无选择数据</li>`;
  }

  function openAddCourseModal(unitId) {
    const modal = $("#jw-add-course-modal");
    if (!modal) return;
    addCourseUnitId = unitId;
    tcPlaceAddDirId = "";
    addCourseSelected.clear();
    jwAddCourseResourceType = "courseware";
    syncJwAddCourseTypeUI();
    const search = $("#jw-add-course-search");
    if (search) search.value = "";
    const group = $(".jw-add-course__group");
    if (group) group.classList.remove("is-collapsed");
    const toggle = $("#jw-add-course-group-toggle");
    if (toggle) toggle.setAttribute("aria-expanded", "true");
    renderAddCoursePicker();
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function openTcPlaceAddResource(dirId) {
    openAddCourseModal(null);
    tcPlaceAddDirId = dirId;
    renderAddCoursePicker();
  }

  function confirmTcPlaceAddResource() {
    const dir = findTcPlaceNode(tcPlaceAddDirId);
    const type = jwAddCourseResourceType;
    const picked = buildJwPickedLessons();
    const mark = tcPlaceFileType(type);
    let added = 0;
    if (dir) {
      dir.files = dir.files || [];
      const existing = new Set(dir.files.filter((file) => file.type === mark.type).map((file) => file.name));
      picked.forEach((item) => {
        if (existing.has(item.name)) return;
        existing.add(item.name);
        dir.files.push({ ...mark, name: item.name, learnerKeys: [] });
        added += 1;
      });
      if (added) dir.open = true;
    }
    closeAddCourseModal();
    renderTcPlaceTree();
    const doneText = type === "paper" ? "已添加试卷" : type === "courseware" ? "已添加课件" : "已添加资源视频";
    const emptyText = type === "paper" ? "未选择试卷" : type === "courseware" ? "未选择课件" : "未选择资源视频";
    showToast(added ? doneText : emptyText);
  }

  function closeAddCourseModal() {
    const modal = $("#jw-add-course-modal");
    if (!modal) return;
    addCourseUnitId = null;
    tcPlaceAddDirId = "";
    addCourseSelected.clear();
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function buildJwPickedLessons() {
    if (jwAddCourseResourceType === "paper") {
      return [...addCourseSelected]
        .sort((a, b) => a - b)
        .map((id) => {
          const paper = HW_PAPERS[id];
          if (!paper) return null;
          const name = paper.name || "未命名试卷";
          return {
            name,
            duration: "—",
            homeworks: [name],
            coursewares: [],
            resourceType: "paper",
          };
        })
        .filter(Boolean);
    }
    if (jwAddCourseResourceType === "courseware") {
      return [...addCourseSelected]
        .sort((a, b) => a - b)
        .map((id) => {
          const item = CW_ITEMS[id];
          if (!item) return null;
          const name = item.name || "未命名课件";
          return {
            name,
            duration: "—",
            homeworks: [],
            coursewares: [name],
            resourceType: "courseware",
          };
        })
        .filter(Boolean);
    }
    return [...addCourseSelected]
      .sort((a, b) => a - b)
      .map((id) => ADD_COURSE_VIDEOS[id])
      .filter((item) => item && getAddCourseItemType(item) === "video")
      .map((item) => ({
        name: item.name,
        duration: item.duration,
        homeworks: [...(item.homeworks || [])],
        coursewares: [...(item.coursewares || [])],
        resourceType: "video",
      }));
  }

  function confirmAddCourse() {
    if (tcPlaceAddDirId) {
      confirmTcPlaceAddResource();
      return;
    }
    if (addCourseUnitId == null) {
      closeAddCourseModal();
      return;
    }
    const unit = scheduleUnits.find((u) => u.id === addCourseUnitId);
    const picked = buildJwPickedLessons();
    if (unit) {
      const merged = [...(unit.lessons || [])];
      const indexByName = new Map(merged.map((l, i) => [l.name, i]));
      picked.forEach((item) => {
        const existIdx = indexByName.get(item.name);
        if (existIdx == null) {
          indexByName.set(item.name, merged.length);
          merged.push(item);
        } else {
          merged[existIdx] = {
            ...merged[existIdx],
            ...item,
            homeworks: item.homeworks.length ? item.homeworks : merged[existIdx].homeworks || [],
            coursewares: item.coursewares.length
              ? item.coursewares
              : merged[existIdx].coursewares || [],
          };
        }
      });
      unit.lessons = merged;
      unit.open = true;
      if (picked.length) markScheduleDirty();
    }
    closeAddCourseModal();
    renderScheduleUnits();
    const doneText =
      jwAddCourseResourceType === "paper"
        ? "已添加试卷"
        : jwAddCourseResourceType === "courseware"
          ? "已添加课件"
          : "已添加资源视频";
    const emptyText =
      jwAddCourseResourceType === "paper"
        ? "未选择试卷"
        : jwAddCourseResourceType === "courseware"
          ? "未选择课件"
          : "未选择资源视频";
    showToast(picked.length ? doneText : emptyText);
  }

  function bindAddCourseModal() {
    $$("[data-close-add-course]").forEach((el) => {
      el.addEventListener("click", closeAddCourseModal);
    });
    bindManageControl("jw-add-course-ok", "click", confirmAddCourse);
    bindManageControl("jw-add-course-resource-type", "change", (e) => {
      setJwAddCourseResourceType(e.target.value);
    });
    bindManageControl("jw-add-course-search", "input", renderAddCoursePicker);
    bindManageControl("jw-add-course-search-btn", "click", renderAddCoursePicker);
    bindManageControl("jw-add-course-open-pick", "click", () => {
      if (manageScope === "tc") {
        if (jwAddCourseResourceType === "paper") return;
        openAddModal("jwAddCourse");
        return;
      }
      // 试卷：直接进入试卷列表；课件/视频：直接进入本地上传
      if (jwAddCourseResourceType === "paper") {
        openHwModalForJwPick();
        return;
      }
      openAddModal("jwAddCourse");
    });
    bindManageControl("jw-add-course-upload", "click", () => {
      if (jwAddCourseResourceType === "paper") return;
      openAddModal("jwAddCourse");
    });
    bindManageControl("jw-add-course-group-toggle", "click", () => {
      const group = $(".jw-add-course__group");
      const toggle = $("#jw-add-course-group-toggle");
      if (!group || !toggle) return;
      const collapsed = group.classList.toggle("is-collapsed");
      toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
    });
    bindManageControl("jw-add-course-list", "change", (e) => {
      const input = e.target.closest("[data-add-course-id]");
      if (!input || input.disabled) return;
      const id = Number(input.dataset.addCourseId);
      if (input.checked) {
        if (addCourseSelected.size >= ADD_COURSE_MAX) {
          input.checked = false;
          showToast(`最多选择${ADD_COURSE_MAX}个`);
          return;
        }
        addCourseSelected.add(id);
      } else {
        addCourseSelected.delete(id);
      }
      renderAddCoursePicker();
    });
    bindManageControl("jw-add-course-chosen", "click", (e) => {
      const btn = e.target.closest("[data-add-course-remove]");
      if (!btn) return;
      addCourseSelected.delete(Number(btn.dataset.addCourseRemove));
      renderAddCoursePicker();
    });
  }

  function bindScheduleUnits() {
    document.querySelectorAll("#jw-unit-list, #tc-unit-list").forEach((list) => {

    list.addEventListener("click", (e) => {
      const toggle = e.target.closest("[data-unit-toggle]");
      if (toggle) {
        const unit = scheduleUnits.find((u) => String(u.id) === toggle.dataset.unitToggle);
        if (unit) {
          unit.open = !unit.open;
          renderScheduleUnits();
        }
        return;
      }
      const editBtn = e.target.closest("[data-unit-edit]");
      if (editBtn) {
        e.stopPropagation();
        const id = editBtn.dataset.unitEdit;
        scheduleUnits.forEach((u) => {
          u.editing = String(u.id) === id;
        });
        renderScheduleUnits();
        return;
      }
      const delBtn = e.target.closest("[data-unit-del]");
      if (delBtn) {
        const id = Number(delBtn.dataset.unitDel);
        const idx = scheduleUnits.findIndex((u) => u.id === id);
        if (idx >= 0) {
          scheduleUnits.splice(idx, 1);
          markScheduleDirty();
        }
        renderScheduleUnits();
        return;
      }
      const addCourse = e.target.closest("[data-unit-add-course]");
      if (addCourse) {
        openAddCourseModal(Number(addCourse.dataset.unitAddCourse));
        return;
      }
      const lessonDel = e.target.closest("[data-lesson-del]");
      if (lessonDel) {
        const [uid, li] = lessonDel.dataset.lessonDel.split(":").map(Number);
        const unit = scheduleUnits.find((u) => u.id === uid);
        if (unit?.lessons) {
          unit.lessons.splice(li, 1);
          markScheduleDirty();
          renderScheduleUnits();
        }
      }
    });

    list.addEventListener("dragstart", (e) => {
      const row = e.target.closest(".jw-unit__lesson[draggable]");
      if (!row) return;
      dragLessonKey = `${row.dataset.unitId}:${row.dataset.lessonIndex}`;
      row.classList.add("is-dragging");
      e.dataTransfer.effectAllowed = "move";
    });
    list.addEventListener("dragend", (e) => {
      const row = e.target.closest(".jw-unit__lesson");
      row?.classList.remove("is-dragging");
      dragLessonKey = null;
      $$(".jw-unit__lesson.is-drag-over").forEach((el) => el.classList.remove("is-drag-over"));
    });
    list.addEventListener("dragover", (e) => {
      const row = e.target.closest(".jw-unit__lesson[draggable]");
      if (!row || !dragLessonKey) return;
      e.preventDefault();
      $$(".jw-unit__lesson.is-drag-over").forEach((el) => {
        if (el !== row) el.classList.remove("is-drag-over");
      });
      row.classList.add("is-drag-over");
    });
    list.addEventListener("drop", (e) => {
      const row = e.target.closest(".jw-unit__lesson[draggable]");
      if (!row || !dragLessonKey) return;
      e.preventDefault();
      const [fromUnitId, fromIndex] = dragLessonKey.split(":").map(Number);
      const toUnitId = Number(row.dataset.unitId);
      const toIndex = Number(row.dataset.lessonIndex);
      if (fromUnitId !== toUnitId || fromIndex === toIndex) return;
      const unit = scheduleUnits.find((u) => u.id === fromUnitId);
      if (!unit?.lessons) return;
      const [moved] = unit.lessons.splice(fromIndex, 1);
      unit.lessons.splice(toIndex, 0, moved);
      renderScheduleUnits();
    });

    list.addEventListener("focusout", (e) => {
      const input = e.target.closest("[data-unit-name-input]");
      if (!input) return;
      const next = e.relatedTarget;
      if (next && input.closest(".jw-unit__title-wrap")?.contains(next)) return;
      const id = Number(input.dataset.unitNameInput);
      const unit = scheduleUnits.find((u) => u.id === id);
      if (!unit) return;
      const value = (input.value || "").trim();
      unit.customName = value || null;
      unit.editing = false;
      renderScheduleUnits();
    });

    list.addEventListener("keydown", (e) => {
      const input = e.target.closest("[data-unit-name-input]");
      if (!input) return;
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      }
      if (e.key === "Escape") {
        e.preventDefault();
        const id = Number(input.dataset.unitNameInput);
        const unit = scheduleUnits.find((u) => u.id === id);
        if (unit) unit.editing = false;
        renderScheduleUnits();
      }
    });
    });
  }

  function openPublishPage(row) {
    publishMode = "create";
    scheduleMode = "create";
    scheduleDirty = false;
    setGradeSubjectLocked(false);
    if (row && typeof row === "object" && row.id != null) {
      fillPublishForm(row);
      if (Array.isArray(getCourseUnits(row))) loadScheduleUnits(getCourseUnits(row));
    } else {
      resetPublishForm();
      scheduleUnits.length = 0;
    }
    setJiaowuNav("publish");
    setPublishStep(1);
    applyScheduleModeUI();
    const nameInput = $("#jw-pub-name");
    if (nameInput) syncPublishNameCount(nameInput);
  }

  const PUBLISH_TIPS = {
    learn: `<ol>
      <li>「按视频进度解锁」模式下，需按课时顺序完成视频学习后才能解锁下一课时。</li>
      <li>「按试卷正确率解锁」模式下，需按课时顺序完成配套试卷并正确率达标才能解锁下一课时。在此模式下，配套试卷仅支持客观题且系统自动批改。每份试卷正确率可在添加资源页面设置。</li>
      <li>「自由选择课时学习」模式下，全部课时为解锁状态，可以随意选择课时进行学习。</li>
    </ol>`,
    progress:
      "选择“锁定”后，则不允许拖动资源进度条；选择“不锁定”，视频学习累计时长仍需要达到总时长的90%才算学完视频。",
    "avg-ratio": `<div>计算方式：全部学生各课时有效观看时长之和 ÷ 全部学生对应课时总时长之和</div><div>指标含义：反应整体视频内容的观看比例，关注实际观看程度</div>`,
    "learn-rate": `<div>计算方式：视频观看时长达到90%的课时数/已上架课时数*100%</div><div>指标含义：关注完成达标情况</div>`,
    "hw-rate": "已完成试卷数/试卷总数*100%",
    "cw-view-rate": `<div>计算方式：全部学生已查看课件数之和 ÷ 全部学生应查看课件数之和 × 100%</div><div>指标含义：关注课件是否被使用</div>`,
    "cw-content-rate": `<div>计算方式：全部学生已查看的课件去重页数之和 ÷ 全部学生应查看课件总页数之和 × 100%</div><div>指标含义：关注资源内容被查看了多少</div>`,
    "total-duration":
      "所有已上架课时的时长总和。时长展示为友好近似值，所有进度、达标率均以后台原始秒级数据为准。",
    "study-duration":
      "学生学习时长总和。展示时长为友好近似值，进度、达标率以后台原始秒级数据为准。",
    "study-progress": "视频观看时长达到90%的课时数/已上架课时数",
    "hw-status": "已完成试卷数 / 试卷总数",
    "cw-status": "已查看课件数/课件总数",
  };

  function hidePublishTip() {
    const tip = $("#jw-tip-pop");
    if (tip) tip.hidden = true;
    $$(".jw-tip-btn.is-open").forEach((btn) => btn.classList.remove("is-open"));
  }

  function showPublishTip(btn) {
    const tip = $("#jw-tip-pop");
    if (!tip || !btn) return;
    const key = btn.dataset.tip;
    const html = PUBLISH_TIPS[key];
    if (!html) return;
    hidePublishTip();
    tip.innerHTML = html;
    tip.hidden = false;
    btn.classList.add("is-open");
    const rect = btn.getBoundingClientRect();
    const tipW = tip.offsetWidth || 320;
    const left = Math.min(
      Math.max(8, rect.left + rect.width / 2 - tipW / 2),
      window.innerWidth - tipW - 8
    );
    tip.style.left = `${left}px`;
    tip.style.top = `${rect.bottom + 10}px`;
  }

  function syncPublishNameCount(input) {
    const count = $("#jw-pub-name-count");
    if (count) count.textContent = `${input.value.length} / 100`;
  }

  function bindPublishPage() {
    bindManageControl("jw-publish-btn", "click", () => openPublishPage());
    bindManageControl("jw-publish-back", "click", () => {
      if (scheduleMode === "edit") {
        exitScheduleEdit();
        return;
      }
      if (publishMode === "modify") {
        exitModifyBasic();
        return;
      }
      editingPublishId = null;
      publishMode = "create";
      scheduleMode = "create";
      scheduleDirty = false;
      setGradeSubjectLocked(false);
      applyScheduleModeUI();
      setJiaowuNav("manage");
    });
    bindManageControl("jw-pub-cancel", "click", exitModifyBasic);
    bindManageControl("jw-pub-modify-save", "click", saveModifyBasic);
    bindManageControl("jw-pub-save", "click", savePublishDraft);
    bindManageControl("jw-pub-now", "click", openPublishNowModal);
    bindManageControl("jw-pub-schedule", "click", () => {
      if (publishMode === "modify") return;
      setPublishStep(2);
    });
    bindManageControl("jw-sched-prev", "click", () => {
      if (scheduleMode === "edit" || publishMode === "modify") return;
      setPublishStep(1);
    });
    bindManageControl("jw-sched-save", "click", savePublishDraft);
    bindManageControl("jw-sched-cancel", "click", exitScheduleEdit);
    bindManageControl("jw-sched-publish", "click", () => {
      if (scheduleMode === "edit" && !scheduleDirty) return;
      openPublishNowModal();
    });
    bindManageControl("jw-add-root-resource-btn", "click", addRootScheduleResource);
    bindManageControl("jw-add-unit-btn", "click", addScheduleUnit);
    bindScheduleUnits();

    bindManageControl("jw-pub-name", "input", (e) => {
      syncPublishNameCount(e.target);
      schedulePersist();
    });

    bindManageControl("jw-publish-form", "change", schedulePersist);

    document.querySelectorAll('input[name="jw-learn-mode"], input[name="tc-learn-mode"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        const prefix = radio.name === "tc-learn-mode" ? "tc" : "jw";
        const sub = document.getElementById(`${prefix}-learn-sub`);
        if (sub && radio.checked) sub.hidden = radio.value === "free";
        schedulePersist();
      });
    });

    document.querySelectorAll("#pc-jiaowu-lib, #pc-teacher-lib").forEach((page) => {
      page.addEventListener("mouseover", (e) => {
        const tipBtn = e.target.closest(".jw-tip-btn");
        if (!tipBtn) return;
        const from = e.relatedTarget;
        if (from && tipBtn.contains(from)) return;
        showPublishTip(tipBtn);
      });
      page.addEventListener("mouseout", (e) => {
        const tipBtn = e.target.closest(".jw-tip-btn");
        if (!tipBtn) return;
        const to = e.relatedTarget;
        if (to && tipBtn.contains(to)) return;
        hidePublishTip();
      });
    });
    window.addEventListener("scroll", hidePublishTip, true);
  }

  function closeAllOpMenus() {
    $$(".xb-op-menu").forEach((menu) => {
      menu.hidden = true;
    });
    $$("[data-op-caret]").forEach((btn) => btn.setAttribute("aria-expanded", "false"));
    $$(".xb-op.is-open").forEach((op) => op.classList.remove("is-open"));
  }

  function syncListChecks() {
    const checkAll = $("#xb-check-all");
    const moveBtn = $("#xb-move-btn");
    const rows = $$("#xb-course-tbody .xb-check");
    if (!checkAll || !moveBtn) return;
    const checkedCount = rows.filter((c) => c.checked).length;
    checkAll.checked = rows.length > 0 && checkedCount === rows.length;
    checkAll.indeterminate = checkedCount > 0 && checkedCount < rows.length;
    const anyChecked = checkedCount > 0;
    moveBtn.disabled = !anyChecked;
    moveBtn.classList.toggle("xb-btn--muted", !anyChecked);
    moveBtn.classList.toggle("is-active", anyChecked);
  }

  function bindTeacherListChecks() {
    const checkAll = $("#xb-check-all");
    const tbody = $("#xb-course-tbody");
    if (!checkAll || !tbody) return;

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".xb-op")) closeAllOpMenus();
    });

    checkAll.addEventListener("change", () => {
      $$("#xb-course-tbody .xb-check").forEach((c) => {
        c.checked = checkAll.checked;
      });
      checkAll.indeterminate = false;
      syncListChecks();
    });

    tbody.addEventListener("change", (e) => {
      if (e.target.matches(".xb-check")) syncListChecks();
    });

    tbody.addEventListener("click", (e) => {
      const addHw = e.target.closest("[data-list-add-hw]");
      if (addHw) {
        openHwModalForList(Number(addHw.dataset.listAddHw));
        return;
      }
      const addCw = e.target.closest("[data-list-add-cw]");
      if (addCw) {
        openCwModalForList(Number(addCw.dataset.listAddCw));
        return;
      }

      const submitBtn = e.target.closest("[data-submit-row]");
      if (submitBtn) {
        e.stopPropagation();
        closeAllOpMenus();
        openSubmitModal(Number(submitBtn.dataset.submitRow));
        return;
      }

      const menuItem = e.target.closest("[data-op-item]");
      if (menuItem) {
        e.stopPropagation();
        const action = menuItem.dataset.opItem;
        const rowIdFromTr = menuItem.closest("tr")?.dataset.rowId;
        const delRowId = menuItem.dataset.delRow || rowIdFromTr;
        const moveRowId = menuItem.dataset.moveRow;
        const editRowId = menuItem.dataset.editRow;
        const withdrawRowId = menuItem.dataset.withdrawRow;
        const auditRowId = menuItem.dataset.auditRow;
        closeAllOpMenus();
        if (action === "删除" && delRowId != null && delRowId !== "") {
          openDelModal(Number(delRowId));
        }
        if (action === "移动" && moveRowId) openMoveModal([Number(moveRowId)]);
        if (action === "编辑" && editRowId) openEditModal(Number(editRowId));
        if (action === "撤回" && withdrawRowId) openWithdrawModal(Number(withdrawRowId));
        if (action === "审核记录" && auditRowId) openAuditModal(Number(auditRowId));
        return;
      }

      const rowMove = e.target.closest("[data-row-move]");
      if (rowMove) {
        openMoveModal([Number(rowMove.dataset.rowMove)]);
        return;
      }

      const caret = e.target.closest("[data-op-caret]");
      if (caret) {
        e.stopPropagation();
        const op = caret.closest(".xb-op");
        const menu = op?.querySelector(".xb-op-menu");
        const willOpen = menu && menu.hidden;
        closeAllOpMenus();
        if (menu && willOpen) {
          menu.hidden = false;
          caret.setAttribute("aria-expanded", "true");
          op.classList.add("is-open");
        }
        return;
      }

      const editHw = e.target.closest("[data-list-edit-hw]");
      if (editHw) {
        e.preventDefault();
        activateNameInput(`[data-list-hw-name="${editHw.dataset.listEditHw}"]`);
        return;
      }
      const editCw = e.target.closest("[data-list-edit-cw]");
      if (editCw) {
        e.preventDefault();
        activateNameInput(`[data-list-cw-name="${editCw.dataset.listEditCw}"]`);
        return;
      }
      const removeHw = e.target.closest("[data-list-remove-hw]");
      if (removeHw) {
        const [rowId, key] = removeHw.dataset.listRemoveHw.split(":");
        const row = courseList.find((item) => String(item.id) === rowId);
        if (row) {
          row.homeworks = (row.homeworks || []).filter((hw) => hw.key !== key);
          refreshCourseViews();
        }
        return;
      }
      const removeCw = e.target.closest("[data-list-remove-cw]");
      if (removeCw) {
        const [rowId, key] = removeCw.dataset.listRemoveCw.split(":");
        const row = courseList.find((item) => String(item.id) === rowId);
        if (row) {
          row.coursewares = (row.coursewares || []).filter((cw) => cw.key !== key);
          refreshCourseViews();
        }
        return;
      }

      const hwName = e.target.closest("[data-list-hw-name]");
      if (hwName && hwName.readOnly) {
        openExternalUrl(PREVIEW.paper);
        return;
      }
      const cwName = e.target.closest("[data-list-cw-name]");
      if (cwName && cwName.readOnly) {
        const [rowId, key] = String(cwName.dataset.listCwName || "").split(":");
        const row = courseList.find((item) => String(item.id) === rowId);
        const cw = (row?.coursewares || []).find((item) => item.key === key);
        openExternalUrl(getCwPreviewUrl(cw));
      }
    });

    tbody.addEventListener(
      "blur",
      (e) => {
        const hwInput = e.target.closest("[data-list-hw-name]");
        if (hwInput && !hwInput.readOnly) {
          saveListAttachName(hwInput, "hw");
          return;
        }
        const cwInput = e.target.closest("[data-list-cw-name]");
        if (cwInput && !cwInput.readOnly) saveListAttachName(cwInput, "cw");
      },
      true
    );

    tbody.addEventListener("keydown", (e) => {
      const input = e.target.closest("[data-list-hw-name], [data-list-cw-name]");
      if (!input || input.readOnly) return;
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      }
    });
  }

  function saveListAttachName(input, type) {
    const raw = type === "hw" ? input.dataset.listHwName : input.dataset.listCwName;
    const [rowId, key] = (raw || "").split(":");
    const row = courseList.find((item) => String(item.id) === rowId);
    if (!row) return;
    const list = type === "hw" ? row.homeworks : row.coursewares;
    const item = (list || []).find((entry) => entry.key === key);
    if (!item) return;
    const next = input.value.trim() || item.name;
    item.name = next;
    input.value = next;
    input.readOnly = true;
    input.classList.remove("is-editing");
  }

  const LOCAL_KEY = "local";
  const RESOURCE_KEY = "resource";
  let addTab = "library";
  let addResourceType = "courseware";

  const localUpload = {
    fileName: "",
  };

  function syncLocalGroupOptions() {
    const select = $("#xb-local-group");
    if (!select) return;
    const current = select.value || "默认分组";
    const groups = ["默认分组", ...lessonGroups.filter((name) => name !== "默认分组")];
    select.innerHTML = groups
      .map((name) => `<option value="${escapeAttr(name)}">${escapeAttr(name)}</option>`)
      .join("");
    select.value = groups.includes(current) ? current : "默认分组";
  }

  function updateLocalNameCount() {
    const input = $("#xb-local-name");
    const count = $("#xb-local-name-count");
    if (!input || !count) return;
    count.textContent = `${input.value.length} / 50`;
  }

  function setLocalFile(fileName) {
    localUpload.fileName = fileName || "";
    const item = $("#xb-local-file-item");
    const nameEl = $("#xb-local-file-name");
    if (nameEl) nameEl.textContent = localUpload.fileName;
    if (item) item.hidden = !localUpload.fileName;
  }

  function resetLocalUploadForm() {
    localUpload.fileName = "";
    setLocalFile("");
    const nameInput = $("#xb-local-name");
    if (nameInput) nameInput.value = "";
    updateLocalNameCount();
    const subject = $("#xb-local-subject");
    if (subject) subject.value = "小学语文";
    syncLocalGroupOptions();
    delete hwByCourse[LOCAL_KEY];
    delete cwByCourse[LOCAL_KEY];
    renderLocalAttaches();
  }

  function renderLocalAttaches() {
    const hwWrap = $("#xb-local-hw-list");
    const cwWrap = $("#xb-local-cw-list");
    if (hwWrap) hwWrap.innerHTML = renderHwRows(LOCAL_KEY);
    if (cwWrap) cwWrap.innerHTML = renderCwRows(LOCAL_KEY);
  }

  function resourceFieldLabel(type) {
    if (type === "paper") return "选择试卷";
    if (type === "courseware") return "选择课件";
    return "选择微课";
  }

  function isTeacherResourceMode() {
    return addResourceType !== "video";
  }

  function syncLocalFileAcceptUI() {
    const input = $("#xb-local-file-input");
    const tip = $("#xb-local-file-tip");
    const nameLabel = $("#xb-local-name-label");
    const nameInput = $("#xb-local-name");
    const isCw = addResourceType === "courseware";
    const packVideo = addModalSource === "jwAddCourse" && !isCw;
    if (input) {
      input.accept = isCw
        ? ".ppt,.pptx,.pdf,.doc,.docx,.xls,.xlsx,application/pdf"
        : ".avi,.aac,.mp4,.rmvb,.wmv,.wma,.wav,.flv,video/*";
    }
    if (tip) {
      tip.textContent = isCw
        ? "支持ppt、pptx、pdf、doc、docx、xls、xlsx等格式的文件，最多上传一个；文件大小不超过100M。"
        : "支持avi、aac、mp4、rmvb、wmv、wma、wav、flv等格式的文件，最多上传一个；文件大小不超过500M。";
    }
    if (nameLabel) {
      nameLabel.innerHTML = isCw
        ? `<i class="xb-required">*</i>课件名称:`
        : packVideo
          ? `<i class="xb-required">*</i>视频名称:`
          : `<i class="xb-required">*</i>单课名称:`;
    }
    if (nameInput) {
      nameInput.placeholder = isCw
        ? "请输入课件名称"
        : packVideo
          ? "请输入视频名称"
          : "请输入单课名称";
    }
  }

  function syncResourceTypeUI() {
    const typeRow = $("#xb-resource-type-row");
    const typeSelect = $("#xb-resource-type");
    const localTypeRow = $("#xb-local-resource-type-row");
    const localTypeSelect = $("#xb-local-resource-type");
    const title = $("#xb-add-title");
    const label = $("#xb-pick-field-label");
    const localLabel = $("#xb-local-pick-field-label");
    const localFileRow = $("#xb-local-file-row");
    const localNameRow = $("#xb-local-name-row");
    const localResourcePick = $("#xb-local-resource-pick");
    const localHwRow = $("#xb-local-hw-row");
    const localCwRow = $("#xb-local-cw-row");
    const fromJw = addModalSource === "jwAddCourse";
    const isPaper = addResourceType === "paper";
    const isCourseware = addResourceType === "courseware";
    const isVideo = !isPaper && !isCourseware;
    // 教务端已在外层选好资源类型，内层弹窗与教师端一致但不重复展示类型选择
    if (typeRow) typeRow.hidden = fromJw;
    if (localTypeRow) localTypeRow.hidden = fromJw;
    if (typeSelect) typeSelect.value = addResourceType;
    if (localTypeSelect) localTypeSelect.value = addResourceType;
    if (title) {
      title.textContent = fromJw ? (isCourseware ? "添加课件" : "添加视频资源") : "新增";
    }
    if (label) label.innerHTML = `<i class="xb-required">*</i>${resourceFieldLabel(addResourceType)}:`;
    if (localLabel) {
      localLabel.innerHTML = `<i class="xb-required">*</i>${resourceFieldLabel(addResourceType)}:`;
    }
    // 视频/课件本地上传：本机选文件；试卷本地上传仍走资源列表（本地 tab 本身也不支持试卷）
    if (localFileRow) localFileRow.hidden = isPaper;
    if (localNameRow) localNameRow.hidden = isPaper;
    if (localResourcePick) localResourcePick.hidden = !isPaper;
    const placeUpload = fromJw && manageScope === "tc" && !!tcPlaceAddDirId;
    if (localHwRow) localHwRow.hidden = !isVideo || placeUpload;
    if (localCwRow) localCwRow.hidden = !isVideo || placeUpload;
    syncLocalFileAcceptUI();
  }

  function defaultPickVideoIds() {
    if (!PICK_COURSES.length) return [];
    // 教务排课从资源库选视频：默认勾选第 2 条
    if (addModalSource === "jwAddCourse" && PICK_COURSES.length > 1) return [1];
    return [0];
  }

  function setResourceType(type) {
    const next = type === "paper" || type === "courseware" ? type : "video";
    if (next === addResourceType) return;
    addResourceType = next;
    pickState.confirmed = [];
    pickState.selected = new Set(defaultPickVideoIds());
    delete hwByCourse[RESOURCE_KEY];
    delete cwByCourse[RESOURCE_KEY];
    if (next !== "video") {
      delete hwByCourse[LOCAL_KEY];
      delete cwByCourse[LOCAL_KEY];
    }
    syncResourceTypeUI();
    renderSelectedCourses();
    renderLocalResourceList();
    renderLocalAttaches();
  }

  function renderLocalResourceList() {
    const wrap = $("#xb-local-selected-resources");
    if (!wrap) return;
    if (addResourceType === "video") {
      wrap.innerHTML = "";
      return;
    }
    wrap.innerHTML =
      addResourceType === "paper" ? renderHwRows(RESOURCE_KEY) : renderCwRows(RESOURCE_KEY);
  }

  function openAddModal(source) {
    const modal = $("#xb-add-modal");
    if (!modal) return;
    addModalSource = source === "jwAddCourse" ? "jwAddCourse" : "courseList";
    pickState.confirmed = [];
    pickState.selected = new Set(defaultPickVideoIds());
    Object.keys(hwByCourse).forEach((key) => delete hwByCourse[key]);
    Object.keys(cwByCourse).forEach((key) => delete cwByCourse[key]);
    renderSelectedCourses();
    resetLocalUploadForm();
    addResourceType =
      addModalSource === "jwAddCourse" ? jwAddCourseResourceType : "courseware";
    syncResourceTypeUI();
    renderLocalResourceList();
    setJwStackClass(addModalSource === "jwAddCourse");
    const directUpload = addModalSource === "jwAddCourse";
    modal.classList.toggle("is-teacher-upload", directUpload);
    modal.hidden = false;
    modal.classList.add("is-open");
    setAddTab(directUpload ? "local" : "library");
  }

  function closeAddModal() {
    closeCwModal();
    closeHwModal();
    closePickModal();
    const modal = $("#xb-add-modal");
    if (!modal) return;
    modal.classList.remove("is-open", "is-teacher-upload");
    modal.hidden = true;
    setJwStackClass(false);
    addModalSource = "courseList";
  }

  function confirmAddCoursesForJwResourceOnly() {
    const isPaper = addResourceType === "paper";
    const ids = (isPaper ? hwByCourse[RESOURCE_KEY] : cwByCourse[RESOURCE_KEY]) || [];
    if (!ids.length) {
      closeAddModal();
      return [];
    }
    // 直接勾选资源库弹窗里同一批试卷/课件，供左侧待选列表使用
    return [...ids].sort((a, b) => a - b);
  }

  function ensureJwLocalCourseware(name, subject) {
    const lessonName = String(name || "").trim() || "未命名课件";
    let idx = CW_ITEMS.findIndex((item) => item.name === lessonName);
    if (idx < 0) {
      CW_ITEMS.push({
        subject: subject || "小学语文",
        name: lessonName,
        author: "添加资源人",
        docType: "文档",
        cite: 0,
      });
      idx = CW_ITEMS.length - 1;
    }
    return idx;
  }

  function confirmAddCoursesForJw() {
    let addedIndexes = [];
    if (addTab === "local" && addResourceType === "courseware") {
      if (!localUpload.fileName) {
        window.alert("请先上传课件文件");
        return;
      }
      const nameInput = $("#xb-local-name");
      const lessonName = (nameInput?.value || "").trim();
      if (!lessonName) {
        window.alert("请输入课件名称");
        return;
      }
      const subject = $("#xb-local-subject")?.value || "小学语文";
      addedIndexes.push(ensureJwLocalCourseware(lessonName, subject));
    } else if (addResourceType === "paper" || addResourceType === "courseware") {
      addedIndexes = confirmAddCoursesForJwResourceOnly();
    } else if (addTab === "local") {
      if (!localUpload.fileName) {
        window.alert("请先上传视频文件");
        return;
      }
      const nameInput = $("#xb-local-name");
      const lessonName = (nameInput?.value || "").trim();
      if (!lessonName) {
        window.alert("请输入视频名称");
        return;
      }
      const hwNames = collectAttachNames(hwByCourse[LOCAL_KEY], HW_PAPERS, "未命名试卷");
      const cwNames = collectAttachNames(cwByCourse[LOCAL_KEY], CW_ITEMS, "未命名课件");
      addedIndexes.push(
        ensureAddCourseVideo(lessonName, mockVideoDuration(lessonName), hwNames, cwNames, "video")
      );
    } else {
      if (!pickState.confirmed.length) {
        closeAddModal();
        return;
      }
      pickState.confirmed.forEach((videoId) => {
        const name = PICK_COURSES[videoId];
        if (!name) return;
        const hwNames = collectAttachNames(hwByCourse[videoId], HW_PAPERS, "未命名试卷");
        const cwNames = collectAttachNames(cwByCourse[videoId], CW_ITEMS, "未命名课件");
        addedIndexes.push(
          ensureAddCourseVideo(name, mockVideoDuration(name), hwNames, cwNames, "video")
        );
      });
    }
    addedIndexes.forEach((idx) => selectAddCourseVideo(idx));
    closeAddModal();
    renderAddCoursePicker();
    const okText =
      addResourceType === "paper"
        ? "已添加到可选试卷并选中"
        : addResourceType === "courseware"
          ? "已添加到可选课件并选中"
          : "已添加到可选视频并选中";
    const emptyText =
      addResourceType === "paper"
        ? "未添加试卷"
        : addResourceType === "courseware"
          ? "未添加课件"
          : "未添加视频";
    showToast(addedIndexes.length ? okText : emptyText);
  }

  function setAddTab(tab) {
    addTab = tab === "local" ? "local" : "library";
    $$("[data-add-tab]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.addTab === addTab);
    });
    $$("[data-add-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.addPanel !== addTab;
    });
    if (addTab === "local") {
      // 本地上传不支持试卷，仅保留视频/课件；默认回落到课件
      if (addResourceType === "paper") setResourceType("courseware");
      syncLocalGroupOptions();
      syncResourceTypeUI();
      renderLocalAttaches();
      renderLocalResourceList();
    }
  }

  function subjectToShort(stageSubject) {
    if (!stageSubject) return "语文";
    if (stageSubject.includes("数学")) return "数学";
    if (stageSubject.includes("英语")) return "英语";
    if (stageSubject.includes("语文")) return "语文";
    return stageSubject.slice(-2);
  }

  function confirmLocalCoursewareUpload() {
    if (!localUpload.fileName) {
      window.alert("请先上传课件文件");
      return;
    }
    const nameInput = $("#xb-local-name");
    const lessonName = (nameInput?.value || "").trim();
    if (!lessonName) {
      window.alert("请输入课件名称");
      return;
    }
    const stageSubject = $("#xb-local-subject")?.value || "小学语文";
    const groupName = $("#xb-local-group")?.value || "";
    const stamp = nowText();
    courseList.unshift({
      id: courseListSeq++,
      subject: subjectToShort(stageSubject),
      stageSubject,
      videoName: "",
      resourceType: "courseware",
      groupName,
      maker: "蒋雯",
      homeworks: [],
      coursewares: [
        {
          key: `cw-local-file-${Date.now()}`,
          cwIndex: -1,
          name: lessonName,
        },
      ],
      audit: "无",
      createdAt: stamp,
      updatedAt: stamp,
      status: "making",
      action: "提交",
      auditRecords: [],
    });
    refreshCourseViews();
    closeAddModal();
  }

  function confirmLocalUpload() {
    if (!localUpload.fileName) {
      window.alert("请先上传视频文件");
      return;
    }
    const nameInput = $("#xb-local-name");
    const lessonName = (nameInput?.value || "").trim();
    if (!lessonName) {
      window.alert("请输入单课名称");
      return;
    }
    const stageSubject = $("#xb-local-subject")?.value || "小学语文";
    const groupName = $("#xb-local-group")?.value || "";
    const hwIds = hwByCourse[LOCAL_KEY] || [];
    const cwIds = cwByCourse[LOCAL_KEY] || [];
    const stamp = nowText();
    courseList.unshift({
      id: courseListSeq++,
      subject: subjectToShort(stageSubject),
      stageSubject,
      videoName: lessonName,
      resourceType: "video",
      groupName: groupName === "默认分组" ? "" : groupName,
      homeworks: hwIds.map((hwId) => ({
        key: `hw-local-${hwId}-${Date.now()}`,
        paperIndex: hwId,
        name: HW_PAPERS[hwId]?.name || "未命名试卷",
      })),
      coursewares: cwIds.map((cwId) => ({
        key: `cw-local-${cwId}-${Date.now()}`,
        cwIndex: cwId,
        name: CW_ITEMS[cwId]?.name || "未命名课件",
      })),
      maker: "蒋雯",
      audit: "无",
      createdAt: stamp,
      updatedAt: stamp,
      status: "making",
      action: "制作",
      auditRecords: [],
    });
    refreshCourseViews();
    closeAddModal();
  }

  function confirmAddCourses() {
    if (addModalSource === "jwAddCourse") {
      confirmAddCoursesForJw();
      return;
    }
    if (addTab === "local" && addResourceType === "courseware") {
      confirmLocalCoursewareUpload();
      return;
    }
    if (addResourceType === "paper" || addResourceType === "courseware") {
      confirmResourceOnlyAdd();
      return;
    }
    if (addTab === "local") {
      confirmLocalUpload();
      return;
    }
    if (!pickState.confirmed.length) {
      closeAddModal();
      return;
    }
    const stamp = nowText();
    const newRows = pickState.confirmed.map((videoId) => {
      const hwIds = hwByCourse[videoId] || [];
      const cwIds = cwByCourse[videoId] || [];
      return {
        id: courseListSeq++,
        subject: "语文",
        stageSubject: "小学语文",
        videoName: PICK_COURSES[videoId],
        resourceType: "video",
        groupName: "",
        maker: "蒋雯",
        homeworks: hwIds.map((hwId) => ({
          key: `hw-${videoId}-${hwId}-${Date.now()}`,
          paperIndex: hwId,
          name: HW_PAPERS[hwId]?.name || "未命名试卷",
        })),
        coursewares: cwIds.map((cwId) => ({
          key: `cw-${videoId}-${cwId}-${Date.now()}`,
          cwIndex: cwId,
          name: CW_ITEMS[cwId]?.name || "未命名课件",
        })),
        audit: "无",
        createdAt: stamp,
        updatedAt: stamp,
        status: "making",
        action: "制作",
        auditRecords: [],
      };
    });
    courseList.unshift(...newRows);
    refreshCourseViews();
    closeAddModal();
  }

  function confirmResourceOnlyAdd() {
    const isPaper = addResourceType === "paper";
    const ids = (isPaper ? hwByCourse[RESOURCE_KEY] : cwByCourse[RESOURCE_KEY]) || [];
    if (!ids.length) {
      closeAddModal();
      return;
    }
    // 一份课件 / 一份试卷各占资源库一条数据（学科可能不一致，不能合并）
    const stamp = nowText();
    const localStageSubject = $("#xb-local-subject")?.value || "";
    const localGroupName = $("#xb-local-group")?.value || "";
    const useLocalMeta = addTab === "local";
    const groupName = useLocalMeta && localGroupName !== "默认分组" ? localGroupName : "";
    const newRows = ids.map((itemId) => {
      const item = isPaper ? HW_PAPERS[itemId] : CW_ITEMS[itemId];
      const stageSubject = useLocalMeta
        ? localStageSubject || "小学语文"
        : item?.subject || "小学语文";
      const displayName = isPaper
        ? item?.name || "未命名试卷"
        : item?.name || "未命名课件";
      return {
        id: courseListSeq++,
        subject: subjectToShort(stageSubject),
        stageSubject,
        videoName: displayName,
        resourceType: isPaper ? "paper" : "courseware",
        groupName,
        maker: "蒋雯",
        homeworks: isPaper
          ? [
              {
                key: `hw-res-${itemId}-${Date.now()}-${courseListSeq}`,
                paperIndex: itemId,
                name: displayName,
              },
            ]
          : [],
        coursewares: isPaper
          ? []
          : [
              {
                key: `cw-res-${itemId}-${Date.now()}-${courseListSeq}`,
                cwIndex: itemId,
                name: displayName,
              },
            ],
        audit: "无",
        createdAt: stamp,
        updatedAt: stamp,
        status: "making",
        action: "制作",
        auditRecords: [],
      };
    });
    courseList.unshift(...newRows);
    refreshCourseViews();
    closeAddModal();
  }

  function parseAttachKey(raw) {
    const text = String(raw || "");
    const idx = text.indexOf(":");
    if (idx < 0) return { courseId: text, itemId: NaN };
    const coursePart = text.slice(0, idx);
    const itemPart = text.slice(idx + 1);
    return {
      courseId: coursePart === LOCAL_KEY || coursePart === RESOURCE_KEY ? coursePart : Number(coursePart),
      itemId: Number(itemPart),
    };
  }

  function bindAddModal() {
    $("#xb-add-btn")?.addEventListener("click", openAddModal);
    $$("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", closeAddModal);
    });
    $("#xb-add-ok")?.addEventListener("click", confirmAddCourses);
    $("#xb-resource-type")?.addEventListener("change", (e) => setResourceType(e.target.value));
    $("#xb-local-resource-type")?.addEventListener("change", (e) => setResourceType(e.target.value));
    $$("[data-add-tab]").forEach((btn) => {
      btn.addEventListener("click", () => setAddTab(btn.dataset.addTab));
    });

    $("#xb-local-open-pick")?.addEventListener("click", () => {
      if (addResourceType === "paper") {
        openHwModal(RESOURCE_KEY);
        return;
      }
      if (addResourceType === "courseware") {
        openCwModal(RESOURCE_KEY);
        return;
      }
    });

    $("#xb-local-selected-resources")?.addEventListener("click", (e) => {
      const removeHw = e.target.closest("[data-remove-hw]");
      if (removeHw) {
        const { courseId, itemId } = parseAttachKey(removeHw.dataset.removeHw);
        hwByCourse[courseId] = (hwByCourse[courseId] || []).filter((id) => id !== itemId);
        renderLocalResourceList();
        renderSelectedCourses();
        return;
      }
      const removeCw = e.target.closest("[data-remove-cw]");
      if (removeCw) {
        const { courseId, itemId } = parseAttachKey(removeCw.dataset.removeCw);
        cwByCourse[courseId] = (cwByCourse[courseId] || []).filter((id) => id !== itemId);
        renderLocalResourceList();
        renderSelectedCourses();
        return;
      }
      const editHw = e.target.closest("[data-edit-hw]");
      if (editHw) {
        activateNameInput(`[data-hw-name-input="${editHw.dataset.editHw}"]`);
        return;
      }
      const editCw = e.target.closest("[data-edit-cw]");
      if (editCw) {
        activateNameInput(`[data-cw-name-input="${editCw.dataset.editCw}"]`);
      }
    });
    $("#xb-local-selected-resources")?.addEventListener("blur", (e) => {
      const hwInput = e.target.closest("[data-hw-name-input]");
      if (hwInput) {
        saveHwName(hwInput);
        return;
      }
      const cwInput = e.target.closest("[data-cw-name-input]");
      if (cwInput) saveCwName(cwInput);
    }, true);
    $("#xb-local-selected-resources")?.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      const hwInput = e.target.closest("[data-hw-name-input]");
      if (hwInput) {
        e.preventDefault();
        saveHwName(hwInput);
        return;
      }
      const cwInput = e.target.closest("[data-cw-name-input]");
      if (cwInput) {
        e.preventDefault();
        saveCwName(cwInput);
      }
    });

    $("#xb-local-upload")?.addEventListener("click", () => {
      // 唤起系统文件选择框（本机选文件）
      $("#xb-local-file-input")?.click();
    });
    $("#xb-local-file-input")?.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      setLocalFile(file.name);
      const nameInput = $("#xb-local-name");
      if (nameInput && !nameInput.value.trim()) {
        const fallback = addResourceType === "courseware" ? "未命名课件" : "自适应视频";
        nameInput.value = file.name.replace(/\.[^.]+$/, "") || fallback;
        updateLocalNameCount();
      }
      e.target.value = "";
    });
    $("#xb-local-file-remove")?.addEventListener("click", () => setLocalFile(""));
    $("#xb-local-name")?.addEventListener("input", updateLocalNameCount);
    $("#xb-local-add-hw")?.addEventListener("click", () => openHwModal(LOCAL_KEY));
    $("#xb-local-add-cw")?.addEventListener("click", () => openCwModal(LOCAL_KEY));

    $("#xb-add-panel-local")?.addEventListener("click", (e) => {
      const removeHw = e.target.closest("[data-remove-hw]");
      if (removeHw) {
        const { courseId, itemId } = parseAttachKey(removeHw.dataset.removeHw);
        hwByCourse[courseId] = (hwByCourse[courseId] || []).filter((id) => id !== itemId);
        renderLocalAttaches();
        return;
      }
      const removeCw = e.target.closest("[data-remove-cw]");
      if (removeCw) {
        const { courseId, itemId } = parseAttachKey(removeCw.dataset.removeCw);
        cwByCourse[courseId] = (cwByCourse[courseId] || []).filter((id) => id !== itemId);
        renderLocalAttaches();
        return;
      }
      const editHw = e.target.closest("[data-edit-hw]");
      if (editHw) {
        activateNameInput(`[data-hw-name-input="${editHw.dataset.editHw}"]`);
        return;
      }
      const editCw = e.target.closest("[data-edit-cw]");
      if (editCw) activateNameInput(`[data-cw-name-input="${editCw.dataset.editCw}"]`);
    });
  }

  const PICK_COURSES = [
    "第1讲：函数的概念与三种表示方法",
    "第2讲：正比例函数与一次函数的概念辨析",
    "第3讲：一次函数的图象绘制方法",
    "第4讲：一次函数的增减性与图象性质",
    "第5讲：一次函数图象与系数k、b的关系",
    "第6讲：待定系数法求一次函数解析式",
    "第7讲：一次函数解析式的典型例题精讲",
    "第8讲：一次函数在实际生活中的应用",
    "第9讲：一次函数综合题型与解题技巧",
  ];

  const pickState = {
    selected: new Set([0]),
    confirmed: [],
  };

  function openPickModal() {
    const modal = $("#xb-pick-modal");
    if (!modal) return;
    if (pickState.confirmed.length) {
      pickState.selected = new Set(pickState.confirmed);
    } else if (!pickState.selected.size) {
      pickState.selected = new Set(defaultPickVideoIds());
    }
    applyAttachModalStack(modal);
    modal.hidden = false;
    modal.classList.add("is-open");
    renderPickList();
  }

  function closePickModal() {
    const modal = $("#xb-pick-modal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function confirmPick() {
    pickState.confirmed = [...pickState.selected].sort((a, b) => a - b);
    renderSelectedCourses();
    closePickModal();
  }

  const FILE_ICON = `<svg class="xb-course-card__icon" viewBox="0 0 18 18" aria-hidden="true">
    <rect x="3" y="2" width="12" height="14" rx="1.5" fill="#f5c16c"/>
    <rect x="5" y="5" width="8" height="1.4" rx="0.5" fill="#fff"/>
    <rect x="5" y="8" width="6" height="1.4" rx="0.5" fill="#fff"/>
    <path d="M11 2l4 4h-2.5A1.5 1.5 0 0 1 11 4.5V2z" fill="#e0a84a"/>
  </svg>`;

  const HW_ICON = `<span class="xb-attach-badge xb-attach-badge--hw" aria-hidden="true">
    <svg width="14" height="16" viewBox="0 0 14 16"><rect x="1" y="1" width="12" height="14" rx="1.5" fill="#e8f5e9" stroke="#52c41a"/><path d="M4 5h6M4 8h6M4 11h4" stroke="#52c41a" stroke-width="1.2"/></svg>
    <i>试卷</i>
  </span>`;

  const CW_ICON = `<span class="xb-attach-badge xb-attach-badge--cw" aria-hidden="true">
    <svg width="14" height="16" viewBox="0 0 14 16"><rect x="1" y="1" width="12" height="14" rx="1.5" fill="#fff7e6" stroke="#fa8c16"/><path d="M4 5h6M4 8h6M4 11h4" stroke="#fa8c16" stroke-width="1.2"/></svg>
    <i>课件</i>
  </span>`;

  const EDIT_ICON = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none">
    <path d="M8.6 2.4l3 3L4.5 12H1.5v-3L8.6 2.4z" stroke="currentColor" stroke-width="1.2" fill="none"/>
  </svg>`;

  const DEL_ICON = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none">
    <path d="M2.5 4h9M5.2 4V2.8h3.6V4M3.6 4l.5 8h5.8l.5-8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>
  </svg>`;

  // courseId -> homework / courseware ids
  const hwByCourse = {};
  const cwByCourse = {};

  function escapeAttr(text) {
    return String(text).replace(/"/g, "&quot;");
  }

  function renderHwRows(courseId) {
    const ids = hwByCourse[courseId] || [];
    if (!ids.length) return "";
    return ids
      .map((hwId) => {
        const paper = HW_PAPERS[hwId];
        if (!paper) return "";
        return `<div class="xb-attach-row">
          ${HW_ICON}
          <input
            class="xb-course-card__name"
            type="text"
            value="${escapeAttr(paper.name)}"
            data-hw-name-input="${courseId}:${hwId}"
            readonly
          />
          <div class="xb-course-card__ops">
            <button type="button" data-edit-hw="${courseId}:${hwId}" aria-label="编辑">${EDIT_ICON}</button>
            <button type="button" data-remove-hw="${courseId}:${hwId}" aria-label="删除">${DEL_ICON}</button>
          </div>
        </div>`;
      })
      .join("");
  }

  function renderCwRows(courseId) {
    const ids = cwByCourse[courseId] || [];
    if (!ids.length) return "";
    return ids
      .map((cwId) => {
        const item = CW_ITEMS[cwId];
        if (!item) return "";
        return `<div class="xb-attach-row">
          ${CW_ICON}
          <input
            class="xb-course-card__name"
            type="text"
            value="${escapeAttr(item.name)}"
            data-cw-name-input="${courseId}:${cwId}"
            readonly
          />
          <div class="xb-course-card__ops">
            <button type="button" data-edit-cw="${courseId}:${cwId}" aria-label="编辑">${EDIT_ICON}</button>
            <button type="button" data-remove-cw="${courseId}:${cwId}" aria-label="删除">${DEL_ICON}</button>
          </div>
        </div>`;
      })
      .join("");
  }

  function renderSelectedCourses() {
    const wrap = $("#xb-selected-courses");
    if (!wrap) return;
    if (addResourceType === "paper") {
      wrap.innerHTML = renderHwRows(RESOURCE_KEY);
      return;
    }
    if (addResourceType === "courseware") {
      wrap.innerHTML = renderCwRows(RESOURCE_KEY);
      return;
    }
    wrap.innerHTML = pickState.confirmed
      .map((id) => {
        const name = PICK_COURSES[id];
        return `<div class="xb-course-card" data-course-id="${id}">
          <div class="xb-course-card__title">
            ${FILE_ICON}
            <input
              class="xb-course-card__name"
              type="text"
              value="${escapeAttr(name)}"
              data-name-input="${id}"
              readonly
            />
            <div class="xb-course-card__ops">
              <button type="button" data-edit-course="${id}" aria-label="编辑">${EDIT_ICON}</button>
              <button type="button" data-remove-course="${id}" aria-label="删除">${DEL_ICON}</button>
            </div>
          </div>
          <div class="xb-course-card__body">
            <div class="xb-course-card__meta">
              <span>配套试卷:</span>
              <button type="button" class="xb-link-add" data-add-homework="${id}">
                <span class="xb-link-add__plus">+</span>
                添加
              </button>
            </div>
            ${renderHwRows(id)}
            <div class="xb-course-card__meta">
              <span>配套课件:</span>
              <button type="button" class="xb-link-add" data-add-courseware="${id}">
                <span class="xb-link-add__plus">+</span>
                添加
              </button>
            </div>
            ${renderCwRows(id)}
          </div>
        </div>`;
      })
      .join("");
  }

  function activateNameInput(selector) {
    const input = $(selector);
    if (!input) return;
    input.readOnly = false;
    input.classList.add("is-editing");
    input.focus();
    input.select();
  }

  function saveCourseName(input) {
    if (!input || input.readOnly) return;
    const id = Number(input.dataset.nameInput);
    const next = input.value.trim() || PICK_COURSES[id];
    PICK_COURSES[id] = next;
    input.value = next;
    input.readOnly = true;
    input.classList.remove("is-editing");
  }

  function saveHwName(input) {
    if (!input || input.readOnly) return;
    const key = input.dataset.hwNameInput || "";
    const hwId = Number(key.split(":")[1]);
    const paper = HW_PAPERS[hwId];
    if (!paper) return;
    const next = input.value.trim() || paper.name;
    paper.name = next;
    input.value = next;
    input.readOnly = true;
    input.classList.remove("is-editing");
  }

  function saveCwName(input) {
    if (!input || input.readOnly) return;
    const key = input.dataset.cwNameInput || "";
    const cwId = Number(key.split(":")[1]);
    const item = CW_ITEMS[cwId];
    if (!item) return;
    const next = input.value.trim() || item.name;
    item.name = next;
    input.value = next;
    input.readOnly = true;
    input.classList.remove("is-editing");
  }

  function filteredPickCourses() {
    const keyword = ($("#xb-pick-search")?.value || "").trim().toLowerCase();
    return PICK_COURSES.map((name, index) => ({ name, index })).filter((item) =>
      item.name.toLowerCase().includes(keyword)
    );
  }

  function renderPickList() {
    const list = $("#xb-pick-list");
    const chosen = $("#xb-pick-chosen");
    const count = $("#xb-pick-count");
    const checkAll = $("#xb-pick-all");
    if (!list || !chosen || !count) return;

    const items = filteredPickCourses();
    list.innerHTML = items
      .map(
        (item) => `
      <li>
        <label class="xb-pick__item">
          <input type="checkbox" data-pick-id="${item.index}" ${
          pickState.selected.has(item.index) ? "checked" : ""
        } />
          <span>${item.name}</span>
        </label>
      </li>`
      )
      .join("");

    const selectedItems = PICK_COURSES.map((name, index) => ({ name, index })).filter((item) =>
      pickState.selected.has(item.index)
    );
    count.textContent = `已选择 (${selectedItems.length})`;
    chosen.innerHTML = selectedItems
      .map(
        (item) => `
      <li class="xb-pick__chip">
        <span>${item.name}</span>
        <button type="button" class="xb-pick__remove" data-remove-id="${item.index}" aria-label="移除">×</button>
      </li>`
      )
      .join("");

    if (checkAll) {
      const visibleIds = items.map((item) => item.index);
      const checkedVisible = visibleIds.filter((id) => pickState.selected.has(id)).length;
      checkAll.checked = visibleIds.length > 0 && checkedVisible === visibleIds.length;
      checkAll.indeterminate = checkedVisible > 0 && checkedVisible < visibleIds.length;
    }
  }

  function bindPickModal() {
    $("#xb-open-pick")?.addEventListener("click", () => {
      if (addResourceType === "paper") {
        openHwModal(RESOURCE_KEY);
        return;
      }
      if (addResourceType === "courseware") {
        openCwModal(RESOURCE_KEY);
        return;
      }
      openPickModal();
    });
    $$("[data-close-pick]").forEach((el) => {
      el.addEventListener("click", closePickModal);
    });
    $("#xb-pick-ok")?.addEventListener("click", confirmPick);

    $("#xb-pick-search")?.addEventListener("input", renderPickList);
    $(".xb-pick__search-btn")?.addEventListener("click", renderPickList);

    $("#xb-pick-all")?.addEventListener("change", (e) => {
      const checked = e.target.checked;
      filteredPickCourses().forEach((item) => {
        if (checked) pickState.selected.add(item.index);
        else pickState.selected.delete(item.index);
      });
      renderPickList();
    });

    $("#xb-pick-clear")?.addEventListener("click", () => {
      pickState.selected.clear();
      renderPickList();
    });

    $("#xb-pick-list")?.addEventListener("change", (e) => {
      const input = e.target.closest("[data-pick-id]");
      if (!input) return;
      const id = Number(input.dataset.pickId);
      if (input.checked) pickState.selected.add(id);
      else pickState.selected.delete(id);
      renderPickList();
    });

    $("#xb-pick-chosen")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove-id]");
      if (!btn) return;
      pickState.selected.delete(Number(btn.dataset.removeId));
      renderPickList();
    });

    $("#xb-selected-courses")?.addEventListener("click", (e) => {
      const hwBtn = e.target.closest("[data-add-homework]");
      if (hwBtn) {
        openHwModal(Number(hwBtn.dataset.addHomework));
        return;
      }
      const cwBtn = e.target.closest("[data-add-courseware]");
      if (cwBtn) {
        openCwModal(Number(cwBtn.dataset.addCourseware));
        return;
      }
      const removeHw = e.target.closest("[data-remove-hw]");
      if (removeHw) {
        const { courseId, itemId } = parseAttachKey(removeHw.dataset.removeHw);
        hwByCourse[courseId] = (hwByCourse[courseId] || []).filter((id) => id !== itemId);
        renderSelectedCourses();
        return;
      }
      const removeCw = e.target.closest("[data-remove-cw]");
      if (removeCw) {
        const { courseId, itemId } = parseAttachKey(removeCw.dataset.removeCw);
        cwByCourse[courseId] = (cwByCourse[courseId] || []).filter((id) => id !== itemId);
        renderSelectedCourses();
        return;
      }
      const editHw = e.target.closest("[data-edit-hw]");
      if (editHw) {
        activateNameInput(`[data-hw-name-input="${editHw.dataset.editHw}"]`);
        return;
      }
      const editCw = e.target.closest("[data-edit-cw]");
      if (editCw) {
        activateNameInput(`[data-cw-name-input="${editCw.dataset.editCw}"]`);
        return;
      }
      const removeBtn = e.target.closest("[data-remove-course]");
      if (removeBtn) {
        const id = Number(removeBtn.dataset.removeCourse);
        pickState.confirmed = pickState.confirmed.filter((item) => item !== id);
        pickState.selected.delete(id);
        delete hwByCourse[id];
        delete cwByCourse[id];
        renderSelectedCourses();
        return;
      }
      const editBtn = e.target.closest("[data-edit-course]");
      if (editBtn) {
        activateNameInput(`[data-name-input="${editBtn.dataset.editCourse}"]`);
      }
    });

    $("#xb-selected-courses")?.addEventListener("blur", (e) => {
      const courseInput = e.target.closest("[data-name-input]");
      if (courseInput) {
        saveCourseName(courseInput);
        return;
      }
      const hwInput = e.target.closest("[data-hw-name-input]");
      if (hwInput) {
        saveHwName(hwInput);
        return;
      }
      const cwInput = e.target.closest("[data-cw-name-input]");
      if (cwInput) saveCwName(cwInput);
    }, true);

    $("#xb-selected-courses")?.addEventListener("keydown", (e) => {
      const input = e.target.closest("[data-name-input], [data-hw-name-input], [data-cw-name-input]");
      if (!input || input.readOnly) return;
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      }
    });
  }

  const HW_PAPERS = [
    { subject: "数学", name: "第1课时：函数的概念与表示方法——基础巩固练习", author: "蒋雯", type: "普通试卷", subjective: "有", handwriting: "无", cite: 0 },
    { subject: "数学", name: "第2课时：一次函数与正比例函数——基础达标测试", author: "蒋雯", type: "普通试卷", subjective: "有", handwriting: "无", cite: 0 },
    { subject: "数学", name: "第3课时：一次函数的图象——专项巩固练习", author: "蒋雯", type: "普通试卷", subjective: "有", handwriting: "有", cite: 0 },
    { subject: "数学", name: "第4课时：一次函数的性质——知识应用测试", author: "蒋雯", type: "普通试卷", subjective: "有", handwriting: "无", cite: 0 },
    { subject: "数学", name: "第5课时：一次函数图象与系数的关系——专项提升练习", author: "蒋雯", type: "普通试卷", subjective: "有", handwriting: "有", cite: 0 },
    { subject: "数学", name: "第6课时：待定系数法求一次函数解析式——方法巩固练习", author: "蒋雯", type: "普通试卷", subjective: "有", handwriting: "无", cite: 0 },
    { subject: "数学", name: "第7课时：一次函数解析式的综合应用——能力提升测试", author: "蒋雯", type: "普通试卷", subjective: "有", handwriting: "有", cite: 0 },
    { subject: "数学", name: "第8课时：一次函数与实际问题——应用专项练习", author: "蒋雯", type: "普通试卷", subjective: "有", handwriting: "无", cite: 0 },
    { subject: "数学", name: "第9课时：一次函数综合应用与拓展——单元综合测试", author: "蒋雯", type: "普通试卷", subjective: "有", handwriting: "有", cite: 0 },
  ];

  const hwState = {
    mode: "add", // add | list
    courseId: null,
    listRowId: null,
    selected: new Set([0]),
  };

  function resolveHwSelectedIds(homeworks) {
    const selected = new Set();
    (homeworks || []).forEach((hw) => {
      if (typeof hw.paperIndex === "number") {
        selected.add(hw.paperIndex);
        return;
      }
      const idx = HW_PAPERS.findIndex((paper) => paper.name === hw.name);
      if (idx >= 0) selected.add(idx);
    });
    return selected;
  }

  function defaultAttachPickIds(catalog) {
    if (!catalog?.length) return [];
    // 教务排课从资源库选视频后，配套试卷/课件默认勾选第 2 条
    if (addModalSource === "jwAddCourse" && catalog.length > 1) return [1];
    return [0];
  }

  function openHwModal(courseId) {
    const modal = $("#xb-hw-modal");
    if (!modal) return;
    hwState.mode = "add";
    hwState.courseId = courseId;
    hwState.listRowId = null;
    const existed = hwByCourse[courseId] || [];
    hwState.selected = new Set(existed.length ? existed : defaultAttachPickIds(HW_PAPERS));
    renderHwTable();
    applyAttachModalStack(modal);
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function openHwModalForList(rowId) {
    const modal = $("#xb-hw-modal");
    const row = courseList.find((item) => item.id === rowId);
    if (!modal || !row) return;
    hwState.mode = "list";
    hwState.courseId = null;
    hwState.listRowId = rowId;
    hwState.selected = resolveHwSelectedIds(row.homeworks);
    renderHwTable();
    modal.classList.remove("is-above-jw");
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function openHwModalForJwPick() {
    const modal = $("#xb-hw-modal");
    if (!modal) return;
    hwState.mode = "jwPick";
    hwState.courseId = null;
    hwState.listRowId = null;
    hwState.selected = new Set(
      addCourseSelected.size ? [...addCourseSelected] : HW_PAPERS.length ? [0] : []
    );
    renderHwTable();
    modal.classList.add("is-above-jw");
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeHwModal() {
    const modal = $("#xb-hw-modal");
    if (!modal) return;
    hwState.mode = "add";
    hwState.listRowId = null;
    modal.classList.remove("is-open");
    modal.classList.remove("is-above-jw");
    modal.hidden = true;
  }

  function applyJwPickSelection(selectedSet) {
    addCourseSelected.clear();
    [...selectedSet]
      .sort((a, b) => a - b)
      .forEach((id) => {
        if (addCourseSelected.size >= ADD_COURSE_MAX) return;
        addCourseSelected.add(id);
      });
    renderAddCoursePicker();
  }

  function confirmHw() {
    if (hwState.mode === "list") {
      const row = courseList.find((item) => item.id === hwState.listRowId);
      if (row) {
        row.homeworks = [...hwState.selected].sort((a, b) => a - b).map((hwId) => ({
          key: `hw-list-${row.id}-${hwId}-${Date.now()}`,
          paperIndex: hwId,
          name: HW_PAPERS[hwId]?.name || "未命名试卷",
        }));
        row.updatedAt = nowText();
      }
      closeHwModal();
      refreshCourseViews();
      return;
    }
    if (hwState.mode === "jwPick") {
      applyJwPickSelection(hwState.selected);
      closeHwModal();
      showToast(addCourseSelected.size ? "已选择试卷" : "未选择试卷");
      return;
    }
    const courseId = hwState.courseId;
    if (courseId == null) {
      closeHwModal();
      return;
    }
    hwByCourse[courseId] = [...hwState.selected].sort((a, b) => a - b);
    if (courseId === LOCAL_KEY) renderLocalAttaches();
    else {
      renderSelectedCourses();
      renderLocalResourceList();
    }
    closeHwModal();
  }

  function filteredHwPapers() {
    const keyword = ($("#xb-hw-search")?.value || "").trim().toLowerCase();
    return HW_PAPERS.map((item, index) => ({ ...item, index })).filter((item) =>
      item.name.toLowerCase().includes(keyword)
    );
  }

  function renderHwTable() {
    const tbody = $("#xb-hw-tbody");
    if (!tbody) return;
    const items = filteredHwPapers();
    tbody.innerHTML = items
      .map(
        (item) => `<tr>
        <td class="col-pick">
          <input type="checkbox" class="xb-check" data-hw-id="${item.index}" ${
          hwState.selected.has(item.index) ? "checked" : ""
        } />
        </td>
        <td>${item.subject}</td>
        <td>${item.name}</td>
        <td>${item.author}</td>
        <td>${item.type}</td>
        <td>${item.subjective}</td>
        <td>${item.handwriting}</td>
        <td>${item.cite}</td>
        <td><button type="button" class="xb-link-preview">预览</button></td>
      </tr>`
      )
      .join("");
  }

  function bindHwModal() {
    $$("[data-close-hw]").forEach((el) => {
      el.addEventListener("click", closeHwModal);
    });
    $("#xb-hw-ok")?.addEventListener("click", confirmHw);
    $("#xb-hw-query")?.addEventListener("click", renderHwTable);
    $("#xb-hw-search")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        renderHwTable();
      }
    });
    $("#xb-hw-tbody")?.addEventListener("change", (e) => {
      const input = e.target.closest("[data-hw-id]");
      if (!input) return;
      const id = Number(input.dataset.hwId);
      if (input.checked) hwState.selected.add(id);
      else hwState.selected.delete(id);
    });
  }

  const CW_ITEMS = [
    {
      subject: "初中数学",
      name: "第1课时：函数的概念与表示方法",
      author: "蒋雯",
      docType: "文档",
      cite: 0,
      previewUrl: "./assets/courseware/yi-ci-hanshu-ke1.pdf",
      fileUrl: "./assets/courseware/yi-ci-hanshu-ke1.ppt",
    },
    { subject: "初中数学", name: "第2课时：一次函数与正比例函数", author: "蒋雯", docType: "文档", cite: 0 },
    { subject: "初中数学", name: "第3课时：一次函数的图象", author: "蒋雯", docType: "文档", cite: 0 },
    { subject: "初中数学", name: "第4课时：一次函数的性质", author: "蒋雯", docType: "文档", cite: 0 },
    { subject: "初中数学", name: "第5课时：一次函数图象与系数的关系", author: "蒋雯", docType: "文档", cite: 0 },
    { subject: "初中数学", name: "第6课时：用待定系数法求一次函数解析式", author: "蒋雯", docType: "文档", cite: 0 },
    { subject: "初中数学", name: "第7课时：一次函数解析式的综合应用", author: "蒋雯", docType: "文档", cite: 0 },
    { subject: "初中数学", name: "第8课时：一次函数与实际问题", author: "蒋雯", docType: "文档", cite: 0 },
    { subject: "初中数学", name: "第9课时：一次函数综合应用与拓展", author: "蒋雯", docType: "文档", cite: 0 },
  ];

  const cwState = {
    mode: "add", // add | list
    courseId: null,
    listRowId: null,
    selected: new Set([0]),
  };

  function resolveCwSelectedIds(coursewares) {
    const selected = new Set();
    (coursewares || []).forEach((cw) => {
      if (typeof cw.cwIndex === "number") {
        selected.add(cw.cwIndex);
        return;
      }
      const idx = CW_ITEMS.findIndex((item) => item.name === cw.name);
      if (idx >= 0) selected.add(idx);
    });
    return selected;
  }

  function openCwModal(courseId) {
    const modal = $("#xb-cw-modal");
    if (!modal) return;
    cwState.mode = "add";
    cwState.courseId = courseId;
    cwState.listRowId = null;
    const existed = cwByCourse[courseId] || [];
    cwState.selected = new Set(existed.length ? existed : defaultAttachPickIds(CW_ITEMS));
    renderCwTable();
    applyAttachModalStack(modal);
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function openCwModalForList(rowId) {
    const modal = $("#xb-cw-modal");
    const row = courseList.find((item) => item.id === rowId);
    if (!modal || !row) return;
    cwState.mode = "list";
    cwState.courseId = null;
    cwState.listRowId = rowId;
    cwState.selected = resolveCwSelectedIds(row.coursewares);
    renderCwTable();
    modal.classList.remove("is-above-jw");
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function openCwModalForJwPick() {
    const modal = $("#xb-cw-modal");
    if (!modal) return;
    cwState.mode = "jwPick";
    cwState.courseId = null;
    cwState.listRowId = null;
    cwState.selected = new Set(
      addCourseSelected.size ? [...addCourseSelected] : CW_ITEMS.length ? [0] : []
    );
    renderCwTable();
    modal.classList.add("is-above-jw");
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeCwModal() {
    const modal = $("#xb-cw-modal");
    if (!modal) return;
    cwState.mode = "add";
    cwState.listRowId = null;
    modal.classList.remove("is-open");
    modal.classList.remove("is-above-jw");
    modal.hidden = true;
  }

  function confirmCw() {
    if (cwState.mode === "list") {
      const row = courseList.find((item) => item.id === cwState.listRowId);
      if (row) {
        row.coursewares = [...cwState.selected].sort((a, b) => a - b).map((cwId) => ({
          key: `cw-list-${row.id}-${cwId}-${Date.now()}`,
          cwIndex: cwId,
          name: CW_ITEMS[cwId]?.name || "未命名课件",
        }));
        row.updatedAt = nowText();
      }
      closeCwModal();
      refreshCourseViews();
      return;
    }
    if (cwState.mode === "jwPick") {
      applyJwPickSelection(cwState.selected);
      closeCwModal();
      showToast(addCourseSelected.size ? "已选择课件" : "未选择课件");
      return;
    }
    const courseId = cwState.courseId;
    if (courseId == null) {
      closeCwModal();
      return;
    }
    cwByCourse[courseId] = [...cwState.selected].sort((a, b) => a - b);
    if (courseId === LOCAL_KEY) renderLocalAttaches();
    else {
      renderSelectedCourses();
      renderLocalResourceList();
    }
    closeCwModal();
  }

  function filteredCwItems() {
    const keyword = ($("#xb-cw-search")?.value || "").trim().toLowerCase();
    return CW_ITEMS.map((item, index) => ({ ...item, index })).filter((item) =>
      item.name.toLowerCase().includes(keyword)
    );
  }

  function renderCwTable() {
    const tbody = $("#xb-cw-tbody");
    if (!tbody) return;
    const items = filteredCwItems();
    tbody.innerHTML = items
      .map(
        (item) => `<tr>
        <td class="col-pick">
          <input type="checkbox" class="xb-check" data-cw-id="${item.index}" ${
          cwState.selected.has(item.index) ? "checked" : ""
        } />
        </td>
        <td>${item.subject}</td>
        <td>${item.name}</td>
        <td>${item.author}</td>
        <td>${item.docType}</td>
        <td>${item.cite}</td>
        <td>
          <button type="button" class="xb-link-preview" data-cw-preview="${item.index}">预览</button>
          <button type="button" class="xb-link-preview" style="margin-left:8px" data-cw-download="${item.index}">下载</button>
        </td>
      </tr>`
      )
      .join("");
  }

  let pendingDeleteRowId = null;

  function openDelModal(rowId) {
    const modal = $("#xb-del-modal");
    if (!modal) return;
    pendingDeleteRowId = rowId;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeDelModal() {
    const modal = $("#xb-del-modal");
    if (!modal) return;
    pendingDeleteRowId = null;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function confirmDeleteRow() {
    if (pendingDeleteRowId == null) {
      closeDelModal();
      return;
    }
    const idx = courseList.findIndex((item) => item.id === pendingDeleteRowId);
    if (idx >= 0) courseList.splice(idx, 1);
    closeDelModal();
    refreshCourseViews();
    showToast("删除成功");
  }

  function bindDelModal() {
    $$("[data-close-del]").forEach((el) => {
      el.addEventListener("click", closeDelModal);
    });
    $("#xb-del-ok")?.addEventListener("click", confirmDeleteRow);
  }

  let pendingManageDeleteId = null;

  function openManageDelModal(rowId) {
    const modal = $("#jw-manage-del-modal");
    if (!modal) return;
    pendingManageDeleteId = rowId;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeManageDelModal() {
    const modal = $("#jw-manage-del-modal");
    if (!modal) return;
    pendingManageDeleteId = null;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function confirmManageDelete() {
    if (pendingManageDeleteId == null) {
      closeManageDelModal();
      return;
    }
    const idx = manageCourseList.findIndex((item) => item.id === pendingManageDeleteId);
    if (idx >= 0) manageCourseList.splice(idx, 1);
    closeManageDelModal();
    renderManageTable();
    showToast("已删除");
  }

  function bindManageDelModal() {
    $$("[data-close-manage-del]").forEach((el) => {
      el.addEventListener("click", closeManageDelModal);
    });
    bindManageControl("jw-manage-del-ok", "click", confirmManageDelete);
  }

  const MANAGE_OFF_SKIP_KEY = "xb-proto-v085-off-skip";
  let pendingManageOffId = null;

  function shouldSkipManageOffModal() {
    try {
      return localStorage.getItem(MANAGE_OFF_SKIP_KEY) === "1";
    } catch {
      return false;
    }
  }

  function setSkipManageOffModal(skip) {
    try {
      if (skip) localStorage.setItem(MANAGE_OFF_SKIP_KEY, "1");
      else localStorage.removeItem(MANAGE_OFF_SKIP_KEY);
    } catch {
      /* ignore */
    }
  }

  function applyCourseOffShelf(rowId) {
    const row = manageCourseList.find((item) => item.id === rowId);
    if (!row) return;
    row.status = "off";
    renderManageTable();
    showToast("已下架");
    schedulePersist();
  }

  function openManageOffModal(rowId) {
    if (shouldSkipManageOffModal()) {
      applyCourseOffShelf(rowId);
      return;
    }
    const modal = $("#jw-manage-off-modal");
    if (!modal) return;
    pendingManageOffId = rowId;
    const skip = $("#jw-manage-off-skip");
    if (skip) skip.checked = false;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeManageOffModal() {
    const modal = $("#jw-manage-off-modal");
    if (!modal) return;
    pendingManageOffId = null;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function confirmManageOff() {
    if (pendingManageOffId == null) {
      closeManageOffModal();
      return;
    }
    const skip = $("#jw-manage-off-skip");
    if (skip?.checked) setSkipManageOffModal(true);
    const id = pendingManageOffId;
    closeManageOffModal();
    applyCourseOffShelf(id);
  }

  function bindManageOffModal() {
    $$("[data-close-manage-off]").forEach((el) => {
      el.addEventListener("click", closeManageOffModal);
    });
    bindManageControl("jw-manage-off-ok", "click", confirmManageOff);
  }

  function openPublishNowModal() {
    if (scheduleMode === "edit" && !scheduleDirty) return;
    const modal = $("#jw-publish-now-modal");
    if (!modal) return;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closePublishNowModal() {
    const modal = $("#jw-publish-now-modal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function confirmPublishNow() {
    if (scheduleMode === "edit") {
      if (!scheduleDirty || editingPublishId == null) {
        closePublishNowModal();
        return;
      }
      const row = manageCourseList.find((item) => item.id === editingPublishId);
      if (row) {
        row[courseUnitsKey(row)] = snapshotUnitsForCourse();
        const lessonCount = getCourseUnits(row).reduce(
          (n, unit) => n + (unit.lessons?.length || 0),
          0
        );
        if (lessonCount > 0) row.lessons = lessonCount;
      }
      closePublishNowModal();
      scheduleDirty = false;
      publishMode = "create";
      scheduleMode = "create";
      editingPublishId = null;
      setGradeSubjectLocked(false);
      applyScheduleModeUI();
      renderManageTable();
      showToast("发布成功");
      setJiaowuNav("manage");
      schedulePersist();
      return;
    }

    const data = collectPublishForm();
    const today = new Date();
    const p = (n) => String(n).padStart(2, "0");
    const publishedAt = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;
    const units = snapshotUnitsForCourse();
    const lessonCount = countScheduleResources(units);
    const published = {
      ...data,
      source: data.source || "jw",
      status: "on",
      learners: data.learners ?? 0,
      publishedAt,
      scheduleUnits: units,
    };
    if (lessonCount > 0) published.lessons = lessonCount;
    if (editingPublishId != null) {
      const row = manageCourseList.find((item) => item.id === editingPublishId);
      if (row) assignCourseEdit(row, published);
    } else {
      manageCourseList.unshift({
        id: manageListSeq++,
        ...published,
      });
    }
    editingPublishId = null;
    publishMode = "create";
    scheduleMode = "create";
    scheduleDirty = false;
    setGradeSubjectLocked(false);
    applyScheduleModeUI();
    closePublishNowModal();
    renderManageTable();
    showToast("发布成功");
    setJiaowuNav("manage");
  }

  function bindPublishNowModal() {
    $$("[data-close-publish-now]").forEach((el) => {
      el.addEventListener("click", closePublishNowModal);
    });
    bindManageControl("jw-publish-now-ok", "click", confirmPublishNow);
  }

  let pendingSubmitRowId = null;

  function openSubmitModal(rowId) {
    const modal = $("#xb-submit-modal");
    if (!modal) return;
    pendingSubmitRowId = rowId;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeSubmitModal() {
    const modal = $("#xb-submit-modal");
    if (!modal) return;
    pendingSubmitRowId = null;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function confirmSubmitRow() {
    if (pendingSubmitRowId == null) {
      closeSubmitModal();
      return;
    }
    const row = courseList.find((item) => item.id === pendingSubmitRowId);
    if (row) {
      row.status = "reviewing";
      row.action = "移动";
      row.updatedAt = nowText();
    }
    closeSubmitModal();
    refreshCourseViews();
    showToast("提交成功");
  }

  let pendingWithdrawRowId = null;

  function openWithdrawModal(rowId) {
    const modal = $("#xb-withdraw-modal");
    if (!modal) return;
    pendingWithdrawRowId = rowId;
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeWithdrawModal() {
    const modal = $("#xb-withdraw-modal");
    if (!modal) return;
    pendingWithdrawRowId = null;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function confirmWithdrawRow() {
    if (pendingWithdrawRowId == null) {
      closeWithdrawModal();
      return;
    }
    const row = courseList.find((item) => item.id === pendingWithdrawRowId);
    if (row) {
      row.status = "making";
      row.action = "制作";
      row.updatedAt = nowText();
    }
    closeWithdrawModal();
    refreshCourseViews();
    showToast("已撤回");
  }

  function bindWithdrawModal() {
    $$("[data-close-withdraw]").forEach((el) => {
      el.addEventListener("click", closeWithdrawModal);
    });
    $("#xb-withdraw-ok")?.addEventListener("click", confirmWithdrawRow);
  }

  function formatAuditTime(timeText) {
    const raw = String(timeText || "").trim();
    const parts = raw.split(/\s+/);
    if (parts.length >= 2) return `${parts[0]}\n${parts[1]}`;
    return raw;
  }

  function openAuditModal(rowId) {
    const modal = $("#xb-audit-modal");
    const tbody = $("#xb-audit-tbody");
    const row = courseList.find((item) => item.id === rowId);
    if (!modal || !tbody) return;
    const records = (row && row.auditRecords) || [];
    if (!records.length) {
      tbody.innerHTML = `<tr><td colspan="4"><div class="xb-audit-empty">暂无审核记录</div></td></tr>`;
    } else {
      tbody.innerHTML = records
        .map((item) => {
          const pass = item.result === "pass";
          return `<tr>
            <td><div class="xb-audit-time">${escapeAttr(formatAuditTime(item.time))}</div></td>
            <td>${escapeAttr(item.reviewer || "-")}</td>
            <td>${escapeAttr(item.opinion || "无")}</td>
            <td><span class="xb-audit-tag ${pass ? "xb-audit-tag--pass" : "xb-audit-tag--reject"}">${
              pass ? "通过" : "不通过"
            }</span></td>
          </tr>`;
        })
        .join("");
    }
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeAuditModal() {
    const modal = $("#xb-audit-modal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function bindAuditModal() {
    $$("[data-close-audit]").forEach((el) => {
      el.addEventListener("click", closeAuditModal);
    });
  }

  let pendingReviewRowId = null;

  function openReviewModal(rowId) {
    const modal = $("#jw-review-modal");
    if (!modal) return;
    pendingReviewRowId = rowId;
    const pass = modal.querySelector('input[name="jw-review-result"][value="pass"]');
    if (pass) pass.checked = true;
    const opinion = $("#jw-review-opinion");
    if (opinion) opinion.value = "";
    const count = $("#jw-review-count");
    if (count) count.textContent = "0 / 200";
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeReviewModal() {
    const modal = $("#jw-review-modal");
    if (!modal) return;
    pendingReviewRowId = null;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function confirmReviewRow() {
    if (pendingReviewRowId == null) {
      closeReviewModal();
      return;
    }
    const result =
      document.querySelector('input[name="jw-review-result"]:checked')?.value || "pass";
    const opinion = ($("#jw-review-opinion")?.value || "").trim() || "无";
    const row = courseList.find((item) => item.id === pendingReviewRowId);
    if (row) {
      const passed = result === "pass";
      row.status = passed ? "passed" : "rejected";
      row.action = passed ? "移动" : "制作";
      row.audit = passed ? opinion === "无" ? "无" : opinion : opinion;
      row.updatedAt = nowText();
      if (!row.auditRecords) row.auditRecords = [];
      row.auditRecords.unshift({
        time: row.updatedAt,
        reviewer: "蒋雯",
        opinion: row.audit,
        result: passed ? "pass" : "reject",
      });
    }
    closeReviewModal();
    refreshCourseViews();
    showToast(result === "pass" ? "审核通过" : "已驳回");
  }

  function bindReviewModal() {
    $$("[data-close-review]").forEach((el) => {
      el.addEventListener("click", closeReviewModal);
    });
    bindManageControl("jw-review-ok", "click", confirmReviewRow);
    bindManageControl("jw-review-opinion", "input", (e) => {
      const count = $("#jw-review-count");
      if (count) count.textContent = `${e.target.value.length} / 200`;
    });
  }

  function bindJiaowuLib() {
    $$("[data-jw-nav]").forEach((btn) => {
      btn.addEventListener("click", () => setJiaowuNav(btn.dataset.jwNav));
    });
    bindTcPlace();
    bindManageControl("jw-add-btn", "click", openAddModal);
    bindManageControl("jw-add-group-btn", "click", () => {
      $("#xb-add-group-btn")?.click();
    });
    bindManageControl("jw-check-all", "change", () => {
      const checked = $("#jw-check-all").checked;
      $$("#jw-course-tbody .xb-check").forEach((c) => {
        c.checked = checked;
      });
      syncJiaowuChecks();
    });
    bindManageControl("jw-move-btn", "click", () => {
      const ids = $$("#jw-course-tbody tr")
        .filter((tr) => tr.querySelector(".xb-check")?.checked)
        .map((tr) => Number(tr.dataset.rowId));
      if (ids.length) openMoveModal(ids);
    });
    bindManageControl("jw-group-tags", "click", (e) => {
      const btn = e.target.closest("[data-jw-group-filter]");
      if (!btn) return;
      activeGroupFilter = btn.dataset.jwGroupFilter;
      renderGroupTags();
    });

    document.getElementById("pc-jiaowu-lib")?.addEventListener("click", (e) => {
      if (e.target.closest("[data-close-tdata-detail]")) {
        closeTeacherDataDetail();
        return;
      }
      const dimBtn = e.target.closest("[data-tdata-dim]");
      if (dimBtn) {
        teacherDataDim = dimBtn.dataset.tdataDim === "subject" ? "subject" : "teacher";
        closeTeacherDataDetail();
        renderTeacherDataPage();
        return;
      }
      const detailBtn = e.target.closest("[data-tdata-detail]");
      if (detailBtn) {
        openTeacherDataDetail(detailBtn.dataset.tdataDetail || "");
      }
    });
    document.getElementById("jw-tdata-subject")?.addEventListener("change", (e) => {
      teacherDataSubject = e.target.value || "";
      renderTeacherDataBySubject();
    });
    document.getElementById("jw-tdata-query")?.addEventListener("click", () => applyTeacherDataDateRange());
    document.getElementById("jw-tdata-reset")?.addEventListener("click", () => applyTeacherDataDateRange(true));
    ["jw-tdata-date-start", "jw-tdata-date-end"].forEach((id) => {
      document.getElementById(id)?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          applyTeacherDataDateRange();
        }
      });
    });
    document.querySelectorAll("[data-jw-manage-source]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setJwManageSourceTab(btn.dataset.jwManageSource || "jw");
      });
    });
    bindManageControl("jw-view-data-btn", "click", () => {
      if ($("#jw-view-data-btn")?.disabled) return;
      const ids = getSelectedManageCourseIds();
      if (ids.length < 2) return;
      openMultiLearnDataPage(ids);
    });
    bindManageControl("jw-manage-check-all", "change", () => {
      const checked = $("#jw-manage-check-all").checked;
      $$("#jw-manage-tbody .xb-check").forEach((c) => {
        c.checked = checked;
      });
      syncManageChecks();
    });
    document.querySelectorAll("#jw-manage-tbody, #tc-manage-tbody").forEach((manageTbody) => {
    manageTbody.addEventListener("change", (e) => {
      if (e.target.matches(".xb-check")) syncManageChecks();
    });
    manageTbody?.addEventListener("click", (e) => {
      const moreBtn = e.target.closest("[data-manage-more]");
      if (moreBtn) {
        e.stopPropagation();
        const menu = moreBtn.parentElement?.querySelector(".jw-manage-more__menu");
        const open = menu && !menu.hidden;
        $$(".jw-manage-more__menu").forEach((m) => {
          m.hidden = true;
        });
        if (menu) menu.hidden = open;
        return;
      }
      const op = e.target.closest("[data-manage-op]");
      if (op) {
        $$(".jw-manage-more__menu").forEach((m) => {
          m.hidden = true;
        });
        const tr = op.closest("tr");
        const rowId = Number(tr?.dataset.manageId);
        const row = manageCourseList.find((item) => item.id === rowId);
        const action = op.dataset.manageOp;
        if (action === "继续编辑" && row) {
          openPublishPage(row);
          return;
        }
        if (action === "排课" && row) {
          openScheduleEdit(row);
          return;
        }
        if (action === "学习名单" && row) {
          openLearnersPage(row);
          return;
        }
        if (action === "学习数据" && row) {
          openLearnDataPage(row);
          return;
        }
        if (action === "修改" && row) {
          openModifyBasic(row);
          return;
        }
        if (action === "删除" && row) {
          if (manageScope === "tc" && isTeacherNamedPack(row)) return;
          openManageDelModal(rowId);
          return;
        }
        if (action === "下架" && row) {
          if (manageScope === "tc" && isTeacherNamedPack(row)) return;
          openManageOffModal(rowId);
          return;
        }
        showToast(`${action}（原型示意）`);
      }
    });
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".jw-manage-more")) {
        $$(".jw-manage-more__menu").forEach((m) => {
          m.hidden = true;
        });
      }
    });

    const tbody = $("#jw-course-tbody");
    if (!tbody) return;
    tbody.addEventListener("change", (e) => {
      if (e.target.matches(".xb-check")) syncJiaowuChecks();
    });
    tbody.addEventListener("click", (e) => {
      const addHw = e.target.closest("[data-list-add-hw]");
      if (addHw) {
        openHwModalForList(Number(addHw.dataset.listAddHw));
        return;
      }
      const addCw = e.target.closest("[data-list-add-cw]");
      if (addCw) {
        openCwModalForList(Number(addCw.dataset.listAddCw));
        return;
      }
      const submitBtn = e.target.closest("[data-submit-row]");
      if (submitBtn) {
        e.stopPropagation();
        closeAllOpMenus();
        openSubmitModal(Number(submitBtn.dataset.submitRow));
        return;
      }
      const menuItem = e.target.closest("[data-op-item]");
      if (menuItem) {
        e.stopPropagation();
        const action = menuItem.dataset.opItem;
        const rowIdFromTr = menuItem.closest("tr")?.dataset.rowId;
        const delRowId = menuItem.dataset.delRow || rowIdFromTr;
        const moveRowId = menuItem.dataset.moveRow;
        const editRowId = menuItem.dataset.editRow;
        const withdrawRowId = menuItem.dataset.withdrawRow;
        const auditRowId = menuItem.dataset.auditRow;
        closeAllOpMenus();
        if (action === "删除" && delRowId != null && delRowId !== "") openDelModal(Number(delRowId));
        if (action === "移动" && moveRowId) openMoveModal([Number(moveRowId)]);
        if (action === "编辑" && editRowId) openEditModal(Number(editRowId));
        if (action === "撤回" && withdrawRowId) openWithdrawModal(Number(withdrawRowId));
        if (action === "审核记录" && auditRowId) openAuditModal(Number(auditRowId));
        return;
      }
      const reviewBtn = e.target.closest("[data-jw-review]");
      if (reviewBtn) {
        openReviewModal(Number(reviewBtn.dataset.jwReview));
        return;
      }
      const rowMove = e.target.closest("[data-row-move]");
      if (rowMove) {
        openMoveModal([Number(rowMove.dataset.rowMove)]);
        return;
      }
      const caret = e.target.closest("[data-op-caret]");
      if (caret) {
        e.stopPropagation();
        const op = caret.closest(".xb-op");
        const menu = op?.querySelector(".xb-op-menu");
        const willOpen = menu && menu.hidden;
        closeAllOpMenus();
        if (menu && willOpen) {
          menu.hidden = false;
          caret.setAttribute("aria-expanded", "true");
          op.classList.add("is-open");
        }
        return;
      }
      const editHw = e.target.closest("[data-list-edit-hw]");
      if (editHw) {
        activateNameInput(`[data-list-hw-name="${editHw.dataset.listEditHw}"]`);
        return;
      }
      const editCw = e.target.closest("[data-list-edit-cw]");
      if (editCw) {
        activateNameInput(`[data-list-cw-name="${editCw.dataset.listEditCw}"]`);
        return;
      }
      const removeHw = e.target.closest("[data-list-remove-hw]");
      if (removeHw) {
        const [rowId, key] = removeHw.dataset.listRemoveHw.split(":");
        const row = courseList.find((item) => String(item.id) === rowId);
        if (row) {
          row.homeworks = (row.homeworks || []).filter((hw) => hw.key !== key);
          refreshCourseViews();
        }
        return;
      }
      const removeCw = e.target.closest("[data-list-remove-cw]");
      if (removeCw) {
        const [rowId, key] = removeCw.dataset.listRemoveCw.split(":");
        const row = courseList.find((item) => String(item.id) === rowId);
        if (row) {
          row.coursewares = (row.coursewares || []).filter((cw) => cw.key !== key);
          refreshCourseViews();
        }
        return;
      }
      const hwName = e.target.closest("[data-list-hw-name]");
      if (hwName && hwName.readOnly) {
        openExternalUrl(PREVIEW.paper);
        return;
      }
      const cwName = e.target.closest("[data-list-cw-name]");
      if (cwName && cwName.readOnly) {
        const [rowId, key] = String(cwName.dataset.listCwName || "").split(":");
        const row = courseList.find((item) => String(item.id) === rowId);
        const cw = (row?.coursewares || []).find((item) => item.key === key);
        openExternalUrl(getCwPreviewUrl(cw));
      }
    });
  }

  function bindSubmitModal() {
    $$("[data-close-submit]").forEach((el) => {
      el.addEventListener("click", closeSubmitModal);
    });
    $("#xb-submit-ok")?.addEventListener("click", confirmSubmitRow);
  }

  const lessonGroups = ["函数", "有理数"];
  let activeGroupFilter = "全部";
  let pendingMoveRowIds = [];

  function renderGroupTags() {
    const tags = ["全部", ...lessonGroups];
    const html = tags
      .map(
        (name) =>
          `<button type="button" class="xb-btn xb-btn--tag${
            name === activeGroupFilter ? " is-active" : ""
          }" data-group-filter="${escapeAttr(name)}">${escapeAttr(name)}</button>`
      )
      .join("");
    const wrap = $("#xb-group-tags");
    if (wrap) wrap.innerHTML = html;
    const jwWrap = $("#jw-group-tags");
    if (jwWrap) {
      jwWrap.innerHTML = tags
        .map(
          (name) =>
            `<button type="button" class="xb-btn xb-btn--tag${
              name === activeGroupFilter ? " is-active" : ""
            }" data-jw-group-filter="${escapeAttr(name)}">${escapeAttr(name)}</button>`
        )
        .join("");
    }
  }

  function fillMoveGroupSelect() {
    const select = $("#xb-move-group");
    if (!select) return;
    select.innerHTML =
      `<option value="" selected disabled>请选择新的分组</option>` +
      lessonGroups.map((name) => `<option value="${escapeAttr(name)}">${escapeAttr(name)}</option>`).join("");
  }

  function openMoveModal(rowIds) {
    const modal = $("#xb-move-modal");
    if (!modal) return;
    if (!lessonGroups.length) {
      window.alert("请先在上方「资源分组」中添加分组");
      return;
    }
    pendingMoveRowIds = rowIds || [];
    fillMoveGroupSelect();
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeMoveModal() {
    const modal = $("#xb-move-modal");
    if (!modal) return;
    pendingMoveRowIds = [];
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  let toastTimer = null;

  function showToast(message, type) {
    const toast = $("#xb-toast");
    if (!toast) return;
    toast.classList.toggle("xb-toast--warn", type === "warn");
    if (type === "warn") {
      toast.innerHTML = `<span class="xb-toast__icon" aria-hidden="true">!</span><span>${escapeAttr(
        message
      )}</span>`;
    } else {
      toast.textContent = message;
    }
    toast.hidden = false;
    requestAnimationFrame(() => toast.classList.add("is-show"));
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("is-show");
      setTimeout(() => {
        toast.hidden = true;
        toast.classList.remove("xb-toast--warn");
        toast.textContent = "";
      }, 200);
    }, 1800);
  }

  function confirmMove() {
    const select = $("#xb-move-group");
    const groupName = select?.value;
    if (!groupName) {
      window.alert("请选择新的分组");
      return;
    }
    pendingMoveRowIds.forEach((id) => {
      const row = courseList.find((item) => item.id === id);
      if (row) row.groupName = groupName;
    });
    closeMoveModal();
    refreshCourseViews();
    showToast("移动成功");
  }

  let pendingEditRowId = null;

  function fillEditGroupSelect(selected) {
    const select = $("#xb-edit-group");
    if (!select) return;
    select.innerHTML =
      `<option value="" ${selected ? "" : "selected"} disabled>请选择新的分组</option>` +
      lessonGroups
        .map(
          (name) =>
            `<option value="${escapeAttr(name)}"${
              name === selected ? " selected" : ""
            }>${escapeAttr(name)}</option>`
        )
        .join("");
  }

  function syncEditNameCount() {
    const input = $("#xb-edit-name");
    const count = $("#xb-edit-count");
    if (!input || !count) return;
    count.textContent = `${input.value.length} / 50`;
  }

  function openEditModal(rowId) {
    const modal = $("#xb-edit-modal");
    const row = courseList.find((item) => item.id === rowId);
    if (!modal || !row) return;
    pendingEditRowId = rowId;
    const nameInput = $("#xb-edit-name");
    const subjectSelect = $("#xb-edit-subject");
    if (nameInput) nameInput.value = row.videoName || "";
    if (subjectSelect) {
      const stage = row.stageSubject || "小学语文";
      const hasOption = [...subjectSelect.options].some((opt) => opt.value === stage || opt.text === stage);
      if (!hasOption) {
        const opt = document.createElement("option");
        opt.value = stage;
        opt.textContent = stage;
        subjectSelect.appendChild(opt);
      }
      subjectSelect.value = stage;
    }
    fillEditGroupSelect(row.groupName || "");
    syncEditNameCount();
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeEditModal() {
    const modal = $("#xb-edit-modal");
    if (!modal) return;
    pendingEditRowId = null;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function confirmEdit() {
    const row = courseList.find((item) => item.id === pendingEditRowId);
    if (!row) {
      closeEditModal();
      return;
    }
    const name = ($("#xb-edit-name")?.value || "").trim();
    if (!name) {
      window.alert("请输入单课名称");
      return;
    }
    row.videoName = name.slice(0, 50);
    row.stageSubject = $("#xb-edit-subject")?.value || row.stageSubject;
    const subjectText = row.stageSubject || "";
    row.subject = subjectText.replace(/^(小学|初中|高中)/, "") || row.subject;
    const group = $("#xb-edit-group")?.value || "";
    if (group) row.groupName = group;
    row.updatedAt = nowText();
    closeEditModal();
    refreshCourseViews();
  }

  function bindEditModal() {
    $$("[data-close-edit]").forEach((el) => {
      el.addEventListener("click", closeEditModal);
    });
    $("#xb-edit-ok")?.addEventListener("click", confirmEdit);
    $("#xb-edit-name")?.addEventListener("input", syncEditNameCount);
  }

  function bindGroupAndMove() {
    renderGroupTags();

    $("#xb-add-group-btn")?.addEventListener("click", () => {
      const name = (window.prompt("请输入分组名称") || "").trim();
      if (!name) return;
      if (name === "全部") {
        window.alert("分组名称不能为「全部」");
        return;
      }
      if (lessonGroups.includes(name)) {
        window.alert("该分组已存在");
        return;
      }
      lessonGroups.push(name);
      activeGroupFilter = name;
      renderGroupTags();
    });

    $("#xb-group-tags")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-group-filter]");
      if (!btn) return;
      activeGroupFilter = btn.dataset.groupFilter;
      renderGroupTags();
    });

    $("#xb-move-btn")?.addEventListener("click", () => {
      if ($("#xb-move-btn")?.disabled) return;
      const ids = $$("#xb-course-tbody tr")
        .filter((tr) => tr.querySelector(".xb-check")?.checked)
        .map((tr) => Number(tr.dataset.rowId))
        .filter(Boolean);
      if (!ids.length) return;
      openMoveModal(ids);
    });

    $$("[data-close-move]").forEach((el) => {
      el.addEventListener("click", closeMoveModal);
    });
    $("#xb-move-ok")?.addEventListener("click", confirmMove);
  }

  function bindCwModal() {
    $$("[data-close-cw]").forEach((el) => {
      el.addEventListener("click", closeCwModal);
    });
    $("#xb-cw-ok")?.addEventListener("click", confirmCw);
    $("#xb-cw-query")?.addEventListener("click", renderCwTable);
    $("#xb-cw-search")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        renderCwTable();
      }
    });
    $("#xb-cw-tbody")?.addEventListener("change", (e) => {
      const input = e.target.closest("[data-cw-id]");
      if (!input) return;
      const id = Number(input.dataset.cwId);
      if (input.checked) cwState.selected.add(id);
      else cwState.selected.delete(id);
    });
    $("#xb-cw-tbody")?.addEventListener("click", (e) => {
      const previewBtn = e.target.closest("[data-cw-preview]");
      if (previewBtn) {
        openExternalUrl(getCwPreviewUrl(Number(previewBtn.dataset.cwPreview)));
        return;
      }
      const downloadBtn = e.target.closest("[data-cw-download]");
      if (downloadBtn) {
        const a = document.createElement("a");
        a.href = getCwDownloadUrl(Number(downloadBtn.dataset.cwDownload));
        a.download = "";
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    });
  }

  function restoreFromSaved(saved) {
    if (!saved) return null;
    state.terminal = saved.terminal || state.terminal;
    state.role = saved.role || state.role;
    state.pcPage = saved.pcPage || state.pcPage;
    state.padPage = saved.padPage || state.padPage;
    if (saved.protoMode === "proto" || saved.protoMode === "flow") {
      state.protoMode = saved.protoMode;
    } else {
      // 旧缓存无该字段：按产品页恢复，避免刷新又回到流程图
      state.protoMode = "proto";
    }
    if (saved.padXbSubject && PAD_XB_SUBJECTS.includes(saved.padXbSubject)) {
      padXbSubject = saved.padXbSubject;
    }
    if (saved.padXbGrade && PAD_XB_GRADES.includes(saved.padXbGrade)) {
      padXbGrade = saved.padXbGrade;
    }
    if (saved.padXbResourceSource === "teacher" || saved.padXbResourceSource === "school") {
      padXbResourceSource = saved.padXbResourceSource;
    } else if (saved.padXbCourseId && !String(saved.padXbCourseId).startsWith("tch-") && !String(saved.padXbCourseId).startsWith("tpub-")) {
      padXbResourceSource = "school";
    }
    if (saved.padXbCourseId) padXbCourseId = saved.padXbCourseId;
    if (saved.padXbTeacherInboxId) padXbTeacherInboxId = saved.padXbTeacherInboxId;
    if (saved.padXbPlaceDirId) padXbPlaceDirId = saved.padXbPlaceDirId;
    padXbFromTeacherInbox = !!saved.padXbFromTeacherInbox;
    padXbStandalonePlay = !!saved.padXbStandalonePlay;
    if (saved.padXbCourseScheme === "a" || saved.padXbCourseScheme === "b" || saved.padXbCourseScheme === "c") {
      padXbCourseScheme = saved.padXbCourseScheme;
    }
    if (saved.padXbBFocusId) padXbBFocusId = saved.padXbBFocusId;
    if (Number.isFinite(Number(saved.padXbHwStep))) {
      padXbHwStep = Math.max(0, Math.min(Number(saved.padXbHwStep), PAD_XB_HW_STEPS.length - 1));
    }
    if (saved.padXbHwStatus && PAD_XB_HW_CARD[saved.padXbHwStatus]) {
      padXbHwStatus = saved.padXbHwStatus;
    }
    if (saved.jwNav && saved.jwNav !== "lib") state.jwNav = saved.jwNav;
    if (saved.tcNav && saved.tcNav !== "lib" && saved.tcNav !== "place") state.tcNav = saved.tcNav;
    state.publishStep = saved.publishStep || state.publishStep;
    if (Array.isArray(saved.manageCourseList) && saved.manageCourseList.length) {
      manageCourseList.length = 0;
      manageCourseList.push(
        ...saved.manageCourseList
          .map((saved) => ({ ...saved, ...(TEACHER_SEED_PATCHES[saved.title] || {}) }))
          .map((row) => ({
            ...row,
            title: MANAGE_SEED_TITLE_RENAMES[row.title] || row.title,
            jwTitle: row.jwTitle || JW_SEED_TITLES[row.id],
            source: row.source === "teacher" ? "teacher" : row.source || "jw",
            scheduleUnits: isLegacyDemoUnits(row.scheduleUnits) ? undefined : row.scheduleUnits,
          }))
          .filter((row) => !isTeacherNameDirectory(row))
      );
    }
    if (saved.manageListSeq) manageListSeq = saved.manageListSeq;
    if (saved.jwManageSourceTab === "teacher" || saved.jwManageSourceTab === "jw") {
      jwManageSourceTab = saved.jwManageSourceTab;
    }
    if (Array.isArray(saved.scheduleUnits)) {
      scheduleUnits.length = 0;
      scheduleUnits.push(
        ...saved.scheduleUnits.map((unit) => ({
          ...unit,
          editing: false,
          lessons: Array.isArray(unit.lessons) ? unit.lessons : [],
        }))
      );
    }
    if (saved.scheduleUnitSeq) scheduleUnitSeq = saved.scheduleUnitSeq;
    // 可选视频库以代码种子为准，不从旧缓存整表覆盖（避免演示名称被盖回）
    if (saved.editingPublishId != null) editingPublishId = saved.editingPublishId;
    if (saved.publishMode === "modify" || saved.publishMode === "create") {
      publishMode = saved.publishMode;
    }
    if (saved.scheduleMode === "edit" || saved.scheduleMode === "create") {
      scheduleMode = saved.scheduleMode;
    }
    scheduleDirty = !!saved.scheduleDirty;
    if (saved.learnersCourseId != null) learnersCourseId = saved.learnersCourseId;
    if (saved.learnDataCourseId != null) learnDataCourseId = saved.learnDataCourseId;
    if (Array.isArray(saved.learnDataCourseIds) && saved.learnDataCourseIds.length) {
      learnDataCourseIds = saved.learnDataCourseIds.map(Number).filter((id) => Number.isFinite(id));
    } else if (learnDataCourseId != null) {
      learnDataCourseIds = [learnDataCourseId];
    }
    if (saved.learnersByCourse && typeof saved.learnersByCourse === "object") {
      Object.keys(learnersByCourse).forEach((key) => {
        delete learnersByCourse[key];
      });
      Object.entries(saved.learnersByCourse).forEach(([key, list]) => {
        learnersByCourse[key] = Array.isArray(list) ? list : [];
      });
    }
    if (saved.removedLearnersByCourse && typeof saved.removedLearnersByCourse === "object") {
      Object.keys(removedLearnersByCourse).forEach((key) => {
        delete removedLearnersByCourse[key];
      });
      Object.entries(saved.removedLearnersByCourse).forEach(([key, list]) => {
        removedLearnersByCourse[key] = Array.isArray(list) ? list : [];
      });
    }
    if (saved.devicesByCourse && typeof saved.devicesByCourse === "object") {
      Object.keys(devicesByCourse).forEach((key) => {
        delete devicesByCourse[key];
      });
      Object.entries(saved.devicesByCourse).forEach(([key, list]) => {
        devicesByCourse[key] = Array.isArray(list) ? list : [];
      });
    }
    if (saved.removedDevicesByCourse && typeof saved.removedDevicesByCourse === "object") {
      Object.keys(removedDevicesByCourse).forEach((key) => {
        delete removedDevicesByCourse[key];
      });
      Object.entries(saved.removedDevicesByCourse).forEach(([key, list]) => {
        removedDevicesByCourse[key] = Array.isArray(list) ? list : [];
      });
    }
    if (saved.learnersMaintainModeByCourse && typeof saved.learnersMaintainModeByCourse === "object") {
      Object.keys(learnersMaintainModeByCourse).forEach((key) => {
        delete learnersMaintainModeByCourse[key];
      });
      Object.entries(saved.learnersMaintainModeByCourse).forEach(([key, mode]) => {
        learnersMaintainModeByCourse[key] = normalizeLearnersMaintainFlags(mode);
      });
    }
    // 单条资源的分享结果只在当次停留里保留，刷新后回到未分享，方便重复查看分享页
    resShareMarks = { school: false, leke: false, region: false, xiaoben: false };
    renderResShareTags();
    return saved;
  }

  bind();
  const saved = restoreFromSaved(loadProtoState());
  setTerminal(state.terminal);
  $$(".pc-role-panel").forEach((panel) => {
    panel.hidden = panel.dataset.role !== state.role;
  });
  $$(".role-menu__item[data-role]").forEach((item) => {
    item.classList.toggle("is-current", item.dataset.role === state.role);
  });
  updateDiffNotes();
  if (state.pcPage === "module") openPcModule();
  else if (state.pcPage === "add-resource") openAddResource();
  else if (state.pcPage === "my-resources") openMyResources();
  else showPcHome();
  restorePadView();
  manageScope = state.role === "teacher" ? "tc" : "jw";
  if (saved?.publishForm) applyPublishSnapshot(saved.publishForm);
  applyScheduleModeUI();
  refreshCourseViews();
  const activeManageNav = manageScope === "tc" ? state.tcNav : state.jwNav;
  if (activeManageNav === "learners" || activeManageNav === "learners-import") {
    renderLearnersTable();
  }
  if (activeManageNav === "learn-data") {
    renderLearnDataPage();
  }
  // 默认进 PC 教师端首页；刷新保留上次页；主动点「流程」才看业务流程图；?proto=1 强制回教师首页入口
  const wantProto =
    typeof location !== "undefined" &&
    /(?:\?|&)proto=1(?:&|$)/.test(location.search || "");
  if (wantProto || !saved) {
    enterProductPrototype();
  } else if (state.protoMode === "flow") {
    setProtoMode("flow");
    setProtoMarkersHidden(true);
  } else {
    setProtoMode("proto");
    setProtoMarkersHidden(true);
  }
  persistReady = true;
  schedulePersist();
})();
