/** 教师端 · 我的资源库。增量：分享到拓展学习。 */
const teacherMyResourcesRegistry = {
  registryId: "teacher-my-resources",
  pageName: "教师端 · 我的资源库",
  route: "pc-teacher-my-resources",
  module: "教师端 / 我的资源",
  description: "只覆盖分享到拓展学习。原资源库的搜索、分组、添加、加入资料袋不在本表。",
  sourceDecisionFile: "docs/prd-workflow/decisions/teacher-my-resources.decision.md",
  relatedFiles: ["prototype/index.html", "prototype/js/app.js"],
  requirements: [
    {
      id: "MYRES-001",
      title: "分享",
      sourceType: "代码事实 + 拟定方案",
      objectType: "按钮",
      objectName: "分享",
      module: "教师端 / 我的资源",
      pageName: "教师端 · 我的资源库",
      route: "pc-teacher-my-resources",
      anchorId: "myres.share",
      anchorStatus: "implemented",
      activate: [{ type: "openDialog", target: "更多操作中的分享" }],
      logicSections: [
        {
          title: "谁可以分享",
          items: [
            "备课包、微课、试卷、课件的「更多操作」里都有「分享」。",
            "分享去向保留原来的校本资源库、乐课资源库，并增加拓展学习。",
          ],
        },
        {
          title: "什么时候不能分享到拓展学习",
          items: [
            "这条资源没有进入过拓展学习资源库时，可以分享到拓展学习。",
            "已经进入拓展学习资源库、但状态还不是审核通过时，不能选择拓展学习。去向旁显示「该资源尚未审核通过，不能分享到拓展学习」。",
            "拓展学习资源库中审核通过后，可以分享到拓展学习。",
          ],
        },
      ],
      acceptance: [
        "四种类型都能看到分享，去向里有拓展学习。",
        "未进入拓展学习资源库的资源可以勾选拓展学习。",
        "审核中、审核不通过、制作中的资源不能勾选拓展学习，并出现指定提示。",
        "审核通过的资源可以勾选拓展学习。",
      ],
      source: {
        decisionFile: "docs/prd-workflow/decisions/teacher-my-resources.decision.md",
        codeFiles: ["prototype/index.html"],
      },
    },
    {
      id: "MYRES-002",
      title: "分享至拓展学习",
      sourceType: "代码事实 + 拟定方案",
      objectType: "按钮",
      objectName: "分享至拓展学习",
      module: "教师端 / 我的资源",
      pageName: "教师端 · 我的资源库",
      route: "pc-teacher-my-resources",
      anchorId: "myres.share-xb",
      anchorStatus: "implemented",
      activate: [{ type: "openDialog", target: "资料袋使用后的分享至拓展学习" }],
      logicSections: [
        {
          title: "如何一起分享",
          items: [
            "资料袋中至少有一条资源时，点「使用」，中间页出现「分享至拓展学习」。备课、布置作业保持原来的去向。",
            "点「分享至拓展学习」后，把资料袋里当前选中的资源作为同一批，进入存放位置。",
          ],
        },
        {
          title: "有资源不能分享时",
          items: [
            "同一批里逐条按「分享」的审核条件判断。",
            "有一条不满足时，整批不进入存放位置。提示「以下资源尚未审核通过，不能分享到拓展学习：」，后面接这些资源的名称。",
          ],
        },
      ],
      acceptance: [
        "使用后能看到分享至拓展学习，备课和布置作业仍在。",
        "全部可分享时，进入同一个存放位置。",
        "有一条未审核通过时，不进入存放位置，并列出名称。",
      ],
      source: {
        decisionFile: "docs/prd-workflow/decisions/teacher-my-resources.decision.md",
        codeFiles: ["prototype/index.html"],
      },
    },
    {
      id: "MYRES-003",
      title: "单资源分享到拓展学习",
      sourceType: "代码事实 + 拟定方案",
      objectType: "弹窗",
      objectName: "拓展学习",
      module: "教师端 / 我的资源",
      pageName: "教师端 · 我的资源库",
      route: "pc-teacher-my-resources",
      anchorId: "myres.share-single",
      anchorStatus: "implemented",
      activate: [{ type: "openDialog", target: "单资源分享弹窗" }],
      logicSections: [
        {
          title: "存放位置",
          items: [
            "勾选「拓展学习」后，出现「拓展学习存放位置」。不勾选时不出现，也不要求选择。",
            "存放位置第一项是当前老师姓名的资源包，出现时默认选中。",
            "可以改选其他资源包，也可以新建资源包。",
            "新建的资源包，默认可学习的学生是该老师所教班级里已开通拓展学习的学生。",
          ],
        },
      ],
      acceptance: [
        "勾选拓展学习后能看到存放位置，且教师姓名资源包已选中。",
        "取消勾选后存放位置消失，确定不要求选择它。",
        "可以改选已有资源包，也可以新建。",
      ],
      source: {
        decisionFile: "docs/prd-workflow/decisions/teacher-my-resources.decision.md",
        codeFiles: ["prototype/index.html", "prototype/js/app.js"],
      },
    },
    {
      id: "MYRES-004",
      title: "多资源一起分享",
      sourceType: "拟定方案",
      objectType: "弹窗",
      objectName: "多资源分享",
      module: "教师端 / 我的资源",
      pageName: "教师端 · 我的资源库",
      route: "pc-teacher-my-resources",
      anchorId: "myres.share-multi",
      anchorStatus: "implemented",
      activate: [{ type: "openDialog", target: "多资源分享弹窗" }],
      logicSections: [
        {
          title: "存放位置",
          items: [
            "打开后没有「分享至」，直接是存放位置。",
            "默认选中当前老师姓名的资源包。",
            "这一批资源放进同一个位置。",
            "新建资源包时，默认可学习的学生范围与单资源分享相同。",
          ],
        },
      ],
      acceptance: [
        "打开多资源分享时，直接看到存放位置，教师姓名资源包已选中。",
        "页面上没有「默认资源包 / 指定资源包」。",
        "确定后，这一批都出现在所选的同一个资源包里。",
      ],
      source: {
        decisionFile: "docs/prd-workflow/decisions/teacher-my-resources.decision.md",
        codeFiles: ["prototype/index.html", "prototype/js/app.js"],
      },
    },
    {
      id: "MYRES-005",
      title: "确定",
      sourceType: "代码事实 + 拟定方案",
      objectType: "按钮",
      objectName: "确定",
      module: "教师端 / 我的资源",
      pageName: "教师端 · 我的资源库",
      route: "pc-teacher-my-resources",
      anchorId: "myres.share-ok",
      anchorStatus: "implemented",
      activate: [{ type: "openDialog", target: "分享弹窗的确定" }],
      logicSections: [
        {
          title: "什么时候能确定",
          items: [
            "需要选择存放位置、但当前没有选中任何资源包时，「确定」为灰色，不能点，不另外提示。",
            "单资源分享没有勾选拓展学习时，不要求选择拓展学习存放位置，按原来的分享确定。",
            "确定成功后关闭弹窗。分享到拓展学习的资源放进所选资源包，并记为已分享。",
          ],
        },
      ],
      acceptance: [
        "未选存放位置时，确定是灰色的，点了没有提示。",
        "只分享到校本资源库或乐课资源库时，不要求选择拓展学习存放位置。",
        "成功后弹窗关闭，资源出现在所选资源包中。",
      ],
      source: {
        decisionFile: "docs/prd-workflow/decisions/teacher-my-resources.decision.md",
        codeFiles: ["prototype/js/app.js"],
      },
    },
    {
      id: "MYRES-006",
      title: "拓展学习已分享",
      sourceType: "代码事实 + 拟定方案",
      objectType: "状态",
      objectName: "拓展学习已分享",
      module: "教师端 / 我的资源",
      pageName: "教师端 · 我的资源库",
      route: "pc-teacher-my-resources",
      anchorId: "myres.share-tag",
      anchorStatus: "implemented",
      activate: [{ type: "highlight", target: "资源卡片上的已分享标记" }],
      logicSections: [
        {
          title: "标记怎么出现",
          items: [
            "分享到拓展学习成功后，该资源卡片显示「拓展学习已分享」，只显示一个。",
            "再次分享到另一个资源包时，标记不新增第二个。原先资源包里的这份资源保留。",
            "「校本资源库已分享」「乐课已分享」仍按原来的分享结果单独显示。",
          ],
        },
      ],
      acceptance: [
        "第一次分享到拓展学习后出现一个「拓展学习已分享」。",
        "再分享到另一个包，标记仍是一个，两个包里都有这份资源。",
        "分享到校本资源库或乐课资源库时，各自的原有标记不受影响。",
      ],
      source: {
        decisionFile: "docs/prd-workflow/decisions/teacher-my-resources.decision.md",
        codeFiles: ["prototype/index.html", "prototype/js/app.js"],
      },
    },
    {
      id: "MYRES-007",
      title: "学生名单",
      sourceType: "代码事实 + 拟定方案",
      objectType: "按钮",
      objectName: "学生名单",
      module: "教师端 / 我的资源",
      pageName: "教师端 · 我的资源库",
      route: "pc-teacher-my-resources",
      anchorId: "myres.learners",
      anchorStatus: "implemented",
      activate: [{ type: "openDialog", target: "资源包上的学生名单" }],
      logicSections: [
        {
          title: "在本页能做什么",
          items: [
            "资源包上的学生名单按班级、分组和学生展示，和按学习对象分享使用同一种勾选方式。",
            "可以勾选整个班级、某个组，或单独勾选学生。未进组的学生直接显示在班级下。",
            "弹窗底部有【取消】【确定】；确定后保存勾选，取消不保存。",
          ],
        },
      ],
      acceptance: [
        "点学生名单能看到班级、组，以及没有进组的学生。",
        "勾选班级会选中该班全部分组和学生；勾选组只选中该组学生；学生可以单独勾选。",
        "底部有取消和确定按钮。",
      ],
      source: {
        decisionFile: "docs/prd-workflow/decisions/teacher-my-resources.decision.md",
        codeFiles: ["prototype/index.html"],
      },
    },
    {
      id: "MYRES-008",
      title: "教师姓名资源包",
      sourceType: "代码事实 + 拟定方案",
      objectType: "列表项",
      objectName: "教师姓名资源包",
      module: "教师端 / 我的资源",
      pageName: "教师端 · 我的资源库",
      route: "pc-teacher-my-resources",
      anchorId: "myres.teacher-pack",
      anchorStatus: "implemented",
      activate: [{ type: "openDialog", target: "分享存放位置中的教师姓名资源包" }],
      logicSections: [
        {
          title: "这个资源包的限制",
          items: [
            "每位老师有一个资源包，名称就是自己的姓名。分享时排在存放位置的第一项。",
            "不能修改名称，不能添加目录，不能删除。",
            "可以查看学习名单。",
          ],
        },
      ],
      acceptance: [
        "存放位置第一项是当前老师的姓名。",
        "这个资源包没有改名、添加目录、删除。",
        "可以打开学习名单。",
      ],
      source: {
        decisionFile: "docs/prd-workflow/decisions/teacher-my-resources.decision.md",
        codeFiles: ["prototype/js/app.js"],
      },
    },
  ],
  excludedDecisions: [
    { title: "原资源库能力", reason: "搜索、分组、类型、来源、添加资源、加入资料袋、设置属性、删除本次不重审。" },
    { title: "备课与布置作业", reason: "资料袋使用里的这两个去向保持原口径。" },
    { title: "方案切换", reason: "原型中的方案按钮只用于对照，不作为正式规则。" },
  ],
};
