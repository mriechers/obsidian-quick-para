var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};

// src/performance-profiler.js
var require_performance_profiler = __commonJS({
  "src/performance-profiler.js"(exports2, module2) {
    var PerformanceProfiler2 = class {
      constructor(options = {}) {
        var _a, _b;
        this.enabled = (_a = options.enabled) != null ? _a : false;
        this.slowThreshold = (_b = options.slowThreshold) != null ? _b : 200;
        this.reset();
      }
      reset() {
        this.timers = /* @__PURE__ */ new Map();
        this.stats = /* @__PURE__ */ new Map();
        this.counters = /* @__PURE__ */ new Map();
        this.sessionStart = Date.now();
        this.timerCounter = 0;
      }
      now() {
        if (typeof performance !== "undefined" && typeof performance.now === "function") {
          return performance.now();
        }
        return Date.now();
      }
      setEnabled(enabled) {
        if (this.enabled === enabled) {
          return;
        }
        this.enabled = enabled;
        if (enabled) {
          this.reset();
          console.info("[Quick PARA][Perf] Profiling enabled");
        } else {
          console.info("[Quick PARA][Perf] Profiling disabled");
        }
      }
      configure(options = {}) {
        if (typeof options.slowThreshold === "number" && !Number.isNaN(options.slowThreshold)) {
          this.slowThreshold = options.slowThreshold;
        }
      }
      start(label) {
        if (!this.enabled || !label) {
          return null;
        }
        const handle = `${label}:${this.timerCounter++}`;
        this.timers.set(handle, {
          label,
          start: this.now()
        });
        return handle;
      }
      end(handle, context = {}) {
        if (!this.enabled || !handle) {
          return null;
        }
        const timer = this.timers.get(handle);
        if (!timer) {
          return null;
        }
        const duration = this.now() - timer.start;
        this.timers.delete(handle);
        this.recordDuration(timer.label, duration, context);
        return duration;
      }
      async time(label, fn, contextBuilder) {
        if (typeof fn !== "function") {
          return null;
        }
        if (!this.enabled) {
          return fn();
        }
        const handle = this.start(label);
        try {
          return await fn();
        } finally {
          const context = typeof contextBuilder === "function" ? contextBuilder() : contextBuilder || {};
          this.end(handle, context);
        }
      }
      recordDuration(label, duration, context = {}) {
        if (!this.enabled || typeof duration !== "number") {
          return;
        }
        const stats = this.stats.get(label) || {
          count: 0,
          totalMs: 0,
          maxMs: 0,
          minMs: null,
          lastContext: null
        };
        stats.count += 1;
        stats.totalMs += duration;
        stats.maxMs = Math.max(stats.maxMs, duration);
        stats.minMs = stats.minMs === null ? duration : Math.min(stats.minMs, duration);
        stats.lastContext = context;
        this.stats.set(label, stats);
        const durationLabel = duration.toFixed(2);
        if (duration >= this.slowThreshold) {
          console.warn(`[Quick PARA][Perf] ${label} took ${durationLabel}ms`, context);
        } else {
          console.debug(`[Quick PARA][Perf] ${label}: ${durationLabel}ms`, context);
        }
      }
      increment(label) {
        if (!this.enabled || !label) {
          return;
        }
        const count = (this.counters.get(label) || 0) + 1;
        this.counters.set(label, count);
        return count;
      }
      summarize() {
        const stats = {};
        for (const [label, entry] of this.stats.entries()) {
          stats[label] = {
            count: entry.count,
            totalMs: Number(entry.totalMs.toFixed(2)),
            avgMs: entry.count ? Number((entry.totalMs / entry.count).toFixed(2)) : 0,
            maxMs: Number(entry.maxMs.toFixed(2)),
            minMs: entry.minMs === null ? null : Number(entry.minMs.toFixed(2))
          };
        }
        const counters = {};
        for (const [label, count] of this.counters.entries()) {
          counters[label] = count;
        }
        return {
          enabled: this.enabled,
          slowThreshold: this.slowThreshold,
          sessionStart: this.sessionStart,
          sessionDurationMs: Date.now() - this.sessionStart,
          stats,
          counters
        };
      }
      logSummary(reason = "manual") {
        if (!this.enabled) {
          console.info("[Quick PARA][Perf] Profiling disabled; no summary to log.");
          return null;
        }
        const summary = this.summarize();
        console.group(`[Quick PARA][Perf] Summary (${reason})`);
        console.info("Session duration (ms):", summary.sessionDurationMs);
        console.info("Slow threshold (ms):", summary.slowThreshold);
        console.info("Event counters:", summary.counters);
        console.info("Timing stats:", summary.stats);
        console.groupEnd();
        return summary;
      }
    };
    module2.exports = { PerformanceProfiler: PerformanceProfiler2 };
  }
});

// src/index.js
var { Plugin, Notice, Modal, PluginSettingTab, Setting } = require("obsidian");
var { PerformanceProfiler } = require_performance_profiler();
var DEFAULT_SETTINGS = {
  firstRun: true,
  paraFolders: {
    inbox: "0 - INBOX",
    projects: "1 - PROJECTS",
    areas: "2 - AREAS",
    resources: "3 - RESOURCES",
    archive: "4 - ARCHIVE"
  },
  templates: {
    autoDeployOnSetup: true,
    backupBeforeOverwrite: true
  },
  tagging: {
    propertyName: "para",
    // Locked - not user-configurable
    persistSubfolderTags: true
  },
  tasks: {
    autoCancelOnArchive: false,
    // Default: disabled for safety
    showCancellationNotices: true
    // Show feedback when auto-cancelling
  },
  diagnostics: {
    profilingEnabled: false,
    slowOperationThresholdMs: 200,
    logSummaryOnUnload: true
  },
  projectUpdates: {
    enabled: false,
    kanbanFile: "0 - INBOX/Project Dashboard.md",
    configs: []
  }
};
var DependencyManager = class {
  constructor(app) {
    this.app = app;
    this.requiredPlugins = {
      "templater-obsidian": {
        name: "Templater",
        description: "Required for template variable substitution",
        url: "https://github.com/SilentVoid13/Templater"
      },
      "obsidian-tasks-plugin": {
        name: "Tasks",
        description: "Required for task management",
        url: "https://github.com/obsidian-tasks-group/obsidian-tasks"
      }
    };
    this.optionalPlugins = {};
  }
  async checkDependencies() {
    const missing = [];
    const installed = [];
    for (const [pluginId, info] of Object.entries(this.requiredPlugins)) {
      if (this.isPluginEnabled(pluginId)) {
        installed.push(info.name);
      } else {
        missing.push({ ...info, pluginId, required: true });
      }
    }
    for (const [pluginId, info] of Object.entries(this.optionalPlugins)) {
      if (this.isPluginEnabled(pluginId)) {
        installed.push(info.name);
      } else {
        missing.push({ ...info, pluginId, required: false });
      }
    }
    return {
      allMet: missing.filter((p) => p.required).length === 0,
      installed,
      missing
    };
  }
  isPluginInstalled(pluginId) {
    return this.app.plugins.manifests[pluginId] !== void 0;
  }
  isPluginEnabled(pluginId) {
    return this.app.plugins.enabledPlugins.has(pluginId);
  }
  async showDependencyWarning(missing) {
    const modal = new DependencyWarningModal(this.app, missing);
    modal.open();
  }
};
var DependencyWarningModal = class extends Modal {
  constructor(app, missing) {
    super(app);
    this.missing = missing;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: "Plugin Dependencies" });
    const required = this.missing.filter((p) => p.required);
    const optional = this.missing.filter((p) => !p.required);
    if (required.length > 0) {
      contentEl.createEl("h3", { text: "Required Plugins (Missing)" });
      contentEl.createEl("p", {
        text: "These plugins are required for Quick PARA to function properly.",
        cls: "mod-warning"
      });
      const reqList = contentEl.createEl("ul");
      for (const plugin of required) {
        const li = reqList.createEl("li");
        li.createEl("strong", { text: plugin.name });
        li.appendText(`: ${plugin.description}`);
        li.createEl("br");
        li.createEl("a", { text: "Install", href: plugin.url });
      }
    }
    if (optional.length > 0) {
      contentEl.createEl("h3", { text: "Optional Plugins (Missing)" });
      contentEl.createEl("p", {
        text: "These plugins enhance Quick PARA but are not required."
      });
      const optList = contentEl.createEl("ul");
      for (const plugin of optional) {
        const li = optList.createEl("li");
        li.createEl("strong", { text: plugin.name });
        li.appendText(`: ${plugin.description}`);
        li.createEl("br");
        li.createEl("a", { text: "Install", href: plugin.url });
      }
    }
    if (this.missing.length === 0) {
      contentEl.createEl("p", { text: "All dependencies are installed!" });
    }
    const buttonContainer = contentEl.createEl("div", { cls: "modal-button-container" });
    const closeButton = buttonContainer.createEl("button", { text: "Close" });
    closeButton.addEventListener("click", () => this.close());
  }
  onClose() {
    const { contentEl } = this;
    contentEl.empty();
  }
};
var ProvisioningManager = class {
  constructor(app, settings) {
    this.app = app;
    this.settings = settings;
  }
  async detectExistingStructure() {
    const detected = {};
    const folders = this.app.vault.getAllLoadedFiles().filter((f) => f.children !== void 0);
    for (const [location, folderName] of Object.entries(this.settings.paraFolders)) {
      const exists = folders.some((f) => f.path === folderName);
      detected[location] = { exists, path: folderName };
    }
    return detected;
  }
  async provisionFolders(createMissingOnly = true) {
    const structure = await this.detectExistingStructure();
    const created = [];
    const skipped = [];
    for (const [location, info] of Object.entries(structure)) {
      if (info.exists && createMissingOnly) {
        skipped.push(info.path);
        continue;
      }
      try {
        await this.app.vault.createFolder(info.path);
        created.push(info.path);
      } catch (error) {
        if (error.message.includes("already exists")) {
          skipped.push(info.path);
        } else {
          console.error(`Failed to create folder ${info.path}:`, error);
        }
      }
    }
    return { created, skipped };
  }
  async runSetupWizard() {
    const modal = new SetupWizardModal(this.app, this);
    modal.open();
  }
};
var SetupWizardModal = class extends Modal {
  constructor(app, provisioningManager) {
    super(app);
    this.provisioningManager = provisioningManager;
    this.step = 1;
    this.totalSteps = 3;
  }
  onOpen() {
    this.renderStep();
  }
  renderStep() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: `Quick PARA Setup (Step ${this.step}/${this.totalSteps})` });
    switch (this.step) {
      case 1:
        this.renderWelcomeStep(contentEl);
        break;
      case 2:
        this.renderFolderStep(contentEl);
        break;
      case 3:
        this.renderConfirmStep(contentEl);
        break;
    }
  }
  renderWelcomeStep(contentEl) {
    contentEl.createEl("p", { text: "Welcome to Quick PARA! This wizard will help you set up your vault with the PARA method." });
    contentEl.createEl("h3", { text: "What is PARA?" });
    const list = contentEl.createEl("ul");
    list.createEl("li", { text: "Projects: Active work with deadlines" });
    list.createEl("li", { text: "Areas: Ongoing responsibilities" });
    list.createEl("li", { text: "Resources: Reference materials" });
    list.createEl("li", { text: "Archive: Completed or inactive items" });
    contentEl.createEl("p", { text: "This wizard will:" });
    const setupList = contentEl.createEl("ol");
    setupList.createEl("li", { text: "Create PARA folder structure" });
    setupList.createEl("li", { text: "Deploy note templates" });
    setupList.createEl("li", { text: "Configure automatic tagging" });
    this.renderButtons(contentEl, false, true);
  }
  async renderFolderStep(contentEl) {
    contentEl.createEl("p", { text: "Checking existing folder structure..." });
    const structure = await this.provisioningManager.detectExistingStructure();
    contentEl.createEl("h3", { text: "PARA Folders" });
    const table = contentEl.createEl("table", { cls: "para-folders-table" });
    const header = table.createEl("tr");
    header.createEl("th", { text: "Location" });
    header.createEl("th", { text: "Folder Path" });
    header.createEl("th", { text: "Status" });
    for (const [location, info] of Object.entries(structure)) {
      const row = table.createEl("tr");
      row.createEl("td", { text: location.charAt(0).toUpperCase() + location.slice(1) });
      row.createEl("td", { text: info.path });
      const statusCell = row.createEl("td");
      statusCell.createEl("span", {
        text: info.exists ? "Exists" : "Will create",
        cls: info.exists ? "para-exists" : "para-create"
      });
    }
    contentEl.createEl("p", {
      text: "Existing folders will not be modified. Only missing folders will be created.",
      cls: "setting-item-description"
    });
    this.renderButtons(contentEl, true, true);
  }
  async renderConfirmStep(contentEl) {
    contentEl.createEl("p", { text: "Creating folders..." });
    const result = await this.provisioningManager.provisionFolders(true);
    contentEl.empty();
    contentEl.createEl("h2", { text: "Setup Complete!" });
    if (result.created.length > 0) {
      contentEl.createEl("h3", { text: "Created Folders" });
      const createdList = contentEl.createEl("ul");
      for (const folder of result.created) {
        createdList.createEl("li", { text: folder });
      }
    }
    if (result.skipped.length > 0) {
      contentEl.createEl("h3", { text: "Existing Folders (Skipped)" });
      const skippedList = contentEl.createEl("ul");
      for (const folder of result.skipped) {
        skippedList.createEl("li", { text: folder });
      }
    }
    contentEl.createEl("h3", { text: "Next Steps" });
    const nextSteps = contentEl.createEl("ol");
    nextSteps.createEl("li", { text: "Install Templater and Tasks plugins (if not already installed)" });
    nextSteps.createEl("li", { text: 'Deploy templates using the "Deploy PARA templates" command' });
    nextSteps.createEl("li", { text: "Start creating notes in your PARA folders!" });
    this.renderButtons(contentEl, false, false, true);
  }
  renderButtons(contentEl, showBack, showNext, showClose = false) {
    const buttonContainer = contentEl.createEl("div", { cls: "modal-button-container" });
    if (showBack) {
      const backButton = buttonContainer.createEl("button", { text: "Back" });
      backButton.addEventListener("click", () => {
        this.step--;
        this.renderStep();
      });
    }
    if (showNext) {
      const nextButton = buttonContainer.createEl("button", { text: "Next", cls: "mod-cta" });
      nextButton.addEventListener("click", () => {
        this.step++;
        this.renderStep();
      });
    }
    if (showClose) {
      const closeButton = buttonContainer.createEl("button", { text: "Close", cls: "mod-cta" });
      closeButton.addEventListener("click", () => this.close());
    }
    const cancelButton = buttonContainer.createEl("button", { text: "Cancel" });
    cancelButton.addEventListener("click", () => this.close());
  }
  onClose() {
    const { contentEl } = this;
    contentEl.empty();
  }
};
function planParaHistory(history, { from, to, date }) {
  if (!from || !to || from === to) return null;
  if (history != null && !Array.isArray(history)) return null;
  const entries = history != null ? history : [];
  const last = entries[entries.length - 1];
  if (last && last.from === from && last.to === to && String(last.date) === date) return null;
  return [...entries, { from, to, date }];
}
function planParaFrontmatter(current, { propertyName, paraLocation, subfolderTags, archiveDate, createdDate }) {
  const rawTags = Array.isArray(current.tags) ? current.tags.map((tag) => tag.toString()) : current.tags ? [current.tags.toString()] : [];
  const keptTags = rawTags.filter((tag) => {
    const lower = tag.toLowerCase();
    return !tag.startsWith("para/") && lower !== "templates" && lower !== "template" && lower !== "resources" && lower !== "all";
  });
  const nextTags = Array.from(new Set(keptTags));
  for (const subfolderTag of subfolderTags) {
    if (!nextTags.includes(subfolderTag)) nextTags.push(subfolderTag);
  }
  const desired = { tags: ["all", ...nextTags], [propertyName]: paraLocation };
  if (archiveDate && !current.archived) desired.archived = archiveDate;
  if (!current.created && createdDate) desired.created = createdDate;
  const changes = {};
  for (const [key, value] of Object.entries(desired)) {
    if (JSON.stringify(current[key]) !== JSON.stringify(value)) changes[key] = value;
  }
  return Object.keys(changes).length ? changes : null;
}
var TaggingManager = class {
  constructor(app, settings, profiler) {
    this.app = app;
    this.settings = settings;
    this.profiler = profiler;
  }
  /**
   * Determine PARA location and subfolder tag(s) based on file path
   *
   * Logic:
   * - PARA location is stored as a property (e.g., para: "projects")
   * - Subfolder tags are applied separately and persist across moves
   * - Example: "1 - Projects/PBSWI/Some Project.md"
   *   Results in: para property = "projects", tags include "pbswi"
   */
  getTagsFromPath(filePath) {
    let paraLocation = null;
    const subfolderTags = [];
    for (const [location, folderName] of Object.entries(this.settings.paraFolders)) {
      const lowerFilePath = filePath.toLowerCase();
      const lowerFolderName = folderName.toLowerCase();
      if (lowerFilePath.startsWith(lowerFolderName + "/") || lowerFilePath === lowerFolderName) {
        paraLocation = location;
        const remainingPath = filePath.substring(folderName.length + 1);
        const pathParts = remainingPath.split("/");
        if (pathParts.length > 1) {
          const subfolder = pathParts[0];
          if (subfolder) {
            const subfolderTag = subfolder.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9\-]/g, "");
            if (subfolderTag) {
              subfolderTags.push(subfolderTag);
            }
          }
        }
        break;
      }
    }
    return { paraLocation, subfolderTags };
  }
  // oldPath is passed only for in-Obsidian renames: the one event that is a
  // real folder move, and so the only one that writes para_history (G7).
  async updateParaTags(file, { oldPath } = {}) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n, _o;
    if (!file) return;
    const filePath = file.path;
    const timer = (_a = this.profiler) == null ? void 0 : _a.start("tagging:update");
    const context = { path: filePath };
    if (filePath.includes("/TEMPLATES/") || filePath.startsWith("TEMPLATES/")) {
      if (this.settings.diagnostics.profilingEnabled) {
        console.log("Quick PARA: Skipping template file:", filePath);
      }
      (_b = this.profiler) == null ? void 0 : _b.increment("tagging:skip:templates");
      (_c = this.profiler) == null ? void 0 : _c.end(timer, { ...context, reason: "template" });
      return;
    }
    const { paraLocation, subfolderTags } = this.getTagsFromPath(filePath);
    if (!paraLocation) {
      (_d = this.profiler) == null ? void 0 : _d.increment("tagging:skip:non-para");
      (_e = this.profiler) == null ? void 0 : _e.end(timer, { ...context, reason: "outside-para" });
      return;
    }
    let createdDate = null;
    try {
      const stat = (_f = file.stat) != null ? _f : await this.app.vault.adapter.stat(file.path);
      if (stat == null ? void 0 : stat.ctime) {
        createdDate = new Date(stat.ctime).toISOString().split("T")[0];
      }
    } catch (statError) {
      console.error("Quick PARA: Failed to read file stat data", statError);
    }
    const archiveDate = paraLocation === "archive" ? (/* @__PURE__ */ new Date()).toISOString().split("T")[0] : null;
    const plan = {
      propertyName: this.settings.tagging.propertyName || "para",
      paraLocation,
      subfolderTags: this.settings.tagging.persistSubfolderTags ? subfolderTags : [],
      archiveDate,
      createdDate
    };
    const move = oldPath ? { from: this.getTagsFromPath(oldPath).paraLocation, to: paraLocation, date: (/* @__PURE__ */ new Date()).toISOString().split("T")[0] } : null;
    const cached = (_h = (_g = this.app.metadataCache) == null ? void 0 : _g.getFileCache(file)) == null ? void 0 : _h.frontmatter;
    const historyChange = move && cached ? planParaHistory(cached.para_history, move) : move;
    if (cached && !planParaFrontmatter(cached, plan) && !historyChange) {
      (_i = this.profiler) == null ? void 0 : _i.increment("tagging:skip:unchanged");
      (_j = this.profiler) == null ? void 0 : _j.end(timer, { ...context, reason: "unchanged" });
      return;
    }
    try {
      await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
        Object.assign(frontmatter, planParaFrontmatter(frontmatter, plan));
        const history = move && planParaHistory(frontmatter.para_history, move);
        if (history) frontmatter.para_history = history;
      });
      if (((_k = this.profiler) == null ? void 0 : _k.isEnabled()) || ((_l = this.settings.debug) == null ? void 0 : _l.verboseLogging)) {
        console.log(`Quick PARA: Updated tags for ${file.name} - PARA: ${paraLocation}, Subfolders: ${subfolderTags.join(", ")}`);
      }
      (_m = this.profiler) == null ? void 0 : _m.increment("tagging:updated");
    } catch (error) {
      console.error("Error updating PARA tags:", error);
      (_n = this.profiler) == null ? void 0 : _n.increment("tagging:errors");
    } finally {
      (_o = this.profiler) == null ? void 0 : _o.end(timer, { ...context, paraLocation });
    }
  }
  async bulkUpdateTags(preview = true) {
    var _a, _b;
    const files = this.app.vault.getMarkdownFiles();
    const timer = (_a = this.profiler) == null ? void 0 : _a.start("tagging:bulk-update");
    let updated = 0;
    let skipped = 0;
    const errors = [];
    try {
      if (preview) {
        new Notice(`Preview mode not yet implemented. Will update ${files.length} files.`);
      }
      new Notice(`Updating PARA tags for ${files.length} files...`);
      const BATCH_SIZE = 50;
      const batches = [];
      for (let i = 0; i < files.length; i += BATCH_SIZE) {
        batches.push(files.slice(i, i + BATCH_SIZE));
      }
      for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
        const batch = batches[batchIndex];
        if (files.length > 100 && batchIndex % 5 === 0) {
          const progress = Math.round(batchIndex / batches.length * 100);
          new Notice(`Progress: ${progress}% (${batchIndex * BATCH_SIZE}/${files.length} files)`, 2e3);
        }
        const results = await Promise.allSettled(
          batch.map(async (file) => {
            try {
              await this.updateParaTags(file);
              return { success: true, file: file.name };
            } catch (error) {
              return {
                success: false,
                file: file.name,
                error: error.message
              };
            }
          })
        );
        for (const result of results) {
          if (result.status === "fulfilled" && result.value.success) {
            updated++;
          } else if (result.status === "fulfilled" && !result.value.success) {
            errors.push(result.value);
          } else if (result.status === "rejected") {
            errors.push({ file: "unknown", error: result.reason });
          }
        }
      }
      let message = `Updated PARA tags for ${updated} files!`;
      if (errors.length > 0) {
        message += ` (${errors.length} errors)`;
        console.error("Quick PARA: Bulk update errors:", errors);
      }
      new Notice(message);
    } finally {
      (_b = this.profiler) == null ? void 0 : _b.end(timer, {
        totalFiles: files.length,
        updated,
        skipped,
        errors: errors.length
      });
    }
  }
  async migrateOldTags() {
    this.settings.tagging.migrateOldTags = true;
    await this.bulkUpdateTags(false);
    this.settings.tagging.migrateOldTags = false;
    new Notice("Migration complete! Old para/* tags have been converted to properties.");
  }
  async cleanTemplateFiles() {
    const files = this.app.vault.getMarkdownFiles().filter(
      (f) => f.path.includes("/TEMPLATES/") || f.path.startsWith("TEMPLATES/")
    );
    if (files.length === 0) {
      new Notice("No template files found to clean.");
      return;
    }
    new Notice(`Cleaning ${files.length} template files...`);
    let cleaned = 0;
    for (const file of files) {
      try {
        await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
          let modified = false;
          if (frontmatter.para) {
            delete frontmatter.para;
            modified = true;
          }
          if (frontmatter.tags) {
            const rawTags = Array.isArray(frontmatter.tags) ? frontmatter.tags : [frontmatter.tags];
            const cleanedTags = rawTags.filter((tag) => !String(tag).startsWith("para/"));
            if (cleanedTags.length !== rawTags.length) {
              frontmatter.tags = cleanedTags;
              modified = true;
            }
          }
          if (frontmatter.archived) {
            delete frontmatter.archived;
            modified = true;
          }
          if (modified) {
            cleaned++;
            if (this.settings.diagnostics.profilingEnabled) {
              console.log(`Quick PARA: Cleaned template file: ${file.path}`);
            }
          }
        });
      } catch (error) {
        console.error(`Error cleaning template ${file.path}:`, error);
      }
    }
    new Notice(`Cleaned ${cleaned} template files!`);
  }
};
var TemplateManager = class {
  constructor(app, settings, profiler) {
    this.app = app;
    this.settings = settings;
    this.profiler = profiler;
    this.templates = {
      "default-template.md": `---
tags:
  - all
created: <% tp.file.creation_date() %>
---

## \u{1F5D2} Tasks in this note
\`\`\`tasks
path includes {{query.file.path}}
not done
sort by due
sort by priority


\`\`\`

---
## Resources
*Add links to frequent reference or working documents*




---
## Notes
*To do items will all be collected at the top of the note.*
- [ ] Start notes
- [ ]


`,
      "inbox-template.md": `---
tags:
  - all
created: <% tp.file.creation_date() %>
---

## \u{1F5D2} Tasks in this note
\`\`\`tasks
path includes {{query.file.path}}
not done
sort by due
sort by priority


\`\`\`

---
## Resources
*Add links to frequent reference or working documents*




---
## Notes
*To do items will all be collected at the top of the note.*
- [ ] Start notes
- [ ]
`,
      "projects-template.md": `---
tags:
  - all
created: <% tp.file.creation_date() %>
---

## \u{1F5D2} Tasks in this note
\`\`\`tasks
path includes {{query.file.path}}
not done
sort by due
sort by priority


\`\`\`

---
## Resources
*Add links to frequent reference or working documents*




---
## Notes
*To do items will all be collected at the top of the note.*
- [ ] Start notes
- [ ]
`,
      "areas-template.md": `---
tags:
  - all
created: <% tp.file.creation_date() %>
---

## \u{1F5D2} Tasks in this note
\`\`\`tasks
path includes {{query.file.path}}
not done
sort by due
sort by priority


\`\`\`

---
## Resources
*Add links to frequent reference or working documents*




---
## Notes
*To do items will all be collected at the top of the note.*
- [ ] Start notes
- [ ]
`,
      "resources-template.md": `---
tags:
  - all
created: <% tp.file.creation_date() %>
---

## \u{1F5D2} Tasks in this note
\`\`\`tasks
path includes {{query.file.path}}
not done
sort by due
sort by priority


\`\`\`

---
## Resources
*Add links to frequent reference or working documents*




---
## Notes
*To do items will all be collected at the top of the note.*
- [ ] Start notes
- [ ]
`,
      "archive-template.md": `---
tags:
  - all
created: <% tp.file.creation_date() %>
archived: <% tp.file.creation_date() %>
---

## \u{1F5D2} Tasks in this note
\`\`\`tasks
path includes {{query.file.path}}
not done
sort by due
sort by priority


\`\`\`

---
## Resources
*Add links to frequent reference or working documents*




---
## Notes
*To do items will all be collected at the top of the note.*
- [ ] Start notes
- [ ]

`,
      "Project Dashboard.md": `---
kanban-plugin: board
tags:
  - all
created: <% tp.file.creation_date() %>
---

## INBOX



## BACKBURNER



## NEXT WEEK



## THIS WEEK



## Blocked



## TOMORROW



## TODAY

- [ ] ### [[Daily and Weekly Tasks]] \u2014 do these TODAY!

\`\`\`tasks
path includes Daily and Weekly Tasks
not done
(due today) OR (due before tomorrow)
hide recurrence rule
hide edit button
sort by description
\`\`\`


## Doing



## Done

**Complete**

`,
      "PARA Method Overview.md": `---
tags:
  - all
  - para-methodology
created: <% tp.file.creation_date() %>
para: resources
---

# PARA Method Overview

Welcome to your PARA-organized vault! This note explains the PARA method and how the Quick PARA plugin implements it.

## What is PARA?

PARA is an organizational system created by Tiago Forte that divides all information into four categories based on **actionability** and **time horizon**.

### The Four Categories

#### \u{1F4E5} **Projects** (\`1 - PROJECTS\`)
**Definition**: Short-term efforts with a specific goal and deadline.

**Characteristics**:
- Has a clear end state or deliverable
- Time-bound (deadline or target date)
- Requires multiple steps to complete
- Active work in progress

**Examples**:
- Plan Q4 marketing campaign
- Write annual report
- Organize team offsite
- Launch new website feature

**Quick PARA Behavior**:
- Notes in Projects get \`para: projects\` property
- Subfolder names become persistent tags (e.g., \`pbswi\`, \`personal\`)
- When moved to Archive, projects get \`archived\` date property

---

#### \u{1F3AF} **Areas** (\`2 - AREAS\`)
**Definition**: Ongoing responsibilities that require regular attention but have no end date.

**Characteristics**:
- No defined endpoint - continues indefinitely
- Standards to maintain rather than goals to achieve
- Requires consistent, recurring attention
- Success = maintaining a standard over time

**Examples**:
- Health & fitness
- Professional development
- Team management
- Financial planning
- Relationships

**Quick PARA Behavior**:
- Notes in Areas get \`para: areas\` property
- Areas represent long-term commitments
- Moving between Projects and Areas changes the property but preserves context tags

---

#### \u{1F4DA} **Resources** (\`3 - RESOURCES\`)
**Definition**: Reference materials and information you want to keep for future use.

**Characteristics**:
- Not currently actionable
- Valuable for reference or inspiration
- Could become relevant to Projects or Areas later
- Organized by topic or theme

**Examples**:
- Research articles
- Templates
- How-to guides
- Meeting notes archive
- Documentation
- Learning materials

**Quick PARA Behavior**:
- Notes in Resources get \`para: resources\` property
- Templates stored in \`TEMPLATES/\` subfolder are excluded from auto-tagging
- This is where you keep reusable assets

---

#### \u{1F4E6} **Archive** (\`4 - ARCHIVE\`)
**Definition**: Completed projects and inactive items from other categories.

**Characteristics**:
- No longer active or relevant
- Kept for historical reference
- Out of sight but retrievable if needed
- Organized by original category

**Examples**:
- Completed projects
- Old areas you're no longer responsible for
- Outdated resources
- Past meeting notes

**Quick PARA Behavior**:
- Notes moved to Archive get \`para: archive\` property
- Automatically adds \`archived: YYYY-MM-DD\` date property
- Previous context tags persist for searchability

---

## How Quick PARA Implements This

### Automatic Properties

The plugin automatically maintains a \`para\` property in every note's frontmatter that reflects its current PARA location.

**Values**: \`inbox\`, \`projects\`, \`areas\`, \`resources\`, \`archive\`

### Persistent Context Tags

As notes move deeper into subfolders, the plugin creates **persistent tags** from folder names.

**When you move this note to Archive**, it becomes:
- Property: \`para: archive\` (updated)
- Tags preserve project context

This preserves project context even after archiving.

### The Inbox

The \`0 - INBOX\` folder is a special staging area:

**Purpose**: Capture ideas quickly without deciding where they belong

**Workflow**:
1. Create new notes in Inbox
2. Process regularly (daily/weekly)
3. Move to appropriate PARA category once you know what it is

**Project Updates**: Automatic project status reports are created here for processing.

---

## PARA Workflow

### Daily/Weekly Processing

**Review your Inbox**:
1. Identify which category each item belongs to
2. Move notes to Projects, Areas, Resources, or Archive
3. Keep Inbox as close to empty as possible

**Use the Project Dashboard**:
- Kanban board in Inbox for tracking active work
- Visualize what's TODAY, TOMORROW, THIS WEEK
- See BLOCKED items that need attention

---

## Learning More

### Official PARA Resources

**Tiago Forte's Original Article**:
https://fortelabs.com/blog/para/

**Building a Second Brain**:
Book by Tiago Forte covering PARA and personal knowledge management
https://www.buildingasecondbrain.com/

**Forte Labs Blog**:
https://fortelabs.com/blog/

### Within Your Vault

**Templates**: See \`3 - RESOURCES/TEMPLATES/\` for all available templates

**Project Dashboard**: Example kanban board in \`0 - INBOX/Project Dashboard.md\`

**Plugin Documentation**: Check the Quick PARA plugin README for technical details

---

**Last Updated**: 2025-11-05
**Plugin Version**: 0.2.0
**Method Source**: Forte Labs PARA System
`
    };
  }
  /**
   * List all available templates
   */
  listAvailableTemplates() {
    return Object.keys(this.templates);
  }
  /**
   * Get template content
   */
  getTemplate(templateName) {
    return this.templates[templateName];
  }
  /**
   * Deploy a single template to the vault
   * Smart regeneration: Only creates missing files, never overwrites existing templates
   */
  async deployTemplate(templateName, destination) {
    var _a, _b;
    const timer = (_a = this.profiler) == null ? void 0 : _a.start("templates:deploy");
    const context = { templateName, destination };
    const content = this.getTemplate(templateName);
    if (!content) {
      throw new Error(`Template not found: ${templateName}`);
    }
    const folderPath = destination.substring(0, destination.lastIndexOf("/"));
    if (folderPath && !this.app.vault.getAbstractFileByPath(folderPath)) {
      await this.app.vault.createFolder(folderPath);
    }
    const existingFile = this.app.vault.getAbstractFileByPath(destination);
    let result = { status: "skipped", reason: "exists" };
    try {
      if (existingFile) {
        result = { status: "skipped", reason: "exists" };
      } else {
        await this.app.vault.create(destination, content);
        result = { status: "created" };
      }
      return result;
    } finally {
      (_b = this.profiler) == null ? void 0 : _b.end(timer, { ...context, status: result.status });
    }
  }
  /**
   * Deploy all templates to default locations
   * Uses smart regeneration: only creates missing templates
   */
  async deployAllTemplates() {
    var _a, _b;
    const timer = (_a = this.profiler) == null ? void 0 : _a.start("templates:deploy-all");
    let created = 0;
    let skipped = 0;
    let errors = 0;
    try {
      new Notice("Deploying PARA templates...");
      const defaultDestinations = {
        "default-template.md": "3 - RESOURCES/TEMPLATES/default-template.md",
        "inbox-template.md": "3 - RESOURCES/TEMPLATES/inbox-template.md",
        "projects-template.md": "3 - RESOURCES/TEMPLATES/projects-template.md",
        "areas-template.md": "3 - RESOURCES/TEMPLATES/areas-template.md",
        "resources-template.md": "3 - RESOURCES/TEMPLATES/resources-template.md",
        "archive-template.md": "3 - RESOURCES/TEMPLATES/archive-template.md",
        "Project Dashboard.md": "0 - INBOX/Project Dashboard.md",
        "PARA Method Overview.md": "3 - RESOURCES/PARA Method Overview.md"
      };
      for (const [templateName, destination] of Object.entries(defaultDestinations)) {
        try {
          const result = await this.deployTemplate(templateName, destination);
          if (result.status === "created") {
            created++;
          } else if (result.status === "skipped") {
            skipped++;
          }
        } catch (error) {
          console.error(`Failed to deploy ${templateName}:`, error);
          errors++;
        }
      }
      const parts = [];
      if (created > 0) parts.push(`${created} created`);
      if (skipped > 0) parts.push(`${skipped} skipped`);
      if (errors > 0) parts.push(`${errors} errors`);
      new Notice(`Templates: ${parts.join(", ")}`);
    } catch (error) {
      console.error("Error deploying templates:", error);
      new Notice(`Error deploying templates: ${error.message}`, 5e3);
    } finally {
      (_b = this.profiler) == null ? void 0 : _b.end(timer, { created, skipped, errors });
    }
  }
  /**
   * Force regenerate all templates (called by Reset Settings)
   * This is the ONLY method that overwrites existing templates
   */
  async forceRegenerateAllTemplates() {
    var _a, _b;
    const timer = (_a = this.profiler) == null ? void 0 : _a.start("templates:force-regenerate");
    let regenerated = 0;
    try {
      new Notice("Regenerating all templates from defaults...");
      const defaultDestinations = {
        "default-template.md": "3 - RESOURCES/TEMPLATES/default-template.md",
        "inbox-template.md": "3 - RESOURCES/TEMPLATES/inbox-template.md",
        "projects-template.md": "3 - RESOURCES/TEMPLATES/projects-template.md",
        "areas-template.md": "3 - RESOURCES/TEMPLATES/areas-template.md",
        "resources-template.md": "3 - RESOURCES/TEMPLATES/resources-template.md",
        "archive-template.md": "3 - RESOURCES/TEMPLATES/archive-template.md",
        "Project Dashboard.md": "0 - INBOX/Project Dashboard.md",
        "PARA Method Overview.md": "3 - RESOURCES/PARA Method Overview.md"
      };
      for (const [templateName, destination] of Object.entries(defaultDestinations)) {
        try {
          const content = this.getTemplate(templateName);
          const folderPath = destination.substring(0, destination.lastIndexOf("/"));
          if (folderPath && !this.app.vault.getAbstractFileByPath(folderPath)) {
            await this.app.vault.createFolder(folderPath);
          }
          const existingFile = this.app.vault.getAbstractFileByPath(destination);
          if (existingFile) {
            await this.app.vault.modify(existingFile, content);
          } else {
            await this.app.vault.create(destination, content);
          }
          regenerated++;
        } catch (error) {
          console.error(`Failed to regenerate ${templateName}:`, error);
        }
      }
      new Notice(`Regenerated ${regenerated} templates from defaults!`);
    } catch (error) {
      console.error("Error regenerating templates:", error);
      new Notice(`Error regenerating templates: ${error.message}`, 5e3);
    } finally {
      (_b = this.profiler) == null ? void 0 : _b.end(timer, { regenerated });
    }
  }
};
var AgendaManager = class {
  constructor(app, settings, profiler) {
    this.app = app;
    this.settings = settings;
    this.profiler = profiler;
  }
  /**
   * Get the date of the upcoming Monday in MM/DD/YY format
   * If today is Monday, returns today's date
   */
  getNextMondayDate() {
    const today = /* @__PURE__ */ new Date();
    const dayOfWeek = today.getDay();
    let daysUntilMonday;
    if (dayOfWeek === 1) {
      daysUntilMonday = 0;
    } else if (dayOfWeek === 0) {
      daysUntilMonday = 1;
    } else {
      daysUntilMonday = 8 - dayOfWeek;
    }
    const monday = new Date(today);
    monday.setDate(today.getDate() + daysUntilMonday);
    const month = String(monday.getMonth() + 1).padStart(2, "0");
    const day = String(monday.getDate()).padStart(2, "0");
    const year = String(monday.getFullYear()).slice(-2);
    return `${month}/${day}/${year}`;
  }
  /**
   * Parse the Project Dashboard kanban board
   * Returns sections: done, doing, today, tomorrow, this_week, blocked
   */
  async parseKanbanBoard(kanbanPath) {
    var _a, _b, _c;
    const boardPath = kanbanPath || ((_a = this.settings.projectUpdates) == null ? void 0 : _a.kanbanFile) || "0 - INBOX/Project Dashboard.md";
    const timer = (_b = this.profiler) == null ? void 0 : _b.start("agenda:parse-kanban");
    const context = { boardPath };
    let file = this.app.vault.getAbstractFileByPath(boardPath);
    let sections = null;
    try {
      if (!file) {
        new Notice("Project Dashboard not found. Creating from template...");
        const templateManager = new TemplateManager(this.app, this.settings, this.profiler);
        try {
          await templateManager.deployTemplate("Project Dashboard.md", boardPath);
          file = this.app.vault.getAbstractFileByPath(boardPath);
          if (!file) {
            throw new Error(`Failed to create kanban board at: ${boardPath}`);
          }
          new Notice("Project Dashboard created successfully!");
        } catch (error) {
          console.error("Error creating Project Dashboard:", error);
          throw new Error(`Kanban board not found and could not be created: ${boardPath}`);
        }
      }
      const content = await this.app.vault.read(file);
      sections = {
        done: [],
        doing: [],
        today: [],
        tomorrow: [],
        this_week: [],
        blocked: []
      };
      const sectionRegex = /^##\s+(.+?)$\n(.*?)(?=^##|\Z)/gms;
      const matches = [...content.matchAll(sectionRegex)];
      for (const match of matches) {
        const sectionName = match[1].trim().toLowerCase();
        const sectionContent = match[2];
        let key = null;
        if (sectionName === "done") key = "done";
        else if (sectionName === "doing") key = "doing";
        else if (sectionName === "today") key = "today";
        else if (sectionName === "tomorrow") key = "tomorrow";
        else if (sectionName === "this week") key = "this_week";
        else if (sectionName === "blocked") key = "blocked";
        if (key) {
          sections[key] = this.extractTasks(sectionContent);
        }
      }
      return sections;
    } finally {
      const sectionCount = sections ? Object.keys(sections).length : 0;
      (_c = this.profiler) == null ? void 0 : _c.end(timer, { ...context, sectionCount });
    }
  }
  /**
   * Extract task items from section content
   */
  extractTasks(sectionContent) {
    const tasks = [];
    const lines = sectionContent.split("\n");
    for (const line of lines) {
      if (/^\s*-\s+\[[ x]\]/i.test(line)) {
        tasks.push(line.trim());
      }
    }
    return tasks;
  }
  /**
   * Update a project update agenda with data from kanban board
   *
   * @param {string} agendaPath - Path to the agenda file (e.g., "0 - INBOX/UPDATE — Project Name.md")
   * @param {string} kanbanPath - Optional path to kanban board (defaults to settings)
   * @param {string} projectFolder - Optional project folder to filter tasks (defaults to all projects)
   */
  async updateProjectAgenda(agendaPath, kanbanPath = null, projectFolder = null) {
    var _a, _b, _c;
    const timer = (_a = this.profiler) == null ? void 0 : _a.start("agenda:update");
    const context = {
      agendaPath,
      kanbanPath: kanbanPath || ((_b = this.settings.projectUpdates) == null ? void 0 : _b.kanbanFile),
      projectFolder
    };
    let success = false;
    try {
      new Notice("Updating project agenda...");
      const kanbanData = await this.parseKanbanBoard(kanbanPath);
      const mondayDate = this.getNextMondayDate();
      const file = this.app.vault.getAbstractFileByPath(agendaPath);
      if (!file) {
        new Notice(`Agenda file not found: ${agendaPath}`, 5e3);
        return;
      }
      const content = await this.app.vault.read(file);
      const mondayPattern = new RegExp(`### ${this.escapeRegex(mondayDate)}`);
      const hasMondaySection = mondayPattern.test(content);
      let updatedContent = content;
      if (!hasMondaySection) {
        updatedContent = this.createMondaySection(content, mondayDate);
      }
      updatedContent = await this.updateMondaySection(updatedContent, mondayDate, kanbanData, projectFolder);
      await this.app.vault.modify(file, updatedContent);
      new Notice("Project agenda updated successfully!");
      success = true;
    } catch (error) {
      console.error("Error updating project agenda:", error);
      new Notice(`Error updating agenda: ${error.message}`, 5e3);
    } finally {
      (_c = this.profiler) == null ? void 0 : _c.end(timer, { ...context, success });
    }
  }
  /**
   * Create a new Monday section in the agenda
   */
  createMondaySection(content, mondayDate) {
    const newSection = `### ${mondayDate}

#### Projects
<!-- AUTO-MANAGED -->
*Auto-updated from Project Dashboard*

<!-- END AUTO-MANAGED -->

#### Blocked/feedback needed
<!-- AUTO-MANAGED -->
*Auto-updated from Project Dashboard "Blocked" section*

<!-- END AUTO-MANAGED -->

#### Daily Highlights (This Week)
<!-- AUTO-MANAGED -->
*Completed tasks from Project Dashboard "Done" section*

<!-- END AUTO-MANAGED -->

#### Feedback/updates/notes from meeting
  * *(add any notes and action items here after the meeting)*

---

`;
    const notesPattern = /(## Notes.*?\n.*?\n)/s;
    const match = content.match(notesPattern);
    if (match) {
      const insertPos = match.index + match[0].length;
      return content.slice(0, insertPos) + "\n" + newSection + content.slice(insertPos);
    }
    return content + "\n\n" + newSection;
  }
  /**
   * Update the Monday section with kanban data
   *
   * @param {string} content - Full agenda file content
   * @param {string} mondayDate - Formatted Monday date
   * @param {Object} kanbanData - Parsed kanban board data
   * @param {string} projectFolder - Optional project folder to filter tasks
   */
  async updateMondaySection(content, mondayDate, kanbanData, projectFolder = null) {
    const sectionPattern = new RegExp(
      `(### ${this.escapeRegex(mondayDate)}\\s*\\n)(.*?)(?=\\n### |\\n---|\\Z)`,
      "s"
    );
    const match = content.match(sectionPattern);
    if (!match) {
      if (this.settings.diagnostics.profilingEnabled) {
        console.warn(`Could not find Monday section for ${mondayDate}`);
      }
      return content;
    }
    let sectionBody = match[2];
    const projectsContent = await this.formatProjectsSection(kanbanData, projectFolder);
    sectionBody = this.updateAutoSection(sectionBody, "Projects", projectsContent);
    const blockedContent = this.formatBlockedSection(kanbanData);
    sectionBody = this.updateAutoSection(sectionBody, "Blocked/feedback needed", blockedContent);
    return content.slice(0, match.index) + match[1] + sectionBody + content.slice(match.index + match[0].length);
  }
  /**
   * Update an auto-managed section
   */
  updateAutoSection(body, sectionName, newContent) {
    const pattern = new RegExp(
      `(####\\s+${sectionName}\\s*\\n)(.*?)(<!--\\s*AUTO-MANAGED\\s*-->)(.*?)(<!--\\s*END AUTO-MANAGED\\s*-->)`,
      "s"
    );
    const match = body.match(pattern);
    if (match) {
      const header = match[1];
      const preAuto = match[2];
      const autoStart = match[3];
      const autoEnd = match[5];
      return body.slice(0, match.index) + header + preAuto + autoStart + "\n" + newContent + "\n" + autoEnd + body.slice(match.index + match[0].length);
    }
    return body;
  }
  /**
   * Format the Projects section content
   *
   * @param {Object} kanbanData - Parsed kanban board data
   * @param {string} projectFolder - Optional project folder path to filter tasks
   */
  async formatProjectsSection(kanbanData, projectFolder = null) {
    var _a, _b;
    const timer = (_a = this.profiler) == null ? void 0 : _a.start("agenda:format-projects");
    const lines = ["*Auto-updated from Project Dashboard and project folder tasks*", ""];
    const activeTasks = [
      ...kanbanData.doing,
      ...kanbanData.today,
      ...kanbanData.tomorrow,
      ...kanbanData.this_week
    ];
    const completedTasks = this.filterRecentTasks(kanbanData.done, 7);
    const projectMap = /* @__PURE__ */ new Map();
    for (const task of activeTasks) {
      const wikilinks = task.match(/\[\[([^\]]+)\]\]/g);
      if (wikilinks) {
        for (const link of wikilinks) {
          const projectName = link.slice(2, -2);
          if (projectFolder) {
            const projectFile = this.app.vault.getAbstractFileByPath(`${projectFolder}/${projectName}.md`);
            if (!projectFile) continue;
          }
          if (!projectMap.has(link)) {
            projectMap.set(link, { open: [], completed: [] });
          }
          projectMap.get(link).open.push(task);
        }
      }
    }
    for (const task of completedTasks) {
      const wikilinks = task.match(/\[\[([^\]]+)\]\]/g);
      if (wikilinks) {
        for (const link of wikilinks) {
          const projectName = link.slice(2, -2);
          if (projectFolder) {
            const projectFile = this.app.vault.getAbstractFileByPath(`${projectFolder}/${projectName}.md`);
            if (!projectFile) continue;
          }
          if (!projectMap.has(link)) {
            projectMap.set(link, { open: [], completed: [] });
          }
          projectMap.get(link).completed.push(task);
        }
      }
    }
    if (projectFolder) {
      const files = this.app.vault.getMarkdownFiles().filter((file) => file.path.startsWith(projectFolder + "/"));
      for (const file of files) {
        const content = await this.app.vault.read(file);
        const link = `[[${file.basename}]]`;
        if (!projectMap.has(link)) {
          projectMap.set(link, { open: [], completed: [] });
        }
        const taskRegex = /^[\s-]*\[[ xX]\]\s+(.+)$/gm;
        const matches = [...content.matchAll(taskRegex)];
        for (const match of matches) {
          const fullLine = match[0];
          const isCompleted = /\[x\]/i.test(fullLine);
          if (isCompleted) {
            const dateMatch = fullLine.match(/✅\s+(\d{4})-(\d{2})-(\d{2})/);
            if (dateMatch) {
              const taskDate = new Date(dateMatch[1], dateMatch[2] - 1, dateMatch[3]);
              const cutoffDate = /* @__PURE__ */ new Date();
              cutoffDate.setDate(cutoffDate.getDate() - 7);
              if (taskDate >= cutoffDate) {
                projectMap.get(link).completed.push(fullLine);
              }
            }
          } else {
            projectMap.get(link).open.push(fullLine);
          }
        }
      }
    }
    if (projectMap.size > 0) {
      const sortedProjects = Array.from(projectMap.keys()).sort();
      for (const projectLink of sortedProjects) {
        const tasks = projectMap.get(projectLink);
        if (tasks.open.length > 0 || tasks.completed.length > 0) {
          lines.push("");
          lines.push(`**${projectLink}**`);
          for (const task of tasks.open) {
            lines.push(task);
          }
          for (const task of tasks.completed) {
            lines.push(task);
          }
        }
      }
      const orphanedCompleted = [];
      for (const task of completedTasks) {
        const wikilinks = task.match(/\[\[([^\]]+)\]\]/g);
        if (!wikilinks || wikilinks.length === 0) {
          orphanedCompleted.push(task);
        }
      }
      if (orphanedCompleted.length > 0) {
        lines.push("");
        lines.push("*Other completed items (not linked to specific project notes):*");
        for (const task of orphanedCompleted) {
          lines.push(task);
        }
      }
    } else {
      lines.push("- *(no active projects this week)*");
    }
    const result = lines.join("\n");
    (_b = this.profiler) == null ? void 0 : _b.end(timer, { projectFolder, projectCount: projectMap.size });
    return result;
  }
  /**
   * Format the Blocked section content
   */
  formatBlockedSection(kanbanData) {
    const lines = ['*Auto-updated from Project Dashboard "Blocked" section*', ""];
    if (kanbanData.blocked.length > 0) {
      for (const task of kanbanData.blocked) {
        const text = task.replace(/^-\s+\[[ x]\]\s+/i, "");
        lines.push(`- ${text}`);
      }
    } else {
      lines.push("- *(none)*");
    }
    return lines.join("\n");
  }
  /**
   * Format the Highlights section content
   */
  formatHighlightsSection(kanbanData) {
    const lines = ['*Completed tasks from Project Dashboard "Done" section*', ""];
    if (kanbanData.done.length > 0) {
      const recentTasks = this.filterRecentTasks(kanbanData.done, 7);
      if (recentTasks.length > 0) {
        lines.push(...recentTasks.slice(0, 10));
      } else {
        lines.push("- *(no completed tasks this week)*");
      }
    } else {
      lines.push("- *(no completed tasks this week)*");
    }
    return lines.join("\n");
  }
  /**
   * Filter tasks completed in the last N days
   */
  filterRecentTasks(tasks, days) {
    const cutoffDate = /* @__PURE__ */ new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);
    return tasks.filter((task) => {
      const dateMatch = task.match(/✅\s+(\d{4})-(\d{2})-(\d{2})/);
      if (dateMatch) {
        const taskDate = new Date(dateMatch[1], dateMatch[2] - 1, dateMatch[3]);
        return taskDate >= cutoffDate;
      }
      return true;
    });
  }
  /**
   * Extract tasks from notes in a project folder
   * Returns an object with active and completed tasks
   */
  async extractTasksFromProjectFolder(projectFolder) {
    const activeTasks = [];
    const completedTasks = [];
    try {
      const files = this.app.vault.getMarkdownFiles().filter((file) => file.path.startsWith(projectFolder + "/"));
      for (const file of files) {
        const content = await this.app.vault.read(file);
        const taskRegex = /^[\s-]*\[[ xX]\]\s+(.+)$/gm;
        const matches = [...content.matchAll(taskRegex)];
        for (const match of matches) {
          const fullLine = match[0];
          const isCompleted = /\[x\]/i.test(fullLine);
          if (isCompleted) {
            completedTasks.push(fullLine);
          } else {
            activeTasks.push(fullLine);
          }
        }
      }
    } catch (error) {
      console.error(`Error extracting tasks from ${projectFolder}:`, error);
    }
    return { activeTasks, completedTasks };
  }
  /**
   * Escape special regex characters
   */
  escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
};
var TaskManager = class {
  constructor(app, settings, profiler) {
    this.app = app;
    this.settings = settings;
    this.profiler = profiler;
  }
  /**
   * Cancel all open tasks in a file by replacing checkboxes
   * Converts: - [ ] task -> - [-] task
   * Also handles: * [ ] task and + [ ] task
   */
  async cancelTasksInFile(file) {
    var _a, _b, _c;
    if (!file) return { modified: false, taskCount: 0 };
    const handle = (_a = this.profiler) == null ? void 0 : _a.start("tasks:cancel-file");
    try {
      const content = await this.app.vault.read(file);
      const lines = content.split("\n");
      let modified = false;
      let taskCount = 0;
      const newLines = lines.map((line) => {
        const taskMatch = line.match(/^(\s*)([-*+])\s+\[\s\](.*)/);
        if (taskMatch) {
          taskCount++;
          modified = true;
          const [, indent, marker, taskText] = taskMatch;
          return `${indent}${marker} [-]${taskText}`;
        }
        return line;
      });
      if (modified) {
        await this.app.vault.modify(file, newLines.join("\n"));
      }
      (_b = this.profiler) == null ? void 0 : _b.end(handle, { file: file.name, taskCount, modified });
      return { modified, taskCount };
    } catch (error) {
      console.error(`Quick PARA: Error cancelling tasks in ${file.name}:`, error);
      (_c = this.profiler) == null ? void 0 : _c.end(handle);
      return { modified: false, taskCount: 0, error };
    }
  }
  /**
   * Cancel all open tasks in Archive folder
   */
  async cancelArchiveTasks() {
    var _a, _b, _c, _d;
    const handle = (_a = this.profiler) == null ? void 0 : _a.start("tasks:cancel-archive");
    const archiveFolderPath = ((_b = this.settings.paraFolders) == null ? void 0 : _b.archive) || "4 - ARCHIVE";
    const allFiles = this.app.vault.getMarkdownFiles();
    const archiveFiles = allFiles.filter(
      (file) => file.path.startsWith(archiveFolderPath + "/") || file.path === archiveFolderPath
    );
    if (archiveFiles.length === 0) {
      new Notice(`No files found in ${archiveFolderPath}`);
      (_c = this.profiler) == null ? void 0 : _c.end(handle);
      return;
    }
    new Notice(`Scanning ${archiveFiles.length} files in Archive...`);
    let filesModified = 0;
    let totalTasksCancelled = 0;
    const errors = [];
    for (const file of archiveFiles) {
      const result = await this.cancelTasksInFile(file);
      if (result.error) {
        errors.push({ file: file.name, error: result.error });
      } else if (result.modified) {
        filesModified++;
        totalTasksCancelled += result.taskCount;
      }
    }
    if (errors.length > 0) {
      new Notice(
        `Completed with errors: ${filesModified} files updated, ${totalTasksCancelled} tasks cancelled, ${errors.length} errors`
      );
      console.error("Quick PARA: Errors during task cancellation:", errors);
    } else {
      new Notice(
        `Archive tasks cancelled: ${totalTasksCancelled} tasks in ${filesModified} files`
      );
    }
    (_d = this.profiler) == null ? void 0 : _d.end(handle, {
      archiveFiles: archiveFiles.length,
      filesModified,
      totalTasksCancelled,
      errors: errors.length
    });
    if (this.settings.diagnostics.profilingEnabled) {
      console.log(`Quick PARA: Archive task cancellation complete - ${filesModified} files, ${totalTasksCancelled} tasks`);
    }
  }
  /**
   * Cancel all open tasks in current file
   */
  async cancelCurrentFileTasks() {
    var _a, _b, _c;
    const handle = (_a = this.profiler) == null ? void 0 : _a.start("tasks:cancel-current");
    const file = this.app.workspace.getActiveFile();
    if (!file) {
      new Notice("No active file");
      (_b = this.profiler) == null ? void 0 : _b.end(handle);
      return;
    }
    const result = await this.cancelTasksInFile(file);
    if (result.error) {
      new Notice(`Error cancelling tasks: ${result.error.message}`);
    } else if (result.modified) {
      new Notice(`Cancelled ${result.taskCount} tasks in ${file.name}`);
    } else {
      new Notice("No open tasks found in current file");
    }
    (_c = this.profiler) == null ? void 0 : _c.end(handle);
  }
  /**
   * Preview which tasks would be cancelled (dry run)
   */
  async previewArchiveTaskCancellation() {
    var _a, _b, _c, _d;
    const handle = (_a = this.profiler) == null ? void 0 : _a.start("tasks:preview-archive");
    const archiveFolderPath = ((_b = this.settings.paraFolders) == null ? void 0 : _b.archive) || "4 - ARCHIVE";
    const allFiles = this.app.vault.getMarkdownFiles();
    const archiveFiles = allFiles.filter(
      (file) => file.path.startsWith(archiveFolderPath + "/") || file.path === archiveFolderPath
    );
    if (archiveFiles.length === 0) {
      new Notice(`No files found in ${archiveFolderPath}`);
      (_c = this.profiler) == null ? void 0 : _c.end(handle);
      return;
    }
    let totalTasks = 0;
    const filesWithTasks = [];
    for (const file of archiveFiles) {
      const content = await this.app.vault.read(file);
      const taskMatches = content.match(/^(\s*)([-*+])\s+\[\s\](.*)/gm);
      if (taskMatches && taskMatches.length > 0) {
        totalTasks += taskMatches.length;
        filesWithTasks.push({
          path: file.path,
          name: file.name,
          taskCount: taskMatches.length
        });
      }
    }
    if (totalTasks === 0) {
      new Notice("No open tasks found in Archive folder");
    } else {
      if (this.settings.diagnostics.profilingEnabled) {
        console.log("Quick PARA: Archive task preview:", {
          totalFiles: archiveFiles.length,
          filesWithTasks: filesWithTasks.length,
          totalOpenTasks: totalTasks,
          files: filesWithTasks
        });
      }
      new Notice(
        `Preview: ${totalTasks} open tasks found in ${filesWithTasks.length} files. Check console for details.`
      );
    }
    (_d = this.profiler) == null ? void 0 : _d.end(handle, {
      totalTasks,
      filesWithTasks: filesWithTasks.length
    });
  }
};
var QuickParaSettingTab = class extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h1", { text: "Quick PARA Settings" });
    containerEl.createEl("p", {
      text: "Quick PARA helps you organize your Obsidian vault using the PARA method (Projects, Areas, Resources, Archive). This plugin automates folder setup, template deployment, and task management for archived notes.",
      cls: "setting-item-description"
    });
    containerEl.createEl("p", {
      text: 'Learn more about PARA: See the "PARA Method Overview" note in your Resources folder.',
      cls: "setting-item-description"
    });
    containerEl.createEl("hr");
    new Setting(containerEl).setName("Quick Actions").setHeading();
    new Setting(containerEl).setName("\u{1F680} Run Setup Wizard").setDesc("Launch the step-by-step setup wizard to create your PARA folder structure and deploy templates").addButton((button) => button.setButtonText("Run Setup Wizard").setCta().onClick(async () => {
      await this.plugin.provisioningManager.runSetupWizard();
    }));
    new Setting(containerEl).setName("\u{1F50D} Check Dependencies").setDesc("Verify that required plugins (Templater, Tasks) are installed. Make sure each plugin is also active after installation.").addButton((button) => button.setButtonText("Check Dependencies").onClick(async () => {
      await this.plugin.checkDependencies(true);
    }));
    new Setting(containerEl).setName("\u{1F3F7}\uFE0F Update All PARA Tags").setDesc("Bulk update PARA tags for all files in your vault to match their current folder locations").addButton((button) => button.setButtonText("Update All Tags").onClick(async () => {
      await this.plugin.taggingManager.bulkUpdateTags();
    }));
    new Setting(containerEl).setName("\u{1F4DD} Deploy PARA Templates").setDesc("Install default templates for notes in each PARA folder (inbox, projects, areas, resources, archive), plus the PARA Method Overview guide. These are starting points you can customize to your liking. Set these templates in Templater plugin settings to use them when creating new notes. Only creates missing templates, will not overwrite your customizations.").addButton((button) => button.setButtonText("Deploy Templates").onClick(async () => {
      await this.plugin.templateManager.deployAllTemplates();
    }));
    new Setting(containerEl).setName("\u274C Cancel Archive Tasks").setDesc("Cancel all open tasks in your Archive folder. Useful for cleaning up tasks from cancelled or completed projects.").addButton((button) => button.setButtonText("Cancel Archive Tasks").setWarning().onClick(async () => {
      if (confirm("This will cancel all open tasks in your Archive folder by converting [ ] to [-]. This cannot be undone except through undo history.\n\nContinue?")) {
        await this.plugin.taskManager.cancelArchiveTasks();
      }
    }));
    new Setting(containerEl).setName("Required Dependencies").setHeading();
    const templaterLink = containerEl.createEl("div", { cls: "setting-item-description" });
    templaterLink.appendText("\u2022 ");
    templaterLink.createEl("strong", { text: "Templater" });
    templaterLink.appendText(": Required for template variable substitution. ");
    templaterLink.createEl("a", { text: "Install from Community Plugins", href: "obsidian://show-plugin?id=templater-obsidian" });
    const tasksLink = containerEl.createEl("div", { cls: "setting-item-description" });
    tasksLink.appendText("\u2022 ");
    tasksLink.createEl("strong", { text: "Tasks" });
    tasksLink.appendText(": Required for task management features. ");
    tasksLink.createEl("a", { text: "Install from Community Plugins", href: "obsidian://show-plugin?id=obsidian-tasks-plugin" });
    containerEl.createEl("hr");
    new Setting(containerEl).setName("PARA Folder Configuration").setHeading();
    containerEl.createEl("p", {
      text: "Configure the names of your five core PARA folders. These folders will be created automatically during setup if they don't exist. The plugin uses these paths to determine where notes belong and what properties to assign.",
      cls: "setting-item-description"
    });
    containerEl.createEl("p", {
      text: 'Note: Folder names are case-insensitive. The plugin will match "1 - projects", "1 - Projects", or "1 - PROJECTS" equally.',
      cls: "setting-item-description"
    });
    const folders = this.app.vault.getAllLoadedFiles().filter((f) => f.children !== void 0).map((f) => f.path).sort();
    const datalistId = "para-folder-suggest";
    const datalist = containerEl.createEl("datalist", { attr: { id: datalistId } });
    folders.forEach((folder) => {
      datalist.createEl("option", { value: folder });
    });
    const inboxSetting = new Setting(containerEl).setName("Inbox Folder").setDesc("Top-level folder for inbox items");
    const inboxInput = inboxSetting.controlEl.createEl("input", {
      type: "text",
      placeholder: "0 - INBOX",
      value: this.plugin.settings.paraFolders.inbox,
      attr: { list: datalistId }
    });
    inboxInput.style.width = "100%";
    inboxInput.addEventListener("input", async (e) => {
      this.plugin.settings.paraFolders.inbox = e.target.value.trim();
      await this.plugin.saveSettings();
    });
    const projectsSetting = new Setting(containerEl).setName("Projects Folder").setDesc("Top-level folder for active projects");
    const projectsInput = projectsSetting.controlEl.createEl("input", {
      type: "text",
      placeholder: "1 - PROJECTS",
      value: this.plugin.settings.paraFolders.projects,
      attr: { list: datalistId }
    });
    projectsInput.style.width = "100%";
    projectsInput.addEventListener("input", async (e) => {
      this.plugin.settings.paraFolders.projects = e.target.value.trim();
      await this.plugin.saveSettings();
    });
    const areasSetting = new Setting(containerEl).setName("Areas Folder").setDesc("Top-level folder for ongoing areas");
    const areasInput = areasSetting.controlEl.createEl("input", {
      type: "text",
      placeholder: "2 - AREAS",
      value: this.plugin.settings.paraFolders.areas,
      attr: { list: datalistId }
    });
    areasInput.style.width = "100%";
    areasInput.addEventListener("input", async (e) => {
      this.plugin.settings.paraFolders.areas = e.target.value.trim();
      await this.plugin.saveSettings();
    });
    const resourcesSetting = new Setting(containerEl).setName("Resources Folder").setDesc("Top-level folder for reference materials");
    const resourcesInput = resourcesSetting.controlEl.createEl("input", {
      type: "text",
      placeholder: "3 - RESOURCES",
      value: this.plugin.settings.paraFolders.resources,
      attr: { list: datalistId }
    });
    resourcesInput.style.width = "100%";
    resourcesInput.addEventListener("input", async (e) => {
      this.plugin.settings.paraFolders.resources = e.target.value.trim();
      await this.plugin.saveSettings();
    });
    const archiveSetting = new Setting(containerEl).setName("Archive Folder").setDesc("Top-level folder for archived items");
    const archiveInput = archiveSetting.controlEl.createEl("input", {
      type: "text",
      placeholder: "4 - ARCHIVE",
      value: this.plugin.settings.paraFolders.archive,
      attr: { list: datalistId }
    });
    archiveInput.style.width = "100%";
    archiveInput.addEventListener("input", async (e) => {
      this.plugin.settings.paraFolders.archive = e.target.value.trim();
      await this.plugin.saveSettings();
    });
    containerEl.createEl("hr");
    new Setting(containerEl).setName("Automatic Tagging Behavior").setHeading();
    containerEl.createEl("p", {
      text: `Control how the plugin automatically assigns properties and tags when you create or move notes. The "para" property (locked to this name) always reflects a note's current PARA location, while subfolder tags provide historical context.`,
      cls: "setting-item-description"
    });
    new Setting(containerEl).setName("Preserve Subfolder Tags").setDesc("When enabled, tags from subfolder names persist even when you move notes between PARA folders. This preserves project context over time.").addToggle((toggle) => toggle.setValue(this.plugin.settings.tagging.persistSubfolderTags).onChange(async (value) => {
      this.plugin.settings.tagging.persistSubfolderTags = value;
      await this.plugin.saveSettings();
    }));
    containerEl.createEl("hr");
    new Setting(containerEl).setName("PARA Templates").setHeading();
    containerEl.createEl("p", {
      text: 'Manage the default templates that get deployed to your vault. Templates are stored in "3 - RESOURCES/TEMPLATES/" and use Templater syntax for dynamic content.',
      cls: "setting-item-description"
    });
    containerEl.createEl("p", {
      text: 'Note: Template files themselves never receive PARA properties - they remain "clean" so new notes created from them start fresh.',
      cls: "setting-item-description"
    });
    new Setting(containerEl).setName("Auto-Deploy Templates").setDesc("Automatically deploy templates during setup wizard").addToggle((toggle) => toggle.setValue(this.plugin.settings.templates.autoDeployOnSetup).onChange(async (value) => {
      this.plugin.settings.templates.autoDeployOnSetup = value;
      await this.plugin.saveSettings();
    }));
    new Setting(containerEl).setName("Clean Template Files").setDesc("Use this if when you create new notes, they are being pre-assigned odd tags or PARA properties that don't match the folder you place them in. This resets template files to remove any accidentally saved frontmatter.").addButton((button) => button.setButtonText("Clean Templates").onClick(async () => {
      await this.plugin.taggingManager.cleanTemplateFiles();
    }));
    containerEl.createEl("hr");
    new Setting(containerEl).setName("Diagnostics & Profiling").setHeading();
    containerEl.createEl("p", {
      text: "Use these options while working on Issue B (mobile optimization) to capture performance timings and event counts. Disable profiling when not actively benchmarking.",
      cls: "setting-item-description"
    });
    new Setting(containerEl).setName("Enable profiling logs").setDesc("Records timing data for key operations and warns when a call exceeds the configured threshold.").addToggle((toggle) => toggle.setValue(this.plugin.settings.diagnostics.profilingEnabled).onChange(async (value) => {
      this.plugin.settings.diagnostics.profilingEnabled = value;
      await this.plugin.saveSettings();
      if (!value && this.plugin.settings.diagnostics.logSummaryOnUnload) {
        this.plugin.logPerformanceSnapshot("profiling-disabled");
      }
      this.plugin.applyProfilerSettings();
    }));
    new Setting(containerEl).setName("Slow operation threshold (ms)").setDesc("Operations taking longer than this will trigger a console warning.").addText((text) => text.setPlaceholder("200").setValue(String(this.plugin.settings.diagnostics.slowOperationThresholdMs)).onChange(async (value) => {
      const parsed = Number(value);
      if (!Number.isNaN(parsed) && parsed > 0) {
        this.plugin.settings.diagnostics.slowOperationThresholdMs = parsed;
        await this.plugin.saveSettings();
        this.plugin.applyProfilerSettings();
      }
    }));
    new Setting(containerEl).setName("Log summary on unload").setDesc("Automatically logs a profiling summary when the plugin unloads or profiling is turned off.").addToggle((toggle) => toggle.setValue(this.plugin.settings.diagnostics.logSummaryOnUnload).onChange(async (value) => {
      this.plugin.settings.diagnostics.logSummaryOnUnload = value;
      await this.plugin.saveSettings();
    }));
    new Setting(containerEl).setName("Log snapshot now").setDesc("Writes the current counters and timings to the developer console.").addButton((button) => button.setButtonText("Log Snapshot").onClick(() => {
      if (!this.plugin.settings.diagnostics.profilingEnabled) {
        new Notice("Enable profiling before logging a snapshot.");
        return;
      }
      this.plugin.logPerformanceSnapshot("settings-panel");
    }));
    new Setting(containerEl).setName("Reset profiling session").setDesc("Clears accumulated counters/timings and restarts the profiling clock.").addButton((button) => button.setButtonText("Reset Counters").onClick(() => {
      if (this.plugin.profiler) {
        this.plugin.profiler.reset();
        new Notice("Profiling session reset.");
      }
    }));
    containerEl.createEl("hr");
    new Setting(containerEl).setName("Task Management").setHeading();
    containerEl.createEl("p", {
      text: "When notes are moved to Archive, they often contain open tasks that are no longer relevant. Use these tools to automatically cancel those tasks.",
      cls: "setting-item-description"
    });
    new Setting(containerEl).setName("Automatically cancel tasks when archiving").setDesc("When a note is moved to Archive, automatically cancel all open tasks [ ] \u2192 [-]. Disabled by default for safety.").addToggle((toggle) => toggle.setValue(this.plugin.settings.tasks.autoCancelOnArchive).onChange(async (value) => {
      this.plugin.settings.tasks.autoCancelOnArchive = value;
      await this.plugin.saveSettings();
    }));
    new Setting(containerEl).setName("Show notices for auto-cancelled tasks").setDesc("Display a notification when tasks are automatically cancelled during archiving").addToggle((toggle) => toggle.setValue(this.plugin.settings.tasks.showCancellationNotices).onChange(async (value) => {
      this.plugin.settings.tasks.showCancellationNotices = value;
      await this.plugin.saveSettings();
    }));
    new Setting(containerEl).setName("Manual Task Operations").setHeading();
    new Setting(containerEl).setName("\u{1F50D} Preview Archive Tasks").setDesc("See how many open tasks exist in your Archive folder without making any changes").addButton((button) => button.setButtonText("Preview").onClick(async () => {
      await this.plugin.taskManager.previewArchiveTaskCancellation();
    }));
    new Setting(containerEl).setName("\u274C Cancel Archive Tasks").setDesc("Cancel all open tasks in Archive folder (converts [ ] to [-]). This is useful for cleaning up duplicative or cancelled tasks.").addButton((button) => button.setButtonText("Cancel Archive Tasks").setWarning().onClick(async () => {
      if (confirm("This will cancel all open tasks in your Archive folder by converting [ ] to [-]. This cannot be undone except through undo history.\n\nContinue?")) {
        await this.plugin.taskManager.cancelArchiveTasks();
      }
    }));
    new Setting(containerEl).setName("\u274C Cancel Current File Tasks").setDesc("Cancel all open tasks in the currently active file").addButton((button) => button.setButtonText("Cancel Current File").onClick(async () => {
      await this.plugin.taskManager.cancelCurrentFileTasks();
    }));
    containerEl.createEl("p", {
      text: "Tip: You can also access these commands from the Command Palette (Ctrl/Cmd+P).",
      cls: "setting-item-description"
    });
    containerEl.createEl("hr");
    new Setting(containerEl).setName("Advanced Settings").setHeading();
    new Setting(containerEl).setName("Reset to Defaults").setDesc("\u26A0\uFE0F WARNING: This will restore all settings to defaults AND regenerate all templates from defaults, overwriting any customizations you made. Your folders and notes will not be affected.").addButton((button) => button.setButtonText("Reset All Settings").setWarning().onClick(async () => {
      if (confirm("\u26A0\uFE0F WARNING: This will:\n\n1. Reset ALL plugin settings to defaults\n2. OVERWRITE all templates with defaults (your custom template changes will be lost)\n\nYour folders and notes will NOT be affected.\n\nAre you sure you want to continue?")) {
        this.plugin.settings = Object.assign({}, DEFAULT_SETTINGS);
        await this.plugin.saveSettings();
        await this.plugin.templateManager.forceRegenerateAllTemplates();
        this.display();
      }
    }));
  }
};
module.exports = class QuickParaPlugin extends Plugin {
  async onload() {
    var _a, _b;
    await this.loadSettings();
    this.initializeProfiler();
    const onloadTimer = (_a = this.profiler) == null ? void 0 : _a.start("plugin:onload");
    this.dependencyManager = new DependencyManager(this.app);
    this.provisioningManager = new ProvisioningManager(this.app, this.settings);
    this.taskManager = new TaskManager(this.app, this.settings, this.profiler);
    this.taggingManager = new TaggingManager(this.app, this.settings, this.profiler, this.taskManager);
    this.agendaManager = new AgendaManager(this.app, this.settings, this.profiler);
    this.templateManager = new TemplateManager(this.app, this.settings, this.profiler);
    await this.checkDependencies();
    this.registerEvent(
      this.app.vault.on("rename", async (file, oldPath) => {
        var _a2, _b2, _c;
        if (file.extension !== "md") return;
        if (oldPath !== file.path) {
          (_a2 = this.profiler) == null ? void 0 : _a2.increment("events:rename");
          const handle = (_b2 = this.profiler) == null ? void 0 : _b2.start("events:rename:update");
          try {
            await this.taggingManager.updateParaTags(file, { oldPath });
          } finally {
            (_c = this.profiler) == null ? void 0 : _c.end(handle, { path: file.path });
          }
        }
      })
    );
    this.registerEvent(
      this.app.vault.on("create", async (file) => {
        var _a2;
        if (file.extension !== "md") return;
        (_a2 = this.profiler) == null ? void 0 : _a2.increment("events:create");
        setTimeout(async () => {
          var _a3, _b2;
          const handle = (_a3 = this.profiler) == null ? void 0 : _a3.start("events:create:update");
          try {
            await this.taggingManager.updateParaTags(file);
          } finally {
            (_b2 = this.profiler) == null ? void 0 : _b2.end(handle, { path: file.path });
          }
        }, 500);
      })
    );
    this.registerEvent(
      this.app.vault.on("modify", async (file) => {
        var _a2, _b2, _c, _d, _e;
        if (file.extension !== "md") return;
        (_a2 = this.profiler) == null ? void 0 : _a2.increment("events:modify");
        const stat = (_b2 = file.stat) != null ? _b2 : await this.app.vault.adapter.stat(file.path);
        const fileAge = Date.now() - stat.ctime;
        if (fileAge < 5e3) {
          const handle = (_c = this.profiler) == null ? void 0 : _c.start("events:modify:update");
          try {
            await this.taggingManager.updateParaTags(file);
          } finally {
            (_d = this.profiler) == null ? void 0 : _d.end(handle, { path: file.path, fileAge });
          }
        } else {
          (_e = this.profiler) == null ? void 0 : _e.increment("events:modify:skipped-age");
        }
      })
    );
    this.addCommand({
      id: "setup-para",
      name: "Run PARA Setup Wizard",
      callback: async () => {
        await this.provisioningManager.runSetupWizard();
      }
    });
    this.addCommand({
      id: "update-para-tags",
      name: "Update PARA tags for current file",
      callback: async () => {
        const file = this.app.workspace.getActiveFile();
        if (file) {
          await this.taggingManager.updateParaTags(file);
          new Notice("PARA tags updated!");
        } else {
          new Notice("No active file");
        }
      }
    });
    this.addCommand({
      id: "update-all-para-tags",
      name: "Update PARA tags for all files",
      callback: async () => {
        await this.taggingManager.bulkUpdateTags();
      }
    });
    this.addCommand({
      id: "deploy-templates",
      name: "Deploy PARA templates",
      callback: async () => {
        await this.templateManager.deployAllTemplates();
      }
    });
    this.addCommand({
      id: "clean-template-files",
      name: "Clean PARA properties from template files",
      callback: async () => {
        await this.taggingManager.cleanTemplateFiles();
      }
    });
    this.addCommand({
      id: "log-performance-snapshot",
      name: "Log profiling snapshot to console",
      callback: () => {
        var _a2;
        if (!((_a2 = this.settings.diagnostics) == null ? void 0 : _a2.profilingEnabled)) {
          new Notice("Enable profiling in settings before logging a snapshot.");
          return;
        }
        this.logPerformanceSnapshot("command");
      }
    });
    this.addCommand({
      id: "check-dependencies",
      name: "Check plugin dependencies",
      callback: async () => {
        await this.checkDependencies(true);
      }
    });
    this.addCommand({
      id: "cancel-archive-tasks",
      name: "Cancel all open tasks in Archive folder",
      callback: async () => {
        await this.taskManager.cancelArchiveTasks();
      }
    });
    this.addCommand({
      id: "cancel-current-file-tasks",
      name: "Cancel all open tasks in current file",
      callback: async () => {
        await this.taskManager.cancelCurrentFileTasks();
      }
    });
    this.addCommand({
      id: "preview-archive-task-cancellation",
      name: "Preview archive task cancellation (dry run)",
      callback: async () => {
        await this.taskManager.previewArchiveTaskCancellation();
      }
    });
    this.addSettingTab(new QuickParaSettingTab(this.app, this));
    if (this.settings.firstRun) {
      await this.handleFirstRun();
    }
    (_b = this.profiler) == null ? void 0 : _b.end(onloadTimer, { status: "loaded" });
  }
  initializeProfiler() {
    var _a, _b, _c, _d;
    this.profiler = new PerformanceProfiler({
      enabled: (_b = (_a = this.settings) == null ? void 0 : _a.diagnostics) == null ? void 0 : _b.profilingEnabled,
      slowThreshold: (_d = (_c = this.settings) == null ? void 0 : _c.diagnostics) == null ? void 0 : _d.slowOperationThresholdMs
    });
  }
  applyProfilerSettings() {
    var _a, _b, _c, _d;
    if (!this.profiler) {
      this.initializeProfiler();
      return;
    }
    this.profiler.configure({
      slowThreshold: (_b = (_a = this.settings) == null ? void 0 : _a.diagnostics) == null ? void 0 : _b.slowOperationThresholdMs
    });
    this.profiler.setEnabled((_d = (_c = this.settings) == null ? void 0 : _c.diagnostics) == null ? void 0 : _d.profilingEnabled);
  }
  logPerformanceSnapshot(reason = "manual") {
    if (!this.profiler) {
      console.info("Quick PARA: Profiler not initialized");
      return;
    }
    this.profiler.logSummary(reason);
  }
  async checkDependencies(showNotice = false) {
    const result = await this.dependencyManager.checkDependencies();
    if (!result.allMet) {
      if (showNotice) {
        await this.dependencyManager.showDependencyWarning(result.missing);
      }
      console.warn("Quick PARA: Some dependencies are missing", result.missing);
    } else if (showNotice) {
      new Notice("All dependencies are installed!");
    }
    return result;
  }
  async handleFirstRun() {
    setTimeout(async () => {
      new Notice("Welcome to Quick PARA! Click the grid icon to run setup.");
      this.settings.firstRun = false;
      await this.saveSettings();
    }, 2e3);
  }
  async loadSettings() {
    var _a;
    const saved = await this.loadData() || {};
    const defaults = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    this.settings = Object.assign({}, defaults, saved);
    for (const [group, groupDefaults] of Object.entries(defaults)) {
      if (groupDefaults && typeof groupDefaults === "object" && !Array.isArray(groupDefaults)) {
        const savedGroup = saved[group];
        this.settings[group] = Object.assign(groupDefaults, typeof savedGroup === "object" ? savedGroup : void 0);
      }
    }
    if (this.settings.agendaGeneration && !saved.projectUpdates) {
      if ((_a = this.settings.diagnostics) == null ? void 0 : _a.profilingEnabled) {
        console.log("Migrating old agendaGeneration settings to projectUpdates");
      }
      this.settings.projectUpdates = {
        enabled: this.settings.agendaGeneration.enabled || false,
        kanbanFile: this.settings.agendaGeneration.kanbanFile || "0 - INBOX/Project Dashboard.md",
        configs: []
      };
    }
    if (!this.settings.projectUpdates.kanbanFile) {
      this.settings.projectUpdates.kanbanFile = "0 - INBOX/Project Dashboard.md";
    }
    if (this.settings.tagging && this.settings.tagging.migrateOldTags !== void 0) {
      delete this.settings.tagging.migrateOldTags;
    }
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
  onunload() {
    var _a, _b;
    if (((_b = (_a = this.settings) == null ? void 0 : _a.diagnostics) == null ? void 0 : _b.profilingEnabled) && this.settings.diagnostics.logSummaryOnUnload) {
      this.logPerformanceSnapshot("plugin-unload");
    }
  }
};
module.exports.TaggingManager = TaggingManager;
module.exports.planParaFrontmatter = planParaFrontmatter;
module.exports.planParaHistory = planParaHistory;
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsic3JjL3BlcmZvcm1hbmNlLXByb2ZpbGVyLmpzIiwgInNyYy9pbmRleC5qcyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiY2xhc3MgUGVyZm9ybWFuY2VQcm9maWxlciB7XG4gICAgY29uc3RydWN0b3Iob3B0aW9ucyA9IHt9KSB7XG4gICAgICAgIHRoaXMuZW5hYmxlZCA9IG9wdGlvbnMuZW5hYmxlZCA/PyBmYWxzZTtcbiAgICAgICAgdGhpcy5zbG93VGhyZXNob2xkID0gb3B0aW9ucy5zbG93VGhyZXNob2xkID8/IDIwMDtcbiAgICAgICAgdGhpcy5yZXNldCgpO1xuICAgIH1cblxuICAgIHJlc2V0KCkge1xuICAgICAgICB0aGlzLnRpbWVycyA9IG5ldyBNYXAoKTtcbiAgICAgICAgdGhpcy5zdGF0cyA9IG5ldyBNYXAoKTtcbiAgICAgICAgdGhpcy5jb3VudGVycyA9IG5ldyBNYXAoKTtcbiAgICAgICAgdGhpcy5zZXNzaW9uU3RhcnQgPSBEYXRlLm5vdygpO1xuICAgICAgICB0aGlzLnRpbWVyQ291bnRlciA9IDA7XG4gICAgfVxuXG4gICAgbm93KCkge1xuICAgICAgICBpZiAodHlwZW9mIHBlcmZvcm1hbmNlICE9PSAndW5kZWZpbmVkJyAmJiB0eXBlb2YgcGVyZm9ybWFuY2Uubm93ID09PSAnZnVuY3Rpb24nKSB7XG4gICAgICAgICAgICByZXR1cm4gcGVyZm9ybWFuY2Uubm93KCk7XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIERhdGUubm93KCk7XG4gICAgfVxuXG4gICAgc2V0RW5hYmxlZChlbmFibGVkKSB7XG4gICAgICAgIGlmICh0aGlzLmVuYWJsZWQgPT09IGVuYWJsZWQpIHtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIHRoaXMuZW5hYmxlZCA9IGVuYWJsZWQ7XG4gICAgICAgIGlmIChlbmFibGVkKSB7XG4gICAgICAgICAgICB0aGlzLnJlc2V0KCk7XG4gICAgICAgICAgICBjb25zb2xlLmluZm8oJ1tRdWljayBQQVJBXVtQZXJmXSBQcm9maWxpbmcgZW5hYmxlZCcpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgY29uc29sZS5pbmZvKCdbUXVpY2sgUEFSQV1bUGVyZl0gUHJvZmlsaW5nIGRpc2FibGVkJyk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICBjb25maWd1cmUob3B0aW9ucyA9IHt9KSB7XG4gICAgICAgIGlmICh0eXBlb2Ygb3B0aW9ucy5zbG93VGhyZXNob2xkID09PSAnbnVtYmVyJyAmJiAhTnVtYmVyLmlzTmFOKG9wdGlvbnMuc2xvd1RocmVzaG9sZCkpIHtcbiAgICAgICAgICAgIHRoaXMuc2xvd1RocmVzaG9sZCA9IG9wdGlvbnMuc2xvd1RocmVzaG9sZDtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIHN0YXJ0KGxhYmVsKSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8ICFsYWJlbCkge1xuICAgICAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBoYW5kbGUgPSBgJHtsYWJlbH06JHt0aGlzLnRpbWVyQ291bnRlcisrfWA7XG4gICAgICAgIHRoaXMudGltZXJzLnNldChoYW5kbGUsIHtcbiAgICAgICAgICAgIGxhYmVsLFxuICAgICAgICAgICAgc3RhcnQ6IHRoaXMubm93KClcbiAgICAgICAgfSk7XG4gICAgICAgIHJldHVybiBoYW5kbGU7XG4gICAgfVxuXG4gICAgZW5kKGhhbmRsZSwgY29udGV4dCA9IHt9KSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8ICFoYW5kbGUpIHtcbiAgICAgICAgICAgIHJldHVybiBudWxsO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgdGltZXIgPSB0aGlzLnRpbWVycy5nZXQoaGFuZGxlKTtcbiAgICAgICAgaWYgKCF0aW1lcikge1xuICAgICAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBkdXJhdGlvbiA9IHRoaXMubm93KCkgLSB0aW1lci5zdGFydDtcbiAgICAgICAgdGhpcy50aW1lcnMuZGVsZXRlKGhhbmRsZSk7XG4gICAgICAgIHRoaXMucmVjb3JkRHVyYXRpb24odGltZXIubGFiZWwsIGR1cmF0aW9uLCBjb250ZXh0KTtcbiAgICAgICAgcmV0dXJuIGR1cmF0aW9uO1xuICAgIH1cblxuICAgIGFzeW5jIHRpbWUobGFiZWwsIGZuLCBjb250ZXh0QnVpbGRlcikge1xuICAgICAgICBpZiAodHlwZW9mIGZuICE9PSAnZnVuY3Rpb24nKSB7XG4gICAgICAgICAgICByZXR1cm4gbnVsbDtcbiAgICAgICAgfVxuXG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkKSB7XG4gICAgICAgICAgICByZXR1cm4gZm4oKTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IGhhbmRsZSA9IHRoaXMuc3RhcnQobGFiZWwpO1xuICAgICAgICB0cnkge1xuICAgICAgICAgICAgcmV0dXJuIGF3YWl0IGZuKCk7XG4gICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICBjb25zdCBjb250ZXh0ID0gdHlwZW9mIGNvbnRleHRCdWlsZGVyID09PSAnZnVuY3Rpb24nXG4gICAgICAgICAgICAgICAgPyBjb250ZXh0QnVpbGRlcigpXG4gICAgICAgICAgICAgICAgOiAoY29udGV4dEJ1aWxkZXIgfHwge30pO1xuICAgICAgICAgICAgdGhpcy5lbmQoaGFuZGxlLCBjb250ZXh0KTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIHJlY29yZER1cmF0aW9uKGxhYmVsLCBkdXJhdGlvbiwgY29udGV4dCA9IHt9KSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8IHR5cGVvZiBkdXJhdGlvbiAhPT0gJ251bWJlcicpIHtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IHN0YXRzID0gdGhpcy5zdGF0cy5nZXQobGFiZWwpIHx8IHtcbiAgICAgICAgICAgIGNvdW50OiAwLFxuICAgICAgICAgICAgdG90YWxNczogMCxcbiAgICAgICAgICAgIG1heE1zOiAwLFxuICAgICAgICAgICAgbWluTXM6IG51bGwsXG4gICAgICAgICAgICBsYXN0Q29udGV4dDogbnVsbFxuICAgICAgICB9O1xuXG4gICAgICAgIHN0YXRzLmNvdW50ICs9IDE7XG4gICAgICAgIHN0YXRzLnRvdGFsTXMgKz0gZHVyYXRpb247XG4gICAgICAgIHN0YXRzLm1heE1zID0gTWF0aC5tYXgoc3RhdHMubWF4TXMsIGR1cmF0aW9uKTtcbiAgICAgICAgc3RhdHMubWluTXMgPSBzdGF0cy5taW5NcyA9PT0gbnVsbCA/IGR1cmF0aW9uIDogTWF0aC5taW4oc3RhdHMubWluTXMsIGR1cmF0aW9uKTtcbiAgICAgICAgc3RhdHMubGFzdENvbnRleHQgPSBjb250ZXh0O1xuXG4gICAgICAgIHRoaXMuc3RhdHMuc2V0KGxhYmVsLCBzdGF0cyk7XG5cbiAgICAgICAgY29uc3QgZHVyYXRpb25MYWJlbCA9IGR1cmF0aW9uLnRvRml4ZWQoMik7XG4gICAgICAgIGlmIChkdXJhdGlvbiA+PSB0aGlzLnNsb3dUaHJlc2hvbGQpIHtcbiAgICAgICAgICAgIGNvbnNvbGUud2FybihgW1F1aWNrIFBBUkFdW1BlcmZdICR7bGFiZWx9IHRvb2sgJHtkdXJhdGlvbkxhYmVsfW1zYCwgY29udGV4dCk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBjb25zb2xlLmRlYnVnKGBbUXVpY2sgUEFSQV1bUGVyZl0gJHtsYWJlbH06ICR7ZHVyYXRpb25MYWJlbH1tc2AsIGNvbnRleHQpO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgaW5jcmVtZW50KGxhYmVsKSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8ICFsYWJlbCkge1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgY291bnQgPSAodGhpcy5jb3VudGVycy5nZXQobGFiZWwpIHx8IDApICsgMTtcbiAgICAgICAgdGhpcy5jb3VudGVycy5zZXQobGFiZWwsIGNvdW50KTtcbiAgICAgICAgcmV0dXJuIGNvdW50O1xuICAgIH1cblxuICAgIHN1bW1hcml6ZSgpIHtcbiAgICAgICAgY29uc3Qgc3RhdHMgPSB7fTtcbiAgICAgICAgZm9yIChjb25zdCBbbGFiZWwsIGVudHJ5XSBvZiB0aGlzLnN0YXRzLmVudHJpZXMoKSkge1xuICAgICAgICAgICAgc3RhdHNbbGFiZWxdID0ge1xuICAgICAgICAgICAgICAgIGNvdW50OiBlbnRyeS5jb3VudCxcbiAgICAgICAgICAgICAgICB0b3RhbE1zOiBOdW1iZXIoZW50cnkudG90YWxNcy50b0ZpeGVkKDIpKSxcbiAgICAgICAgICAgICAgICBhdmdNczogZW50cnkuY291bnQgPyBOdW1iZXIoKGVudHJ5LnRvdGFsTXMgLyBlbnRyeS5jb3VudCkudG9GaXhlZCgyKSkgOiAwLFxuICAgICAgICAgICAgICAgIG1heE1zOiBOdW1iZXIoZW50cnkubWF4TXMudG9GaXhlZCgyKSksXG4gICAgICAgICAgICAgICAgbWluTXM6IGVudHJ5Lm1pbk1zID09PSBudWxsID8gbnVsbCA6IE51bWJlcihlbnRyeS5taW5Ncy50b0ZpeGVkKDIpKVxuICAgICAgICAgICAgfTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IGNvdW50ZXJzID0ge307XG4gICAgICAgIGZvciAoY29uc3QgW2xhYmVsLCBjb3VudF0gb2YgdGhpcy5jb3VudGVycy5lbnRyaWVzKCkpIHtcbiAgICAgICAgICAgIGNvdW50ZXJzW2xhYmVsXSA9IGNvdW50O1xuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgIGVuYWJsZWQ6IHRoaXMuZW5hYmxlZCxcbiAgICAgICAgICAgIHNsb3dUaHJlc2hvbGQ6IHRoaXMuc2xvd1RocmVzaG9sZCxcbiAgICAgICAgICAgIHNlc3Npb25TdGFydDogdGhpcy5zZXNzaW9uU3RhcnQsXG4gICAgICAgICAgICBzZXNzaW9uRHVyYXRpb25NczogRGF0ZS5ub3coKSAtIHRoaXMuc2Vzc2lvblN0YXJ0LFxuICAgICAgICAgICAgc3RhdHMsXG4gICAgICAgICAgICBjb3VudGVyc1xuICAgICAgICB9O1xuICAgIH1cblxuICAgIGxvZ1N1bW1hcnkocmVhc29uID0gJ21hbnVhbCcpIHtcbiAgICAgICAgaWYgKCF0aGlzLmVuYWJsZWQpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuaW5mbygnW1F1aWNrIFBBUkFdW1BlcmZdIFByb2ZpbGluZyBkaXNhYmxlZDsgbm8gc3VtbWFyeSB0byBsb2cuJyk7XG4gICAgICAgICAgICByZXR1cm4gbnVsbDtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IHN1bW1hcnkgPSB0aGlzLnN1bW1hcml6ZSgpO1xuICAgICAgICBjb25zb2xlLmdyb3VwKGBbUXVpY2sgUEFSQV1bUGVyZl0gU3VtbWFyeSAoJHtyZWFzb259KWApO1xuICAgICAgICBjb25zb2xlLmluZm8oJ1Nlc3Npb24gZHVyYXRpb24gKG1zKTonLCBzdW1tYXJ5LnNlc3Npb25EdXJhdGlvbk1zKTtcbiAgICAgICAgY29uc29sZS5pbmZvKCdTbG93IHRocmVzaG9sZCAobXMpOicsIHN1bW1hcnkuc2xvd1RocmVzaG9sZCk7XG4gICAgICAgIGNvbnNvbGUuaW5mbygnRXZlbnQgY291bnRlcnM6Jywgc3VtbWFyeS5jb3VudGVycyk7XG4gICAgICAgIGNvbnNvbGUuaW5mbygnVGltaW5nIHN0YXRzOicsIHN1bW1hcnkuc3RhdHMpO1xuICAgICAgICBjb25zb2xlLmdyb3VwRW5kKCk7XG4gICAgICAgIHJldHVybiBzdW1tYXJ5O1xuICAgIH1cbn1cblxubW9kdWxlLmV4cG9ydHMgPSB7IFBlcmZvcm1hbmNlUHJvZmlsZXIgfTtcbiIsICJjb25zdCB7IFBsdWdpbiwgTm90aWNlLCBNb2RhbCwgUGx1Z2luU2V0dGluZ1RhYiwgU2V0dGluZyB9ID0gcmVxdWlyZSgnb2JzaWRpYW4nKTtcbmNvbnN0IHsgUGVyZm9ybWFuY2VQcm9maWxlciB9ID0gcmVxdWlyZSgnLi9wZXJmb3JtYW5jZS1wcm9maWxlcicpO1xuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBERUZBVUxUIFNFVFRJTkdTXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG5cbmNvbnN0IERFRkFVTFRfU0VUVElOR1MgPSB7XG4gICAgZmlyc3RSdW46IHRydWUsXG4gICAgcGFyYUZvbGRlcnM6IHtcbiAgICAgICAgaW5ib3g6IFwiMCAtIElOQk9YXCIsXG4gICAgICAgIHByb2plY3RzOiBcIjEgLSBQUk9KRUNUU1wiLFxuICAgICAgICBhcmVhczogXCIyIC0gQVJFQVNcIixcbiAgICAgICAgcmVzb3VyY2VzOiBcIjMgLSBSRVNPVVJDRVNcIixcbiAgICAgICAgYXJjaGl2ZTogXCI0IC0gQVJDSElWRVwiXG4gICAgfSxcbiAgICB0ZW1wbGF0ZXM6IHtcbiAgICAgICAgYXV0b0RlcGxveU9uU2V0dXA6IHRydWUsXG4gICAgICAgIGJhY2t1cEJlZm9yZU92ZXJ3cml0ZTogdHJ1ZVxuICAgIH0sXG4gICAgdGFnZ2luZzoge1xuICAgICAgICBwcm9wZXJ0eU5hbWU6IFwicGFyYVwiLCAgLy8gTG9ja2VkIC0gbm90IHVzZXItY29uZmlndXJhYmxlXG4gICAgICAgIHBlcnNpc3RTdWJmb2xkZXJUYWdzOiB0cnVlXG4gICAgfSxcbiAgICB0YXNrczoge1xuICAgICAgICBhdXRvQ2FuY2VsT25BcmNoaXZlOiBmYWxzZSwgIC8vIERlZmF1bHQ6IGRpc2FibGVkIGZvciBzYWZldHlcbiAgICAgICAgc2hvd0NhbmNlbGxhdGlvbk5vdGljZXM6IHRydWUgIC8vIFNob3cgZmVlZGJhY2sgd2hlbiBhdXRvLWNhbmNlbGxpbmdcbiAgICB9LFxuICAgIGRpYWdub3N0aWNzOiB7XG4gICAgICAgIHByb2ZpbGluZ0VuYWJsZWQ6IGZhbHNlLFxuICAgICAgICBzbG93T3BlcmF0aW9uVGhyZXNob2xkTXM6IDIwMCxcbiAgICAgICAgbG9nU3VtbWFyeU9uVW5sb2FkOiB0cnVlXG4gICAgfSxcbiAgICBwcm9qZWN0VXBkYXRlczoge1xuICAgICAgICBlbmFibGVkOiBmYWxzZSxcbiAgICAgICAga2FuYmFuRmlsZTogXCIwIC0gSU5CT1gvUHJvamVjdCBEYXNoYm9hcmQubWRcIixcbiAgICAgICAgY29uZmlnczogW11cbiAgICB9XG59O1xuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBERVBFTkRFTkNZIE1BTkFHRVJcbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cblxuY2xhc3MgRGVwZW5kZW5jeU1hbmFnZXIge1xuICAgIGNvbnN0cnVjdG9yKGFwcCkge1xuICAgICAgICB0aGlzLmFwcCA9IGFwcDtcbiAgICAgICAgdGhpcy5yZXF1aXJlZFBsdWdpbnMgPSB7XG4gICAgICAgICAgICAndGVtcGxhdGVyLW9ic2lkaWFuJzoge1xuICAgICAgICAgICAgICAgIG5hbWU6ICdUZW1wbGF0ZXInLFxuICAgICAgICAgICAgICAgIGRlc2NyaXB0aW9uOiAnUmVxdWlyZWQgZm9yIHRlbXBsYXRlIHZhcmlhYmxlIHN1YnN0aXR1dGlvbicsXG4gICAgICAgICAgICAgICAgdXJsOiAnaHR0cHM6Ly9naXRodWIuY29tL1NpbGVudFZvaWQxMy9UZW1wbGF0ZXInXG4gICAgICAgICAgICB9LFxuICAgICAgICAgICAgJ29ic2lkaWFuLXRhc2tzLXBsdWdpbic6IHtcbiAgICAgICAgICAgICAgICBuYW1lOiAnVGFza3MnLFxuICAgICAgICAgICAgICAgIGRlc2NyaXB0aW9uOiAnUmVxdWlyZWQgZm9yIHRhc2sgbWFuYWdlbWVudCcsXG4gICAgICAgICAgICAgICAgdXJsOiAnaHR0cHM6Ly9naXRodWIuY29tL29ic2lkaWFuLXRhc2tzLWdyb3VwL29ic2lkaWFuLXRhc2tzJ1xuICAgICAgICAgICAgfVxuICAgICAgICB9O1xuXG4gICAgICAgIHRoaXMub3B0aW9uYWxQbHVnaW5zID0ge307XG4gICAgfVxuXG4gICAgYXN5bmMgY2hlY2tEZXBlbmRlbmNpZXMoKSB7XG4gICAgICAgIGNvbnN0IG1pc3NpbmcgPSBbXTtcbiAgICAgICAgY29uc3QgaW5zdGFsbGVkID0gW107XG5cbiAgICAgICAgZm9yIChjb25zdCBbcGx1Z2luSWQsIGluZm9dIG9mIE9iamVjdC5lbnRyaWVzKHRoaXMucmVxdWlyZWRQbHVnaW5zKSkge1xuICAgICAgICAgICAgaWYgKHRoaXMuaXNQbHVnaW5FbmFibGVkKHBsdWdpbklkKSkge1xuICAgICAgICAgICAgICAgIGluc3RhbGxlZC5wdXNoKGluZm8ubmFtZSk7XG4gICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIG1pc3NpbmcucHVzaCh7IC4uLmluZm8sIHBsdWdpbklkLCByZXF1aXJlZDogdHJ1ZSB9KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIGZvciAoY29uc3QgW3BsdWdpbklkLCBpbmZvXSBvZiBPYmplY3QuZW50cmllcyh0aGlzLm9wdGlvbmFsUGx1Z2lucykpIHtcbiAgICAgICAgICAgIGlmICh0aGlzLmlzUGx1Z2luRW5hYmxlZChwbHVnaW5JZCkpIHtcbiAgICAgICAgICAgICAgICBpbnN0YWxsZWQucHVzaChpbmZvLm5hbWUpO1xuICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICBtaXNzaW5nLnB1c2goeyAuLi5pbmZvLCBwbHVnaW5JZCwgcmVxdWlyZWQ6IGZhbHNlIH0pO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgIGFsbE1ldDogbWlzc2luZy5maWx0ZXIocCA9PiBwLnJlcXVpcmVkKS5sZW5ndGggPT09IDAsXG4gICAgICAgICAgICBpbnN0YWxsZWQsXG4gICAgICAgICAgICBtaXNzaW5nXG4gICAgICAgIH07XG4gICAgfVxuXG4gICAgaXNQbHVnaW5JbnN0YWxsZWQocGx1Z2luSWQpIHtcbiAgICAgICAgcmV0dXJuIHRoaXMuYXBwLnBsdWdpbnMubWFuaWZlc3RzW3BsdWdpbklkXSAhPT0gdW5kZWZpbmVkO1xuICAgIH1cblxuICAgIGlzUGx1Z2luRW5hYmxlZChwbHVnaW5JZCkge1xuICAgICAgICByZXR1cm4gdGhpcy5hcHAucGx1Z2lucy5lbmFibGVkUGx1Z2lucy5oYXMocGx1Z2luSWQpO1xuICAgIH1cblxuICAgIGFzeW5jIHNob3dEZXBlbmRlbmN5V2FybmluZyhtaXNzaW5nKSB7XG4gICAgICAgIGNvbnN0IG1vZGFsID0gbmV3IERlcGVuZGVuY3lXYXJuaW5nTW9kYWwodGhpcy5hcHAsIG1pc3NpbmcpO1xuICAgICAgICBtb2RhbC5vcGVuKCk7XG4gICAgfVxufVxuXG5jbGFzcyBEZXBlbmRlbmN5V2FybmluZ01vZGFsIGV4dGVuZHMgTW9kYWwge1xuICAgIGNvbnN0cnVjdG9yKGFwcCwgbWlzc2luZykge1xuICAgICAgICBzdXBlcihhcHApO1xuICAgICAgICB0aGlzLm1pc3NpbmcgPSBtaXNzaW5nO1xuICAgIH1cblxuICAgIG9uT3BlbigpIHtcbiAgICAgICAgY29uc3QgeyBjb250ZW50RWwgfSA9IHRoaXM7XG4gICAgICAgIGNvbnRlbnRFbC5lbXB0eSgpO1xuXG4gICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDInLCB7IHRleHQ6ICdQbHVnaW4gRGVwZW5kZW5jaWVzJyB9KTtcblxuICAgICAgICBjb25zdCByZXF1aXJlZCA9IHRoaXMubWlzc2luZy5maWx0ZXIocCA9PiBwLnJlcXVpcmVkKTtcbiAgICAgICAgY29uc3Qgb3B0aW9uYWwgPSB0aGlzLm1pc3NpbmcuZmlsdGVyKHAgPT4gIXAucmVxdWlyZWQpO1xuXG4gICAgICAgIGlmIChyZXF1aXJlZC5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ2gzJywgeyB0ZXh0OiAnUmVxdWlyZWQgUGx1Z2lucyAoTWlzc2luZyknIH0pO1xuICAgICAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgICAgIHRleHQ6ICdUaGVzZSBwbHVnaW5zIGFyZSByZXF1aXJlZCBmb3IgUXVpY2sgUEFSQSB0byBmdW5jdGlvbiBwcm9wZXJseS4nLFxuICAgICAgICAgICAgICAgIGNsczogJ21vZC13YXJuaW5nJ1xuICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgIGNvbnN0IHJlcUxpc3QgPSBjb250ZW50RWwuY3JlYXRlRWwoJ3VsJyk7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IHBsdWdpbiBvZiByZXF1aXJlZCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IGxpID0gcmVxTGlzdC5jcmVhdGVFbCgnbGknKTtcbiAgICAgICAgICAgICAgICBsaS5jcmVhdGVFbCgnc3Ryb25nJywgeyB0ZXh0OiBwbHVnaW4ubmFtZSB9KTtcbiAgICAgICAgICAgICAgICBsaS5hcHBlbmRUZXh0KGA6ICR7cGx1Z2luLmRlc2NyaXB0aW9ufWApO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdicicpO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdhJywgeyB0ZXh0OiAnSW5zdGFsbCcsIGhyZWY6IHBsdWdpbi51cmwgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBpZiAob3B0aW9uYWwubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMycsIHsgdGV4dDogJ09wdGlvbmFsIFBsdWdpbnMgKE1pc3NpbmcpJyB9KTtcbiAgICAgICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgICAgICB0ZXh0OiAnVGhlc2UgcGx1Z2lucyBlbmhhbmNlIFF1aWNrIFBBUkEgYnV0IGFyZSBub3QgcmVxdWlyZWQuJ1xuICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgIGNvbnN0IG9wdExpc3QgPSBjb250ZW50RWwuY3JlYXRlRWwoJ3VsJyk7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IHBsdWdpbiBvZiBvcHRpb25hbCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IGxpID0gb3B0TGlzdC5jcmVhdGVFbCgnbGknKTtcbiAgICAgICAgICAgICAgICBsaS5jcmVhdGVFbCgnc3Ryb25nJywgeyB0ZXh0OiBwbHVnaW4ubmFtZSB9KTtcbiAgICAgICAgICAgICAgICBsaS5hcHBlbmRUZXh0KGA6ICR7cGx1Z2luLmRlc2NyaXB0aW9ufWApO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdicicpO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdhJywgeyB0ZXh0OiAnSW5zdGFsbCcsIGhyZWY6IHBsdWdpbi51cmwgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBpZiAodGhpcy5taXNzaW5nLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywgeyB0ZXh0OiAnQWxsIGRlcGVuZGVuY2llcyBhcmUgaW5zdGFsbGVkIScgfSk7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBidXR0b25Db250YWluZXIgPSBjb250ZW50RWwuY3JlYXRlRWwoJ2RpdicsIHsgY2xzOiAnbW9kYWwtYnV0dG9uLWNvbnRhaW5lcicgfSk7XG4gICAgICAgIGNvbnN0IGNsb3NlQnV0dG9uID0gYnV0dG9uQ29udGFpbmVyLmNyZWF0ZUVsKCdidXR0b24nLCB7IHRleHQ6ICdDbG9zZScgfSk7XG4gICAgICAgIGNsb3NlQnV0dG9uLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4gdGhpcy5jbG9zZSgpKTtcbiAgICB9XG5cbiAgICBvbkNsb3NlKCkge1xuICAgICAgICBjb25zdCB7IGNvbnRlbnRFbCB9ID0gdGhpcztcbiAgICAgICAgY29udGVudEVsLmVtcHR5KCk7XG4gICAgfVxufVxuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBQUk9WSVNJT05JTkcgTUFOQUdFUlxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuXG5jbGFzcyBQcm92aXNpb25pbmdNYW5hZ2VyIHtcbiAgICBjb25zdHJ1Y3RvcihhcHAsIHNldHRpbmdzKSB7XG4gICAgICAgIHRoaXMuYXBwID0gYXBwO1xuICAgICAgICB0aGlzLnNldHRpbmdzID0gc2V0dGluZ3M7XG4gICAgfVxuXG4gICAgYXN5bmMgZGV0ZWN0RXhpc3RpbmdTdHJ1Y3R1cmUoKSB7XG4gICAgICAgIGNvbnN0IGRldGVjdGVkID0ge307XG4gICAgICAgIGNvbnN0IGZvbGRlcnMgPSB0aGlzLmFwcC52YXVsdC5nZXRBbGxMb2FkZWRGaWxlcygpXG4gICAgICAgICAgICAuZmlsdGVyKGYgPT4gZi5jaGlsZHJlbiAhPT0gdW5kZWZpbmVkKTsgLy8gT25seSBmb2xkZXJzXG5cbiAgICAgICAgZm9yIChjb25zdCBbbG9jYXRpb24sIGZvbGRlck5hbWVdIG9mIE9iamVjdC5lbnRyaWVzKHRoaXMuc2V0dGluZ3MucGFyYUZvbGRlcnMpKSB7XG4gICAgICAgICAgICBjb25zdCBleGlzdHMgPSBmb2xkZXJzLnNvbWUoZiA9PiBmLnBhdGggPT09IGZvbGRlck5hbWUpO1xuICAgICAgICAgICAgZGV0ZWN0ZWRbbG9jYXRpb25dID0geyBleGlzdHMsIHBhdGg6IGZvbGRlck5hbWUgfTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiBkZXRlY3RlZDtcbiAgICB9XG5cbiAgICBhc3luYyBwcm92aXNpb25Gb2xkZXJzKGNyZWF0ZU1pc3NpbmdPbmx5ID0gdHJ1ZSkge1xuICAgICAgICBjb25zdCBzdHJ1Y3R1cmUgPSBhd2FpdCB0aGlzLmRldGVjdEV4aXN0aW5nU3RydWN0dXJlKCk7XG4gICAgICAgIGNvbnN0IGNyZWF0ZWQgPSBbXTtcbiAgICAgICAgY29uc3Qgc2tpcHBlZCA9IFtdO1xuXG4gICAgICAgIGZvciAoY29uc3QgW2xvY2F0aW9uLCBpbmZvXSBvZiBPYmplY3QuZW50cmllcyhzdHJ1Y3R1cmUpKSB7XG4gICAgICAgICAgICBpZiAoaW5mby5leGlzdHMgJiYgY3JlYXRlTWlzc2luZ09ubHkpIHtcbiAgICAgICAgICAgICAgICBza2lwcGVkLnB1c2goaW5mby5wYXRoKTtcbiAgICAgICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC52YXVsdC5jcmVhdGVGb2xkZXIoaW5mby5wYXRoKTtcbiAgICAgICAgICAgICAgICBjcmVhdGVkLnB1c2goaW5mby5wYXRoKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICAgICAgaWYgKGVycm9yLm1lc3NhZ2UuaW5jbHVkZXMoJ2FscmVhZHkgZXhpc3RzJykpIHtcbiAgICAgICAgICAgICAgICAgICAgc2tpcHBlZC5wdXNoKGluZm8ucGF0aCk7XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcihgRmFpbGVkIHRvIGNyZWF0ZSBmb2xkZXIgJHtpbmZvLnBhdGh9OmAsIGVycm9yKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4geyBjcmVhdGVkLCBza2lwcGVkIH07XG4gICAgfVxuXG4gICAgYXN5bmMgcnVuU2V0dXBXaXphcmQoKSB7XG4gICAgICAgIGNvbnN0IG1vZGFsID0gbmV3IFNldHVwV2l6YXJkTW9kYWwodGhpcy5hcHAsIHRoaXMpO1xuICAgICAgICBtb2RhbC5vcGVuKCk7XG4gICAgfVxufVxuXG5jbGFzcyBTZXR1cFdpemFyZE1vZGFsIGV4dGVuZHMgTW9kYWwge1xuICAgIGNvbnN0cnVjdG9yKGFwcCwgcHJvdmlzaW9uaW5nTWFuYWdlcikge1xuICAgICAgICBzdXBlcihhcHApO1xuICAgICAgICB0aGlzLnByb3Zpc2lvbmluZ01hbmFnZXIgPSBwcm92aXNpb25pbmdNYW5hZ2VyO1xuICAgICAgICB0aGlzLnN0ZXAgPSAxO1xuICAgICAgICB0aGlzLnRvdGFsU3RlcHMgPSAzO1xuICAgIH1cblxuICAgIG9uT3BlbigpIHtcbiAgICAgICAgdGhpcy5yZW5kZXJTdGVwKCk7XG4gICAgfVxuXG4gICAgcmVuZGVyU3RlcCgpIHtcbiAgICAgICAgY29uc3QgeyBjb250ZW50RWwgfSA9IHRoaXM7XG4gICAgICAgIGNvbnRlbnRFbC5lbXB0eSgpO1xuXG4gICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDInLCB7IHRleHQ6IGBRdWljayBQQVJBIFNldHVwIChTdGVwICR7dGhpcy5zdGVwfS8ke3RoaXMudG90YWxTdGVwc30pYCB9KTtcblxuICAgICAgICBzd2l0Y2ggKHRoaXMuc3RlcCkge1xuICAgICAgICAgICAgY2FzZSAxOlxuICAgICAgICAgICAgICAgIHRoaXMucmVuZGVyV2VsY29tZVN0ZXAoY29udGVudEVsKTtcbiAgICAgICAgICAgICAgICBicmVhaztcbiAgICAgICAgICAgIGNhc2UgMjpcbiAgICAgICAgICAgICAgICB0aGlzLnJlbmRlckZvbGRlclN0ZXAoY29udGVudEVsKTtcbiAgICAgICAgICAgICAgICBicmVhaztcbiAgICAgICAgICAgIGNhc2UgMzpcbiAgICAgICAgICAgICAgICB0aGlzLnJlbmRlckNvbmZpcm1TdGVwKGNvbnRlbnRFbCk7XG4gICAgICAgICAgICAgICAgYnJlYWs7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICByZW5kZXJXZWxjb21lU3RlcChjb250ZW50RWwpIHtcbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywgeyB0ZXh0OiAnV2VsY29tZSB0byBRdWljayBQQVJBISBUaGlzIHdpemFyZCB3aWxsIGhlbHAgeW91IHNldCB1cCB5b3VyIHZhdWx0IHdpdGggdGhlIFBBUkEgbWV0aG9kLicgfSk7XG5cbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMycsIHsgdGV4dDogJ1doYXQgaXMgUEFSQT8nIH0pO1xuICAgICAgICBjb25zdCBsaXN0ID0gY29udGVudEVsLmNyZWF0ZUVsKCd1bCcpO1xuICAgICAgICBsaXN0LmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogJ1Byb2plY3RzOiBBY3RpdmUgd29yayB3aXRoIGRlYWRsaW5lcycgfSk7XG4gICAgICAgIGxpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnQXJlYXM6IE9uZ29pbmcgcmVzcG9uc2liaWxpdGllcycgfSk7XG4gICAgICAgIGxpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnUmVzb3VyY2VzOiBSZWZlcmVuY2UgbWF0ZXJpYWxzJyB9KTtcbiAgICAgICAgbGlzdC5jcmVhdGVFbCgnbGknLCB7IHRleHQ6ICdBcmNoaXZlOiBDb21wbGV0ZWQgb3IgaW5hY3RpdmUgaXRlbXMnIH0pO1xuXG4gICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgncCcsIHsgdGV4dDogJ1RoaXMgd2l6YXJkIHdpbGw6JyB9KTtcbiAgICAgICAgY29uc3Qgc2V0dXBMaXN0ID0gY29udGVudEVsLmNyZWF0ZUVsKCdvbCcpO1xuICAgICAgICBzZXR1cExpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnQ3JlYXRlIFBBUkEgZm9sZGVyIHN0cnVjdHVyZScgfSk7XG4gICAgICAgIHNldHVwTGlzdC5jcmVhdGVFbCgnbGknLCB7IHRleHQ6ICdEZXBsb3kgbm90ZSB0ZW1wbGF0ZXMnIH0pO1xuICAgICAgICBzZXR1cExpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnQ29uZmlndXJlIGF1dG9tYXRpYyB0YWdnaW5nJyB9KTtcblxuICAgICAgICB0aGlzLnJlbmRlckJ1dHRvbnMoY29udGVudEVsLCBmYWxzZSwgdHJ1ZSk7XG4gICAgfVxuXG4gICAgYXN5bmMgcmVuZGVyRm9sZGVyU3RlcChjb250ZW50RWwpIHtcbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywgeyB0ZXh0OiAnQ2hlY2tpbmcgZXhpc3RpbmcgZm9sZGVyIHN0cnVjdHVyZS4uLicgfSk7XG5cbiAgICAgICAgY29uc3Qgc3RydWN0dXJlID0gYXdhaXQgdGhpcy5wcm92aXNpb25pbmdNYW5hZ2VyLmRldGVjdEV4aXN0aW5nU3RydWN0dXJlKCk7XG5cbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMycsIHsgdGV4dDogJ1BBUkEgRm9sZGVycycgfSk7XG4gICAgICAgIGNvbnN0IHRhYmxlID0gY29udGVudEVsLmNyZWF0ZUVsKCd0YWJsZScsIHsgY2xzOiAncGFyYS1mb2xkZXJzLXRhYmxlJyB9KTtcblxuICAgICAgICBjb25zdCBoZWFkZXIgPSB0YWJsZS5jcmVhdGVFbCgndHInKTtcbiAgICAgICAgaGVhZGVyLmNyZWF0ZUVsKCd0aCcsIHsgdGV4dDogJ0xvY2F0aW9uJyB9KTtcbiAgICAgICAgaGVhZGVyLmNyZWF0ZUVsKCd0aCcsIHsgdGV4dDogJ0ZvbGRlciBQYXRoJyB9KTtcbiAgICAgICAgaGVhZGVyLmNyZWF0ZUVsKCd0aCcsIHsgdGV4dDogJ1N0YXR1cycgfSk7XG5cbiAgICAgICAgZm9yIChjb25zdCBbbG9jYXRpb24sIGluZm9dIG9mIE9iamVjdC5lbnRyaWVzKHN0cnVjdHVyZSkpIHtcbiAgICAgICAgICAgIGNvbnN0IHJvdyA9IHRhYmxlLmNyZWF0ZUVsKCd0cicpO1xuICAgICAgICAgICAgcm93LmNyZWF0ZUVsKCd0ZCcsIHsgdGV4dDogbG9jYXRpb24uY2hhckF0KDApLnRvVXBwZXJDYXNlKCkgKyBsb2NhdGlvbi5zbGljZSgxKSB9KTtcbiAgICAgICAgICAgIHJvdy5jcmVhdGVFbCgndGQnLCB7IHRleHQ6IGluZm8ucGF0aCB9KTtcbiAgICAgICAgICAgIGNvbnN0IHN0YXR1c0NlbGwgPSByb3cuY3JlYXRlRWwoJ3RkJyk7XG4gICAgICAgICAgICBzdGF0dXNDZWxsLmNyZWF0ZUVsKCdzcGFuJywge1xuICAgICAgICAgICAgICAgIHRleHQ6IGluZm8uZXhpc3RzID8gJ0V4aXN0cycgOiAnV2lsbCBjcmVhdGUnLFxuICAgICAgICAgICAgICAgIGNsczogaW5mby5leGlzdHMgPyAncGFyYS1leGlzdHMnIDogJ3BhcmEtY3JlYXRlJ1xuICAgICAgICAgICAgfSk7XG4gICAgICAgIH1cblxuICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnRXhpc3RpbmcgZm9sZGVycyB3aWxsIG5vdCBiZSBtb2RpZmllZC4gT25seSBtaXNzaW5nIGZvbGRlcnMgd2lsbCBiZSBjcmVhdGVkLicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMucmVuZGVyQnV0dG9ucyhjb250ZW50RWwsIHRydWUsIHRydWUpO1xuICAgIH1cblxuICAgIGFzeW5jIHJlbmRlckNvbmZpcm1TdGVwKGNvbnRlbnRFbCkge1xuICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ3AnLCB7IHRleHQ6ICdDcmVhdGluZyBmb2xkZXJzLi4uJyB9KTtcblxuICAgICAgICBjb25zdCByZXN1bHQgPSBhd2FpdCB0aGlzLnByb3Zpc2lvbmluZ01hbmFnZXIucHJvdmlzaW9uRm9sZGVycyh0cnVlKTtcblxuICAgICAgICBjb250ZW50RWwuZW1wdHkoKTtcbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMicsIHsgdGV4dDogJ1NldHVwIENvbXBsZXRlIScgfSk7XG5cbiAgICAgICAgaWYgKHJlc3VsdC5jcmVhdGVkLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDMnLCB7IHRleHQ6ICdDcmVhdGVkIEZvbGRlcnMnIH0pO1xuICAgICAgICAgICAgY29uc3QgY3JlYXRlZExpc3QgPSBjb250ZW50RWwuY3JlYXRlRWwoJ3VsJyk7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IGZvbGRlciBvZiByZXN1bHQuY3JlYXRlZCkge1xuICAgICAgICAgICAgICAgIGNyZWF0ZWRMaXN0LmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogZm9sZGVyIH0pO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgaWYgKHJlc3VsdC5za2lwcGVkLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDMnLCB7IHRleHQ6ICdFeGlzdGluZyBGb2xkZXJzIChTa2lwcGVkKScgfSk7XG4gICAgICAgICAgICBjb25zdCBza2lwcGVkTGlzdCA9IGNvbnRlbnRFbC5jcmVhdGVFbCgndWwnKTtcbiAgICAgICAgICAgIGZvciAoY29uc3QgZm9sZGVyIG9mIHJlc3VsdC5za2lwcGVkKSB7XG4gICAgICAgICAgICAgICAgc2tpcHBlZExpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiBmb2xkZXIgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ2gzJywgeyB0ZXh0OiAnTmV4dCBTdGVwcycgfSk7XG4gICAgICAgIGNvbnN0IG5leHRTdGVwcyA9IGNvbnRlbnRFbC5jcmVhdGVFbCgnb2wnKTtcbiAgICAgICAgbmV4dFN0ZXBzLmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogJ0luc3RhbGwgVGVtcGxhdGVyIGFuZCBUYXNrcyBwbHVnaW5zIChpZiBub3QgYWxyZWFkeSBpbnN0YWxsZWQpJyB9KTtcbiAgICAgICAgbmV4dFN0ZXBzLmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogJ0RlcGxveSB0ZW1wbGF0ZXMgdXNpbmcgdGhlIFwiRGVwbG95IFBBUkEgdGVtcGxhdGVzXCIgY29tbWFuZCcgfSk7XG4gICAgICAgIG5leHRTdGVwcy5jcmVhdGVFbCgnbGknLCB7IHRleHQ6ICdTdGFydCBjcmVhdGluZyBub3RlcyBpbiB5b3VyIFBBUkEgZm9sZGVycyEnIH0pO1xuXG4gICAgICAgIHRoaXMucmVuZGVyQnV0dG9ucyhjb250ZW50RWwsIGZhbHNlLCBmYWxzZSwgdHJ1ZSk7XG4gICAgfVxuXG4gICAgcmVuZGVyQnV0dG9ucyhjb250ZW50RWwsIHNob3dCYWNrLCBzaG93TmV4dCwgc2hvd0Nsb3NlID0gZmFsc2UpIHtcbiAgICAgICAgY29uc3QgYnV0dG9uQ29udGFpbmVyID0gY29udGVudEVsLmNyZWF0ZUVsKCdkaXYnLCB7IGNsczogJ21vZGFsLWJ1dHRvbi1jb250YWluZXInIH0pO1xuXG4gICAgICAgIGlmIChzaG93QmFjaykge1xuICAgICAgICAgICAgY29uc3QgYmFja0J1dHRvbiA9IGJ1dHRvbkNvbnRhaW5lci5jcmVhdGVFbCgnYnV0dG9uJywgeyB0ZXh0OiAnQmFjaycgfSk7XG4gICAgICAgICAgICBiYWNrQnV0dG9uLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4ge1xuICAgICAgICAgICAgICAgIHRoaXMuc3RlcC0tO1xuICAgICAgICAgICAgICAgIHRoaXMucmVuZGVyU3RlcCgpO1xuICAgICAgICAgICAgfSk7XG4gICAgICAgIH1cblxuICAgICAgICBpZiAoc2hvd05leHQpIHtcbiAgICAgICAgICAgIGNvbnN0IG5leHRCdXR0b24gPSBidXR0b25Db250YWluZXIuY3JlYXRlRWwoJ2J1dHRvbicsIHsgdGV4dDogJ05leHQnLCBjbHM6ICdtb2QtY3RhJyB9KTtcbiAgICAgICAgICAgIG5leHRCdXR0b24uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiB7XG4gICAgICAgICAgICAgICAgdGhpcy5zdGVwKys7XG4gICAgICAgICAgICAgICAgdGhpcy5yZW5kZXJTdGVwKCk7XG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfVxuXG4gICAgICAgIGlmIChzaG93Q2xvc2UpIHtcbiAgICAgICAgICAgIGNvbnN0IGNsb3NlQnV0dG9uID0gYnV0dG9uQ29udGFpbmVyLmNyZWF0ZUVsKCdidXR0b24nLCB7IHRleHQ6ICdDbG9zZScsIGNsczogJ21vZC1jdGEnIH0pO1xuICAgICAgICAgICAgY2xvc2VCdXR0b24uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiB0aGlzLmNsb3NlKCkpO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgY2FuY2VsQnV0dG9uID0gYnV0dG9uQ29udGFpbmVyLmNyZWF0ZUVsKCdidXR0b24nLCB7IHRleHQ6ICdDYW5jZWwnIH0pO1xuICAgICAgICBjYW5jZWxCdXR0b24uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiB0aGlzLmNsb3NlKCkpO1xuICAgIH1cblxuICAgIG9uQ2xvc2UoKSB7XG4gICAgICAgIGNvbnN0IHsgY29udGVudEVsIH0gPSB0aGlzO1xuICAgICAgICBjb250ZW50RWwuZW1wdHkoKTtcbiAgICB9XG59XG5cbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cbi8vIFRBR0dJTkcgTUFOQUdFUlxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuXG4vLyBHNzogcGFyYV9oaXN0b3J5IHJlY29yZHMgcmVhbCBmb2xkZXIgbW92ZXMgb25seSwgYXMge2Zyb20sIHRvLCBkYXRlfS5cbi8vIFJldHVybnMgdGhlIG5ldyBoaXN0b3J5LCBvciBudWxsIHdoZW4gbm90aGluZyBzaG91bGQgYmUgYXBwZW5kZWQuXG5mdW5jdGlvbiBwbGFuUGFyYUhpc3RvcnkoaGlzdG9yeSwgeyBmcm9tLCB0bywgZGF0ZSB9KSB7XG4gICAgaWYgKCFmcm9tIHx8ICF0byB8fCBmcm9tID09PSB0bykgcmV0dXJuIG51bGw7XG4gICAgaWYgKGhpc3RvcnkgIT0gbnVsbCAmJiAhQXJyYXkuaXNBcnJheShoaXN0b3J5KSkgcmV0dXJuIG51bGw7IC8vIG5ldmVyIGNsb2JiZXIgYSBoYW5kLXdyaXR0ZW4gdmFsdWVcbiAgICBjb25zdCBlbnRyaWVzID0gaGlzdG9yeSA/PyBbXTtcbiAgICBjb25zdCBsYXN0ID0gZW50cmllc1tlbnRyaWVzLmxlbmd0aCAtIDFdO1xuICAgIGlmIChsYXN0ICYmIGxhc3QuZnJvbSA9PT0gZnJvbSAmJiBsYXN0LnRvID09PSB0byAmJiBTdHJpbmcobGFzdC5kYXRlKSA9PT0gZGF0ZSkgcmV0dXJuIG51bGw7XG4gICAgcmV0dXJuIFsuLi5lbnRyaWVzLCB7IGZyb20sIHRvLCBkYXRlIH1dO1xufVxuXG4vKipcbiAqIFdvcmsgb3V0IHdoaWNoIHBsdWdpbi1vd25lZCBmcm9udG1hdHRlciBrZXlzIG5lZWQgdG8gY2hhbmdlIGZvciBhIG5vdGUuXG4gKiBQdXJlOiByZWFkcyBgY3VycmVudGAsIG5ldmVyIG11dGF0ZXMgaXQuIFJldHVybnMgb25seSB0aGUga2V5cyB3aG9zZSB2YWx1ZXNcbiAqIGRpZmZlciwgb3IgbnVsbCB3aGVuIHRoZSBub3RlIGFscmVhZHkgbWF0Y2hlcyAoY29udHJhY3QgY2xhdXNlIEcxNCkuXG4gKi9cbmZ1bmN0aW9uIHBsYW5QYXJhRnJvbnRtYXR0ZXIoY3VycmVudCwgeyBwcm9wZXJ0eU5hbWUsIHBhcmFMb2NhdGlvbiwgc3ViZm9sZGVyVGFncywgYXJjaGl2ZURhdGUsIGNyZWF0ZWREYXRlIH0pIHtcbiAgICBjb25zdCByYXdUYWdzID0gQXJyYXkuaXNBcnJheShjdXJyZW50LnRhZ3MpXG4gICAgICAgID8gY3VycmVudC50YWdzLm1hcCh0YWcgPT4gdGFnLnRvU3RyaW5nKCkpXG4gICAgICAgIDogY3VycmVudC50YWdzXG4gICAgICAgICAgICA/IFtjdXJyZW50LnRhZ3MudG9TdHJpbmcoKV1cbiAgICAgICAgICAgIDogW107XG5cbiAgICAvLyBEcm9wIG9sZCBwYXJhLyogdGFncyBhbmQgdGFncyB0aGUgcGx1Z2luIG1hbmFnZXMsIGtlZXAgZXZlcnl0aGluZyBlbHNlXG4gICAgLy8gKGluY2x1ZGluZyBjb250ZXh0IHRhZ3MgZnJvbSBlYXJsaWVyIGxvY2F0aW9ucylcbiAgICBjb25zdCBrZXB0VGFncyA9IHJhd1RhZ3MuZmlsdGVyKHRhZyA9PiB7XG4gICAgICAgIGNvbnN0IGxvd2VyID0gdGFnLnRvTG93ZXJDYXNlKCk7XG4gICAgICAgIHJldHVybiAhdGFnLnN0YXJ0c1dpdGgoJ3BhcmEvJykgJiZcbiAgICAgICAgICAgIGxvd2VyICE9PSAndGVtcGxhdGVzJyAmJlxuICAgICAgICAgICAgbG93ZXIgIT09ICd0ZW1wbGF0ZScgJiZcbiAgICAgICAgICAgIGxvd2VyICE9PSAncmVzb3VyY2VzJyAmJlxuICAgICAgICAgICAgbG93ZXIgIT09ICdhbGwnO1xuICAgIH0pO1xuICAgIGNvbnN0IG5leHRUYWdzID0gQXJyYXkuZnJvbShuZXcgU2V0KGtlcHRUYWdzKSk7XG4gICAgZm9yIChjb25zdCBzdWJmb2xkZXJUYWcgb2Ygc3ViZm9sZGVyVGFncykge1xuICAgICAgICBpZiAoIW5leHRUYWdzLmluY2x1ZGVzKHN1YmZvbGRlclRhZykpIG5leHRUYWdzLnB1c2goc3ViZm9sZGVyVGFnKTtcbiAgICB9XG5cbiAgICBjb25zdCBkZXNpcmVkID0geyB0YWdzOiBbJ2FsbCcsIC4uLm5leHRUYWdzXSwgW3Byb3BlcnR5TmFtZV06IHBhcmFMb2NhdGlvbiB9O1xuICAgIGlmIChhcmNoaXZlRGF0ZSAmJiAhY3VycmVudC5hcmNoaXZlZCkgZGVzaXJlZC5hcmNoaXZlZCA9IGFyY2hpdmVEYXRlO1xuICAgIGlmICghY3VycmVudC5jcmVhdGVkICYmIGNyZWF0ZWREYXRlKSBkZXNpcmVkLmNyZWF0ZWQgPSBjcmVhdGVkRGF0ZTtcblxuICAgIGNvbnN0IGNoYW5nZXMgPSB7fTtcbiAgICBmb3IgKGNvbnN0IFtrZXksIHZhbHVlXSBvZiBPYmplY3QuZW50cmllcyhkZXNpcmVkKSkge1xuICAgICAgICBpZiAoSlNPTi5zdHJpbmdpZnkoY3VycmVudFtrZXldKSAhPT0gSlNPTi5zdHJpbmdpZnkodmFsdWUpKSBjaGFuZ2VzW2tleV0gPSB2YWx1ZTtcbiAgICB9XG4gICAgcmV0dXJuIE9iamVjdC5rZXlzKGNoYW5nZXMpLmxlbmd0aCA/IGNoYW5nZXMgOiBudWxsO1xufVxuXG5jbGFzcyBUYWdnaW5nTWFuYWdlciB7XG4gICAgY29uc3RydWN0b3IoYXBwLCBzZXR0aW5ncywgcHJvZmlsZXIpIHtcbiAgICAgICAgdGhpcy5hcHAgPSBhcHA7XG4gICAgICAgIHRoaXMuc2V0dGluZ3MgPSBzZXR0aW5ncztcbiAgICAgICAgdGhpcy5wcm9maWxlciA9IHByb2ZpbGVyO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIERldGVybWluZSBQQVJBIGxvY2F0aW9uIGFuZCBzdWJmb2xkZXIgdGFnKHMpIGJhc2VkIG9uIGZpbGUgcGF0aFxuICAgICAqXG4gICAgICogTG9naWM6XG4gICAgICogLSBQQVJBIGxvY2F0aW9uIGlzIHN0b3JlZCBhcyBhIHByb3BlcnR5IChlLmcuLCBwYXJhOiBcInByb2plY3RzXCIpXG4gICAgICogLSBTdWJmb2xkZXIgdGFncyBhcmUgYXBwbGllZCBzZXBhcmF0ZWx5IGFuZCBwZXJzaXN0IGFjcm9zcyBtb3Zlc1xuICAgICAqIC0gRXhhbXBsZTogXCIxIC0gUHJvamVjdHMvUEJTV0kvU29tZSBQcm9qZWN0Lm1kXCJcbiAgICAgKiAgIFJlc3VsdHMgaW46IHBhcmEgcHJvcGVydHkgPSBcInByb2plY3RzXCIsIHRhZ3MgaW5jbHVkZSBcInBic3dpXCJcbiAgICAgKi9cbiAgICBnZXRUYWdzRnJvbVBhdGgoZmlsZVBhdGgpIHtcbiAgICAgICAgbGV0IHBhcmFMb2NhdGlvbiA9IG51bGw7XG4gICAgICAgIGNvbnN0IHN1YmZvbGRlclRhZ3MgPSBbXTtcblxuICAgICAgICAvLyBGaW5kIG1hdGNoaW5nIFBBUkEgcm9vdCBmb2xkZXIgKGNhc2UtaW5zZW5zaXRpdmUpXG4gICAgICAgIGZvciAoY29uc3QgW2xvY2F0aW9uLCBmb2xkZXJOYW1lXSBvZiBPYmplY3QuZW50cmllcyh0aGlzLnNldHRpbmdzLnBhcmFGb2xkZXJzKSkge1xuICAgICAgICAgICAgY29uc3QgbG93ZXJGaWxlUGF0aCA9IGZpbGVQYXRoLnRvTG93ZXJDYXNlKCk7XG4gICAgICAgICAgICBjb25zdCBsb3dlckZvbGRlck5hbWUgPSBmb2xkZXJOYW1lLnRvTG93ZXJDYXNlKCk7XG5cbiAgICAgICAgICAgIGlmIChsb3dlckZpbGVQYXRoLnN0YXJ0c1dpdGgobG93ZXJGb2xkZXJOYW1lICsgJy8nKSB8fCBsb3dlckZpbGVQYXRoID09PSBsb3dlckZvbGRlck5hbWUpIHtcbiAgICAgICAgICAgICAgICBwYXJhTG9jYXRpb24gPSBsb2NhdGlvbjtcblxuICAgICAgICAgICAgICAgIC8vIEV4dHJhY3Qgc3ViZm9sZGVyIHBhdGggYWZ0ZXIgdGhlIFBBUkEgcm9vdCAodXNlIG9yaWdpbmFsIGNhc2UgZm9yIGV4dHJhY3Rpb24pXG4gICAgICAgICAgICAgICAgY29uc3QgcmVtYWluaW5nUGF0aCA9IGZpbGVQYXRoLnN1YnN0cmluZyhmb2xkZXJOYW1lLmxlbmd0aCArIDEpO1xuICAgICAgICAgICAgICAgIGNvbnN0IHBhdGhQYXJ0cyA9IHJlbWFpbmluZ1BhdGguc3BsaXQoJy8nKTtcblxuICAgICAgICAgICAgICAgIC8vIElmIHRoZXJlIGFyZSBzdWJmb2xkZXJzIChub3QganVzdCB0aGUgZmlsZW5hbWUpLCBhZGQgdGhlbSBhcyB0YWdzXG4gICAgICAgICAgICAgICAgaWYgKHBhdGhQYXJ0cy5sZW5ndGggPiAxKSB7XG4gICAgICAgICAgICAgICAgICAgIC8vIEZpcnN0IHN1YmZvbGRlciBiZWNvbWVzIGEgdGFnIChsb3dlcmNhc2UsIG5vIHNwYWNlcylcbiAgICAgICAgICAgICAgICAgICAgY29uc3Qgc3ViZm9sZGVyID0gcGF0aFBhcnRzWzBdO1xuICAgICAgICAgICAgICAgICAgICBpZiAoc3ViZm9sZGVyKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAvLyBDb252ZXJ0IHRvIGxvd2VyY2FzZSBrZWJhYi1jYXNlXG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBzdWJmb2xkZXJUYWcgPSBzdWJmb2xkZXJcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAudG9Mb3dlckNhc2UoKVxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIC5yZXBsYWNlKC9cXHMrL2csICctJylcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAucmVwbGFjZSgvW15hLXowLTlcXC1dL2csICcnKTtcblxuICAgICAgICAgICAgICAgICAgICAgICAgaWYgKHN1YmZvbGRlclRhZykge1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIHN1YmZvbGRlclRhZ3MucHVzaChzdWJmb2xkZXJUYWcpO1xuICAgICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgYnJlYWs7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4geyBwYXJhTG9jYXRpb24sIHN1YmZvbGRlclRhZ3MgfTtcbiAgICB9XG5cbiAgICAvLyBvbGRQYXRoIGlzIHBhc3NlZCBvbmx5IGZvciBpbi1PYnNpZGlhbiByZW5hbWVzOiB0aGUgb25lIGV2ZW50IHRoYXQgaXMgYVxuICAgIC8vIHJlYWwgZm9sZGVyIG1vdmUsIGFuZCBzbyB0aGUgb25seSBvbmUgdGhhdCB3cml0ZXMgcGFyYV9oaXN0b3J5IChHNykuXG4gICAgYXN5bmMgdXBkYXRlUGFyYVRhZ3MoZmlsZSwgeyBvbGRQYXRoIH0gPSB7fSkge1xuICAgICAgICBpZiAoIWZpbGUpIHJldHVybjtcblxuICAgICAgICBjb25zdCBmaWxlUGF0aCA9IGZpbGUucGF0aDtcbiAgICAgICAgY29uc3QgdGltZXIgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgndGFnZ2luZzp1cGRhdGUnKTtcbiAgICAgICAgY29uc3QgY29udGV4dCA9IHsgcGF0aDogZmlsZVBhdGggfTtcblxuICAgICAgICAvLyBTa2lwIGZpbGVzIGluIFRFTVBMQVRFUyBmb2xkZXIgLSB0ZW1wbGF0ZXMgc2hvdWxkbid0IGdldCBQQVJBIHByb3BlcnRpZXNcbiAgICAgICAgaWYgKGZpbGVQYXRoLmluY2x1ZGVzKCcvVEVNUExBVEVTLycpIHx8IGZpbGVQYXRoLnN0YXJ0c1dpdGgoJ1RFTVBMQVRFUy8nKSkge1xuICAgICAgICAgICAgaWYgKHRoaXMuc2V0dGluZ3MuZGlhZ25vc3RpY3MucHJvZmlsaW5nRW5hYmxlZCkgeyBjb25zb2xlLmxvZygnUXVpY2sgUEFSQTogU2tpcHBpbmcgdGVtcGxhdGUgZmlsZTonLCBmaWxlUGF0aCk7IH1cbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmluY3JlbWVudCgndGFnZ2luZzpza2lwOnRlbXBsYXRlcycpO1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKHRpbWVyLCB7IC4uLmNvbnRleHQsIHJlYXNvbjogJ3RlbXBsYXRlJyB9KTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIERldGVybWluZSBQQVJBIGxvY2F0aW9uIGFuZCBzdWJmb2xkZXIgdGFnc1xuICAgICAgICBjb25zdCB7IHBhcmFMb2NhdGlvbiwgc3ViZm9sZGVyVGFncyB9ID0gdGhpcy5nZXRUYWdzRnJvbVBhdGgoZmlsZVBhdGgpO1xuXG4gICAgICAgIC8vIElmIGZpbGUgaXMgbm90IGluIGEgUEFSQSBmb2xkZXIsIHNraXBcbiAgICAgICAgaWYgKCFwYXJhTG9jYXRpb24pIHtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmluY3JlbWVudCgndGFnZ2luZzpza2lwOm5vbi1wYXJhJyk7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHsgLi4uY29udGV4dCwgcmVhc29uOiAnb3V0c2lkZS1wYXJhJyB9KTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIGxldCBjcmVhdGVkRGF0ZSA9IG51bGw7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICAvLyBVc2UgY2FjaGVkIHN0YXQgZmlyc3Q7IGZhbGwgYmFjayB0byBhZGFwdGVyLnN0YXQgd2hpY2ggaXMgYXN5bmNcbiAgICAgICAgICAgIGNvbnN0IHN0YXQgPSBmaWxlLnN0YXQgPz8gYXdhaXQgdGhpcy5hcHAudmF1bHQuYWRhcHRlci5zdGF0KGZpbGUucGF0aCk7XG4gICAgICAgICAgICBpZiAoc3RhdD8uY3RpbWUpIHtcbiAgICAgICAgICAgICAgICBjcmVhdGVkRGF0ZSA9IG5ldyBEYXRlKHN0YXQuY3RpbWUpLnRvSVNPU3RyaW5nKCkuc3BsaXQoJ1QnKVswXTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfSBjYXRjaCAoc3RhdEVycm9yKSB7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKCdRdWljayBQQVJBOiBGYWlsZWQgdG8gcmVhZCBmaWxlIHN0YXQgZGF0YScsIHN0YXRFcnJvcik7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBhcmNoaXZlRGF0ZSA9IHBhcmFMb2NhdGlvbiA9PT0gJ2FyY2hpdmUnXG4gICAgICAgICAgICA/IG5ldyBEYXRlKCkudG9JU09TdHJpbmcoKS5zcGxpdCgnVCcpWzBdXG4gICAgICAgICAgICA6IG51bGw7XG5cbiAgICAgICAgY29uc3QgcGxhbiA9IHtcbiAgICAgICAgICAgIHByb3BlcnR5TmFtZTogdGhpcy5zZXR0aW5ncy50YWdnaW5nLnByb3BlcnR5TmFtZSB8fCAncGFyYScsXG4gICAgICAgICAgICBwYXJhTG9jYXRpb24sXG4gICAgICAgICAgICBzdWJmb2xkZXJUYWdzOiB0aGlzLnNldHRpbmdzLnRhZ2dpbmcucGVyc2lzdFN1YmZvbGRlclRhZ3MgPyBzdWJmb2xkZXJUYWdzIDogW10sXG4gICAgICAgICAgICBhcmNoaXZlRGF0ZSxcbiAgICAgICAgICAgIGNyZWF0ZWREYXRlXG4gICAgICAgIH07XG5cbiAgICAgICAgLy8gRzE0OiB3cml0ZSBvbmx5IHdoZW4gYSBwbHVnaW4tb3duZWQgdmFsdWUgd291bGQgY2hhbmdlLCBzbyBub3RlcyB0aGF0XG4gICAgICAgIC8vIGFscmVhZHkgbWF0Y2ggdGhlaXIgZm9sZGVyIChlLmcuIGEgcHJlLXdyaXR0ZW4gYnVsayBtb3ZlKSBhcmUgbGVmdCBhbG9uZS5cbiAgICAgICAgLy8gVGhlIGNhY2hlIGNhbiBsYWcgYW4gZWRpdCBtYWRlIGluIHRoZSBzYW1lIGluc3RhbnQ7IGEgc2tpcCBpdCBjYXVzZXMgaXNcbiAgICAgICAgLy8gbGVmdCBmb3IgdGhlIHJlY29uY2lsZSBjb21tYW5kIChHMTUpIHJhdGhlciB0aGFuIHJlLXJlYWRpbmcgZXZlcnkgZmlsZS5cbiAgICAgICAgLy8gTm8gY2FjaGUgZW50cnkgeWV0IGZhbGxzIHRocm91Z2ggdG8gYSB3cml0ZS5cbiAgICAgICAgY29uc3QgbW92ZSA9IG9sZFBhdGhcbiAgICAgICAgICAgID8geyBmcm9tOiB0aGlzLmdldFRhZ3NGcm9tUGF0aChvbGRQYXRoKS5wYXJhTG9jYXRpb24sIHRvOiBwYXJhTG9jYXRpb24sIGRhdGU6IG5ldyBEYXRlKCkudG9JU09TdHJpbmcoKS5zcGxpdCgnVCcpWzBdIH1cbiAgICAgICAgICAgIDogbnVsbDtcbiAgICAgICAgY29uc3QgY2FjaGVkID0gdGhpcy5hcHAubWV0YWRhdGFDYWNoZT8uZ2V0RmlsZUNhY2hlKGZpbGUpPy5mcm9udG1hdHRlcjtcbiAgICAgICAgY29uc3QgaGlzdG9yeUNoYW5nZSA9IG1vdmUgJiYgY2FjaGVkID8gcGxhblBhcmFIaXN0b3J5KGNhY2hlZC5wYXJhX2hpc3RvcnksIG1vdmUpIDogbW92ZTtcbiAgICAgICAgaWYgKGNhY2hlZCAmJiAhcGxhblBhcmFGcm9udG1hdHRlcihjYWNoZWQsIHBsYW4pICYmICFoaXN0b3J5Q2hhbmdlKSB7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5pbmNyZW1lbnQoJ3RhZ2dpbmc6c2tpcDp1bmNoYW5nZWQnKTtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZCh0aW1lciwgeyAuLi5jb250ZXh0LCByZWFzb246ICd1bmNoYW5nZWQnIH0pO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMuYXBwLmZpbGVNYW5hZ2VyLnByb2Nlc3NGcm9udE1hdHRlcihmaWxlLCAoZnJvbnRtYXR0ZXIpID0+IHtcbiAgICAgICAgICAgICAgICBPYmplY3QuYXNzaWduKGZyb250bWF0dGVyLCBwbGFuUGFyYUZyb250bWF0dGVyKGZyb250bWF0dGVyLCBwbGFuKSk7XG4gICAgICAgICAgICAgICAgY29uc3QgaGlzdG9yeSA9IG1vdmUgJiYgcGxhblBhcmFIaXN0b3J5KGZyb250bWF0dGVyLnBhcmFfaGlzdG9yeSwgbW92ZSk7XG4gICAgICAgICAgICAgICAgaWYgKGhpc3RvcnkpIGZyb250bWF0dGVyLnBhcmFfaGlzdG9yeSA9IGhpc3Rvcnk7XG4gICAgICAgICAgICB9KTtcblxuICAgICAgICAgICAgLy8gT25seSBsb2cgaW4gdmVyYm9zZSBtb2RlIG9yIHdoZW4gcHJvZmlsaW5nXG4gICAgICAgICAgICBpZiAodGhpcy5wcm9maWxlcj8uaXNFbmFibGVkKCkgfHwgdGhpcy5zZXR0aW5ncy5kZWJ1Zz8udmVyYm9zZUxvZ2dpbmcpIHtcbiAgICAgICAgICAgICAgICBjb25zb2xlLmxvZyhgUXVpY2sgUEFSQTogVXBkYXRlZCB0YWdzIGZvciAke2ZpbGUubmFtZX0gLSBQQVJBOiAke3BhcmFMb2NhdGlvbn0sIFN1YmZvbGRlcnM6ICR7c3ViZm9sZGVyVGFncy5qb2luKCcsICcpfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uaW5jcmVtZW50KCd0YWdnaW5nOnVwZGF0ZWQnKTtcbiAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ0Vycm9yIHVwZGF0aW5nIFBBUkEgdGFnczonLCBlcnJvcik7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5pbmNyZW1lbnQoJ3RhZ2dpbmc6ZXJyb3JzJyk7XG4gICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHsgLi4uY29udGV4dCwgcGFyYUxvY2F0aW9uIH0pO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgYXN5bmMgYnVsa1VwZGF0ZVRhZ3MocHJldmlldyA9IHRydWUpIHtcbiAgICAgICAgY29uc3QgZmlsZXMgPSB0aGlzLmFwcC52YXVsdC5nZXRNYXJrZG93bkZpbGVzKCk7XG4gICAgICAgIGNvbnN0IHRpbWVyID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ3RhZ2dpbmc6YnVsay11cGRhdGUnKTtcbiAgICAgICAgbGV0IHVwZGF0ZWQgPSAwO1xuICAgICAgICBsZXQgc2tpcHBlZCA9IDA7XG4gICAgICAgIGNvbnN0IGVycm9ycyA9IFtdO1xuXG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBpZiAocHJldmlldykge1xuICAgICAgICAgICAgICAgIC8vIFRPRE86IEltcGxlbWVudCBwcmV2aWV3IG1vZGVcbiAgICAgICAgICAgICAgICBuZXcgTm90aWNlKGBQcmV2aWV3IG1vZGUgbm90IHlldCBpbXBsZW1lbnRlZC4gV2lsbCB1cGRhdGUgJHtmaWxlcy5sZW5ndGh9IGZpbGVzLmApO1xuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICBuZXcgTm90aWNlKGBVcGRhdGluZyBQQVJBIHRhZ3MgZm9yICR7ZmlsZXMubGVuZ3RofSBmaWxlcy4uLmApO1xuXG4gICAgICAgICAgICAvLyBQcm9jZXNzIGZpbGVzIGluIGJhdGNoZXMgZm9yIGJldHRlciBwZXJmb3JtYW5jZVxuICAgICAgICAgICAgY29uc3QgQkFUQ0hfU0laRSA9IDUwOyAvLyBQcm9jZXNzIDUwIGZpbGVzIGNvbmN1cnJlbnRseVxuICAgICAgICAgICAgY29uc3QgYmF0Y2hlcyA9IFtdO1xuXG4gICAgICAgICAgICBmb3IgKGxldCBpID0gMDsgaSA8IGZpbGVzLmxlbmd0aDsgaSArPSBCQVRDSF9TSVpFKSB7XG4gICAgICAgICAgICAgICAgYmF0Y2hlcy5wdXNoKGZpbGVzLnNsaWNlKGksIGkgKyBCQVRDSF9TSVpFKSk7XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIC8vIFByb2Nlc3MgZWFjaCBiYXRjaFxuICAgICAgICAgICAgZm9yIChsZXQgYmF0Y2hJbmRleCA9IDA7IGJhdGNoSW5kZXggPCBiYXRjaGVzLmxlbmd0aDsgYmF0Y2hJbmRleCsrKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgYmF0Y2ggPSBiYXRjaGVzW2JhdGNoSW5kZXhdO1xuXG4gICAgICAgICAgICAgICAgLy8gU2hvdyBwcm9ncmVzcyBmb3IgbGFyZ2Ugb3BlcmF0aW9uc1xuICAgICAgICAgICAgICAgIGlmIChmaWxlcy5sZW5ndGggPiAxMDAgJiYgYmF0Y2hJbmRleCAlIDUgPT09IDApIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgcHJvZ3Jlc3MgPSBNYXRoLnJvdW5kKChiYXRjaEluZGV4IC8gYmF0Y2hlcy5sZW5ndGgpICogMTAwKTtcbiAgICAgICAgICAgICAgICAgICAgbmV3IE5vdGljZShgUHJvZ3Jlc3M6ICR7cHJvZ3Jlc3N9JSAoJHtiYXRjaEluZGV4ICogQkFUQ0hfU0laRX0vJHtmaWxlcy5sZW5ndGh9IGZpbGVzKWAsIDIwMDApO1xuICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgIC8vIFByb2Nlc3MgYmF0Y2ggaW4gcGFyYWxsZWxcbiAgICAgICAgICAgICAgICBjb25zdCByZXN1bHRzID0gYXdhaXQgUHJvbWlzZS5hbGxTZXR0bGVkKFxuICAgICAgICAgICAgICAgICAgICBiYXRjaC5tYXAoYXN5bmMgKGZpbGUpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy51cGRhdGVQYXJhVGFncyhmaWxlKTtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICByZXR1cm4geyBzdWNjZXNzOiB0cnVlLCBmaWxlOiBmaWxlLm5hbWUgfTtcbiAgICAgICAgICAgICAgICAgICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgc3VjY2VzczogZmFsc2UsXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIGZpbGU6IGZpbGUubmFtZSxcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgZXJyb3I6IGVycm9yLm1lc3NhZ2VcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICB9O1xuICAgICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICB9KVxuICAgICAgICAgICAgICAgICk7XG5cbiAgICAgICAgICAgICAgICAvLyBDb3VudCByZXN1bHRzXG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCByZXN1bHQgb2YgcmVzdWx0cykge1xuICAgICAgICAgICAgICAgICAgICBpZiAocmVzdWx0LnN0YXR1cyA9PT0gJ2Z1bGZpbGxlZCcgJiYgcmVzdWx0LnZhbHVlLnN1Y2Nlc3MpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHVwZGF0ZWQrKztcbiAgICAgICAgICAgICAgICAgICAgfSBlbHNlIGlmIChyZXN1bHQuc3RhdHVzID09PSAnZnVsZmlsbGVkJyAmJiAhcmVzdWx0LnZhbHVlLnN1Y2Nlc3MpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGVycm9ycy5wdXNoKHJlc3VsdC52YWx1ZSk7XG4gICAgICAgICAgICAgICAgICAgIH0gZWxzZSBpZiAocmVzdWx0LnN0YXR1cyA9PT0gJ3JlamVjdGVkJykge1xuICAgICAgICAgICAgICAgICAgICAgICAgZXJyb3JzLnB1c2goeyBmaWxlOiAndW5rbm93bicsIGVycm9yOiByZXN1bHQucmVhc29uIH0pO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAvLyBTaG93IGZpbmFsIHN1bW1hcnlcbiAgICAgICAgICAgIGxldCBtZXNzYWdlID0gYFVwZGF0ZWQgUEFSQSB0YWdzIGZvciAke3VwZGF0ZWR9IGZpbGVzIWA7XG4gICAgICAgICAgICBpZiAoZXJyb3JzLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgICAgICBtZXNzYWdlICs9IGAgKCR7ZXJyb3JzLmxlbmd0aH0gZXJyb3JzKWA7XG4gICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcignUXVpY2sgUEFSQTogQnVsayB1cGRhdGUgZXJyb3JzOicsIGVycm9ycyk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBuZXcgTm90aWNlKG1lc3NhZ2UpO1xuXG4gICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHtcbiAgICAgICAgICAgICAgICB0b3RhbEZpbGVzOiBmaWxlcy5sZW5ndGgsXG4gICAgICAgICAgICAgICAgdXBkYXRlZCxcbiAgICAgICAgICAgICAgICBza2lwcGVkLFxuICAgICAgICAgICAgICAgIGVycm9yczogZXJyb3JzLmxlbmd0aFxuICAgICAgICAgICAgfSk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICBhc3luYyBtaWdyYXRlT2xkVGFncygpIHtcbiAgICAgICAgLy8gRW5hYmxlIG1pZ3JhdGlvbiBzZXR0aW5nXG4gICAgICAgIHRoaXMuc2V0dGluZ3MudGFnZ2luZy5taWdyYXRlT2xkVGFncyA9IHRydWU7XG5cbiAgICAgICAgLy8gUnVuIGJ1bGsgdXBkYXRlXG4gICAgICAgIGF3YWl0IHRoaXMuYnVsa1VwZGF0ZVRhZ3MoZmFsc2UpO1xuXG4gICAgICAgIC8vIERpc2FibGUgbWlncmF0aW9uIHNldHRpbmdcbiAgICAgICAgdGhpcy5zZXR0aW5ncy50YWdnaW5nLm1pZ3JhdGVPbGRUYWdzID0gZmFsc2U7XG5cbiAgICAgICAgbmV3IE5vdGljZSgnTWlncmF0aW9uIGNvbXBsZXRlISBPbGQgcGFyYS8qIHRhZ3MgaGF2ZSBiZWVuIGNvbnZlcnRlZCB0byBwcm9wZXJ0aWVzLicpO1xuICAgIH1cblxuICAgIGFzeW5jIGNsZWFuVGVtcGxhdGVGaWxlcygpIHtcbiAgICAgICAgLy8gRmluZCBhbGwgZmlsZXMgaW4gVEVNUExBVEVTIGZvbGRlcnNcbiAgICAgICAgY29uc3QgZmlsZXMgPSB0aGlzLmFwcC52YXVsdC5nZXRNYXJrZG93bkZpbGVzKCkuZmlsdGVyKGYgPT5cbiAgICAgICAgICAgIGYucGF0aC5pbmNsdWRlcygnL1RFTVBMQVRFUy8nKSB8fCBmLnBhdGguc3RhcnRzV2l0aCgnVEVNUExBVEVTLycpXG4gICAgICAgICk7XG5cbiAgICAgICAgaWYgKGZpbGVzLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICAgICAgbmV3IE5vdGljZSgnTm8gdGVtcGxhdGUgZmlsZXMgZm91bmQgdG8gY2xlYW4uJyk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cblxuICAgICAgICBuZXcgTm90aWNlKGBDbGVhbmluZyAke2ZpbGVzLmxlbmd0aH0gdGVtcGxhdGUgZmlsZXMuLi5gKTtcbiAgICAgICAgbGV0IGNsZWFuZWQgPSAwO1xuXG4gICAgICAgIGZvciAoY29uc3QgZmlsZSBvZiBmaWxlcykge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC5maWxlTWFuYWdlci5wcm9jZXNzRnJvbnRNYXR0ZXIoZmlsZSwgKGZyb250bWF0dGVyKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGxldCBtb2RpZmllZCA9IGZhbHNlO1xuXG4gICAgICAgICAgICAgICAgICAgIC8vIFJlbW92ZSBwYXJhIHByb3BlcnR5XG4gICAgICAgICAgICAgICAgICAgIGlmIChmcm9udG1hdHRlci5wYXJhKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBkZWxldGUgZnJvbnRtYXR0ZXIucGFyYTtcbiAgICAgICAgICAgICAgICAgICAgICAgIG1vZGlmaWVkID0gdHJ1ZTtcbiAgICAgICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgICAgIC8vIFJlbW92ZSBwYXJhLyogdGFnc1xuICAgICAgICAgICAgICAgICAgICBpZiAoZnJvbnRtYXR0ZXIudGFncykge1xuICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgcmF3VGFncyA9IEFycmF5LmlzQXJyYXkoZnJvbnRtYXR0ZXIudGFncylcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICA/IGZyb250bWF0dGVyLnRhZ3NcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICA6IFtmcm9udG1hdHRlci50YWdzXTtcblxuICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgY2xlYW5lZFRhZ3MgPSByYXdUYWdzLmZpbHRlcih0YWcgPT4gIVN0cmluZyh0YWcpLnN0YXJ0c1dpdGgoJ3BhcmEvJykpO1xuXG4gICAgICAgICAgICAgICAgICAgICAgICBpZiAoY2xlYW5lZFRhZ3MubGVuZ3RoICE9PSByYXdUYWdzLmxlbmd0aCkge1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIGZyb250bWF0dGVyLnRhZ3MgPSBjbGVhbmVkVGFncztcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBtb2RpZmllZCA9IHRydWU7XG4gICAgICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgICAgICAvLyBSZW1vdmUgYXJjaGl2ZWQgZGF0ZSAodGVtcGxhdGVzIHNob3VsZG4ndCBoYXZlIHRoaXMpXG4gICAgICAgICAgICAgICAgICAgIGlmIChmcm9udG1hdHRlci5hcmNoaXZlZCkge1xuICAgICAgICAgICAgICAgICAgICAgICAgZGVsZXRlIGZyb250bWF0dGVyLmFyY2hpdmVkO1xuICAgICAgICAgICAgICAgICAgICAgICAgbW9kaWZpZWQgPSB0cnVlO1xuICAgICAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICAgICAgaWYgKG1vZGlmaWVkKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBjbGVhbmVkKys7XG4gICAgICAgICAgICAgICAgICAgICAgICBpZiAodGhpcy5zZXR0aW5ncy5kaWFnbm9zdGljcy5wcm9maWxpbmdFbmFibGVkKSB7IGNvbnNvbGUubG9nKGBRdWljayBQQVJBOiBDbGVhbmVkIHRlbXBsYXRlIGZpbGU6ICR7ZmlsZS5wYXRofWApOyB9XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcihgRXJyb3IgY2xlYW5pbmcgdGVtcGxhdGUgJHtmaWxlLnBhdGh9OmAsIGVycm9yKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIG5ldyBOb3RpY2UoYENsZWFuZWQgJHtjbGVhbmVkfSB0ZW1wbGF0ZSBmaWxlcyFgKTtcbiAgICB9XG59XG5cbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cbi8vIFRFTVBMQVRFIE1BTkFHRVJcbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cblxuY2xhc3MgVGVtcGxhdGVNYW5hZ2VyIHtcbiAgICBjb25zdHJ1Y3RvcihhcHAsIHNldHRpbmdzLCBwcm9maWxlcikge1xuICAgICAgICB0aGlzLmFwcCA9IGFwcDtcbiAgICAgICAgdGhpcy5zZXR0aW5ncyA9IHNldHRpbmdzO1xuICAgICAgICB0aGlzLnByb2ZpbGVyID0gcHJvZmlsZXI7XG5cbiAgICAgICAgLy8gRW1iZWRkZWQgdGVtcGxhdGVzIC0gdGhlc2Ugd2lsbCBiZSBkZXBsb3llZCB0byB0aGUgdmF1bHRcbiAgICAgICAgdGhpcy50ZW1wbGF0ZXMgPSB7XG4gICAgICAgICAgICAnZGVmYXVsdC10ZW1wbGF0ZS5tZCc6IGAtLS1cbnRhZ3M6XG4gIC0gYWxsXG5jcmVhdGVkOiA8JSB0cC5maWxlLmNyZWF0aW9uX2RhdGUoKSAlPlxuLS0tXG5cbiMjIFx1RDgzRFx1REREMiBUYXNrcyBpbiB0aGlzIG5vdGVcblxcYFxcYFxcYHRhc2tzXG5wYXRoIGluY2x1ZGVzIHt7cXVlcnkuZmlsZS5wYXRofX1cbm5vdCBkb25lXG5zb3J0IGJ5IGR1ZVxuc29ydCBieSBwcmlvcml0eVxuXG5cblxcYFxcYFxcYFxuXG4tLS1cbiMjIFJlc291cmNlc1xuKkFkZCBsaW5rcyB0byBmcmVxdWVudCByZWZlcmVuY2Ugb3Igd29ya2luZyBkb2N1bWVudHMqXG5cblxuXG5cbi0tLVxuIyMgTm90ZXNcbipUbyBkbyBpdGVtcyB3aWxsIGFsbCBiZSBjb2xsZWN0ZWQgYXQgdGhlIHRvcCBvZiB0aGUgbm90ZS4qXG4tIFsgXSBTdGFydCBub3Rlc1xuLSBbIF1cblxuXG5gLFxuICAgICAgICAgICAgJ2luYm94LXRlbXBsYXRlLm1kJzogYC0tLVxudGFnczpcbiAgLSBhbGxcbmNyZWF0ZWQ6IDwlIHRwLmZpbGUuY3JlYXRpb25fZGF0ZSgpICU+XG4tLS1cblxuIyMgXHVEODNEXHVEREQyIFRhc2tzIGluIHRoaXMgbm90ZVxuXFxgXFxgXFxgdGFza3NcbnBhdGggaW5jbHVkZXMge3txdWVyeS5maWxlLnBhdGh9fVxubm90IGRvbmVcbnNvcnQgYnkgZHVlXG5zb3J0IGJ5IHByaW9yaXR5XG5cblxuXFxgXFxgXFxgXG5cbi0tLVxuIyMgUmVzb3VyY2VzXG4qQWRkIGxpbmtzIHRvIGZyZXF1ZW50IHJlZmVyZW5jZSBvciB3b3JraW5nIGRvY3VtZW50cypcblxuXG5cblxuLS0tXG4jIyBOb3Rlc1xuKlRvIGRvIGl0ZW1zIHdpbGwgYWxsIGJlIGNvbGxlY3RlZCBhdCB0aGUgdG9wIG9mIHRoZSBub3RlLipcbi0gWyBdIFN0YXJ0IG5vdGVzXG4tIFsgXVxuYCxcbiAgICAgICAgICAgICdwcm9qZWN0cy10ZW1wbGF0ZS5tZCc6IGAtLS1cbnRhZ3M6XG4gIC0gYWxsXG5jcmVhdGVkOiA8JSB0cC5maWxlLmNyZWF0aW9uX2RhdGUoKSAlPlxuLS0tXG5cbiMjIFx1RDgzRFx1REREMiBUYXNrcyBpbiB0aGlzIG5vdGVcblxcYFxcYFxcYHRhc2tzXG5wYXRoIGluY2x1ZGVzIHt7cXVlcnkuZmlsZS5wYXRofX1cbm5vdCBkb25lXG5zb3J0IGJ5IGR1ZVxuc29ydCBieSBwcmlvcml0eVxuXG5cblxcYFxcYFxcYFxuXG4tLS1cbiMjIFJlc291cmNlc1xuKkFkZCBsaW5rcyB0byBmcmVxdWVudCByZWZlcmVuY2Ugb3Igd29ya2luZyBkb2N1bWVudHMqXG5cblxuXG5cbi0tLVxuIyMgTm90ZXNcbipUbyBkbyBpdGVtcyB3aWxsIGFsbCBiZSBjb2xsZWN0ZWQgYXQgdGhlIHRvcCBvZiB0aGUgbm90ZS4qXG4tIFsgXSBTdGFydCBub3Rlc1xuLSBbIF1cbmAsXG4gICAgICAgICAgICAnYXJlYXMtdGVtcGxhdGUubWQnOiBgLS0tXG50YWdzOlxuICAtIGFsbFxuY3JlYXRlZDogPCUgdHAuZmlsZS5jcmVhdGlvbl9kYXRlKCkgJT5cbi0tLVxuXG4jIyBcdUQ4M0RcdURERDIgVGFza3MgaW4gdGhpcyBub3RlXG5cXGBcXGBcXGB0YXNrc1xucGF0aCBpbmNsdWRlcyB7e3F1ZXJ5LmZpbGUucGF0aH19XG5ub3QgZG9uZVxuc29ydCBieSBkdWVcbnNvcnQgYnkgcHJpb3JpdHlcblxuXG5cXGBcXGBcXGBcblxuLS0tXG4jIyBSZXNvdXJjZXNcbipBZGQgbGlua3MgdG8gZnJlcXVlbnQgcmVmZXJlbmNlIG9yIHdvcmtpbmcgZG9jdW1lbnRzKlxuXG5cblxuXG4tLS1cbiMjIE5vdGVzXG4qVG8gZG8gaXRlbXMgd2lsbCBhbGwgYmUgY29sbGVjdGVkIGF0IHRoZSB0b3Agb2YgdGhlIG5vdGUuKlxuLSBbIF0gU3RhcnQgbm90ZXNcbi0gWyBdXG5gLFxuICAgICAgICAgICAgJ3Jlc291cmNlcy10ZW1wbGF0ZS5tZCc6IGAtLS1cbnRhZ3M6XG4gIC0gYWxsXG5jcmVhdGVkOiA8JSB0cC5maWxlLmNyZWF0aW9uX2RhdGUoKSAlPlxuLS0tXG5cbiMjIFx1RDgzRFx1REREMiBUYXNrcyBpbiB0aGlzIG5vdGVcblxcYFxcYFxcYHRhc2tzXG5wYXRoIGluY2x1ZGVzIHt7cXVlcnkuZmlsZS5wYXRofX1cbm5vdCBkb25lXG5zb3J0IGJ5IGR1ZVxuc29ydCBieSBwcmlvcml0eVxuXG5cblxcYFxcYFxcYFxuXG4tLS1cbiMjIFJlc291cmNlc1xuKkFkZCBsaW5rcyB0byBmcmVxdWVudCByZWZlcmVuY2Ugb3Igd29ya2luZyBkb2N1bWVudHMqXG5cblxuXG5cbi0tLVxuIyMgTm90ZXNcbipUbyBkbyBpdGVtcyB3aWxsIGFsbCBiZSBjb2xsZWN0ZWQgYXQgdGhlIHRvcCBvZiB0aGUgbm90ZS4qXG4tIFsgXSBTdGFydCBub3Rlc1xuLSBbIF1cbmAsXG4gICAgICAgICAgICAnYXJjaGl2ZS10ZW1wbGF0ZS5tZCc6IGAtLS1cbnRhZ3M6XG4gIC0gYWxsXG5jcmVhdGVkOiA8JSB0cC5maWxlLmNyZWF0aW9uX2RhdGUoKSAlPlxuYXJjaGl2ZWQ6IDwlIHRwLmZpbGUuY3JlYXRpb25fZGF0ZSgpICU+XG4tLS1cblxuIyMgXHVEODNEXHVEREQyIFRhc2tzIGluIHRoaXMgbm90ZVxuXFxgXFxgXFxgdGFza3NcbnBhdGggaW5jbHVkZXMge3txdWVyeS5maWxlLnBhdGh9fVxubm90IGRvbmVcbnNvcnQgYnkgZHVlXG5zb3J0IGJ5IHByaW9yaXR5XG5cblxuXFxgXFxgXFxgXG5cbi0tLVxuIyMgUmVzb3VyY2VzXG4qQWRkIGxpbmtzIHRvIGZyZXF1ZW50IHJlZmVyZW5jZSBvciB3b3JraW5nIGRvY3VtZW50cypcblxuXG5cblxuLS0tXG4jIyBOb3Rlc1xuKlRvIGRvIGl0ZW1zIHdpbGwgYWxsIGJlIGNvbGxlY3RlZCBhdCB0aGUgdG9wIG9mIHRoZSBub3RlLipcbi0gWyBdIFN0YXJ0IG5vdGVzXG4tIFsgXVxuXG5gLFxuICAgICAgICAgICAgJ1Byb2plY3QgRGFzaGJvYXJkLm1kJzogYC0tLVxua2FuYmFuLXBsdWdpbjogYm9hcmRcbnRhZ3M6XG4gIC0gYWxsXG5jcmVhdGVkOiA8JSB0cC5maWxlLmNyZWF0aW9uX2RhdGUoKSAlPlxuLS0tXG5cbiMjIElOQk9YXG5cblxuXG4jIyBCQUNLQlVSTkVSXG5cblxuXG4jIyBORVhUIFdFRUtcblxuXG5cbiMjIFRISVMgV0VFS1xuXG5cblxuIyMgQmxvY2tlZFxuXG5cblxuIyMgVE9NT1JST1dcblxuXG5cbiMjIFRPREFZXG5cbi0gWyBdICMjIyBbW0RhaWx5IGFuZCBXZWVrbHkgVGFza3NdXSBcdTIwMTQgZG8gdGhlc2UgVE9EQVkhXG5cblxcYFxcYFxcYHRhc2tzXG5wYXRoIGluY2x1ZGVzIERhaWx5IGFuZCBXZWVrbHkgVGFza3Ncbm5vdCBkb25lXG4oZHVlIHRvZGF5KSBPUiAoZHVlIGJlZm9yZSB0b21vcnJvdylcbmhpZGUgcmVjdXJyZW5jZSBydWxlXG5oaWRlIGVkaXQgYnV0dG9uXG5zb3J0IGJ5IGRlc2NyaXB0aW9uXG5cXGBcXGBcXGBcblxuXG4jIyBEb2luZ1xuXG5cblxuIyMgRG9uZVxuXG4qKkNvbXBsZXRlKipcblxuYCxcbiAgICAgICAgICAgICdQQVJBIE1ldGhvZCBPdmVydmlldy5tZCc6IGAtLS1cbnRhZ3M6XG4gIC0gYWxsXG4gIC0gcGFyYS1tZXRob2RvbG9neVxuY3JlYXRlZDogPCUgdHAuZmlsZS5jcmVhdGlvbl9kYXRlKCkgJT5cbnBhcmE6IHJlc291cmNlc1xuLS0tXG5cbiMgUEFSQSBNZXRob2QgT3ZlcnZpZXdcblxuV2VsY29tZSB0byB5b3VyIFBBUkEtb3JnYW5pemVkIHZhdWx0ISBUaGlzIG5vdGUgZXhwbGFpbnMgdGhlIFBBUkEgbWV0aG9kIGFuZCBob3cgdGhlIFF1aWNrIFBBUkEgcGx1Z2luIGltcGxlbWVudHMgaXQuXG5cbiMjIFdoYXQgaXMgUEFSQT9cblxuUEFSQSBpcyBhbiBvcmdhbml6YXRpb25hbCBzeXN0ZW0gY3JlYXRlZCBieSBUaWFnbyBGb3J0ZSB0aGF0IGRpdmlkZXMgYWxsIGluZm9ybWF0aW9uIGludG8gZm91ciBjYXRlZ29yaWVzIGJhc2VkIG9uICoqYWN0aW9uYWJpbGl0eSoqIGFuZCAqKnRpbWUgaG9yaXpvbioqLlxuXG4jIyMgVGhlIEZvdXIgQ2F0ZWdvcmllc1xuXG4jIyMjIFx1RDgzRFx1RENFNSAqKlByb2plY3RzKiogKFxcYDEgLSBQUk9KRUNUU1xcYClcbioqRGVmaW5pdGlvbioqOiBTaG9ydC10ZXJtIGVmZm9ydHMgd2l0aCBhIHNwZWNpZmljIGdvYWwgYW5kIGRlYWRsaW5lLlxuXG4qKkNoYXJhY3RlcmlzdGljcyoqOlxuLSBIYXMgYSBjbGVhciBlbmQgc3RhdGUgb3IgZGVsaXZlcmFibGVcbi0gVGltZS1ib3VuZCAoZGVhZGxpbmUgb3IgdGFyZ2V0IGRhdGUpXG4tIFJlcXVpcmVzIG11bHRpcGxlIHN0ZXBzIHRvIGNvbXBsZXRlXG4tIEFjdGl2ZSB3b3JrIGluIHByb2dyZXNzXG5cbioqRXhhbXBsZXMqKjpcbi0gUGxhbiBRNCBtYXJrZXRpbmcgY2FtcGFpZ25cbi0gV3JpdGUgYW5udWFsIHJlcG9ydFxuLSBPcmdhbml6ZSB0ZWFtIG9mZnNpdGVcbi0gTGF1bmNoIG5ldyB3ZWJzaXRlIGZlYXR1cmVcblxuKipRdWljayBQQVJBIEJlaGF2aW9yKio6XG4tIE5vdGVzIGluIFByb2plY3RzIGdldCBcXGBwYXJhOiBwcm9qZWN0c1xcYCBwcm9wZXJ0eVxuLSBTdWJmb2xkZXIgbmFtZXMgYmVjb21lIHBlcnNpc3RlbnQgdGFncyAoZS5nLiwgXFxgcGJzd2lcXGAsIFxcYHBlcnNvbmFsXFxgKVxuLSBXaGVuIG1vdmVkIHRvIEFyY2hpdmUsIHByb2plY3RzIGdldCBcXGBhcmNoaXZlZFxcYCBkYXRlIHByb3BlcnR5XG5cbi0tLVxuXG4jIyMjIFx1RDgzQ1x1REZBRiAqKkFyZWFzKiogKFxcYDIgLSBBUkVBU1xcYClcbioqRGVmaW5pdGlvbioqOiBPbmdvaW5nIHJlc3BvbnNpYmlsaXRpZXMgdGhhdCByZXF1aXJlIHJlZ3VsYXIgYXR0ZW50aW9uIGJ1dCBoYXZlIG5vIGVuZCBkYXRlLlxuXG4qKkNoYXJhY3RlcmlzdGljcyoqOlxuLSBObyBkZWZpbmVkIGVuZHBvaW50IC0gY29udGludWVzIGluZGVmaW5pdGVseVxuLSBTdGFuZGFyZHMgdG8gbWFpbnRhaW4gcmF0aGVyIHRoYW4gZ29hbHMgdG8gYWNoaWV2ZVxuLSBSZXF1aXJlcyBjb25zaXN0ZW50LCByZWN1cnJpbmcgYXR0ZW50aW9uXG4tIFN1Y2Nlc3MgPSBtYWludGFpbmluZyBhIHN0YW5kYXJkIG92ZXIgdGltZVxuXG4qKkV4YW1wbGVzKio6XG4tIEhlYWx0aCAmIGZpdG5lc3Ncbi0gUHJvZmVzc2lvbmFsIGRldmVsb3BtZW50XG4tIFRlYW0gbWFuYWdlbWVudFxuLSBGaW5hbmNpYWwgcGxhbm5pbmdcbi0gUmVsYXRpb25zaGlwc1xuXG4qKlF1aWNrIFBBUkEgQmVoYXZpb3IqKjpcbi0gTm90ZXMgaW4gQXJlYXMgZ2V0IFxcYHBhcmE6IGFyZWFzXFxgIHByb3BlcnR5XG4tIEFyZWFzIHJlcHJlc2VudCBsb25nLXRlcm0gY29tbWl0bWVudHNcbi0gTW92aW5nIGJldHdlZW4gUHJvamVjdHMgYW5kIEFyZWFzIGNoYW5nZXMgdGhlIHByb3BlcnR5IGJ1dCBwcmVzZXJ2ZXMgY29udGV4dCB0YWdzXG5cbi0tLVxuXG4jIyMjIFx1RDgzRFx1RENEQSAqKlJlc291cmNlcyoqIChcXGAzIC0gUkVTT1VSQ0VTXFxgKVxuKipEZWZpbml0aW9uKio6IFJlZmVyZW5jZSBtYXRlcmlhbHMgYW5kIGluZm9ybWF0aW9uIHlvdSB3YW50IHRvIGtlZXAgZm9yIGZ1dHVyZSB1c2UuXG5cbioqQ2hhcmFjdGVyaXN0aWNzKio6XG4tIE5vdCBjdXJyZW50bHkgYWN0aW9uYWJsZVxuLSBWYWx1YWJsZSBmb3IgcmVmZXJlbmNlIG9yIGluc3BpcmF0aW9uXG4tIENvdWxkIGJlY29tZSByZWxldmFudCB0byBQcm9qZWN0cyBvciBBcmVhcyBsYXRlclxuLSBPcmdhbml6ZWQgYnkgdG9waWMgb3IgdGhlbWVcblxuKipFeGFtcGxlcyoqOlxuLSBSZXNlYXJjaCBhcnRpY2xlc1xuLSBUZW1wbGF0ZXNcbi0gSG93LXRvIGd1aWRlc1xuLSBNZWV0aW5nIG5vdGVzIGFyY2hpdmVcbi0gRG9jdW1lbnRhdGlvblxuLSBMZWFybmluZyBtYXRlcmlhbHNcblxuKipRdWljayBQQVJBIEJlaGF2aW9yKio6XG4tIE5vdGVzIGluIFJlc291cmNlcyBnZXQgXFxgcGFyYTogcmVzb3VyY2VzXFxgIHByb3BlcnR5XG4tIFRlbXBsYXRlcyBzdG9yZWQgaW4gXFxgVEVNUExBVEVTL1xcYCBzdWJmb2xkZXIgYXJlIGV4Y2x1ZGVkIGZyb20gYXV0by10YWdnaW5nXG4tIFRoaXMgaXMgd2hlcmUgeW91IGtlZXAgcmV1c2FibGUgYXNzZXRzXG5cbi0tLVxuXG4jIyMjIFx1RDgzRFx1RENFNiAqKkFyY2hpdmUqKiAoXFxgNCAtIEFSQ0hJVkVcXGApXG4qKkRlZmluaXRpb24qKjogQ29tcGxldGVkIHByb2plY3RzIGFuZCBpbmFjdGl2ZSBpdGVtcyBmcm9tIG90aGVyIGNhdGVnb3JpZXMuXG5cbioqQ2hhcmFjdGVyaXN0aWNzKio6XG4tIE5vIGxvbmdlciBhY3RpdmUgb3IgcmVsZXZhbnRcbi0gS2VwdCBmb3IgaGlzdG9yaWNhbCByZWZlcmVuY2Vcbi0gT3V0IG9mIHNpZ2h0IGJ1dCByZXRyaWV2YWJsZSBpZiBuZWVkZWRcbi0gT3JnYW5pemVkIGJ5IG9yaWdpbmFsIGNhdGVnb3J5XG5cbioqRXhhbXBsZXMqKjpcbi0gQ29tcGxldGVkIHByb2plY3RzXG4tIE9sZCBhcmVhcyB5b3UncmUgbm8gbG9uZ2VyIHJlc3BvbnNpYmxlIGZvclxuLSBPdXRkYXRlZCByZXNvdXJjZXNcbi0gUGFzdCBtZWV0aW5nIG5vdGVzXG5cbioqUXVpY2sgUEFSQSBCZWhhdmlvcioqOlxuLSBOb3RlcyBtb3ZlZCB0byBBcmNoaXZlIGdldCBcXGBwYXJhOiBhcmNoaXZlXFxgIHByb3BlcnR5XG4tIEF1dG9tYXRpY2FsbHkgYWRkcyBcXGBhcmNoaXZlZDogWVlZWS1NTS1ERFxcYCBkYXRlIHByb3BlcnR5XG4tIFByZXZpb3VzIGNvbnRleHQgdGFncyBwZXJzaXN0IGZvciBzZWFyY2hhYmlsaXR5XG5cbi0tLVxuXG4jIyBIb3cgUXVpY2sgUEFSQSBJbXBsZW1lbnRzIFRoaXNcblxuIyMjIEF1dG9tYXRpYyBQcm9wZXJ0aWVzXG5cblRoZSBwbHVnaW4gYXV0b21hdGljYWxseSBtYWludGFpbnMgYSBcXGBwYXJhXFxgIHByb3BlcnR5IGluIGV2ZXJ5IG5vdGUncyBmcm9udG1hdHRlciB0aGF0IHJlZmxlY3RzIGl0cyBjdXJyZW50IFBBUkEgbG9jYXRpb24uXG5cbioqVmFsdWVzKio6IFxcYGluYm94XFxgLCBcXGBwcm9qZWN0c1xcYCwgXFxgYXJlYXNcXGAsIFxcYHJlc291cmNlc1xcYCwgXFxgYXJjaGl2ZVxcYFxuXG4jIyMgUGVyc2lzdGVudCBDb250ZXh0IFRhZ3NcblxuQXMgbm90ZXMgbW92ZSBkZWVwZXIgaW50byBzdWJmb2xkZXJzLCB0aGUgcGx1Z2luIGNyZWF0ZXMgKipwZXJzaXN0ZW50IHRhZ3MqKiBmcm9tIGZvbGRlciBuYW1lcy5cblxuKipXaGVuIHlvdSBtb3ZlIHRoaXMgbm90ZSB0byBBcmNoaXZlKiosIGl0IGJlY29tZXM6XG4tIFByb3BlcnR5OiBcXGBwYXJhOiBhcmNoaXZlXFxgICh1cGRhdGVkKVxuLSBUYWdzIHByZXNlcnZlIHByb2plY3QgY29udGV4dFxuXG5UaGlzIHByZXNlcnZlcyBwcm9qZWN0IGNvbnRleHQgZXZlbiBhZnRlciBhcmNoaXZpbmcuXG5cbiMjIyBUaGUgSW5ib3hcblxuVGhlIFxcYDAgLSBJTkJPWFxcYCBmb2xkZXIgaXMgYSBzcGVjaWFsIHN0YWdpbmcgYXJlYTpcblxuKipQdXJwb3NlKio6IENhcHR1cmUgaWRlYXMgcXVpY2tseSB3aXRob3V0IGRlY2lkaW5nIHdoZXJlIHRoZXkgYmVsb25nXG5cbioqV29ya2Zsb3cqKjpcbjEuIENyZWF0ZSBuZXcgbm90ZXMgaW4gSW5ib3hcbjIuIFByb2Nlc3MgcmVndWxhcmx5IChkYWlseS93ZWVrbHkpXG4zLiBNb3ZlIHRvIGFwcHJvcHJpYXRlIFBBUkEgY2F0ZWdvcnkgb25jZSB5b3Uga25vdyB3aGF0IGl0IGlzXG5cbioqUHJvamVjdCBVcGRhdGVzKio6IEF1dG9tYXRpYyBwcm9qZWN0IHN0YXR1cyByZXBvcnRzIGFyZSBjcmVhdGVkIGhlcmUgZm9yIHByb2Nlc3NpbmcuXG5cbi0tLVxuXG4jIyBQQVJBIFdvcmtmbG93XG5cbiMjIyBEYWlseS9XZWVrbHkgUHJvY2Vzc2luZ1xuXG4qKlJldmlldyB5b3VyIEluYm94Kio6XG4xLiBJZGVudGlmeSB3aGljaCBjYXRlZ29yeSBlYWNoIGl0ZW0gYmVsb25ncyB0b1xuMi4gTW92ZSBub3RlcyB0byBQcm9qZWN0cywgQXJlYXMsIFJlc291cmNlcywgb3IgQXJjaGl2ZVxuMy4gS2VlcCBJbmJveCBhcyBjbG9zZSB0byBlbXB0eSBhcyBwb3NzaWJsZVxuXG4qKlVzZSB0aGUgUHJvamVjdCBEYXNoYm9hcmQqKjpcbi0gS2FuYmFuIGJvYXJkIGluIEluYm94IGZvciB0cmFja2luZyBhY3RpdmUgd29ya1xuLSBWaXN1YWxpemUgd2hhdCdzIFRPREFZLCBUT01PUlJPVywgVEhJUyBXRUVLXG4tIFNlZSBCTE9DS0VEIGl0ZW1zIHRoYXQgbmVlZCBhdHRlbnRpb25cblxuLS0tXG5cbiMjIExlYXJuaW5nIE1vcmVcblxuIyMjIE9mZmljaWFsIFBBUkEgUmVzb3VyY2VzXG5cbioqVGlhZ28gRm9ydGUncyBPcmlnaW5hbCBBcnRpY2xlKio6XG5odHRwczovL2ZvcnRlbGFicy5jb20vYmxvZy9wYXJhL1xuXG4qKkJ1aWxkaW5nIGEgU2Vjb25kIEJyYWluKio6XG5Cb29rIGJ5IFRpYWdvIEZvcnRlIGNvdmVyaW5nIFBBUkEgYW5kIHBlcnNvbmFsIGtub3dsZWRnZSBtYW5hZ2VtZW50XG5odHRwczovL3d3dy5idWlsZGluZ2FzZWNvbmRicmFpbi5jb20vXG5cbioqRm9ydGUgTGFicyBCbG9nKio6XG5odHRwczovL2ZvcnRlbGFicy5jb20vYmxvZy9cblxuIyMjIFdpdGhpbiBZb3VyIFZhdWx0XG5cbioqVGVtcGxhdGVzKio6IFNlZSBcXGAzIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9cXGAgZm9yIGFsbCBhdmFpbGFibGUgdGVtcGxhdGVzXG5cbioqUHJvamVjdCBEYXNoYm9hcmQqKjogRXhhbXBsZSBrYW5iYW4gYm9hcmQgaW4gXFxgMCAtIElOQk9YL1Byb2plY3QgRGFzaGJvYXJkLm1kXFxgXG5cbioqUGx1Z2luIERvY3VtZW50YXRpb24qKjogQ2hlY2sgdGhlIFF1aWNrIFBBUkEgcGx1Z2luIFJFQURNRSBmb3IgdGVjaG5pY2FsIGRldGFpbHNcblxuLS0tXG5cbioqTGFzdCBVcGRhdGVkKio6IDIwMjUtMTEtMDVcbioqUGx1Z2luIFZlcnNpb24qKjogMC4yLjBcbioqTWV0aG9kIFNvdXJjZSoqOiBGb3J0ZSBMYWJzIFBBUkEgU3lzdGVtXG5gXG4gICAgICAgIH07XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogTGlzdCBhbGwgYXZhaWxhYmxlIHRlbXBsYXRlc1xuICAgICAqL1xuICAgIGxpc3RBdmFpbGFibGVUZW1wbGF0ZXMoKSB7XG4gICAgICAgIHJldHVybiBPYmplY3Qua2V5cyh0aGlzLnRlbXBsYXRlcyk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogR2V0IHRlbXBsYXRlIGNvbnRlbnRcbiAgICAgKi9cbiAgICBnZXRUZW1wbGF0ZSh0ZW1wbGF0ZU5hbWUpIHtcbiAgICAgICAgcmV0dXJuIHRoaXMudGVtcGxhdGVzW3RlbXBsYXRlTmFtZV07XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogRGVwbG95IGEgc2luZ2xlIHRlbXBsYXRlIHRvIHRoZSB2YXVsdFxuICAgICAqIFNtYXJ0IHJlZ2VuZXJhdGlvbjogT25seSBjcmVhdGVzIG1pc3NpbmcgZmlsZXMsIG5ldmVyIG92ZXJ3cml0ZXMgZXhpc3RpbmcgdGVtcGxhdGVzXG4gICAgICovXG4gICAgYXN5bmMgZGVwbG95VGVtcGxhdGUodGVtcGxhdGVOYW1lLCBkZXN0aW5hdGlvbikge1xuICAgICAgICBjb25zdCB0aW1lciA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCd0ZW1wbGF0ZXM6ZGVwbG95Jyk7XG4gICAgICAgIGNvbnN0IGNvbnRleHQgPSB7IHRlbXBsYXRlTmFtZSwgZGVzdGluYXRpb24gfTtcbiAgICAgICAgY29uc3QgY29udGVudCA9IHRoaXMuZ2V0VGVtcGxhdGUodGVtcGxhdGVOYW1lKTtcblxuICAgICAgICBpZiAoIWNvbnRlbnQpIHtcbiAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgVGVtcGxhdGUgbm90IGZvdW5kOiAke3RlbXBsYXRlTmFtZX1gKTtcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIEVuc3VyZSBkZXN0aW5hdGlvbiBmb2xkZXIgZXhpc3RzXG4gICAgICAgIGNvbnN0IGZvbGRlclBhdGggPSBkZXN0aW5hdGlvbi5zdWJzdHJpbmcoMCwgZGVzdGluYXRpb24ubGFzdEluZGV4T2YoJy8nKSk7XG4gICAgICAgIGlmIChmb2xkZXJQYXRoICYmICF0aGlzLmFwcC52YXVsdC5nZXRBYnN0cmFjdEZpbGVCeVBhdGgoZm9sZGVyUGF0aCkpIHtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMuYXBwLnZhdWx0LmNyZWF0ZUZvbGRlcihmb2xkZXJQYXRoKTtcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIENoZWNrIGlmIGZpbGUgYWxyZWFkeSBleGlzdHNcbiAgICAgICAgY29uc3QgZXhpc3RpbmdGaWxlID0gdGhpcy5hcHAudmF1bHQuZ2V0QWJzdHJhY3RGaWxlQnlQYXRoKGRlc3RpbmF0aW9uKTtcblxuICAgICAgICBsZXQgcmVzdWx0ID0geyBzdGF0dXM6ICdza2lwcGVkJywgcmVhc29uOiAnZXhpc3RzJyB9O1xuICAgICAgICB0cnkge1xuICAgICAgICAgICAgaWYgKGV4aXN0aW5nRmlsZSkge1xuICAgICAgICAgICAgICAgIC8vIEZpbGUgZXhpc3RzIC0gc2tpcCB0byBwcmVzZXJ2ZSB1c2VyIGN1c3RvbWl6YXRpb25zXG4gICAgICAgICAgICAgICAgcmVzdWx0ID0geyBzdGF0dXM6ICdza2lwcGVkJywgcmVhc29uOiAnZXhpc3RzJyB9O1xuICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAvLyBGaWxlIGRvZXNuJ3QgZXhpc3QgLSBjcmVhdGUgZnJvbSB0ZW1wbGF0ZVxuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMuYXBwLnZhdWx0LmNyZWF0ZShkZXN0aW5hdGlvbiwgY29udGVudCk7XG4gICAgICAgICAgICAgICAgcmVzdWx0ID0geyBzdGF0dXM6ICdjcmVhdGVkJyB9O1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuIHJlc3VsdDtcbiAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZCh0aW1lciwgeyAuLi5jb250ZXh0LCBzdGF0dXM6IHJlc3VsdC5zdGF0dXMgfSk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBEZXBsb3kgYWxsIHRlbXBsYXRlcyB0byBkZWZhdWx0IGxvY2F0aW9uc1xuICAgICAqIFVzZXMgc21hcnQgcmVnZW5lcmF0aW9uOiBvbmx5IGNyZWF0ZXMgbWlzc2luZyB0ZW1wbGF0ZXNcbiAgICAgKi9cbiAgICBhc3luYyBkZXBsb3lBbGxUZW1wbGF0ZXMoKSB7XG4gICAgICAgIGNvbnN0IHRpbWVyID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ3RlbXBsYXRlczpkZXBsb3ktYWxsJyk7XG4gICAgICAgIGxldCBjcmVhdGVkID0gMDtcbiAgICAgICAgbGV0IHNraXBwZWQgPSAwO1xuICAgICAgICBsZXQgZXJyb3JzID0gMDtcblxuICAgICAgICB0cnkge1xuICAgICAgICAgICAgbmV3IE5vdGljZSgnRGVwbG95aW5nIFBBUkEgdGVtcGxhdGVzLi4uJyk7XG5cbiAgICAgICAgICAgIGNvbnN0IGRlZmF1bHREZXN0aW5hdGlvbnMgPSB7XG4gICAgICAgICAgICAgICAgJ2RlZmF1bHQtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvZGVmYXVsdC10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ2luYm94LXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL2luYm94LXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAncHJvamVjdHMtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvcHJvamVjdHMtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdhcmVhcy10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9hcmVhcy10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ3Jlc291cmNlcy10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9yZXNvdXJjZXMtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdhcmNoaXZlLXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL2FyY2hpdmUtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdQcm9qZWN0IERhc2hib2FyZC5tZCc6ICcwIC0gSU5CT1gvUHJvamVjdCBEYXNoYm9hcmQubWQnLFxuICAgICAgICAgICAgICAgICdQQVJBIE1ldGhvZCBPdmVydmlldy5tZCc6ICczIC0gUkVTT1VSQ0VTL1BBUkEgTWV0aG9kIE92ZXJ2aWV3Lm1kJ1xuICAgICAgICAgICAgfTtcblxuICAgICAgICAgICAgZm9yIChjb25zdCBbdGVtcGxhdGVOYW1lLCBkZXN0aW5hdGlvbl0gb2YgT2JqZWN0LmVudHJpZXMoZGVmYXVsdERlc3RpbmF0aW9ucykpIHtcbiAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCByZXN1bHQgPSBhd2FpdCB0aGlzLmRlcGxveVRlbXBsYXRlKHRlbXBsYXRlTmFtZSwgZGVzdGluYXRpb24pO1xuICAgICAgICAgICAgICAgICAgICBpZiAocmVzdWx0LnN0YXR1cyA9PT0gJ2NyZWF0ZWQnKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBjcmVhdGVkKys7XG4gICAgICAgICAgICAgICAgICAgIH0gZWxzZSBpZiAocmVzdWx0LnN0YXR1cyA9PT0gJ3NraXBwZWQnKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBza2lwcGVkKys7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgICAgICAgICBjb25zb2xlLmVycm9yKGBGYWlsZWQgdG8gZGVwbG95ICR7dGVtcGxhdGVOYW1lfTpgLCBlcnJvcik7XG4gICAgICAgICAgICAgICAgICAgIGVycm9ycysrO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgLy8gUmVwb3J0IHJlc3VsdHNcbiAgICAgICAgICAgIGNvbnN0IHBhcnRzID0gW107XG4gICAgICAgICAgICBpZiAoY3JlYXRlZCA+IDApIHBhcnRzLnB1c2goYCR7Y3JlYXRlZH0gY3JlYXRlZGApO1xuICAgICAgICAgICAgaWYgKHNraXBwZWQgPiAwKSBwYXJ0cy5wdXNoKGAke3NraXBwZWR9IHNraXBwZWRgKTtcbiAgICAgICAgICAgIGlmIChlcnJvcnMgPiAwKSBwYXJ0cy5wdXNoKGAke2Vycm9yc30gZXJyb3JzYCk7XG5cbiAgICAgICAgICAgIG5ldyBOb3RpY2UoYFRlbXBsYXRlczogJHtwYXJ0cy5qb2luKCcsICcpfWApO1xuICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcignRXJyb3IgZGVwbG95aW5nIHRlbXBsYXRlczonLCBlcnJvcik7XG4gICAgICAgICAgICBuZXcgTm90aWNlKGBFcnJvciBkZXBsb3lpbmcgdGVtcGxhdGVzOiAke2Vycm9yLm1lc3NhZ2V9YCwgNTAwMCk7XG4gICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHsgY3JlYXRlZCwgc2tpcHBlZCwgZXJyb3JzIH0pO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogRm9yY2UgcmVnZW5lcmF0ZSBhbGwgdGVtcGxhdGVzIChjYWxsZWQgYnkgUmVzZXQgU2V0dGluZ3MpXG4gICAgICogVGhpcyBpcyB0aGUgT05MWSBtZXRob2QgdGhhdCBvdmVyd3JpdGVzIGV4aXN0aW5nIHRlbXBsYXRlc1xuICAgICAqL1xuICAgIGFzeW5jIGZvcmNlUmVnZW5lcmF0ZUFsbFRlbXBsYXRlcygpIHtcbiAgICAgICAgY29uc3QgdGltZXIgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgndGVtcGxhdGVzOmZvcmNlLXJlZ2VuZXJhdGUnKTtcbiAgICAgICAgbGV0IHJlZ2VuZXJhdGVkID0gMDtcblxuICAgICAgICB0cnkge1xuICAgICAgICAgICAgbmV3IE5vdGljZSgnUmVnZW5lcmF0aW5nIGFsbCB0ZW1wbGF0ZXMgZnJvbSBkZWZhdWx0cy4uLicpO1xuXG4gICAgICAgICAgICBjb25zdCBkZWZhdWx0RGVzdGluYXRpb25zID0ge1xuICAgICAgICAgICAgICAgICdkZWZhdWx0LXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL2RlZmF1bHQtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdpbmJveC10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9pbmJveC10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ3Byb2plY3RzLXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL3Byb2plY3RzLXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAnYXJlYXMtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvYXJlYXMtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdyZXNvdXJjZXMtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvcmVzb3VyY2VzLXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAnYXJjaGl2ZS10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9hcmNoaXZlLXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAnUHJvamVjdCBEYXNoYm9hcmQubWQnOiAnMCAtIElOQk9YL1Byb2plY3QgRGFzaGJvYXJkLm1kJyxcbiAgICAgICAgICAgICAgICAnUEFSQSBNZXRob2QgT3ZlcnZpZXcubWQnOiAnMyAtIFJFU09VUkNFUy9QQVJBIE1ldGhvZCBPdmVydmlldy5tZCdcbiAgICAgICAgICAgIH07XG5cbiAgICAgICAgICAgIGZvciAoY29uc3QgW3RlbXBsYXRlTmFtZSwgZGVzdGluYXRpb25dIG9mIE9iamVjdC5lbnRyaWVzKGRlZmF1bHREZXN0aW5hdGlvbnMpKSB7XG4gICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgY29udGVudCA9IHRoaXMuZ2V0VGVtcGxhdGUodGVtcGxhdGVOYW1lKTtcblxuICAgICAgICAgICAgICAgICAgICAvLyBFbnN1cmUgZm9sZGVyIGV4aXN0c1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBmb2xkZXJQYXRoID0gZGVzdGluYXRpb24uc3Vic3RyaW5nKDAsIGRlc3RpbmF0aW9uLmxhc3RJbmRleE9mKCcvJykpO1xuICAgICAgICAgICAgICAgICAgICBpZiAoZm9sZGVyUGF0aCAmJiAhdGhpcy5hcHAudmF1bHQuZ2V0QWJzdHJhY3RGaWxlQnlQYXRoKGZvbGRlclBhdGgpKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC52YXVsdC5jcmVhdGVGb2xkZXIoZm9sZGVyUGF0aCk7XG4gICAgICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgICAgICBjb25zdCBleGlzdGluZ0ZpbGUgPSB0aGlzLmFwcC52YXVsdC5nZXRBYnN0cmFjdEZpbGVCeVBhdGgoZGVzdGluYXRpb24pO1xuXG4gICAgICAgICAgICAgICAgICAgIGlmIChleGlzdGluZ0ZpbGUpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIC8vIE92ZXJ3cml0ZSBleGlzdGluZ1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5hcHAudmF1bHQubW9kaWZ5KGV4aXN0aW5nRmlsZSwgY29udGVudCk7XG4gICAgICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAvLyBDcmVhdGUgbmV3XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC52YXVsdC5jcmVhdGUoZGVzdGluYXRpb24sIGNvbnRlbnQpO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIHJlZ2VuZXJhdGVkKys7XG4gICAgICAgICAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcihgRmFpbGVkIHRvIHJlZ2VuZXJhdGUgJHt0ZW1wbGF0ZU5hbWV9OmAsIGVycm9yKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIG5ldyBOb3RpY2UoYFJlZ2VuZXJhdGVkICR7cmVnZW5lcmF0ZWR9IHRlbXBsYXRlcyBmcm9tIGRlZmF1bHRzIWApO1xuICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcignRXJyb3IgcmVnZW5lcmF0aW5nIHRlbXBsYXRlczonLCBlcnJvcik7XG4gICAgICAgICAgICBuZXcgTm90aWNlKGBFcnJvciByZWdlbmVyYXRpbmcgdGVtcGxhdGVzOiAke2Vycm9yLm1lc3NhZ2V9YCwgNTAwMCk7XG4gICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHsgcmVnZW5lcmF0ZWQgfSk7XG4gICAgICAgIH1cbiAgICB9XG59XG5cbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cbi8vIEFHRU5EQSBNQU5BR0VSXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG5cbmNsYXNzIEFnZW5kYU1hbmFnZXIge1xuICAgIGNvbnN0cnVjdG9yKGFwcCwgc2V0dGluZ3MsIHByb2ZpbGVyKSB7XG4gICAgICAgIHRoaXMuYXBwID0gYXBwO1xuICAgICAgICB0aGlzLnNldHRpbmdzID0gc2V0dGluZ3M7XG4gICAgICAgIHRoaXMucHJvZmlsZXIgPSBwcm9maWxlcjtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBHZXQgdGhlIGRhdGUgb2YgdGhlIHVwY29taW5nIE1vbmRheSBpbiBNTS9ERC9ZWSBmb3JtYXRcbiAgICAgKiBJZiB0b2RheSBpcyBNb25kYXksIHJldHVybnMgdG9kYXkncyBkYXRlXG4gICAgICovXG4gICAgZ2V0TmV4dE1vbmRheURhdGUoKSB7XG4gICAgICAgIGNvbnN0IHRvZGF5ID0gbmV3IERhdGUoKTtcbiAgICAgICAgY29uc3QgZGF5T2ZXZWVrID0gdG9kYXkuZ2V0RGF5KCk7IC8vIDAgPSBTdW5kYXksIDEgPSBNb25kYXksIGV0Yy5cblxuICAgICAgICBsZXQgZGF5c1VudGlsTW9uZGF5O1xuICAgICAgICBpZiAoZGF5T2ZXZWVrID09PSAxKSB7XG4gICAgICAgICAgICAvLyBUb2RheSBpcyBNb25kYXlcbiAgICAgICAgICAgIGRheXNVbnRpbE1vbmRheSA9IDA7XG4gICAgICAgIH0gZWxzZSBpZiAoZGF5T2ZXZWVrID09PSAwKSB7XG4gICAgICAgICAgICAvLyBUb2RheSBpcyBTdW5kYXksIG5leHQgTW9uZGF5IGlzIDEgZGF5IGF3YXlcbiAgICAgICAgICAgIGRheXNVbnRpbE1vbmRheSA9IDE7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAvLyBDYWxjdWxhdGUgZGF5cyB1bnRpbCBuZXh0IE1vbmRheVxuICAgICAgICAgICAgZGF5c1VudGlsTW9uZGF5ID0gOCAtIGRheU9mV2VlaztcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IG1vbmRheSA9IG5ldyBEYXRlKHRvZGF5KTtcbiAgICAgICAgbW9uZGF5LnNldERhdGUodG9kYXkuZ2V0RGF0ZSgpICsgZGF5c1VudGlsTW9uZGF5KTtcblxuICAgICAgICBjb25zdCBtb250aCA9IFN0cmluZyhtb25kYXkuZ2V0TW9udGgoKSArIDEpLnBhZFN0YXJ0KDIsICcwJyk7XG4gICAgICAgIGNvbnN0IGRheSA9IFN0cmluZyhtb25kYXkuZ2V0RGF0ZSgpKS5wYWRTdGFydCgyLCAnMCcpO1xuICAgICAgICBjb25zdCB5ZWFyID0gU3RyaW5nKG1vbmRheS5nZXRGdWxsWWVhcigpKS5zbGljZSgtMik7XG5cbiAgICAgICAgcmV0dXJuIGAke21vbnRofS8ke2RheX0vJHt5ZWFyfWA7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogUGFyc2UgdGhlIFByb2plY3QgRGFzaGJvYXJkIGthbmJhbiBib2FyZFxuICAgICAqIFJldHVybnMgc2VjdGlvbnM6IGRvbmUsIGRvaW5nLCB0b2RheSwgdG9tb3Jyb3csIHRoaXNfd2VlaywgYmxvY2tlZFxuICAgICAqL1xuICAgIGFzeW5jIHBhcnNlS2FuYmFuQm9hcmQoa2FuYmFuUGF0aCkge1xuICAgICAgICAvLyBVc2UgcHJvdmlkZWQgcGF0aCBvciBmYWxsIGJhY2sgdG8gc2V0dGluZ3NcbiAgICAgICAgY29uc3QgYm9hcmRQYXRoID0ga2FuYmFuUGF0aCB8fCB0aGlzLnNldHRpbmdzLnByb2plY3RVcGRhdGVzPy5rYW5iYW5GaWxlIHx8ICcwIC0gSU5CT1gvUHJvamVjdCBEYXNoYm9hcmQubWQnO1xuICAgICAgICBjb25zdCB0aW1lciA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCdhZ2VuZGE6cGFyc2Uta2FuYmFuJyk7XG4gICAgICAgIGNvbnN0IGNvbnRleHQgPSB7IGJvYXJkUGF0aCB9O1xuICAgICAgICBsZXQgZmlsZSA9IHRoaXMuYXBwLnZhdWx0LmdldEFic3RyYWN0RmlsZUJ5UGF0aChib2FyZFBhdGgpO1xuICAgICAgICBsZXQgc2VjdGlvbnMgPSBudWxsO1xuXG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBpZiAoIWZpbGUpIHtcbiAgICAgICAgICAgICAgICAvLyBUcnkgdG8gcmVjcmVhdGUgZnJvbSB0ZW1wbGF0ZVxuICAgICAgICAgICAgICAgIG5ldyBOb3RpY2UoJ1Byb2plY3QgRGFzaGJvYXJkIG5vdCBmb3VuZC4gQ3JlYXRpbmcgZnJvbSB0ZW1wbGF0ZS4uLicpO1xuICAgICAgICAgICAgICAgIGNvbnN0IHRlbXBsYXRlTWFuYWdlciA9IG5ldyBUZW1wbGF0ZU1hbmFnZXIodGhpcy5hcHAsIHRoaXMuc2V0dGluZ3MsIHRoaXMucHJvZmlsZXIpO1xuXG4gICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGVtcGxhdGVNYW5hZ2VyLmRlcGxveVRlbXBsYXRlKCdQcm9qZWN0IERhc2hib2FyZC5tZCcsIGJvYXJkUGF0aCk7XG4gICAgICAgICAgICAgICAgICAgIGZpbGUgPSB0aGlzLmFwcC52YXVsdC5nZXRBYnN0cmFjdEZpbGVCeVBhdGgoYm9hcmRQYXRoKTtcblxuICAgICAgICAgICAgICAgICAgICBpZiAoIWZpbGUpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgRmFpbGVkIHRvIGNyZWF0ZSBrYW5iYW4gYm9hcmQgYXQ6ICR7Ym9hcmRQYXRofWApO1xuICAgICAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICAgICAgbmV3IE5vdGljZSgnUHJvamVjdCBEYXNoYm9hcmQgY3JlYXRlZCBzdWNjZXNzZnVsbHkhJyk7XG4gICAgICAgICAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcignRXJyb3IgY3JlYXRpbmcgUHJvamVjdCBEYXNoYm9hcmQ6JywgZXJyb3IpO1xuICAgICAgICAgICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoYEthbmJhbiBib2FyZCBub3QgZm91bmQgYW5kIGNvdWxkIG5vdCBiZSBjcmVhdGVkOiAke2JvYXJkUGF0aH1gKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIGNvbnN0IGNvbnRlbnQgPSBhd2FpdCB0aGlzLmFwcC52YXVsdC5yZWFkKGZpbGUpO1xuXG4gICAgICAgICAgICBzZWN0aW9ucyA9IHtcbiAgICAgICAgICAgICAgICBkb25lOiBbXSxcbiAgICAgICAgICAgICAgICBkb2luZzogW10sXG4gICAgICAgICAgICAgICAgdG9kYXk6IFtdLFxuICAgICAgICAgICAgICAgIHRvbW9ycm93OiBbXSxcbiAgICAgICAgICAgICAgICB0aGlzX3dlZWs6IFtdLFxuICAgICAgICAgICAgICAgIGJsb2NrZWQ6IFtdXG4gICAgICAgICAgICB9O1xuXG4gICAgICAgICAgICAvLyBFeHRyYWN0IHNlY3Rpb25zIHVzaW5nIHJlZ2V4XG4gICAgICAgICAgICAvLyBQYXR0ZXJuOiAjIyBTRUNUSU9OX05BTUUgZm9sbG93ZWQgYnkgY29udGVudCB1bnRpbCBuZXh0ICMjIG9yIGVuZFxuICAgICAgICAgICAgY29uc3Qgc2VjdGlvblJlZ2V4ID0gL14jI1xccysoLis/KSRcXG4oLio/KSg/PV4jI3xcXFopL2dtcztcbiAgICAgICAgICAgIGNvbnN0IG1hdGNoZXMgPSBbLi4uY29udGVudC5tYXRjaEFsbChzZWN0aW9uUmVnZXgpXTtcblxuICAgICAgICAgICAgZm9yIChjb25zdCBtYXRjaCBvZiBtYXRjaGVzKSB7XG4gICAgICAgICAgICAgICAgY29uc3Qgc2VjdGlvbk5hbWUgPSBtYXRjaFsxXS50cmltKCkudG9Mb3dlckNhc2UoKTtcbiAgICAgICAgICAgICAgICBjb25zdCBzZWN0aW9uQ29udGVudCA9IG1hdGNoWzJdO1xuXG4gICAgICAgICAgICAgICAgLy8gTWFwIHNlY3Rpb24gbmFtZXMgdG8gb3VyIGtleXNcbiAgICAgICAgICAgICAgICBsZXQga2V5ID0gbnVsbDtcbiAgICAgICAgICAgICAgICBpZiAoc2VjdGlvbk5hbWUgPT09ICdkb25lJykga2V5ID0gJ2RvbmUnO1xuICAgICAgICAgICAgICAgIGVsc2UgaWYgKHNlY3Rpb25OYW1lID09PSAnZG9pbmcnKSBrZXkgPSAnZG9pbmcnO1xuICAgICAgICAgICAgICAgIGVsc2UgaWYgKHNlY3Rpb25OYW1lID09PSAndG9kYXknKSBrZXkgPSAndG9kYXknO1xuICAgICAgICAgICAgICAgIGVsc2UgaWYgKHNlY3Rpb25OYW1lID09PSAndG9tb3Jyb3cnKSBrZXkgPSAndG9tb3Jyb3cnO1xuICAgICAgICAgICAgICAgIGVsc2UgaWYgKHNlY3Rpb25OYW1lID09PSAndGhpcyB3ZWVrJykga2V5ID0gJ3RoaXNfd2Vlayc7XG4gICAgICAgICAgICAgICAgZWxzZSBpZiAoc2VjdGlvbk5hbWUgPT09ICdibG9ja2VkJykga2V5ID0gJ2Jsb2NrZWQnO1xuXG4gICAgICAgICAgICAgICAgaWYgKGtleSkge1xuICAgICAgICAgICAgICAgICAgICBzZWN0aW9uc1trZXldID0gdGhpcy5leHRyYWN0VGFza3Moc2VjdGlvbkNvbnRlbnQpO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybiBzZWN0aW9ucztcbiAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgIGNvbnN0IHNlY3Rpb25Db3VudCA9IHNlY3Rpb25zID8gT2JqZWN0LmtleXMoc2VjdGlvbnMpLmxlbmd0aCA6IDA7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHsgLi4uY29udGV4dCwgc2VjdGlvbkNvdW50IH0pO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogRXh0cmFjdCB0YXNrIGl0ZW1zIGZyb20gc2VjdGlvbiBjb250ZW50XG4gICAgICovXG4gICAgZXh0cmFjdFRhc2tzKHNlY3Rpb25Db250ZW50KSB7XG4gICAgICAgIGNvbnN0IHRhc2tzID0gW107XG4gICAgICAgIGNvbnN0IGxpbmVzID0gc2VjdGlvbkNvbnRlbnQuc3BsaXQoJ1xcbicpO1xuXG4gICAgICAgIGZvciAoY29uc3QgbGluZSBvZiBsaW5lcykge1xuICAgICAgICAgICAgLy8gTWF0Y2ggY2hlY2tib3ggaXRlbXM6IC0gWyBdIG9yIC0gW3hdXG4gICAgICAgICAgICBpZiAoL15cXHMqLVxccytcXFtbIHhdXFxdL2kudGVzdChsaW5lKSkge1xuICAgICAgICAgICAgICAgIHRhc2tzLnB1c2gobGluZS50cmltKCkpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIHRhc2tzO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIFVwZGF0ZSBhIHByb2plY3QgdXBkYXRlIGFnZW5kYSB3aXRoIGRhdGEgZnJvbSBrYW5iYW4gYm9hcmRcbiAgICAgKlxuICAgICAqIEBwYXJhbSB7c3RyaW5nfSBhZ2VuZGFQYXRoIC0gUGF0aCB0byB0aGUgYWdlbmRhIGZpbGUgKGUuZy4sIFwiMCAtIElOQk9YL1VQREFURSBcdTIwMTQgUHJvamVjdCBOYW1lLm1kXCIpXG4gICAgICogQHBhcmFtIHtzdHJpbmd9IGthbmJhblBhdGggLSBPcHRpb25hbCBwYXRoIHRvIGthbmJhbiBib2FyZCAoZGVmYXVsdHMgdG8gc2V0dGluZ3MpXG4gICAgICogQHBhcmFtIHtzdHJpbmd9IHByb2plY3RGb2xkZXIgLSBPcHRpb25hbCBwcm9qZWN0IGZvbGRlciB0byBmaWx0ZXIgdGFza3MgKGRlZmF1bHRzIHRvIGFsbCBwcm9qZWN0cylcbiAgICAgKi9cbiAgICBhc3luYyB1cGRhdGVQcm9qZWN0QWdlbmRhKGFnZW5kYVBhdGgsIGthbmJhblBhdGggPSBudWxsLCBwcm9qZWN0Rm9sZGVyID0gbnVsbCkge1xuICAgICAgICBjb25zdCB0aW1lciA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCdhZ2VuZGE6dXBkYXRlJyk7XG4gICAgICAgIGNvbnN0IGNvbnRleHQgPSB7XG4gICAgICAgICAgICBhZ2VuZGFQYXRoLFxuICAgICAgICAgICAga2FuYmFuUGF0aDoga2FuYmFuUGF0aCB8fCB0aGlzLnNldHRpbmdzLnByb2plY3RVcGRhdGVzPy5rYW5iYW5GaWxlLFxuICAgICAgICAgICAgcHJvamVjdEZvbGRlclxuICAgICAgICB9O1xuICAgICAgICBsZXQgc3VjY2VzcyA9IGZhbHNlO1xuXG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKCdVcGRhdGluZyBwcm9qZWN0IGFnZW5kYS4uLicpO1xuXG4gICAgICAgICAgICAvLyBQYXJzZSBrYW5iYW4gYm9hcmRcbiAgICAgICAgICAgIGNvbnN0IGthbmJhbkRhdGEgPSBhd2FpdCB0aGlzLnBhcnNlS2FuYmFuQm9hcmQoa2FuYmFuUGF0aCk7XG5cbiAgICAgICAgICAgIC8vIEdldCBuZXh0IE1vbmRheSBkYXRlXG4gICAgICAgICAgICBjb25zdCBtb25kYXlEYXRlID0gdGhpcy5nZXROZXh0TW9uZGF5RGF0ZSgpO1xuXG4gICAgICAgICAgICAvLyBHZXQgYWdlbmRhIGZpbGVcbiAgICAgICAgICAgIGNvbnN0IGZpbGUgPSB0aGlzLmFwcC52YXVsdC5nZXRBYnN0cmFjdEZpbGVCeVBhdGgoYWdlbmRhUGF0aCk7XG5cbiAgICAgICAgICAgIGlmICghZmlsZSkge1xuICAgICAgICAgICAgICAgIG5ldyBOb3RpY2UoYEFnZW5kYSBmaWxlIG5vdCBmb3VuZDogJHthZ2VuZGFQYXRofWAsIDUwMDApO1xuICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgY29uc3QgY29udGVudCA9IGF3YWl0IHRoaXMuYXBwLnZhdWx0LnJlYWQoZmlsZSk7XG5cbiAgICAgICAgICAgIC8vIENoZWNrIGlmIE1vbmRheSBzZWN0aW9uIGV4aXN0c1xuICAgICAgICAgICAgY29uc3QgbW9uZGF5UGF0dGVybiA9IG5ldyBSZWdFeHAoYCMjIyAke3RoaXMuZXNjYXBlUmVnZXgobW9uZGF5RGF0ZSl9YCk7XG4gICAgICAgICAgICBjb25zdCBoYXNNb25kYXlTZWN0aW9uID0gbW9uZGF5UGF0dGVybi50ZXN0KGNvbnRlbnQpO1xuXG4gICAgICAgICAgICBsZXQgdXBkYXRlZENvbnRlbnQgPSBjb250ZW50O1xuXG4gICAgICAgICAgICBpZiAoIWhhc01vbmRheVNlY3Rpb24pIHtcbiAgICAgICAgICAgICAgICAvLyBDcmVhdGUgbmV3IE1vbmRheSBzZWN0aW9uXG4gICAgICAgICAgICAgICAgdXBkYXRlZENvbnRlbnQgPSB0aGlzLmNyZWF0ZU1vbmRheVNlY3Rpb24oY29udGVudCwgbW9uZGF5RGF0ZSk7XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIC8vIFVwZGF0ZSB0aGUgTW9uZGF5IHNlY3Rpb24gd2l0aCBrYW5iYW4gZGF0YSAobm93IGFzeW5jKVxuICAgICAgICAgICAgdXBkYXRlZENvbnRlbnQgPSBhd2FpdCB0aGlzLnVwZGF0ZU1vbmRheVNlY3Rpb24odXBkYXRlZENvbnRlbnQsIG1vbmRheURhdGUsIGthbmJhbkRhdGEsIHByb2plY3RGb2xkZXIpO1xuXG4gICAgICAgICAgICAvLyBXcml0ZSBiYWNrIHRvIGZpbGVcbiAgICAgICAgICAgIGF3YWl0IHRoaXMuYXBwLnZhdWx0Lm1vZGlmeShmaWxlLCB1cGRhdGVkQ29udGVudCk7XG5cbiAgICAgICAgICAgIG5ldyBOb3RpY2UoJ1Byb2plY3QgYWdlbmRhIHVwZGF0ZWQgc3VjY2Vzc2Z1bGx5IScpO1xuICAgICAgICAgICAgc3VjY2VzcyA9IHRydWU7XG4gICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKCdFcnJvciB1cGRhdGluZyBwcm9qZWN0IGFnZW5kYTonLCBlcnJvcik7XG4gICAgICAgICAgICBuZXcgTm90aWNlKGBFcnJvciB1cGRhdGluZyBhZ2VuZGE6ICR7ZXJyb3IubWVzc2FnZX1gLCA1MDAwKTtcbiAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZCh0aW1lciwgeyAuLi5jb250ZXh0LCBzdWNjZXNzIH0pO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogQ3JlYXRlIGEgbmV3IE1vbmRheSBzZWN0aW9uIGluIHRoZSBhZ2VuZGFcbiAgICAgKi9cbiAgICBjcmVhdGVNb25kYXlTZWN0aW9uKGNvbnRlbnQsIG1vbmRheURhdGUpIHtcbiAgICAgICAgY29uc3QgbmV3U2VjdGlvbiA9IGAjIyMgJHttb25kYXlEYXRlfVxuXG4jIyMjIFByb2plY3RzXG48IS0tIEFVVE8tTUFOQUdFRCAtLT5cbipBdXRvLXVwZGF0ZWQgZnJvbSBQcm9qZWN0IERhc2hib2FyZCpcblxuPCEtLSBFTkQgQVVUTy1NQU5BR0VEIC0tPlxuXG4jIyMjIEJsb2NrZWQvZmVlZGJhY2sgbmVlZGVkXG48IS0tIEFVVE8tTUFOQUdFRCAtLT5cbipBdXRvLXVwZGF0ZWQgZnJvbSBQcm9qZWN0IERhc2hib2FyZCBcIkJsb2NrZWRcIiBzZWN0aW9uKlxuXG48IS0tIEVORCBBVVRPLU1BTkFHRUQgLS0+XG5cbiMjIyMgRGFpbHkgSGlnaGxpZ2h0cyAoVGhpcyBXZWVrKVxuPCEtLSBBVVRPLU1BTkFHRUQgLS0+XG4qQ29tcGxldGVkIHRhc2tzIGZyb20gUHJvamVjdCBEYXNoYm9hcmQgXCJEb25lXCIgc2VjdGlvbipcblxuPCEtLSBFTkQgQVVUTy1NQU5BR0VEIC0tPlxuXG4jIyMjIEZlZWRiYWNrL3VwZGF0ZXMvbm90ZXMgZnJvbSBtZWV0aW5nXG4gICogKihhZGQgYW55IG5vdGVzIGFuZCBhY3Rpb24gaXRlbXMgaGVyZSBhZnRlciB0aGUgbWVldGluZykqXG5cbi0tLVxuXG5gO1xuXG4gICAgICAgIC8vIEluc2VydCBhZnRlciBcIiMjIE5vdGVzXCIgc2VjdGlvblxuICAgICAgICBjb25zdCBub3Rlc1BhdHRlcm4gPSAvKCMjIE5vdGVzLio/XFxuLio/XFxuKS9zO1xuICAgICAgICBjb25zdCBtYXRjaCA9IGNvbnRlbnQubWF0Y2gobm90ZXNQYXR0ZXJuKTtcblxuICAgICAgICBpZiAobWF0Y2gpIHtcbiAgICAgICAgICAgIGNvbnN0IGluc2VydFBvcyA9IG1hdGNoLmluZGV4ICsgbWF0Y2hbMF0ubGVuZ3RoO1xuICAgICAgICAgICAgcmV0dXJuIGNvbnRlbnQuc2xpY2UoMCwgaW5zZXJ0UG9zKSArICdcXG4nICsgbmV3U2VjdGlvbiArIGNvbnRlbnQuc2xpY2UoaW5zZXJ0UG9zKTtcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIEZhbGxiYWNrOiBhcHBlbmQgYXQgZW5kXG4gICAgICAgIHJldHVybiBjb250ZW50ICsgJ1xcblxcbicgKyBuZXdTZWN0aW9uO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIFVwZGF0ZSB0aGUgTW9uZGF5IHNlY3Rpb24gd2l0aCBrYW5iYW4gZGF0YVxuICAgICAqXG4gICAgICogQHBhcmFtIHtzdHJpbmd9IGNvbnRlbnQgLSBGdWxsIGFnZW5kYSBmaWxlIGNvbnRlbnRcbiAgICAgKiBAcGFyYW0ge3N0cmluZ30gbW9uZGF5RGF0ZSAtIEZvcm1hdHRlZCBNb25kYXkgZGF0ZVxuICAgICAqIEBwYXJhbSB7T2JqZWN0fSBrYW5iYW5EYXRhIC0gUGFyc2VkIGthbmJhbiBib2FyZCBkYXRhXG4gICAgICogQHBhcmFtIHtzdHJpbmd9IHByb2plY3RGb2xkZXIgLSBPcHRpb25hbCBwcm9qZWN0IGZvbGRlciB0byBmaWx0ZXIgdGFza3NcbiAgICAgKi9cbiAgICBhc3luYyB1cGRhdGVNb25kYXlTZWN0aW9uKGNvbnRlbnQsIG1vbmRheURhdGUsIGthbmJhbkRhdGEsIHByb2plY3RGb2xkZXIgPSBudWxsKSB7XG4gICAgICAgIC8vIEZpbmQgdGhlIE1vbmRheSBzZWN0aW9uXG4gICAgICAgIGNvbnN0IHNlY3Rpb25QYXR0ZXJuID0gbmV3IFJlZ0V4cChcbiAgICAgICAgICAgIGAoIyMjICR7dGhpcy5lc2NhcGVSZWdleChtb25kYXlEYXRlKX1cXFxccypcXFxcbikoLio/KSg/PVxcXFxuIyMjIHxcXFxcbi0tLXxcXFxcWilgLFxuICAgICAgICAgICAgJ3MnXG4gICAgICAgICk7XG4gICAgICAgIGNvbnN0IG1hdGNoID0gY29udGVudC5tYXRjaChzZWN0aW9uUGF0dGVybik7XG5cbiAgICAgICAgaWYgKCFtYXRjaCkge1xuICAgICAgICAgICAgaWYgKHRoaXMuc2V0dGluZ3MuZGlhZ25vc3RpY3MucHJvZmlsaW5nRW5hYmxlZCkgeyBjb25zb2xlLndhcm4oYENvdWxkIG5vdCBmaW5kIE1vbmRheSBzZWN0aW9uIGZvciAke21vbmRheURhdGV9YCk7IH1cbiAgICAgICAgICAgIHJldHVybiBjb250ZW50O1xuICAgICAgICB9XG5cbiAgICAgICAgbGV0IHNlY3Rpb25Cb2R5ID0gbWF0Y2hbMl07XG5cbiAgICAgICAgLy8gVXBkYXRlIFByb2plY3RzIHNlY3Rpb24gd2l0aCBvcHRpb25hbCBmb2xkZXIgZmlsdGVyIChub3cgYXN5bmMpXG4gICAgICAgIC8vIFByb2plY3RzIHNlY3Rpb24gbm93IGluY2x1ZGVzIGJvdGggb3BlbiBhbmQgY29tcGxldGVkIHRhc2tzIGdyb3VwZWQgYnkgcHJvamVjdFxuICAgICAgICBjb25zdCBwcm9qZWN0c0NvbnRlbnQgPSBhd2FpdCB0aGlzLmZvcm1hdFByb2plY3RzU2VjdGlvbihrYW5iYW5EYXRhLCBwcm9qZWN0Rm9sZGVyKTtcbiAgICAgICAgc2VjdGlvbkJvZHkgPSB0aGlzLnVwZGF0ZUF1dG9TZWN0aW9uKHNlY3Rpb25Cb2R5LCAnUHJvamVjdHMnLCBwcm9qZWN0c0NvbnRlbnQpO1xuXG4gICAgICAgIC8vIFVwZGF0ZSBCbG9ja2VkIHNlY3Rpb25cbiAgICAgICAgY29uc3QgYmxvY2tlZENvbnRlbnQgPSB0aGlzLmZvcm1hdEJsb2NrZWRTZWN0aW9uKGthbmJhbkRhdGEpO1xuICAgICAgICBzZWN0aW9uQm9keSA9IHRoaXMudXBkYXRlQXV0b1NlY3Rpb24oc2VjdGlvbkJvZHksICdCbG9ja2VkL2ZlZWRiYWNrIG5lZWRlZCcsIGJsb2NrZWRDb250ZW50KTtcblxuICAgICAgICAvLyBOb3RlOiBEYWlseSBIaWdobGlnaHRzIHNlY3Rpb24gcmVtb3ZlZCAtIGNvbXBsZXRlZCB0YXNrcyBub3cgaW50ZWdyYXRlZCB1bmRlciB0aGVpciBwcm9qZWN0c1xuXG4gICAgICAgIC8vIFJlY29uc3RydWN0IGNvbnRlbnRcbiAgICAgICAgcmV0dXJuIGNvbnRlbnQuc2xpY2UoMCwgbWF0Y2guaW5kZXgpICsgbWF0Y2hbMV0gKyBzZWN0aW9uQm9keSArIGNvbnRlbnQuc2xpY2UobWF0Y2guaW5kZXggKyBtYXRjaFswXS5sZW5ndGgpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIFVwZGF0ZSBhbiBhdXRvLW1hbmFnZWQgc2VjdGlvblxuICAgICAqL1xuICAgIHVwZGF0ZUF1dG9TZWN0aW9uKGJvZHksIHNlY3Rpb25OYW1lLCBuZXdDb250ZW50KSB7XG4gICAgICAgIGNvbnN0IHBhdHRlcm4gPSBuZXcgUmVnRXhwKFxuICAgICAgICAgICAgYCgjIyMjXFxcXHMrJHtzZWN0aW9uTmFtZX1cXFxccypcXFxcbikoLio/KSg8IS0tXFxcXHMqQVVUTy1NQU5BR0VEXFxcXHMqLS0+KSguKj8pKDwhLS1cXFxccypFTkQgQVVUTy1NQU5BR0VEXFxcXHMqLS0+KWAsXG4gICAgICAgICAgICAncydcbiAgICAgICAgKTtcbiAgICAgICAgY29uc3QgbWF0Y2ggPSBib2R5Lm1hdGNoKHBhdHRlcm4pO1xuXG4gICAgICAgIGlmIChtYXRjaCkge1xuICAgICAgICAgICAgY29uc3QgaGVhZGVyID0gbWF0Y2hbMV07XG4gICAgICAgICAgICBjb25zdCBwcmVBdXRvID0gbWF0Y2hbMl07XG4gICAgICAgICAgICBjb25zdCBhdXRvU3RhcnQgPSBtYXRjaFszXTtcbiAgICAgICAgICAgIGNvbnN0IGF1dG9FbmQgPSBtYXRjaFs1XTtcblxuICAgICAgICAgICAgcmV0dXJuIGJvZHkuc2xpY2UoMCwgbWF0Y2guaW5kZXgpICtcbiAgICAgICAgICAgICAgICAgICBoZWFkZXIgKyBwcmVBdXRvICsgYXV0b1N0YXJ0ICsgJ1xcbicgKyBuZXdDb250ZW50ICsgJ1xcbicgKyBhdXRvRW5kICtcbiAgICAgICAgICAgICAgICAgICBib2R5LnNsaWNlKG1hdGNoLmluZGV4ICsgbWF0Y2hbMF0ubGVuZ3RoKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiBib2R5O1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIEZvcm1hdCB0aGUgUHJvamVjdHMgc2VjdGlvbiBjb250ZW50XG4gICAgICpcbiAgICAgKiBAcGFyYW0ge09iamVjdH0ga2FuYmFuRGF0YSAtIFBhcnNlZCBrYW5iYW4gYm9hcmQgZGF0YVxuICAgICAqIEBwYXJhbSB7c3RyaW5nfSBwcm9qZWN0Rm9sZGVyIC0gT3B0aW9uYWwgcHJvamVjdCBmb2xkZXIgcGF0aCB0byBmaWx0ZXIgdGFza3NcbiAgICAgKi9cbiAgICBhc3luYyBmb3JtYXRQcm9qZWN0c1NlY3Rpb24oa2FuYmFuRGF0YSwgcHJvamVjdEZvbGRlciA9IG51bGwpIHtcbiAgICAgICAgY29uc3QgdGltZXIgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgnYWdlbmRhOmZvcm1hdC1wcm9qZWN0cycpO1xuICAgICAgICBjb25zdCBsaW5lcyA9IFsnKkF1dG8tdXBkYXRlZCBmcm9tIFByb2plY3QgRGFzaGJvYXJkIGFuZCBwcm9qZWN0IGZvbGRlciB0YXNrcyonLCAnJ107XG5cbiAgICAgICAgLy8gQ29tYmluZSBhY3RpdmUgd29yayBzZWN0aW9ucyBmcm9tIGthbmJhblxuICAgICAgICBjb25zdCBhY3RpdmVUYXNrcyA9IFtcbiAgICAgICAgICAgIC4uLmthbmJhbkRhdGEuZG9pbmcsXG4gICAgICAgICAgICAuLi5rYW5iYW5EYXRhLnRvZGF5LFxuICAgICAgICAgICAgLi4ua2FuYmFuRGF0YS50b21vcnJvdyxcbiAgICAgICAgICAgIC4uLmthbmJhbkRhdGEudGhpc193ZWVrXG4gICAgICAgIF07XG5cbiAgICAgICAgLy8gR2V0IGNvbXBsZXRlZCB0YXNrcyBmcm9tIGthbmJhbiBcIkRvbmVcIiBzZWN0aW9uXG4gICAgICAgIGNvbnN0IGNvbXBsZXRlZFRhc2tzID0gdGhpcy5maWx0ZXJSZWNlbnRUYXNrcyhrYW5iYW5EYXRhLmRvbmUsIDcpO1xuXG4gICAgICAgIC8vIEJ1aWxkIG1hcCBvZiBwcm9qZWN0IG5vdGVzIHdpdGggdGhlaXIgdGFza3NcbiAgICAgICAgY29uc3QgcHJvamVjdE1hcCA9IG5ldyBNYXAoKTsgLy8gcHJvamVjdCB3aWtpbGluayAtPiB7b3BlbjogW10sIGNvbXBsZXRlZDogW119XG5cbiAgICAgICAgLy8gUHJvY2VzcyBhY3RpdmUgdGFza3MgZnJvbSBrYW5iYW5cbiAgICAgICAgZm9yIChjb25zdCB0YXNrIG9mIGFjdGl2ZVRhc2tzKSB7XG4gICAgICAgICAgICBjb25zdCB3aWtpbGlua3MgPSB0YXNrLm1hdGNoKC9cXFtcXFsoW15cXF1dKylcXF1cXF0vZyk7XG4gICAgICAgICAgICBpZiAod2lraWxpbmtzKSB7XG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCBsaW5rIG9mIHdpa2lsaW5rcykge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBwcm9qZWN0TmFtZSA9IGxpbmsuc2xpY2UoMiwgLTIpO1xuXG4gICAgICAgICAgICAgICAgICAgIC8vIENoZWNrIGlmIHByb2plY3QgZXhpc3RzIGluIGZvbGRlclxuICAgICAgICAgICAgICAgICAgICBpZiAocHJvamVjdEZvbGRlcikge1xuICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgcHJvamVjdEZpbGUgPSB0aGlzLmFwcC52YXVsdC5nZXRBYnN0cmFjdEZpbGVCeVBhdGgoYCR7cHJvamVjdEZvbGRlcn0vJHtwcm9qZWN0TmFtZX0ubWRgKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIGlmICghcHJvamVjdEZpbGUpIGNvbnRpbnVlO1xuICAgICAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICAgICAgaWYgKCFwcm9qZWN0TWFwLmhhcyhsaW5rKSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgcHJvamVjdE1hcC5zZXQobGluaywgeyBvcGVuOiBbXSwgY29tcGxldGVkOiBbXSB9KTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICBwcm9qZWN0TWFwLmdldChsaW5rKS5vcGVuLnB1c2godGFzayk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gUHJvY2VzcyBjb21wbGV0ZWQgdGFza3MgZnJvbSBrYW5iYW5cbiAgICAgICAgZm9yIChjb25zdCB0YXNrIG9mIGNvbXBsZXRlZFRhc2tzKSB7XG4gICAgICAgICAgICBjb25zdCB3aWtpbGlua3MgPSB0YXNrLm1hdGNoKC9cXFtcXFsoW15cXF1dKylcXF1cXF0vZyk7XG4gICAgICAgICAgICBpZiAod2lraWxpbmtzKSB7XG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCBsaW5rIG9mIHdpa2lsaW5rcykge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBwcm9qZWN0TmFtZSA9IGxpbmsuc2xpY2UoMiwgLTIpO1xuXG4gICAgICAgICAgICAgICAgICAgIC8vIENoZWNrIGlmIHByb2plY3QgZXhpc3RzIGluIGZvbGRlclxuICAgICAgICAgICAgICAgICAgICBpZiAocHJvamVjdEZvbGRlcikge1xuICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgcHJvamVjdEZpbGUgPSB0aGlzLmFwcC52YXVsdC5nZXRBYnN0cmFjdEZpbGVCeVBhdGgoYCR7cHJvamVjdEZvbGRlcn0vJHtwcm9qZWN0TmFtZX0ubWRgKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIGlmICghcHJvamVjdEZpbGUpIGNvbnRpbnVlO1xuICAgICAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICAgICAgaWYgKCFwcm9qZWN0TWFwLmhhcyhsaW5rKSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgcHJvamVjdE1hcC5zZXQobGluaywgeyBvcGVuOiBbXSwgY29tcGxldGVkOiBbXSB9KTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICBwcm9qZWN0TWFwLmdldChsaW5rKS5jb21wbGV0ZWQucHVzaCh0YXNrKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICAvLyBJZiBwcm9qZWN0Rm9sZGVyIHNwZWNpZmllZCwgYWxzbyBleHRyYWN0IHRhc2tzIGRpcmVjdGx5IGZyb20gcHJvamVjdCBub3Rlc1xuICAgICAgICBpZiAocHJvamVjdEZvbGRlcikge1xuICAgICAgICAgICAgY29uc3QgZmlsZXMgPSB0aGlzLmFwcC52YXVsdC5nZXRNYXJrZG93bkZpbGVzKClcbiAgICAgICAgICAgICAgICAuZmlsdGVyKGZpbGUgPT4gZmlsZS5wYXRoLnN0YXJ0c1dpdGgocHJvamVjdEZvbGRlciArICcvJykpO1xuXG4gICAgICAgICAgICBmb3IgKGNvbnN0IGZpbGUgb2YgZmlsZXMpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBjb250ZW50ID0gYXdhaXQgdGhpcy5hcHAudmF1bHQucmVhZChmaWxlKTtcbiAgICAgICAgICAgICAgICBjb25zdCBsaW5rID0gYFtbJHtmaWxlLmJhc2VuYW1lfV1dYDtcblxuICAgICAgICAgICAgICAgIGlmICghcHJvamVjdE1hcC5oYXMobGluaykpIHtcbiAgICAgICAgICAgICAgICAgICAgcHJvamVjdE1hcC5zZXQobGluaywgeyBvcGVuOiBbXSwgY29tcGxldGVkOiBbXSB9KTtcbiAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICAvLyBFeHRyYWN0IHRhc2tzIGZyb20gbm90ZVxuICAgICAgICAgICAgICAgIGNvbnN0IHRhc2tSZWdleCA9IC9eW1xccy1dKlxcW1sgeFhdXFxdXFxzKyguKykkL2dtO1xuICAgICAgICAgICAgICAgIGNvbnN0IG1hdGNoZXMgPSBbLi4uY29udGVudC5tYXRjaEFsbCh0YXNrUmVnZXgpXTtcblxuICAgICAgICAgICAgICAgIGZvciAoY29uc3QgbWF0Y2ggb2YgbWF0Y2hlcykge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBmdWxsTGluZSA9IG1hdGNoWzBdO1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBpc0NvbXBsZXRlZCA9IC9cXFt4XFxdL2kudGVzdChmdWxsTGluZSk7XG5cbiAgICAgICAgICAgICAgICAgICAgaWYgKGlzQ29tcGxldGVkKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAvLyBDaGVjayBpZiBjb21wbGV0ZWQgcmVjZW50bHlcbiAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IGRhdGVNYXRjaCA9IGZ1bGxMaW5lLm1hdGNoKC9cdTI3MDVcXHMrKFxcZHs0fSktKFxcZHsyfSktKFxcZHsyfSkvKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIGlmIChkYXRlTWF0Y2gpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBjb25zdCB0YXNrRGF0ZSA9IG5ldyBEYXRlKGRhdGVNYXRjaFsxXSwgZGF0ZU1hdGNoWzJdIC0gMSwgZGF0ZU1hdGNoWzNdKTtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBjdXRvZmZEYXRlID0gbmV3IERhdGUoKTtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBjdXRvZmZEYXRlLnNldERhdGUoY3V0b2ZmRGF0ZS5nZXREYXRlKCkgLSA3KTtcblxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIGlmICh0YXNrRGF0ZSA+PSBjdXRvZmZEYXRlKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIHByb2plY3RNYXAuZ2V0KGxpbmspLmNvbXBsZXRlZC5wdXNoKGZ1bGxMaW5lKTtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBwcm9qZWN0TWFwLmdldChsaW5rKS5vcGVuLnB1c2goZnVsbExpbmUpO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gRm9ybWF0IG91dHB1dCBncm91cGVkIGJ5IHByb2plY3RcbiAgICAgICAgaWYgKHByb2plY3RNYXAuc2l6ZSA+IDApIHtcbiAgICAgICAgICAgIGNvbnN0IHNvcnRlZFByb2plY3RzID0gQXJyYXkuZnJvbShwcm9qZWN0TWFwLmtleXMoKSkuc29ydCgpO1xuXG4gICAgICAgICAgICBmb3IgKGNvbnN0IHByb2plY3RMaW5rIG9mIHNvcnRlZFByb2plY3RzKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgdGFza3MgPSBwcm9qZWN0TWFwLmdldChwcm9qZWN0TGluayk7XG5cbiAgICAgICAgICAgICAgICAvLyBPbmx5IHNob3cgcHJvamVjdHMgd2l0aCB0YXNrc1xuICAgICAgICAgICAgICAgIGlmICh0YXNrcy5vcGVuLmxlbmd0aCA+IDAgfHwgdGFza3MuY29tcGxldGVkLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgICAgICAgICAgbGluZXMucHVzaCgnJyk7XG4gICAgICAgICAgICAgICAgICAgIGxpbmVzLnB1c2goYCoqJHtwcm9qZWN0TGlua30qKmApO1xuXG4gICAgICAgICAgICAgICAgICAgIC8vIFNob3cgb3BlbiB0YXNrc1xuICAgICAgICAgICAgICAgICAgICBmb3IgKGNvbnN0IHRhc2sgb2YgdGFza3Mub3Blbikge1xuICAgICAgICAgICAgICAgICAgICAgICAgbGluZXMucHVzaCh0YXNrKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgICAgIC8vIFNob3cgY29tcGxldGVkIHRhc2tzXG4gICAgICAgICAgICAgICAgICAgIGZvciAoY29uc3QgdGFzayBvZiB0YXNrcy5jb21wbGV0ZWQpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGxpbmVzLnB1c2godGFzayk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIC8vIENhdGNoLWFsbCBzZWN0aW9uIGZvciBvcnBoYW5lZCBjb21wbGV0ZWQgdGFza3NcbiAgICAgICAgICAgIGNvbnN0IG9ycGhhbmVkQ29tcGxldGVkID0gW107XG4gICAgICAgICAgICBmb3IgKGNvbnN0IHRhc2sgb2YgY29tcGxldGVkVGFza3MpIHtcbiAgICAgICAgICAgICAgICBjb25zdCB3aWtpbGlua3MgPSB0YXNrLm1hdGNoKC9cXFtcXFsoW15cXF1dKylcXF1cXF0vZyk7XG4gICAgICAgICAgICAgICAgaWYgKCF3aWtpbGlua3MgfHwgd2lraWxpbmtzLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICAgICAgICAgICAgICBvcnBoYW5lZENvbXBsZXRlZC5wdXNoKHRhc2spO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgaWYgKG9ycGhhbmVkQ29tcGxldGVkLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgICAgICBsaW5lcy5wdXNoKCcnKTtcbiAgICAgICAgICAgICAgICBsaW5lcy5wdXNoKCcqT3RoZXIgY29tcGxldGVkIGl0ZW1zIChub3QgbGlua2VkIHRvIHNwZWNpZmljIHByb2plY3Qgbm90ZXMpOionKTtcbiAgICAgICAgICAgICAgICBmb3IgKGNvbnN0IHRhc2sgb2Ygb3JwaGFuZWRDb21wbGV0ZWQpIHtcbiAgICAgICAgICAgICAgICAgICAgbGluZXMucHVzaCh0YXNrKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBsaW5lcy5wdXNoKCctICoobm8gYWN0aXZlIHByb2plY3RzIHRoaXMgd2VlaykqJyk7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCByZXN1bHQgPSBsaW5lcy5qb2luKCdcXG4nKTtcbiAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKHRpbWVyLCB7IHByb2plY3RGb2xkZXIsIHByb2plY3RDb3VudDogcHJvamVjdE1hcC5zaXplIH0pO1xuICAgICAgICByZXR1cm4gcmVzdWx0O1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIEZvcm1hdCB0aGUgQmxvY2tlZCBzZWN0aW9uIGNvbnRlbnRcbiAgICAgKi9cbiAgICBmb3JtYXRCbG9ja2VkU2VjdGlvbihrYW5iYW5EYXRhKSB7XG4gICAgICAgIGNvbnN0IGxpbmVzID0gWycqQXV0by11cGRhdGVkIGZyb20gUHJvamVjdCBEYXNoYm9hcmQgXCJCbG9ja2VkXCIgc2VjdGlvbionLCAnJ107XG5cbiAgICAgICAgaWYgKGthbmJhbkRhdGEuYmxvY2tlZC5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IHRhc2sgb2Yga2FuYmFuRGF0YS5ibG9ja2VkKSB7XG4gICAgICAgICAgICAgICAgLy8gUmVtb3ZlIGNoZWNrYm94IGFuZCBmb3JtYXRcbiAgICAgICAgICAgICAgICBjb25zdCB0ZXh0ID0gdGFzay5yZXBsYWNlKC9eLVxccytcXFtbIHhdXFxdXFxzKy9pLCAnJyk7XG4gICAgICAgICAgICAgICAgbGluZXMucHVzaChgLSAke3RleHR9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBsaW5lcy5wdXNoKCctICoobm9uZSkqJyk7XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4gbGluZXMuam9pbignXFxuJyk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogRm9ybWF0IHRoZSBIaWdobGlnaHRzIHNlY3Rpb24gY29udGVudFxuICAgICAqL1xuICAgIGZvcm1hdEhpZ2hsaWdodHNTZWN0aW9uKGthbmJhbkRhdGEpIHtcbiAgICAgICAgY29uc3QgbGluZXMgPSBbJypDb21wbGV0ZWQgdGFza3MgZnJvbSBQcm9qZWN0IERhc2hib2FyZCBcIkRvbmVcIiBzZWN0aW9uKicsICcnXTtcblxuICAgICAgICBpZiAoa2FuYmFuRGF0YS5kb25lLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIC8vIEdldCB0YXNrcyBmcm9tIGxhc3QgNyBkYXlzXG4gICAgICAgICAgICBjb25zdCByZWNlbnRUYXNrcyA9IHRoaXMuZmlsdGVyUmVjZW50VGFza3Moa2FuYmFuRGF0YS5kb25lLCA3KTtcbiAgICAgICAgICAgIGlmIChyZWNlbnRUYXNrcy5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICAgICAgbGluZXMucHVzaCguLi5yZWNlbnRUYXNrcy5zbGljZSgwLCAxMCkpO1xuICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICBsaW5lcy5wdXNoKCctICoobm8gY29tcGxldGVkIHRhc2tzIHRoaXMgd2VlaykqJyk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBsaW5lcy5wdXNoKCctICoobm8gY29tcGxldGVkIHRhc2tzIHRoaXMgd2VlaykqJyk7XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4gbGluZXMuam9pbignXFxuJyk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogRmlsdGVyIHRhc2tzIGNvbXBsZXRlZCBpbiB0aGUgbGFzdCBOIGRheXNcbiAgICAgKi9cbiAgICBmaWx0ZXJSZWNlbnRUYXNrcyh0YXNrcywgZGF5cykge1xuICAgICAgICBjb25zdCBjdXRvZmZEYXRlID0gbmV3IERhdGUoKTtcbiAgICAgICAgY3V0b2ZmRGF0ZS5zZXREYXRlKGN1dG9mZkRhdGUuZ2V0RGF0ZSgpIC0gZGF5cyk7XG5cbiAgICAgICAgcmV0dXJuIHRhc2tzLmZpbHRlcih0YXNrID0+IHtcbiAgICAgICAgICAgIGNvbnN0IGRhdGVNYXRjaCA9IHRhc2subWF0Y2goL1x1MjcwNVxccysoXFxkezR9KS0oXFxkezJ9KS0oXFxkezJ9KS8pO1xuICAgICAgICAgICAgaWYgKGRhdGVNYXRjaCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IHRhc2tEYXRlID0gbmV3IERhdGUoZGF0ZU1hdGNoWzFdLCBkYXRlTWF0Y2hbMl0gLSAxLCBkYXRlTWF0Y2hbM10pO1xuICAgICAgICAgICAgICAgIHJldHVybiB0YXNrRGF0ZSA+PSBjdXRvZmZEYXRlO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuIHRydWU7IC8vIEluY2x1ZGUgdGFza3Mgd2l0aG91dCBkYXRlc1xuICAgICAgICB9KTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBFeHRyYWN0IHRhc2tzIGZyb20gbm90ZXMgaW4gYSBwcm9qZWN0IGZvbGRlclxuICAgICAqIFJldHVybnMgYW4gb2JqZWN0IHdpdGggYWN0aXZlIGFuZCBjb21wbGV0ZWQgdGFza3NcbiAgICAgKi9cbiAgICBhc3luYyBleHRyYWN0VGFza3NGcm9tUHJvamVjdEZvbGRlcihwcm9qZWN0Rm9sZGVyKSB7XG4gICAgICAgIGNvbnN0IGFjdGl2ZVRhc2tzID0gW107XG4gICAgICAgIGNvbnN0IGNvbXBsZXRlZFRhc2tzID0gW107XG5cbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIC8vIEdldCBhbGwgbWFya2Rvd24gZmlsZXMgaW4gdGhlIHByb2plY3QgZm9sZGVyXG4gICAgICAgICAgICBjb25zdCBmaWxlcyA9IHRoaXMuYXBwLnZhdWx0LmdldE1hcmtkb3duRmlsZXMoKVxuICAgICAgICAgICAgICAgIC5maWx0ZXIoZmlsZSA9PiBmaWxlLnBhdGguc3RhcnRzV2l0aChwcm9qZWN0Rm9sZGVyICsgJy8nKSk7XG5cbiAgICAgICAgICAgIGZvciAoY29uc3QgZmlsZSBvZiBmaWxlcykge1xuICAgICAgICAgICAgICAgIGNvbnN0IGNvbnRlbnQgPSBhd2FpdCB0aGlzLmFwcC52YXVsdC5yZWFkKGZpbGUpO1xuXG4gICAgICAgICAgICAgICAgLy8gRXh0cmFjdCB0YXNrIGxpbmVzIChib3RoIGNvbXBsZXRlZCBhbmQgaW5jb21wbGV0ZSlcbiAgICAgICAgICAgICAgICBjb25zdCB0YXNrUmVnZXggPSAvXltcXHMtXSpcXFtbIHhYXVxcXVxccysoLispJC9nbTtcbiAgICAgICAgICAgICAgICBjb25zdCBtYXRjaGVzID0gWy4uLmNvbnRlbnQubWF0Y2hBbGwodGFza1JlZ2V4KV07XG5cbiAgICAgICAgICAgICAgICBmb3IgKGNvbnN0IG1hdGNoIG9mIG1hdGNoZXMpIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgZnVsbExpbmUgPSBtYXRjaFswXTtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgaXNDb21wbGV0ZWQgPSAvXFxbeFxcXS9pLnRlc3QoZnVsbExpbmUpO1xuXG4gICAgICAgICAgICAgICAgICAgIGlmIChpc0NvbXBsZXRlZCkge1xuICAgICAgICAgICAgICAgICAgICAgICAgY29tcGxldGVkVGFza3MucHVzaChmdWxsTGluZSk7XG4gICAgICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBhY3RpdmVUYXNrcy5wdXNoKGZ1bGxMaW5lKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoYEVycm9yIGV4dHJhY3RpbmcgdGFza3MgZnJvbSAke3Byb2plY3RGb2xkZXJ9OmAsIGVycm9yKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiB7IGFjdGl2ZVRhc2tzLCBjb21wbGV0ZWRUYXNrcyB9O1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIEVzY2FwZSBzcGVjaWFsIHJlZ2V4IGNoYXJhY3RlcnNcbiAgICAgKi9cbiAgICBlc2NhcGVSZWdleChzdHIpIHtcbiAgICAgICAgcmV0dXJuIHN0ci5yZXBsYWNlKC9bLiorP14ke30oKXxbXFxdXFxcXF0vZywgJ1xcXFwkJicpO1xuICAgIH1cbn1cblxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuLy8gVEFTSyBNQU5BR0VSXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG5cbmNsYXNzIFRhc2tNYW5hZ2VyIHtcbiAgICBjb25zdHJ1Y3RvcihhcHAsIHNldHRpbmdzLCBwcm9maWxlcikge1xuICAgICAgICB0aGlzLmFwcCA9IGFwcDtcbiAgICAgICAgdGhpcy5zZXR0aW5ncyA9IHNldHRpbmdzO1xuICAgICAgICB0aGlzLnByb2ZpbGVyID0gcHJvZmlsZXI7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogQ2FuY2VsIGFsbCBvcGVuIHRhc2tzIGluIGEgZmlsZSBieSByZXBsYWNpbmcgY2hlY2tib3hlc1xuICAgICAqIENvbnZlcnRzOiAtIFsgXSB0YXNrIC0+IC0gWy1dIHRhc2tcbiAgICAgKiBBbHNvIGhhbmRsZXM6ICogWyBdIHRhc2sgYW5kICsgWyBdIHRhc2tcbiAgICAgKi9cbiAgICBhc3luYyBjYW5jZWxUYXNrc0luRmlsZShmaWxlKSB7XG4gICAgICAgIGlmICghZmlsZSkgcmV0dXJuIHsgbW9kaWZpZWQ6IGZhbHNlLCB0YXNrQ291bnQ6IDAgfTtcblxuICAgICAgICBjb25zdCBoYW5kbGUgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgndGFza3M6Y2FuY2VsLWZpbGUnKTtcblxuICAgICAgICB0cnkge1xuICAgICAgICAgICAgY29uc3QgY29udGVudCA9IGF3YWl0IHRoaXMuYXBwLnZhdWx0LnJlYWQoZmlsZSk7XG4gICAgICAgICAgICBjb25zdCBsaW5lcyA9IGNvbnRlbnQuc3BsaXQoJ1xcbicpO1xuICAgICAgICAgICAgbGV0IG1vZGlmaWVkID0gZmFsc2U7XG4gICAgICAgICAgICBsZXQgdGFza0NvdW50ID0gMDtcblxuICAgICAgICAgICAgY29uc3QgbmV3TGluZXMgPSBsaW5lcy5tYXAobGluZSA9PiB7XG4gICAgICAgICAgICAgICAgLy8gTWF0Y2ggdGFzayBsaW5lcyB3aXRoIG9wZW4gY2hlY2tib3hlczogLSBbIF0sICogWyBdLCBvciArIFsgXVxuICAgICAgICAgICAgICAgIC8vIFJlZ2V4IGV4cGxhbmF0aW9uOlxuICAgICAgICAgICAgICAgIC8vIF4oXFxzKikgICAgICAtIFN0YXJ0IG9mIGxpbmUsIGNhcHR1cmUgbGVhZGluZyB3aGl0ZXNwYWNlXG4gICAgICAgICAgICAgICAgLy8gKFstKitdKSAgICAgLSBDYXB0dXJlIGxpc3QgbWFya2VyXG4gICAgICAgICAgICAgICAgLy8gXFxzKyAgICAgICAgIC0gT25lIG9yIG1vcmUgc3BhY2VzIGFmdGVyIG1hcmtlclxuICAgICAgICAgICAgICAgIC8vIFxcWyAgICAgICAgICAtIE9wZW5pbmcgYnJhY2tldCAoZXNjYXBlZClcbiAgICAgICAgICAgICAgICAvLyBcXHMgICAgICAgICAgLSBTcGFjZSBpbnNpZGUgY2hlY2tib3hcbiAgICAgICAgICAgICAgICAvLyBcXF0gICAgICAgICAgLSBDbG9zaW5nIGJyYWNrZXQgKGVzY2FwZWQpXG4gICAgICAgICAgICAgICAgLy8gKC4qKSAgICAgICAgLSBDYXB0dXJlIGV2ZXJ5dGhpbmcgYWZ0ZXIgY2hlY2tib3ggKGluY2x1ZGluZyBlbXB0eSlcbiAgICAgICAgICAgICAgICBjb25zdCB0YXNrTWF0Y2ggPSBsaW5lLm1hdGNoKC9eKFxccyopKFstKitdKVxccytcXFtcXHNcXF0oLiopLyk7XG5cbiAgICAgICAgICAgICAgICBpZiAodGFza01hdGNoKSB7XG4gICAgICAgICAgICAgICAgICAgIHRhc2tDb3VudCsrO1xuICAgICAgICAgICAgICAgICAgICBtb2RpZmllZCA9IHRydWU7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IFssIGluZGVudCwgbWFya2VyLCB0YXNrVGV4dF0gPSB0YXNrTWF0Y2g7XG4gICAgICAgICAgICAgICAgICAgIC8vIFJldHVybiBjYW5jZWxsZWQgdGFzayBmb3JtYXRcbiAgICAgICAgICAgICAgICAgICAgLy8gdGFza1RleHQgYWxyZWFkeSBpbmNsdWRlcyBhbnkgbGVhZGluZy90cmFpbGluZyBzcGFjZXNcbiAgICAgICAgICAgICAgICAgICAgcmV0dXJuIGAke2luZGVudH0ke21hcmtlcn0gWy1dJHt0YXNrVGV4dH1gO1xuICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgIHJldHVybiBsaW5lO1xuICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgIGlmIChtb2RpZmllZCkge1xuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMuYXBwLnZhdWx0Lm1vZGlmeShmaWxlLCBuZXdMaW5lcy5qb2luKCdcXG4nKSk7XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUsIHsgZmlsZTogZmlsZS5uYW1lLCB0YXNrQ291bnQsIG1vZGlmaWVkIH0pO1xuXG4gICAgICAgICAgICByZXR1cm4geyBtb2RpZmllZCwgdGFza0NvdW50IH07XG4gICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKGBRdWljayBQQVJBOiBFcnJvciBjYW5jZWxsaW5nIHRhc2tzIGluICR7ZmlsZS5uYW1lfTpgLCBlcnJvcik7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlKTtcbiAgICAgICAgICAgIHJldHVybiB7IG1vZGlmaWVkOiBmYWxzZSwgdGFza0NvdW50OiAwLCBlcnJvciB9O1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogQ2FuY2VsIGFsbCBvcGVuIHRhc2tzIGluIEFyY2hpdmUgZm9sZGVyXG4gICAgICovXG4gICAgYXN5bmMgY2FuY2VsQXJjaGl2ZVRhc2tzKCkge1xuICAgICAgICBjb25zdCBoYW5kbGUgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgndGFza3M6Y2FuY2VsLWFyY2hpdmUnKTtcbiAgICAgICAgY29uc3QgYXJjaGl2ZUZvbGRlclBhdGggPSB0aGlzLnNldHRpbmdzLnBhcmFGb2xkZXJzPy5hcmNoaXZlIHx8ICc0IC0gQVJDSElWRSc7XG5cbiAgICAgICAgLy8gR2V0IGFsbCBtYXJrZG93biBmaWxlcyBpbiB0aGUgYXJjaGl2ZSBmb2xkZXJcbiAgICAgICAgY29uc3QgYWxsRmlsZXMgPSB0aGlzLmFwcC52YXVsdC5nZXRNYXJrZG93bkZpbGVzKCk7XG4gICAgICAgIGNvbnN0IGFyY2hpdmVGaWxlcyA9IGFsbEZpbGVzLmZpbHRlcihmaWxlID0+XG4gICAgICAgICAgICBmaWxlLnBhdGguc3RhcnRzV2l0aChhcmNoaXZlRm9sZGVyUGF0aCArICcvJykgfHwgZmlsZS5wYXRoID09PSBhcmNoaXZlRm9sZGVyUGF0aFxuICAgICAgICApO1xuXG4gICAgICAgIGlmIChhcmNoaXZlRmlsZXMubGVuZ3RoID09PSAwKSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKGBObyBmaWxlcyBmb3VuZCBpbiAke2FyY2hpdmVGb2xkZXJQYXRofWApO1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKGhhbmRsZSk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cblxuICAgICAgICBuZXcgTm90aWNlKGBTY2FubmluZyAke2FyY2hpdmVGaWxlcy5sZW5ndGh9IGZpbGVzIGluIEFyY2hpdmUuLi5gKTtcblxuICAgICAgICBsZXQgZmlsZXNNb2RpZmllZCA9IDA7XG4gICAgICAgIGxldCB0b3RhbFRhc2tzQ2FuY2VsbGVkID0gMDtcbiAgICAgICAgY29uc3QgZXJyb3JzID0gW107XG5cbiAgICAgICAgZm9yIChjb25zdCBmaWxlIG9mIGFyY2hpdmVGaWxlcykge1xuICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgdGhpcy5jYW5jZWxUYXNrc0luRmlsZShmaWxlKTtcblxuICAgICAgICAgICAgaWYgKHJlc3VsdC5lcnJvcikge1xuICAgICAgICAgICAgICAgIGVycm9ycy5wdXNoKHsgZmlsZTogZmlsZS5uYW1lLCBlcnJvcjogcmVzdWx0LmVycm9yIH0pO1xuICAgICAgICAgICAgfSBlbHNlIGlmIChyZXN1bHQubW9kaWZpZWQpIHtcbiAgICAgICAgICAgICAgICBmaWxlc01vZGlmaWVkKys7XG4gICAgICAgICAgICAgICAgdG90YWxUYXNrc0NhbmNlbGxlZCArPSByZXN1bHQudGFza0NvdW50O1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gU2hvdyBzdW1tYXJ5XG4gICAgICAgIGlmIChlcnJvcnMubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgbmV3IE5vdGljZShcbiAgICAgICAgICAgICAgICBgQ29tcGxldGVkIHdpdGggZXJyb3JzOiAke2ZpbGVzTW9kaWZpZWR9IGZpbGVzIHVwZGF0ZWQsIGAgK1xuICAgICAgICAgICAgICAgIGAke3RvdGFsVGFza3NDYW5jZWxsZWR9IHRhc2tzIGNhbmNlbGxlZCwgJHtlcnJvcnMubGVuZ3RofSBlcnJvcnNgXG4gICAgICAgICAgICApO1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcignUXVpY2sgUEFSQTogRXJyb3JzIGR1cmluZyB0YXNrIGNhbmNlbGxhdGlvbjonLCBlcnJvcnMpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgbmV3IE5vdGljZShcbiAgICAgICAgICAgICAgICBgQXJjaGl2ZSB0YXNrcyBjYW5jZWxsZWQ6ICR7dG90YWxUYXNrc0NhbmNlbGxlZH0gdGFza3MgaW4gJHtmaWxlc01vZGlmaWVkfSBmaWxlc2BcbiAgICAgICAgICAgICk7XG4gICAgICAgIH1cblxuICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlLCB7XG4gICAgICAgICAgICBhcmNoaXZlRmlsZXM6IGFyY2hpdmVGaWxlcy5sZW5ndGgsXG4gICAgICAgICAgICBmaWxlc01vZGlmaWVkLFxuICAgICAgICAgICAgdG90YWxUYXNrc0NhbmNlbGxlZCxcbiAgICAgICAgICAgIGVycm9yczogZXJyb3JzLmxlbmd0aFxuICAgICAgICB9KTtcblxuICAgICAgICBpZiAodGhpcy5zZXR0aW5ncy5kaWFnbm9zdGljcy5wcm9maWxpbmdFbmFibGVkKSB7IGNvbnNvbGUubG9nKGBRdWljayBQQVJBOiBBcmNoaXZlIHRhc2sgY2FuY2VsbGF0aW9uIGNvbXBsZXRlIC0gJHtmaWxlc01vZGlmaWVkfSBmaWxlcywgJHt0b3RhbFRhc2tzQ2FuY2VsbGVkfSB0YXNrc2ApOyB9XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogQ2FuY2VsIGFsbCBvcGVuIHRhc2tzIGluIGN1cnJlbnQgZmlsZVxuICAgICAqL1xuICAgIGFzeW5jIGNhbmNlbEN1cnJlbnRGaWxlVGFza3MoKSB7XG4gICAgICAgIGNvbnN0IGhhbmRsZSA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCd0YXNrczpjYW5jZWwtY3VycmVudCcpO1xuICAgICAgICBjb25zdCBmaWxlID0gdGhpcy5hcHAud29ya3NwYWNlLmdldEFjdGl2ZUZpbGUoKTtcblxuICAgICAgICBpZiAoIWZpbGUpIHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoJ05vIGFjdGl2ZSBmaWxlJyk7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlKTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IHRoaXMuY2FuY2VsVGFza3NJbkZpbGUoZmlsZSk7XG5cbiAgICAgICAgaWYgKHJlc3VsdC5lcnJvcikge1xuICAgICAgICAgICAgbmV3IE5vdGljZShgRXJyb3IgY2FuY2VsbGluZyB0YXNrczogJHtyZXN1bHQuZXJyb3IubWVzc2FnZX1gKTtcbiAgICAgICAgfSBlbHNlIGlmIChyZXN1bHQubW9kaWZpZWQpIHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoYENhbmNlbGxlZCAke3Jlc3VsdC50YXNrQ291bnR9IHRhc2tzIGluICR7ZmlsZS5uYW1lfWApO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgbmV3IE5vdGljZSgnTm8gb3BlbiB0YXNrcyBmb3VuZCBpbiBjdXJyZW50IGZpbGUnKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIFByZXZpZXcgd2hpY2ggdGFza3Mgd291bGQgYmUgY2FuY2VsbGVkIChkcnkgcnVuKVxuICAgICAqL1xuICAgIGFzeW5jIHByZXZpZXdBcmNoaXZlVGFza0NhbmNlbGxhdGlvbigpIHtcbiAgICAgICAgY29uc3QgaGFuZGxlID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ3Rhc2tzOnByZXZpZXctYXJjaGl2ZScpO1xuICAgICAgICBjb25zdCBhcmNoaXZlRm9sZGVyUGF0aCA9IHRoaXMuc2V0dGluZ3MucGFyYUZvbGRlcnM/LmFyY2hpdmUgfHwgJzQgLSBBUkNISVZFJztcblxuICAgICAgICBjb25zdCBhbGxGaWxlcyA9IHRoaXMuYXBwLnZhdWx0LmdldE1hcmtkb3duRmlsZXMoKTtcbiAgICAgICAgY29uc3QgYXJjaGl2ZUZpbGVzID0gYWxsRmlsZXMuZmlsdGVyKGZpbGUgPT5cbiAgICAgICAgICAgIGZpbGUucGF0aC5zdGFydHNXaXRoKGFyY2hpdmVGb2xkZXJQYXRoICsgJy8nKSB8fCBmaWxlLnBhdGggPT09IGFyY2hpdmVGb2xkZXJQYXRoXG4gICAgICAgICk7XG5cbiAgICAgICAgaWYgKGFyY2hpdmVGaWxlcy5sZW5ndGggPT09IDApIHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoYE5vIGZpbGVzIGZvdW5kIGluICR7YXJjaGl2ZUZvbGRlclBhdGh9YCk7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlKTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIGxldCB0b3RhbFRhc2tzID0gMDtcbiAgICAgICAgY29uc3QgZmlsZXNXaXRoVGFza3MgPSBbXTtcblxuICAgICAgICBmb3IgKGNvbnN0IGZpbGUgb2YgYXJjaGl2ZUZpbGVzKSB7XG4gICAgICAgICAgICBjb25zdCBjb250ZW50ID0gYXdhaXQgdGhpcy5hcHAudmF1bHQucmVhZChmaWxlKTtcbiAgICAgICAgICAgIGNvbnN0IHRhc2tNYXRjaGVzID0gY29udGVudC5tYXRjaCgvXihcXHMqKShbLSorXSlcXHMrXFxbXFxzXFxdKC4qKS9nbSk7XG5cbiAgICAgICAgICAgIGlmICh0YXNrTWF0Y2hlcyAmJiB0YXNrTWF0Y2hlcy5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICAgICAgdG90YWxUYXNrcyArPSB0YXNrTWF0Y2hlcy5sZW5ndGg7XG4gICAgICAgICAgICAgICAgZmlsZXNXaXRoVGFza3MucHVzaCh7XG4gICAgICAgICAgICAgICAgICAgIHBhdGg6IGZpbGUucGF0aCxcbiAgICAgICAgICAgICAgICAgICAgbmFtZTogZmlsZS5uYW1lLFxuICAgICAgICAgICAgICAgICAgICB0YXNrQ291bnQ6IHRhc2tNYXRjaGVzLmxlbmd0aFxuICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgaWYgKHRvdGFsVGFza3MgPT09IDApIHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoJ05vIG9wZW4gdGFza3MgZm91bmQgaW4gQXJjaGl2ZSBmb2xkZXInKTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgIGlmICh0aGlzLnNldHRpbmdzLmRpYWdub3N0aWNzLnByb2ZpbGluZ0VuYWJsZWQpIHtcbiAgICAgICAgICAgICAgICBjb25zb2xlLmxvZygnUXVpY2sgUEFSQTogQXJjaGl2ZSB0YXNrIHByZXZpZXc6Jywge1xuICAgICAgICAgICAgICAgICAgICB0b3RhbEZpbGVzOiBhcmNoaXZlRmlsZXMubGVuZ3RoLFxuICAgICAgICAgICAgICAgICAgICBmaWxlc1dpdGhUYXNrczogZmlsZXNXaXRoVGFza3MubGVuZ3RoLFxuICAgICAgICAgICAgICAgICAgICB0b3RhbE9wZW5UYXNrczogdG90YWxUYXNrcyxcbiAgICAgICAgICAgICAgICAgICAgZmlsZXM6IGZpbGVzV2l0aFRhc2tzXG4gICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIG5ldyBOb3RpY2UoXG4gICAgICAgICAgICAgICAgYFByZXZpZXc6ICR7dG90YWxUYXNrc30gb3BlbiB0YXNrcyBmb3VuZCBpbiAke2ZpbGVzV2l0aFRhc2tzLmxlbmd0aH0gZmlsZXMuIGAgK1xuICAgICAgICAgICAgICAgIGBDaGVjayBjb25zb2xlIGZvciBkZXRhaWxzLmBcbiAgICAgICAgICAgICk7XG4gICAgICAgIH1cblxuICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlLCB7XG4gICAgICAgICAgICB0b3RhbFRhc2tzLFxuICAgICAgICAgICAgZmlsZXNXaXRoVGFza3M6IGZpbGVzV2l0aFRhc2tzLmxlbmd0aFxuICAgICAgICB9KTtcbiAgICB9XG59XG5cbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cbi8vIFNFVFRJTkdTIFRBQlxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuXG5jbGFzcyBRdWlja1BhcmFTZXR0aW5nVGFiIGV4dGVuZHMgUGx1Z2luU2V0dGluZ1RhYiB7XG4gICAgY29uc3RydWN0b3IoYXBwLCBwbHVnaW4pIHtcbiAgICAgICAgc3VwZXIoYXBwLCBwbHVnaW4pO1xuICAgICAgICB0aGlzLnBsdWdpbiA9IHBsdWdpbjtcbiAgICB9XG5cbiAgICBkaXNwbGF5KCkge1xuICAgICAgICBjb25zdCB7IGNvbnRhaW5lckVsIH0gPSB0aGlzO1xuICAgICAgICBjb250YWluZXJFbC5lbXB0eSgpO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdoMScsIHsgdGV4dDogJ1F1aWNrIFBBUkEgU2V0dGluZ3MnIH0pO1xuXG4gICAgICAgIC8vIEhlYWRlciBkZXNjcmlwdGlvblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgIHRleHQ6ICdRdWljayBQQVJBIGhlbHBzIHlvdSBvcmdhbml6ZSB5b3VyIE9ic2lkaWFuIHZhdWx0IHVzaW5nIHRoZSBQQVJBIG1ldGhvZCAoUHJvamVjdHMsIEFyZWFzLCBSZXNvdXJjZXMsIEFyY2hpdmUpLiBUaGlzIHBsdWdpbiBhdXRvbWF0ZXMgZm9sZGVyIHNldHVwLCB0ZW1wbGF0ZSBkZXBsb3ltZW50LCBhbmQgdGFzayBtYW5hZ2VtZW50IGZvciBhcmNoaXZlZCBub3Rlcy4nLFxuICAgICAgICAgICAgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJ1xuICAgICAgICB9KTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgIHRleHQ6ICdMZWFybiBtb3JlIGFib3V0IFBBUkE6IFNlZSB0aGUgXCJQQVJBIE1ldGhvZCBPdmVydmlld1wiIG5vdGUgaW4geW91ciBSZXNvdXJjZXMgZm9sZGVyLicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdocicpO1xuXG4gICAgICAgIC8vIEFjdGlvbnMgU2VjdGlvbiAtIEFUIFRIRSBUT1BcbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpLnNldE5hbWUoJ1F1aWNrIEFjdGlvbnMnKS5zZXRIZWFkaW5nKCk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnXHVEODNEXHVERTgwIFJ1biBTZXR1cCBXaXphcmQnKVxuICAgICAgICAgICAgLnNldERlc2MoJ0xhdW5jaCB0aGUgc3RlcC1ieS1zdGVwIHNldHVwIHdpemFyZCB0byBjcmVhdGUgeW91ciBQQVJBIGZvbGRlciBzdHJ1Y3R1cmUgYW5kIGRlcGxveSB0ZW1wbGF0ZXMnKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ1J1biBTZXR1cCBXaXphcmQnKVxuICAgICAgICAgICAgICAgIC5zZXRDdGEoKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4ucHJvdmlzaW9uaW5nTWFuYWdlci5ydW5TZXR1cFdpemFyZCgpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdcdUQ4M0RcdUREMEQgQ2hlY2sgRGVwZW5kZW5jaWVzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdWZXJpZnkgdGhhdCByZXF1aXJlZCBwbHVnaW5zIChUZW1wbGF0ZXIsIFRhc2tzKSBhcmUgaW5zdGFsbGVkLiBNYWtlIHN1cmUgZWFjaCBwbHVnaW4gaXMgYWxzbyBhY3RpdmUgYWZ0ZXIgaW5zdGFsbGF0aW9uLicpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnQ2hlY2sgRGVwZW5kZW5jaWVzJylcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLmNoZWNrRGVwZW5kZW5jaWVzKHRydWUpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdcdUQ4M0NcdURGRjdcdUZFMEYgVXBkYXRlIEFsbCBQQVJBIFRhZ3MnKVxuICAgICAgICAgICAgLnNldERlc2MoJ0J1bGsgdXBkYXRlIFBBUkEgdGFncyBmb3IgYWxsIGZpbGVzIGluIHlvdXIgdmF1bHQgdG8gbWF0Y2ggdGhlaXIgY3VycmVudCBmb2xkZXIgbG9jYXRpb25zJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdVcGRhdGUgQWxsIFRhZ3MnKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4udGFnZ2luZ01hbmFnZXIuYnVsa1VwZGF0ZVRhZ3MoKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnXHVEODNEXHVEQ0REIERlcGxveSBQQVJBIFRlbXBsYXRlcycpXG4gICAgICAgICAgICAuc2V0RGVzYygnSW5zdGFsbCBkZWZhdWx0IHRlbXBsYXRlcyBmb3Igbm90ZXMgaW4gZWFjaCBQQVJBIGZvbGRlciAoaW5ib3gsIHByb2plY3RzLCBhcmVhcywgcmVzb3VyY2VzLCBhcmNoaXZlKSwgcGx1cyB0aGUgUEFSQSBNZXRob2QgT3ZlcnZpZXcgZ3VpZGUuIFRoZXNlIGFyZSBzdGFydGluZyBwb2ludHMgeW91IGNhbiBjdXN0b21pemUgdG8geW91ciBsaWtpbmcuIFNldCB0aGVzZSB0ZW1wbGF0ZXMgaW4gVGVtcGxhdGVyIHBsdWdpbiBzZXR0aW5ncyB0byB1c2UgdGhlbSB3aGVuIGNyZWF0aW5nIG5ldyBub3Rlcy4gT25seSBjcmVhdGVzIG1pc3NpbmcgdGVtcGxhdGVzLCB3aWxsIG5vdCBvdmVyd3JpdGUgeW91ciBjdXN0b21pemF0aW9ucy4nKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ0RlcGxveSBUZW1wbGF0ZXMnKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4udGVtcGxhdGVNYW5hZ2VyLmRlcGxveUFsbFRlbXBsYXRlcygpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdcdTI3NEMgQ2FuY2VsIEFyY2hpdmUgVGFza3MnKVxuICAgICAgICAgICAgLnNldERlc2MoJ0NhbmNlbCBhbGwgb3BlbiB0YXNrcyBpbiB5b3VyIEFyY2hpdmUgZm9sZGVyLiBVc2VmdWwgZm9yIGNsZWFuaW5nIHVwIHRhc2tzIGZyb20gY2FuY2VsbGVkIG9yIGNvbXBsZXRlZCBwcm9qZWN0cy4nKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ0NhbmNlbCBBcmNoaXZlIFRhc2tzJylcbiAgICAgICAgICAgICAgICAuc2V0V2FybmluZygpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBpZiAoY29uZmlybSgnVGhpcyB3aWxsIGNhbmNlbCBhbGwgb3BlbiB0YXNrcyBpbiB5b3VyIEFyY2hpdmUgZm9sZGVyIGJ5IGNvbnZlcnRpbmcgWyBdIHRvIFstXS4gVGhpcyBjYW5ub3QgYmUgdW5kb25lIGV4Y2VwdCB0aHJvdWdoIHVuZG8gaGlzdG9yeS5cXG5cXG5Db250aW51ZT8nKSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4udGFza01hbmFnZXIuY2FuY2VsQXJjaGl2ZVRhc2tzKCk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgLy8gRGVwZW5kZW5jeSBsaW5rc1xuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbCkuc2V0TmFtZSgnUmVxdWlyZWQgRGVwZW5kZW5jaWVzJykuc2V0SGVhZGluZygpO1xuXG4gICAgICAgIGNvbnN0IHRlbXBsYXRlckxpbmsgPSBjb250YWluZXJFbC5jcmVhdGVFbCgnZGl2JywgeyBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nIH0pO1xuICAgICAgICB0ZW1wbGF0ZXJMaW5rLmFwcGVuZFRleHQoJ1xcdTIwMjIgJyk7XG4gICAgICAgIHRlbXBsYXRlckxpbmsuY3JlYXRlRWwoJ3N0cm9uZycsIHsgdGV4dDogJ1RlbXBsYXRlcicgfSk7XG4gICAgICAgIHRlbXBsYXRlckxpbmsuYXBwZW5kVGV4dCgnOiBSZXF1aXJlZCBmb3IgdGVtcGxhdGUgdmFyaWFibGUgc3Vic3RpdHV0aW9uLiAnKTtcbiAgICAgICAgdGVtcGxhdGVyTGluay5jcmVhdGVFbCgnYScsIHsgdGV4dDogJ0luc3RhbGwgZnJvbSBDb21tdW5pdHkgUGx1Z2lucycsIGhyZWY6ICdvYnNpZGlhbjovL3Nob3ctcGx1Z2luP2lkPXRlbXBsYXRlci1vYnNpZGlhbicgfSk7XG5cbiAgICAgICAgY29uc3QgdGFza3NMaW5rID0gY29udGFpbmVyRWwuY3JlYXRlRWwoJ2RpdicsIHsgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJyB9KTtcbiAgICAgICAgdGFza3NMaW5rLmFwcGVuZFRleHQoJ1xcdTIwMjIgJyk7XG4gICAgICAgIHRhc2tzTGluay5jcmVhdGVFbCgnc3Ryb25nJywgeyB0ZXh0OiAnVGFza3MnIH0pO1xuICAgICAgICB0YXNrc0xpbmsuYXBwZW5kVGV4dCgnOiBSZXF1aXJlZCBmb3IgdGFzayBtYW5hZ2VtZW50IGZlYXR1cmVzLiAnKTtcbiAgICAgICAgdGFza3NMaW5rLmNyZWF0ZUVsKCdhJywgeyB0ZXh0OiAnSW5zdGFsbCBmcm9tIENvbW11bml0eSBQbHVnaW5zJywgaHJlZjogJ29ic2lkaWFuOi8vc2hvdy1wbHVnaW4/aWQ9b2JzaWRpYW4tdGFza3MtcGx1Z2luJyB9KTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgnaHInKTtcblxuICAgICAgICAvLyBQQVJBIEZvbGRlcnMgU2VjdGlvblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbCkuc2V0TmFtZSgnUEFSQSBGb2xkZXIgQ29uZmlndXJhdGlvbicpLnNldEhlYWRpbmcoKTtcbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnQ29uZmlndXJlIHRoZSBuYW1lcyBvZiB5b3VyIGZpdmUgY29yZSBQQVJBIGZvbGRlcnMuIFRoZXNlIGZvbGRlcnMgd2lsbCBiZSBjcmVhdGVkIGF1dG9tYXRpY2FsbHkgZHVyaW5nIHNldHVwIGlmIHRoZXkgZG9uXFwndCBleGlzdC4gVGhlIHBsdWdpbiB1c2VzIHRoZXNlIHBhdGhzIHRvIGRldGVybWluZSB3aGVyZSBub3RlcyBiZWxvbmcgYW5kIHdoYXQgcHJvcGVydGllcyB0byBhc3NpZ24uJyxcbiAgICAgICAgICAgIGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbidcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnTm90ZTogRm9sZGVyIG5hbWVzIGFyZSBjYXNlLWluc2Vuc2l0aXZlLiBUaGUgcGx1Z2luIHdpbGwgbWF0Y2ggXCIxIC0gcHJvamVjdHNcIiwgXCIxIC0gUHJvamVjdHNcIiwgb3IgXCIxIC0gUFJPSkVDVFNcIiBlcXVhbGx5LicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIC8vIENyZWF0ZSBmb2xkZXIgc3VnZ2VzdGlvbnMgZGF0YWxpc3QgKHNoYXJlZCBieSBhbGwgZm9sZGVyIGlucHV0cylcbiAgICAgICAgY29uc3QgZm9sZGVycyA9IHRoaXMuYXBwLnZhdWx0LmdldEFsbExvYWRlZEZpbGVzKClcbiAgICAgICAgICAgIC5maWx0ZXIoZiA9PiBmLmNoaWxkcmVuICE9PSB1bmRlZmluZWQpXG4gICAgICAgICAgICAubWFwKGYgPT4gZi5wYXRoKVxuICAgICAgICAgICAgLnNvcnQoKTtcbiAgICAgICAgY29uc3QgZGF0YWxpc3RJZCA9ICdwYXJhLWZvbGRlci1zdWdnZXN0JztcbiAgICAgICAgY29uc3QgZGF0YWxpc3QgPSBjb250YWluZXJFbC5jcmVhdGVFbCgnZGF0YWxpc3QnLCB7IGF0dHI6IHsgaWQ6IGRhdGFsaXN0SWQgfSB9KTtcbiAgICAgICAgZm9sZGVycy5mb3JFYWNoKGZvbGRlciA9PiB7XG4gICAgICAgICAgICBkYXRhbGlzdC5jcmVhdGVFbCgnb3B0aW9uJywgeyB2YWx1ZTogZm9sZGVyIH0pO1xuICAgICAgICB9KTtcblxuICAgICAgICBjb25zdCBpbmJveFNldHRpbmcgPSBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdJbmJveCBGb2xkZXInKVxuICAgICAgICAgICAgLnNldERlc2MoJ1RvcC1sZXZlbCBmb2xkZXIgZm9yIGluYm94IGl0ZW1zJyk7XG4gICAgICAgIGNvbnN0IGluYm94SW5wdXQgPSBpbmJveFNldHRpbmcuY29udHJvbEVsLmNyZWF0ZUVsKCdpbnB1dCcsIHtcbiAgICAgICAgICAgIHR5cGU6ICd0ZXh0JyxcbiAgICAgICAgICAgIHBsYWNlaG9sZGVyOiAnMCAtIElOQk9YJyxcbiAgICAgICAgICAgIHZhbHVlOiB0aGlzLnBsdWdpbi5zZXR0aW5ncy5wYXJhRm9sZGVycy5pbmJveCxcbiAgICAgICAgICAgIGF0dHI6IHsgbGlzdDogZGF0YWxpc3RJZCB9XG4gICAgICAgIH0pO1xuICAgICAgICBpbmJveElucHV0LnN0eWxlLndpZHRoID0gJzEwMCUnO1xuICAgICAgICBpbmJveElucHV0LmFkZEV2ZW50TGlzdGVuZXIoJ2lucHV0JywgYXN5bmMgKGUpID0+IHtcbiAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnBhcmFGb2xkZXJzLmluYm94ID0gZS50YXJnZXQudmFsdWUudHJpbSgpO1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgIH0pO1xuXG4gICAgICAgIGNvbnN0IHByb2plY3RzU2V0dGluZyA9IG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1Byb2plY3RzIEZvbGRlcicpXG4gICAgICAgICAgICAuc2V0RGVzYygnVG9wLWxldmVsIGZvbGRlciBmb3IgYWN0aXZlIHByb2plY3RzJyk7XG4gICAgICAgIGNvbnN0IHByb2plY3RzSW5wdXQgPSBwcm9qZWN0c1NldHRpbmcuY29udHJvbEVsLmNyZWF0ZUVsKCdpbnB1dCcsIHtcbiAgICAgICAgICAgIHR5cGU6ICd0ZXh0JyxcbiAgICAgICAgICAgIHBsYWNlaG9sZGVyOiAnMSAtIFBST0pFQ1RTJyxcbiAgICAgICAgICAgIHZhbHVlOiB0aGlzLnBsdWdpbi5zZXR0aW5ncy5wYXJhRm9sZGVycy5wcm9qZWN0cyxcbiAgICAgICAgICAgIGF0dHI6IHsgbGlzdDogZGF0YWxpc3RJZCB9XG4gICAgICAgIH0pO1xuICAgICAgICBwcm9qZWN0c0lucHV0LnN0eWxlLndpZHRoID0gJzEwMCUnO1xuICAgICAgICBwcm9qZWN0c0lucHV0LmFkZEV2ZW50TGlzdGVuZXIoJ2lucHV0JywgYXN5bmMgKGUpID0+IHtcbiAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnBhcmFGb2xkZXJzLnByb2plY3RzID0gZS50YXJnZXQudmFsdWUudHJpbSgpO1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgIH0pO1xuXG4gICAgICAgIGNvbnN0IGFyZWFzU2V0dGluZyA9IG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ0FyZWFzIEZvbGRlcicpXG4gICAgICAgICAgICAuc2V0RGVzYygnVG9wLWxldmVsIGZvbGRlciBmb3Igb25nb2luZyBhcmVhcycpO1xuICAgICAgICBjb25zdCBhcmVhc0lucHV0ID0gYXJlYXNTZXR0aW5nLmNvbnRyb2xFbC5jcmVhdGVFbCgnaW5wdXQnLCB7XG4gICAgICAgICAgICB0eXBlOiAndGV4dCcsXG4gICAgICAgICAgICBwbGFjZWhvbGRlcjogJzIgLSBBUkVBUycsXG4gICAgICAgICAgICB2YWx1ZTogdGhpcy5wbHVnaW4uc2V0dGluZ3MucGFyYUZvbGRlcnMuYXJlYXMsXG4gICAgICAgICAgICBhdHRyOiB7IGxpc3Q6IGRhdGFsaXN0SWQgfVxuICAgICAgICB9KTtcbiAgICAgICAgYXJlYXNJbnB1dC5zdHlsZS53aWR0aCA9ICcxMDAlJztcbiAgICAgICAgYXJlYXNJbnB1dC5hZGRFdmVudExpc3RlbmVyKCdpbnB1dCcsIGFzeW5jIChlKSA9PiB7XG4gICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5wYXJhRm9sZGVycy5hcmVhcyA9IGUudGFyZ2V0LnZhbHVlLnRyaW0oKTtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICB9KTtcblxuICAgICAgICBjb25zdCByZXNvdXJjZXNTZXR0aW5nID0gbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnUmVzb3VyY2VzIEZvbGRlcicpXG4gICAgICAgICAgICAuc2V0RGVzYygnVG9wLWxldmVsIGZvbGRlciBmb3IgcmVmZXJlbmNlIG1hdGVyaWFscycpO1xuICAgICAgICBjb25zdCByZXNvdXJjZXNJbnB1dCA9IHJlc291cmNlc1NldHRpbmcuY29udHJvbEVsLmNyZWF0ZUVsKCdpbnB1dCcsIHtcbiAgICAgICAgICAgIHR5cGU6ICd0ZXh0JyxcbiAgICAgICAgICAgIHBsYWNlaG9sZGVyOiAnMyAtIFJFU09VUkNFUycsXG4gICAgICAgICAgICB2YWx1ZTogdGhpcy5wbHVnaW4uc2V0dGluZ3MucGFyYUZvbGRlcnMucmVzb3VyY2VzLFxuICAgICAgICAgICAgYXR0cjogeyBsaXN0OiBkYXRhbGlzdElkIH1cbiAgICAgICAgfSk7XG4gICAgICAgIHJlc291cmNlc0lucHV0LnN0eWxlLndpZHRoID0gJzEwMCUnO1xuICAgICAgICByZXNvdXJjZXNJbnB1dC5hZGRFdmVudExpc3RlbmVyKCdpbnB1dCcsIGFzeW5jIChlKSA9PiB7XG4gICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5wYXJhRm9sZGVycy5yZXNvdXJjZXMgPSBlLnRhcmdldC52YWx1ZS50cmltKCk7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29uc3QgYXJjaGl2ZVNldHRpbmcgPSBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdBcmNoaXZlIEZvbGRlcicpXG4gICAgICAgICAgICAuc2V0RGVzYygnVG9wLWxldmVsIGZvbGRlciBmb3IgYXJjaGl2ZWQgaXRlbXMnKTtcbiAgICAgICAgY29uc3QgYXJjaGl2ZUlucHV0ID0gYXJjaGl2ZVNldHRpbmcuY29udHJvbEVsLmNyZWF0ZUVsKCdpbnB1dCcsIHtcbiAgICAgICAgICAgIHR5cGU6ICd0ZXh0JyxcbiAgICAgICAgICAgIHBsYWNlaG9sZGVyOiAnNCAtIEFSQ0hJVkUnLFxuICAgICAgICAgICAgdmFsdWU6IHRoaXMucGx1Z2luLnNldHRpbmdzLnBhcmFGb2xkZXJzLmFyY2hpdmUsXG4gICAgICAgICAgICBhdHRyOiB7IGxpc3Q6IGRhdGFsaXN0SWQgfVxuICAgICAgICB9KTtcbiAgICAgICAgYXJjaGl2ZUlucHV0LnN0eWxlLndpZHRoID0gJzEwMCUnO1xuICAgICAgICBhcmNoaXZlSW5wdXQuYWRkRXZlbnRMaXN0ZW5lcignaW5wdXQnLCBhc3luYyAoZSkgPT4ge1xuICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MucGFyYUZvbGRlcnMuYXJjaGl2ZSA9IGUudGFyZ2V0LnZhbHVlLnRyaW0oKTtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICB9KTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgnaHInKTtcblxuICAgICAgICAvLyBUYWdnaW5nIEJlaGF2aW9yIFNlY3Rpb25cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpLnNldE5hbWUoJ0F1dG9tYXRpYyBUYWdnaW5nIEJlaGF2aW9yJykuc2V0SGVhZGluZygpO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgdGV4dDogJ0NvbnRyb2wgaG93IHRoZSBwbHVnaW4gYXV0b21hdGljYWxseSBhc3NpZ25zIHByb3BlcnRpZXMgYW5kIHRhZ3Mgd2hlbiB5b3UgY3JlYXRlIG9yIG1vdmUgbm90ZXMuIFRoZSBcInBhcmFcIiBwcm9wZXJ0eSAobG9ja2VkIHRvIHRoaXMgbmFtZSkgYWx3YXlzIHJlZmxlY3RzIGEgbm90ZVxcJ3MgY3VycmVudCBQQVJBIGxvY2F0aW9uLCB3aGlsZSBzdWJmb2xkZXIgdGFncyBwcm92aWRlIGhpc3RvcmljYWwgY29udGV4dC4nLFxuICAgICAgICAgICAgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJ1xuICAgICAgICB9KTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdQcmVzZXJ2ZSBTdWJmb2xkZXIgVGFncycpXG4gICAgICAgICAgICAuc2V0RGVzYygnV2hlbiBlbmFibGVkLCB0YWdzIGZyb20gc3ViZm9sZGVyIG5hbWVzIHBlcnNpc3QgZXZlbiB3aGVuIHlvdSBtb3ZlIG5vdGVzIGJldHdlZW4gUEFSQSBmb2xkZXJzLiBUaGlzIHByZXNlcnZlcyBwcm9qZWN0IGNvbnRleHQgb3ZlciB0aW1lLicpXG4gICAgICAgICAgICAuYWRkVG9nZ2xlKHRvZ2dsZSA9PiB0b2dnbGVcbiAgICAgICAgICAgICAgICAuc2V0VmFsdWUodGhpcy5wbHVnaW4uc2V0dGluZ3MudGFnZ2luZy5wZXJzaXN0U3ViZm9sZGVyVGFncylcbiAgICAgICAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnRhZ2dpbmcucGVyc2lzdFN1YmZvbGRlclRhZ3MgPSB2YWx1ZTtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdocicpO1xuXG4gICAgICAgIC8vIFRlbXBsYXRlIE1hbmFnZW1lbnQgU2VjdGlvblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbCkuc2V0TmFtZSgnUEFSQSBUZW1wbGF0ZXMnKS5zZXRIZWFkaW5nKCk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnTWFuYWdlIHRoZSBkZWZhdWx0IHRlbXBsYXRlcyB0aGF0IGdldCBkZXBsb3llZCB0byB5b3VyIHZhdWx0LiBUZW1wbGF0ZXMgYXJlIHN0b3JlZCBpbiBcIjMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL1wiIGFuZCB1c2UgVGVtcGxhdGVyIHN5bnRheCBmb3IgZHluYW1pYyBjb250ZW50LicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgdGV4dDogJ05vdGU6IFRlbXBsYXRlIGZpbGVzIHRoZW1zZWx2ZXMgbmV2ZXIgcmVjZWl2ZSBQQVJBIHByb3BlcnRpZXMgLSB0aGV5IHJlbWFpbiBcImNsZWFuXCIgc28gbmV3IG5vdGVzIGNyZWF0ZWQgZnJvbSB0aGVtIHN0YXJ0IGZyZXNoLicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ0F1dG8tRGVwbG95IFRlbXBsYXRlcycpXG4gICAgICAgICAgICAuc2V0RGVzYygnQXV0b21hdGljYWxseSBkZXBsb3kgdGVtcGxhdGVzIGR1cmluZyBzZXR1cCB3aXphcmQnKVxuICAgICAgICAgICAgLmFkZFRvZ2dsZSh0b2dnbGUgPT4gdG9nZ2xlXG4gICAgICAgICAgICAgICAgLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLnRlbXBsYXRlcy5hdXRvRGVwbG95T25TZXR1cClcbiAgICAgICAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnRlbXBsYXRlcy5hdXRvRGVwbG95T25TZXR1cCA9IHZhbHVlO1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnQ2xlYW4gVGVtcGxhdGUgRmlsZXMnKVxuICAgICAgICAgICAgLnNldERlc2MoJ1VzZSB0aGlzIGlmIHdoZW4geW91IGNyZWF0ZSBuZXcgbm90ZXMsIHRoZXkgYXJlIGJlaW5nIHByZS1hc3NpZ25lZCBvZGQgdGFncyBvciBQQVJBIHByb3BlcnRpZXMgdGhhdCBkb25cXCd0IG1hdGNoIHRoZSBmb2xkZXIgeW91IHBsYWNlIHRoZW0gaW4uIFRoaXMgcmVzZXRzIHRlbXBsYXRlIGZpbGVzIHRvIHJlbW92ZSBhbnkgYWNjaWRlbnRhbGx5IHNhdmVkIGZyb250bWF0dGVyLicpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnQ2xlYW4gVGVtcGxhdGVzJylcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnRhZ2dpbmdNYW5hZ2VyLmNsZWFuVGVtcGxhdGVGaWxlcygpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgnaHInKTtcblxuICAgICAgICAvLyBEaWFnbm9zdGljcyBTZWN0aW9uXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKS5zZXROYW1lKCdEaWFnbm9zdGljcyAmIFByb2ZpbGluZycpLnNldEhlYWRpbmcoKTtcbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnVXNlIHRoZXNlIG9wdGlvbnMgd2hpbGUgd29ya2luZyBvbiBJc3N1ZSBCIChtb2JpbGUgb3B0aW1pemF0aW9uKSB0byBjYXB0dXJlIHBlcmZvcm1hbmNlIHRpbWluZ3MgYW5kIGV2ZW50IGNvdW50cy4gRGlzYWJsZSBwcm9maWxpbmcgd2hlbiBub3QgYWN0aXZlbHkgYmVuY2htYXJraW5nLicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ0VuYWJsZSBwcm9maWxpbmcgbG9ncycpXG4gICAgICAgICAgICAuc2V0RGVzYygnUmVjb3JkcyB0aW1pbmcgZGF0YSBmb3Iga2V5IG9wZXJhdGlvbnMgYW5kIHdhcm5zIHdoZW4gYSBjYWxsIGV4Y2VlZHMgdGhlIGNvbmZpZ3VyZWQgdGhyZXNob2xkLicpXG4gICAgICAgICAgICAuYWRkVG9nZ2xlKHRvZ2dsZSA9PiB0b2dnbGVcbiAgICAgICAgICAgICAgICAuc2V0VmFsdWUodGhpcy5wbHVnaW4uc2V0dGluZ3MuZGlhZ25vc3RpY3MucHJvZmlsaW5nRW5hYmxlZClcbiAgICAgICAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLmRpYWdub3N0aWNzLnByb2ZpbGluZ0VuYWJsZWQgPSB2YWx1ZTtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG5cbiAgICAgICAgICAgICAgICAgICAgaWYgKCF2YWx1ZSAmJiB0aGlzLnBsdWdpbi5zZXR0aW5ncy5kaWFnbm9zdGljcy5sb2dTdW1tYXJ5T25VbmxvYWQpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLmxvZ1BlcmZvcm1hbmNlU25hcHNob3QoJ3Byb2ZpbGluZy1kaXNhYmxlZCcpO1xuICAgICAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uYXBwbHlQcm9maWxlclNldHRpbmdzKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1Nsb3cgb3BlcmF0aW9uIHRocmVzaG9sZCAobXMpJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdPcGVyYXRpb25zIHRha2luZyBsb25nZXIgdGhhbiB0aGlzIHdpbGwgdHJpZ2dlciBhIGNvbnNvbGUgd2FybmluZy4nKVxuICAgICAgICAgICAgLmFkZFRleHQodGV4dCA9PiB0ZXh0XG4gICAgICAgICAgICAgICAgLnNldFBsYWNlaG9sZGVyKCcyMDAnKVxuICAgICAgICAgICAgICAgIC5zZXRWYWx1ZShTdHJpbmcodGhpcy5wbHVnaW4uc2V0dGluZ3MuZGlhZ25vc3RpY3Muc2xvd09wZXJhdGlvblRocmVzaG9sZE1zKSlcbiAgICAgICAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IHBhcnNlZCA9IE51bWJlcih2YWx1ZSk7XG4gICAgICAgICAgICAgICAgICAgIGlmICghTnVtYmVyLmlzTmFOKHBhcnNlZCkgJiYgcGFyc2VkID4gMCkge1xuICAgICAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MuZGlhZ25vc3RpY3Muc2xvd09wZXJhdGlvblRocmVzaG9sZE1zID0gcGFyc2VkO1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5hcHBseVByb2ZpbGVyU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdMb2cgc3VtbWFyeSBvbiB1bmxvYWQnKVxuICAgICAgICAgICAgLnNldERlc2MoJ0F1dG9tYXRpY2FsbHkgbG9ncyBhIHByb2ZpbGluZyBzdW1tYXJ5IHdoZW4gdGhlIHBsdWdpbiB1bmxvYWRzIG9yIHByb2ZpbGluZyBpcyB0dXJuZWQgb2ZmLicpXG4gICAgICAgICAgICAuYWRkVG9nZ2xlKHRvZ2dsZSA9PiB0b2dnbGVcbiAgICAgICAgICAgICAgICAuc2V0VmFsdWUodGhpcy5wbHVnaW4uc2V0dGluZ3MuZGlhZ25vc3RpY3MubG9nU3VtbWFyeU9uVW5sb2FkKVxuICAgICAgICAgICAgICAgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MuZGlhZ25vc3RpY3MubG9nU3VtbWFyeU9uVW5sb2FkID0gdmFsdWU7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdMb2cgc25hcHNob3Qgbm93JylcbiAgICAgICAgICAgIC5zZXREZXNjKCdXcml0ZXMgdGhlIGN1cnJlbnQgY291bnRlcnMgYW5kIHRpbWluZ3MgdG8gdGhlIGRldmVsb3BlciBjb25zb2xlLicpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnTG9nIFNuYXBzaG90JylcbiAgICAgICAgICAgICAgICAub25DbGljaygoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGlmICghdGhpcy5wbHVnaW4uc2V0dGluZ3MuZGlhZ25vc3RpY3MucHJvZmlsaW5nRW5hYmxlZCkge1xuICAgICAgICAgICAgICAgICAgICAgICAgbmV3IE5vdGljZSgnRW5hYmxlIHByb2ZpbGluZyBiZWZvcmUgbG9nZ2luZyBhIHNuYXBzaG90LicpO1xuICAgICAgICAgICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLmxvZ1BlcmZvcm1hbmNlU25hcHNob3QoJ3NldHRpbmdzLXBhbmVsJyk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1Jlc2V0IHByb2ZpbGluZyBzZXNzaW9uJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdDbGVhcnMgYWNjdW11bGF0ZWQgY291bnRlcnMvdGltaW5ncyBhbmQgcmVzdGFydHMgdGhlIHByb2ZpbGluZyBjbG9jay4nKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ1Jlc2V0IENvdW50ZXJzJylcbiAgICAgICAgICAgICAgICAub25DbGljaygoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGlmICh0aGlzLnBsdWdpbi5wcm9maWxlcikge1xuICAgICAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4ucHJvZmlsZXIucmVzZXQoKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIG5ldyBOb3RpY2UoJ1Byb2ZpbGluZyBzZXNzaW9uIHJlc2V0LicpO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdocicpO1xuXG4gICAgICAgIC8vIFRhc2sgTWFuYWdlbWVudCBTZWN0aW9uXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKS5zZXROYW1lKCdUYXNrIE1hbmFnZW1lbnQnKS5zZXRIZWFkaW5nKCk7XG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgdGV4dDogJ1doZW4gbm90ZXMgYXJlIG1vdmVkIHRvIEFyY2hpdmUsIHRoZXkgb2Z0ZW4gY29udGFpbiBvcGVuIHRhc2tzIHRoYXQgYXJlIG5vIGxvbmdlciByZWxldmFudC4gVXNlIHRoZXNlIHRvb2xzIHRvIGF1dG9tYXRpY2FsbHkgY2FuY2VsIHRob3NlIHRhc2tzLicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ0F1dG9tYXRpY2FsbHkgY2FuY2VsIHRhc2tzIHdoZW4gYXJjaGl2aW5nJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdXaGVuIGEgbm90ZSBpcyBtb3ZlZCB0byBBcmNoaXZlLCBhdXRvbWF0aWNhbGx5IGNhbmNlbCBhbGwgb3BlbiB0YXNrcyBbIF0gXHUyMTkyIFstXS4gRGlzYWJsZWQgYnkgZGVmYXVsdCBmb3Igc2FmZXR5LicpXG4gICAgICAgICAgICAuYWRkVG9nZ2xlKHRvZ2dsZSA9PiB0b2dnbGVcbiAgICAgICAgICAgICAgICAuc2V0VmFsdWUodGhpcy5wbHVnaW4uc2V0dGluZ3MudGFza3MuYXV0b0NhbmNlbE9uQXJjaGl2ZSlcbiAgICAgICAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnRhc2tzLmF1dG9DYW5jZWxPbkFyY2hpdmUgPSB2YWx1ZTtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1Nob3cgbm90aWNlcyBmb3IgYXV0by1jYW5jZWxsZWQgdGFza3MnKVxuICAgICAgICAgICAgLnNldERlc2MoJ0Rpc3BsYXkgYSBub3RpZmljYXRpb24gd2hlbiB0YXNrcyBhcmUgYXV0b21hdGljYWxseSBjYW5jZWxsZWQgZHVyaW5nIGFyY2hpdmluZycpXG4gICAgICAgICAgICAuYWRkVG9nZ2xlKHRvZ2dsZSA9PiB0b2dnbGVcbiAgICAgICAgICAgICAgICAuc2V0VmFsdWUodGhpcy5wbHVnaW4uc2V0dGluZ3MudGFza3Muc2hvd0NhbmNlbGxhdGlvbk5vdGljZXMpXG4gICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy50YXNrcy5zaG93Q2FuY2VsbGF0aW9uTm90aWNlcyA9IHZhbHVlO1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpLnNldE5hbWUoJ01hbnVhbCBUYXNrIE9wZXJhdGlvbnMnKS5zZXRIZWFkaW5nKCk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnXHVEODNEXHVERDBEIFByZXZpZXcgQXJjaGl2ZSBUYXNrcycpXG4gICAgICAgICAgICAuc2V0RGVzYygnU2VlIGhvdyBtYW55IG9wZW4gdGFza3MgZXhpc3QgaW4geW91ciBBcmNoaXZlIGZvbGRlciB3aXRob3V0IG1ha2luZyBhbnkgY2hhbmdlcycpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnUHJldmlldycpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi50YXNrTWFuYWdlci5wcmV2aWV3QXJjaGl2ZVRhc2tDYW5jZWxsYXRpb24oKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnXHUyNzRDIENhbmNlbCBBcmNoaXZlIFRhc2tzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdDYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4gQXJjaGl2ZSBmb2xkZXIgKGNvbnZlcnRzIFsgXSB0byBbLV0pLiBUaGlzIGlzIHVzZWZ1bCBmb3IgY2xlYW5pbmcgdXAgZHVwbGljYXRpdmUgb3IgY2FuY2VsbGVkIHRhc2tzLicpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnQ2FuY2VsIEFyY2hpdmUgVGFza3MnKVxuICAgICAgICAgICAgICAgIC5zZXRXYXJuaW5nKClcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGlmIChjb25maXJtKCdUaGlzIHdpbGwgY2FuY2VsIGFsbCBvcGVuIHRhc2tzIGluIHlvdXIgQXJjaGl2ZSBmb2xkZXIgYnkgY29udmVydGluZyBbIF0gdG8gWy1dLiBUaGlzIGNhbm5vdCBiZSB1bmRvbmUgZXhjZXB0IHRocm91Z2ggdW5kbyBoaXN0b3J5LlxcblxcbkNvbnRpbnVlPycpKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi50YXNrTWFuYWdlci5jYW5jZWxBcmNoaXZlVGFza3MoKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdcdTI3NEMgQ2FuY2VsIEN1cnJlbnQgRmlsZSBUYXNrcycpXG4gICAgICAgICAgICAuc2V0RGVzYygnQ2FuY2VsIGFsbCBvcGVuIHRhc2tzIGluIHRoZSBjdXJyZW50bHkgYWN0aXZlIGZpbGUnKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ0NhbmNlbCBDdXJyZW50IEZpbGUnKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4udGFza01hbmFnZXIuY2FuY2VsQ3VycmVudEZpbGVUYXNrcygpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgIHRleHQ6ICdUaXA6IFlvdSBjYW4gYWxzbyBhY2Nlc3MgdGhlc2UgY29tbWFuZHMgZnJvbSB0aGUgQ29tbWFuZCBQYWxldHRlIChDdHJsL0NtZCtQKS4nLFxuICAgICAgICAgICAgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJ1xuICAgICAgICB9KTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgnaHInKTtcblxuICAgICAgICAvLyBBZHZhbmNlZCBTZWN0aW9uXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKS5zZXROYW1lKCdBZHZhbmNlZCBTZXR0aW5ncycpLnNldEhlYWRpbmcoKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdSZXNldCB0byBEZWZhdWx0cycpXG4gICAgICAgICAgICAuc2V0RGVzYygnXHUyNkEwXHVGRTBGIFdBUk5JTkc6IFRoaXMgd2lsbCByZXN0b3JlIGFsbCBzZXR0aW5ncyB0byBkZWZhdWx0cyBBTkQgcmVnZW5lcmF0ZSBhbGwgdGVtcGxhdGVzIGZyb20gZGVmYXVsdHMsIG92ZXJ3cml0aW5nIGFueSBjdXN0b21pemF0aW9ucyB5b3UgbWFkZS4gWW91ciBmb2xkZXJzIGFuZCBub3RlcyB3aWxsIG5vdCBiZSBhZmZlY3RlZC4nKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ1Jlc2V0IEFsbCBTZXR0aW5ncycpXG4gICAgICAgICAgICAgICAgLnNldFdhcm5pbmcoKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgaWYgKGNvbmZpcm0oJ1x1MjZBMFx1RkUwRiBXQVJOSU5HOiBUaGlzIHdpbGw6XFxuXFxuMS4gUmVzZXQgQUxMIHBsdWdpbiBzZXR0aW5ncyB0byBkZWZhdWx0c1xcbjIuIE9WRVJXUklURSBhbGwgdGVtcGxhdGVzIHdpdGggZGVmYXVsdHMgKHlvdXIgY3VzdG9tIHRlbXBsYXRlIGNoYW5nZXMgd2lsbCBiZSBsb3N0KVxcblxcbllvdXIgZm9sZGVycyBhbmQgbm90ZXMgd2lsbCBOT1QgYmUgYWZmZWN0ZWQuXFxuXFxuQXJlIHlvdSBzdXJlIHlvdSB3YW50IHRvIGNvbnRpbnVlPycpKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAvLyBSZXNldCBzZXR0aW5nc1xuICAgICAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MgPSBPYmplY3QuYXNzaWduKHt9LCBERUZBVUxUX1NFVFRJTkdTKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuXG4gICAgICAgICAgICAgICAgICAgICAgICAvLyBGb3JjZSByZWdlbmVyYXRlIGFsbCB0ZW1wbGF0ZXNcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnRlbXBsYXRlTWFuYWdlci5mb3JjZVJlZ2VuZXJhdGVBbGxUZW1wbGF0ZXMoKTtcblxuICAgICAgICAgICAgICAgICAgICAgICAgLy8gUmVmcmVzaCBzZXR0aW5ncyBVSVxuICAgICAgICAgICAgICAgICAgICAgICAgdGhpcy5kaXNwbGF5KCk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9KSk7XG4gICAgfVxufVxuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBNQUlOIFBMVUdJTiBDTEFTU1xuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuXG5tb2R1bGUuZXhwb3J0cyA9IGNsYXNzIFF1aWNrUGFyYVBsdWdpbiBleHRlbmRzIFBsdWdpbiB7XG4gICAgYXN5bmMgb25sb2FkKCkge1xuICAgICAgICAvLyBMb2FkIHNldHRpbmdzXG4gICAgICAgIGF3YWl0IHRoaXMubG9hZFNldHRpbmdzKCk7XG4gICAgICAgIHRoaXMuaW5pdGlhbGl6ZVByb2ZpbGVyKCk7XG4gICAgICAgIGNvbnN0IG9ubG9hZFRpbWVyID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ3BsdWdpbjpvbmxvYWQnKTtcblxuICAgICAgICAvLyBJbml0aWFsaXplIG1hbmFnZXJzIChvcmRlciBtYXR0ZXJzOiB0YXNrTWFuYWdlciBtdXN0IGV4aXN0IGJlZm9yZSB0YWdnaW5nTWFuYWdlcilcbiAgICAgICAgdGhpcy5kZXBlbmRlbmN5TWFuYWdlciA9IG5ldyBEZXBlbmRlbmN5TWFuYWdlcih0aGlzLmFwcCk7XG4gICAgICAgIHRoaXMucHJvdmlzaW9uaW5nTWFuYWdlciA9IG5ldyBQcm92aXNpb25pbmdNYW5hZ2VyKHRoaXMuYXBwLCB0aGlzLnNldHRpbmdzKTtcbiAgICAgICAgdGhpcy50YXNrTWFuYWdlciA9IG5ldyBUYXNrTWFuYWdlcih0aGlzLmFwcCwgdGhpcy5zZXR0aW5ncywgdGhpcy5wcm9maWxlcik7XG4gICAgICAgIHRoaXMudGFnZ2luZ01hbmFnZXIgPSBuZXcgVGFnZ2luZ01hbmFnZXIodGhpcy5hcHAsIHRoaXMuc2V0dGluZ3MsIHRoaXMucHJvZmlsZXIsIHRoaXMudGFza01hbmFnZXIpO1xuICAgICAgICB0aGlzLmFnZW5kYU1hbmFnZXIgPSBuZXcgQWdlbmRhTWFuYWdlcih0aGlzLmFwcCwgdGhpcy5zZXR0aW5ncywgdGhpcy5wcm9maWxlcik7XG4gICAgICAgIHRoaXMudGVtcGxhdGVNYW5hZ2VyID0gbmV3IFRlbXBsYXRlTWFuYWdlcih0aGlzLmFwcCwgdGhpcy5zZXR0aW5ncywgdGhpcy5wcm9maWxlcik7XG5cbiAgICAgICAgLy8gQ2hlY2sgZGVwZW5kZW5jaWVzIG9uIGxvYWRcbiAgICAgICAgYXdhaXQgdGhpcy5jaGVja0RlcGVuZGVuY2llcygpO1xuXG4gICAgICAgIC8vIFJlZ2lzdGVyIGZpbGUgZXZlbnQgbGlzdGVuZXJzIGZvciBhdXRvLXRhZ2dpbmdcbiAgICAgICAgdGhpcy5yZWdpc3RlckV2ZW50KFxuICAgICAgICAgICAgdGhpcy5hcHAudmF1bHQub24oJ3JlbmFtZScsIGFzeW5jIChmaWxlLCBvbGRQYXRoKSA9PiB7XG4gICAgICAgICAgICAgICAgaWYgKGZpbGUuZXh0ZW5zaW9uICE9PSAnbWQnKSByZXR1cm47XG4gICAgICAgICAgICAgICAgaWYgKG9sZFBhdGggIT09IGZpbGUucGF0aCkge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5pbmNyZW1lbnQoJ2V2ZW50czpyZW5hbWUnKTtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgaGFuZGxlID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ2V2ZW50czpyZW5hbWU6dXBkYXRlJyk7XG4gICAgICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnRhZ2dpbmdNYW5hZ2VyLnVwZGF0ZVBhcmFUYWdzKGZpbGUsIHsgb2xkUGF0aCB9KTtcbiAgICAgICAgICAgICAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUsIHsgcGF0aDogZmlsZS5wYXRoIH0pO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfSlcbiAgICAgICAgKTtcblxuICAgICAgICB0aGlzLnJlZ2lzdGVyRXZlbnQoXG4gICAgICAgICAgICB0aGlzLmFwcC52YXVsdC5vbignY3JlYXRlJywgYXN5bmMgKGZpbGUpID0+IHtcbiAgICAgICAgICAgICAgICBpZiAoZmlsZS5leHRlbnNpb24gIT09ICdtZCcpIHJldHVybjtcbiAgICAgICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5pbmNyZW1lbnQoJ2V2ZW50czpjcmVhdGUnKTtcbiAgICAgICAgICAgICAgICAvLyBMb25nZXIgZGVsYXkgdG8gbGV0IFRlbXBsYXRlciBmaW5pc2ggd3JpdGluZ1xuICAgICAgICAgICAgICAgIHNldFRpbWVvdXQoYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBoYW5kbGUgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgnZXZlbnRzOmNyZWF0ZTp1cGRhdGUnKTtcbiAgICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMudGFnZ2luZ01hbmFnZXIudXBkYXRlUGFyYVRhZ3MoZmlsZSk7XG4gICAgICAgICAgICAgICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlLCB7IHBhdGg6IGZpbGUucGF0aCB9KTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0sIDUwMCk7XG4gICAgICAgICAgICB9KVxuICAgICAgICApO1xuXG4gICAgICAgIC8vIEFsc28gbGlzdGVuIGZvciBtb2RpZnkgZXZlbnRzIHRvIGNhdGNoIFRlbXBsYXRlciB1cGRhdGVzXG4gICAgICAgIHRoaXMucmVnaXN0ZXJFdmVudChcbiAgICAgICAgICAgIHRoaXMuYXBwLnZhdWx0Lm9uKCdtb2RpZnknLCBhc3luYyAoZmlsZSkgPT4ge1xuICAgICAgICAgICAgICAgIGlmIChmaWxlLmV4dGVuc2lvbiAhPT0gJ21kJykgcmV0dXJuO1xuICAgICAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmluY3JlbWVudCgnZXZlbnRzOm1vZGlmeScpO1xuXG4gICAgICAgICAgICAgICAgLy8gT25seSBwcm9jZXNzIHJlY2VudCBmaWxlcyAoY3JlYXRlZCBpbiBsYXN0IDUgc2Vjb25kcylcbiAgICAgICAgICAgICAgICBjb25zdCBzdGF0ID0gZmlsZS5zdGF0ID8/IGF3YWl0IHRoaXMuYXBwLnZhdWx0LmFkYXB0ZXIuc3RhdChmaWxlLnBhdGgpO1xuICAgICAgICAgICAgICAgIGNvbnN0IGZpbGVBZ2UgPSBEYXRlLm5vdygpIC0gc3RhdC5jdGltZTtcblxuICAgICAgICAgICAgICAgIGlmIChmaWxlQWdlIDwgNTAwMCkgeyAgLy8gRmlsZSBjcmVhdGVkIGluIGxhc3QgNSBzZWNvbmRzXG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGhhbmRsZSA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCdldmVudHM6bW9kaWZ5OnVwZGF0ZScpO1xuICAgICAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy50YWdnaW5nTWFuYWdlci51cGRhdGVQYXJhVGFncyhmaWxlKTtcbiAgICAgICAgICAgICAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUsIHsgcGF0aDogZmlsZS5wYXRoLCBmaWxlQWdlIH0pO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uaW5jcmVtZW50KCdldmVudHM6bW9kaWZ5OnNraXBwZWQtYWdlJyk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfSlcbiAgICAgICAgKTtcblxuICAgICAgICAvLyBSZWdpc3RlciBjb21tYW5kc1xuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdzZXR1cC1wYXJhJyxcbiAgICAgICAgICAgIG5hbWU6ICdSdW4gUEFSQSBTZXR1cCBXaXphcmQnLFxuICAgICAgICAgICAgY2FsbGJhY2s6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnByb3Zpc2lvbmluZ01hbmFnZXIucnVuU2V0dXBXaXphcmQoKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfSk7XG5cbiAgICAgICAgdGhpcy5hZGRDb21tYW5kKHtcbiAgICAgICAgICAgIGlkOiAndXBkYXRlLXBhcmEtdGFncycsXG4gICAgICAgICAgICBuYW1lOiAnVXBkYXRlIFBBUkEgdGFncyBmb3IgY3VycmVudCBmaWxlJyxcbiAgICAgICAgICAgIGNhbGxiYWNrOiBhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgY29uc3QgZmlsZSA9IHRoaXMuYXBwLndvcmtzcGFjZS5nZXRBY3RpdmVGaWxlKCk7XG4gICAgICAgICAgICAgICAgaWYgKGZpbGUpIHtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy50YWdnaW5nTWFuYWdlci51cGRhdGVQYXJhVGFncyhmaWxlKTtcbiAgICAgICAgICAgICAgICAgICAgbmV3IE5vdGljZSgnUEFSQSB0YWdzIHVwZGF0ZWQhJyk7XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgbmV3IE5vdGljZSgnTm8gYWN0aXZlIGZpbGUnKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XG4gICAgICAgICAgICBpZDogJ3VwZGF0ZS1hbGwtcGFyYS10YWdzJyxcbiAgICAgICAgICAgIG5hbWU6ICdVcGRhdGUgUEFSQSB0YWdzIGZvciBhbGwgZmlsZXMnLFxuICAgICAgICAgICAgY2FsbGJhY2s6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnRhZ2dpbmdNYW5hZ2VyLmJ1bGtVcGRhdGVUYWdzKCk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XG4gICAgICAgICAgICBpZDogJ2RlcGxveS10ZW1wbGF0ZXMnLFxuICAgICAgICAgICAgbmFtZTogJ0RlcGxveSBQQVJBIHRlbXBsYXRlcycsXG4gICAgICAgICAgICBjYWxsYmFjazogYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMudGVtcGxhdGVNYW5hZ2VyLmRlcGxveUFsbFRlbXBsYXRlcygpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdjbGVhbi10ZW1wbGF0ZS1maWxlcycsXG4gICAgICAgICAgICBuYW1lOiAnQ2xlYW4gUEFSQSBwcm9wZXJ0aWVzIGZyb20gdGVtcGxhdGUgZmlsZXMnLFxuICAgICAgICAgICAgY2FsbGJhY2s6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnRhZ2dpbmdNYW5hZ2VyLmNsZWFuVGVtcGxhdGVGaWxlcygpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdsb2ctcGVyZm9ybWFuY2Utc25hcHNob3QnLFxuICAgICAgICAgICAgbmFtZTogJ0xvZyBwcm9maWxpbmcgc25hcHNob3QgdG8gY29uc29sZScsXG4gICAgICAgICAgICBjYWxsYmFjazogKCkgPT4ge1xuICAgICAgICAgICAgICAgIGlmICghdGhpcy5zZXR0aW5ncy5kaWFnbm9zdGljcz8ucHJvZmlsaW5nRW5hYmxlZCkge1xuICAgICAgICAgICAgICAgICAgICBuZXcgTm90aWNlKCdFbmFibGUgcHJvZmlsaW5nIGluIHNldHRpbmdzIGJlZm9yZSBsb2dnaW5nIGEgc25hcHNob3QuJyk7XG4gICAgICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgdGhpcy5sb2dQZXJmb3JtYW5jZVNuYXBzaG90KCdjb21tYW5kJyk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XG4gICAgICAgICAgICBpZDogJ2NoZWNrLWRlcGVuZGVuY2llcycsXG4gICAgICAgICAgICBuYW1lOiAnQ2hlY2sgcGx1Z2luIGRlcGVuZGVuY2llcycsXG4gICAgICAgICAgICBjYWxsYmFjazogYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMuY2hlY2tEZXBlbmRlbmNpZXModHJ1ZSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XG4gICAgICAgICAgICBpZDogJ2NhbmNlbC1hcmNoaXZlLXRhc2tzJyxcbiAgICAgICAgICAgIG5hbWU6ICdDYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4gQXJjaGl2ZSBmb2xkZXInLFxuICAgICAgICAgICAgY2FsbGJhY2s6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnRhc2tNYW5hZ2VyLmNhbmNlbEFyY2hpdmVUYXNrcygpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdjYW5jZWwtY3VycmVudC1maWxlLXRhc2tzJyxcbiAgICAgICAgICAgIG5hbWU6ICdDYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4gY3VycmVudCBmaWxlJyxcbiAgICAgICAgICAgIGNhbGxiYWNrOiBhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy50YXNrTWFuYWdlci5jYW5jZWxDdXJyZW50RmlsZVRhc2tzKCk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XG4gICAgICAgICAgICBpZDogJ3ByZXZpZXctYXJjaGl2ZS10YXNrLWNhbmNlbGxhdGlvbicsXG4gICAgICAgICAgICBuYW1lOiAnUHJldmlldyBhcmNoaXZlIHRhc2sgY2FuY2VsbGF0aW9uIChkcnkgcnVuKScsXG4gICAgICAgICAgICBjYWxsYmFjazogYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMudGFza01hbmFnZXIucHJldmlld0FyY2hpdmVUYXNrQ2FuY2VsbGF0aW9uKCk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIC8vIEFkZCBzZXR0aW5ncyB0YWJcbiAgICAgICAgdGhpcy5hZGRTZXR0aW5nVGFiKG5ldyBRdWlja1BhcmFTZXR0aW5nVGFiKHRoaXMuYXBwLCB0aGlzKSk7XG5cbiAgICAgICAgLy8gRmlyc3QtcnVuIGNoZWNrXG4gICAgICAgIGlmICh0aGlzLnNldHRpbmdzLmZpcnN0UnVuKSB7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLmhhbmRsZUZpcnN0UnVuKCk7XG4gICAgICAgIH1cblxuICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQob25sb2FkVGltZXIsIHsgc3RhdHVzOiAnbG9hZGVkJyB9KTtcbiAgICB9XG5cbiAgICBpbml0aWFsaXplUHJvZmlsZXIoKSB7XG4gICAgICAgIHRoaXMucHJvZmlsZXIgPSBuZXcgUGVyZm9ybWFuY2VQcm9maWxlcih7XG4gICAgICAgICAgICBlbmFibGVkOiB0aGlzLnNldHRpbmdzPy5kaWFnbm9zdGljcz8ucHJvZmlsaW5nRW5hYmxlZCxcbiAgICAgICAgICAgIHNsb3dUaHJlc2hvbGQ6IHRoaXMuc2V0dGluZ3M/LmRpYWdub3N0aWNzPy5zbG93T3BlcmF0aW9uVGhyZXNob2xkTXNcbiAgICAgICAgfSk7XG4gICAgfVxuXG4gICAgYXBwbHlQcm9maWxlclNldHRpbmdzKCkge1xuICAgICAgICBpZiAoIXRoaXMucHJvZmlsZXIpIHtcbiAgICAgICAgICAgIHRoaXMuaW5pdGlhbGl6ZVByb2ZpbGVyKCk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cblxuICAgICAgICB0aGlzLnByb2ZpbGVyLmNvbmZpZ3VyZSh7XG4gICAgICAgICAgICBzbG93VGhyZXNob2xkOiB0aGlzLnNldHRpbmdzPy5kaWFnbm9zdGljcz8uc2xvd09wZXJhdGlvblRocmVzaG9sZE1zXG4gICAgICAgIH0pO1xuICAgICAgICB0aGlzLnByb2ZpbGVyLnNldEVuYWJsZWQodGhpcy5zZXR0aW5ncz8uZGlhZ25vc3RpY3M/LnByb2ZpbGluZ0VuYWJsZWQpO1xuICAgIH1cblxuICAgIGxvZ1BlcmZvcm1hbmNlU25hcHNob3QocmVhc29uID0gJ21hbnVhbCcpIHtcbiAgICAgICAgaWYgKCF0aGlzLnByb2ZpbGVyKSB7XG4gICAgICAgICAgICBjb25zb2xlLmluZm8oJ1F1aWNrIFBBUkE6IFByb2ZpbGVyIG5vdCBpbml0aWFsaXplZCcpO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5wcm9maWxlci5sb2dTdW1tYXJ5KHJlYXNvbik7XG4gICAgfVxuXG4gICAgYXN5bmMgY2hlY2tEZXBlbmRlbmNpZXMoc2hvd05vdGljZSA9IGZhbHNlKSB7XG4gICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IHRoaXMuZGVwZW5kZW5jeU1hbmFnZXIuY2hlY2tEZXBlbmRlbmNpZXMoKTtcblxuICAgICAgICBpZiAoIXJlc3VsdC5hbGxNZXQpIHtcbiAgICAgICAgICAgIGlmIChzaG93Tm90aWNlKSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5kZXBlbmRlbmN5TWFuYWdlci5zaG93RGVwZW5kZW5jeVdhcm5pbmcocmVzdWx0Lm1pc3NpbmcpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgY29uc29sZS53YXJuKCdRdWljayBQQVJBOiBTb21lIGRlcGVuZGVuY2llcyBhcmUgbWlzc2luZycsIHJlc3VsdC5taXNzaW5nKTtcbiAgICAgICAgfSBlbHNlIGlmIChzaG93Tm90aWNlKSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKCdBbGwgZGVwZW5kZW5jaWVzIGFyZSBpbnN0YWxsZWQhJyk7XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4gcmVzdWx0O1xuICAgIH1cblxuICAgIGFzeW5jIGhhbmRsZUZpcnN0UnVuKCkge1xuICAgICAgICAvLyBXYWl0IGEgYml0IGZvciBPYnNpZGlhbiB0byBmdWxseSBsb2FkXG4gICAgICAgIHNldFRpbWVvdXQoYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgbmV3IE5vdGljZSgnV2VsY29tZSB0byBRdWljayBQQVJBISBDbGljayB0aGUgZ3JpZCBpY29uIHRvIHJ1biBzZXR1cC4nKTtcblxuICAgICAgICAgICAgLy8gTWFyayBmaXJzdCBydW4gYXMgY29tcGxldGVcbiAgICAgICAgICAgIHRoaXMuc2V0dGluZ3MuZmlyc3RSdW4gPSBmYWxzZTtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMuc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgIH0sIDIwMDApO1xuICAgIH1cblxuICAgIGFzeW5jIGxvYWRTZXR0aW5ncygpIHtcbiAgICAgICAgY29uc3Qgc2F2ZWQgPSAoYXdhaXQgdGhpcy5sb2FkRGF0YSgpKSB8fCB7fTtcblxuICAgICAgICAvLyBTdGFydCBmcm9tIGEgZnJlc2ggY29weSBvZiB0aGUgZGVmYXVsdHMgc28gZWRpdHMgbmV2ZXIgbGVhayBiYWNrIGludG8gREVGQVVMVF9TRVRUSU5HUyxcbiAgICAgICAgLy8gYW5kIG1lcmdlIGVhY2ggc2V0dGluZ3MgZ3JvdXAgc28gYSBwYXJ0aWFsbHkgc2F2ZWQgZ3JvdXAga2VlcHMgaXRzIG1pc3NpbmcgZGVmYXVsdHNcbiAgICAgICAgY29uc3QgZGVmYXVsdHMgPSBKU09OLnBhcnNlKEpTT04uc3RyaW5naWZ5KERFRkFVTFRfU0VUVElOR1MpKTtcbiAgICAgICAgdGhpcy5zZXR0aW5ncyA9IE9iamVjdC5hc3NpZ24oe30sIGRlZmF1bHRzLCBzYXZlZCk7XG4gICAgICAgIGZvciAoY29uc3QgW2dyb3VwLCBncm91cERlZmF1bHRzXSBvZiBPYmplY3QuZW50cmllcyhkZWZhdWx0cykpIHtcbiAgICAgICAgICAgIGlmIChncm91cERlZmF1bHRzICYmIHR5cGVvZiBncm91cERlZmF1bHRzID09PSAnb2JqZWN0JyAmJiAhQXJyYXkuaXNBcnJheShncm91cERlZmF1bHRzKSkge1xuICAgICAgICAgICAgICAgIGNvbnN0IHNhdmVkR3JvdXAgPSBzYXZlZFtncm91cF07XG4gICAgICAgICAgICAgICAgdGhpcy5zZXR0aW5nc1tncm91cF0gPSBPYmplY3QuYXNzaWduKGdyb3VwRGVmYXVsdHMsIHR5cGVvZiBzYXZlZEdyb3VwID09PSAnb2JqZWN0JyA/IHNhdmVkR3JvdXAgOiB1bmRlZmluZWQpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gTWlncmF0aW9uOiBDb252ZXJ0IG9sZCBhZ2VuZGFHZW5lcmF0aW9uIHNldHRpbmdzIHRvIG5ldyBwcm9qZWN0VXBkYXRlcyBpZiBuZWVkZWRcbiAgICAgICAgaWYgKHRoaXMuc2V0dGluZ3MuYWdlbmRhR2VuZXJhdGlvbiAmJiAhc2F2ZWQucHJvamVjdFVwZGF0ZXMpIHtcbiAgICAgICAgICAgIGlmICh0aGlzLnNldHRpbmdzLmRpYWdub3N0aWNzPy5wcm9maWxpbmdFbmFibGVkKSB7IGNvbnNvbGUubG9nKCdNaWdyYXRpbmcgb2xkIGFnZW5kYUdlbmVyYXRpb24gc2V0dGluZ3MgdG8gcHJvamVjdFVwZGF0ZXMnKTsgfVxuICAgICAgICAgICAgdGhpcy5zZXR0aW5ncy5wcm9qZWN0VXBkYXRlcyA9IHtcbiAgICAgICAgICAgICAgICBlbmFibGVkOiB0aGlzLnNldHRpbmdzLmFnZW5kYUdlbmVyYXRpb24uZW5hYmxlZCB8fCBmYWxzZSxcbiAgICAgICAgICAgICAgICBrYW5iYW5GaWxlOiB0aGlzLnNldHRpbmdzLmFnZW5kYUdlbmVyYXRpb24ua2FuYmFuRmlsZSB8fCAnMCAtIElOQk9YL1Byb2plY3QgRGFzaGJvYXJkLm1kJyxcbiAgICAgICAgICAgICAgICBjb25maWdzOiBbXVxuICAgICAgICAgICAgfTtcbiAgICAgICAgICAgIC8vIE9sZCBzZXR0aW5ncyBhcmUgcHJlc2VydmVkIGZvciBiYWNrd2FyZCBjb21wYXRpYmlsaXR5IGJ1dCBub3QgYWN0aXZlbHkgdXNlZFxuICAgICAgICB9XG5cbiAgICAgICAgLy8gRW5zdXJlIGthbmJhbkZpbGUgZXhpc3RzIGluIHByb2plY3RVcGRhdGVzXG4gICAgICAgIGlmICghdGhpcy5zZXR0aW5ncy5wcm9qZWN0VXBkYXRlcy5rYW5iYW5GaWxlKSB7XG4gICAgICAgICAgICB0aGlzLnNldHRpbmdzLnByb2plY3RVcGRhdGVzLmthbmJhbkZpbGUgPSAnMCAtIElOQk9YL1Byb2plY3QgRGFzaGJvYXJkLm1kJztcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIFJlbW92ZSBtaWdyYXRlT2xkVGFncyBpZiBpdCBleGlzdHMgKG5vIGxvbmdlciByZWxldmFudCBmb3IgbmV3IHVzZXJzKVxuICAgICAgICBpZiAodGhpcy5zZXR0aW5ncy50YWdnaW5nICYmIHRoaXMuc2V0dGluZ3MudGFnZ2luZy5taWdyYXRlT2xkVGFncyAhPT0gdW5kZWZpbmVkKSB7XG4gICAgICAgICAgICBkZWxldGUgdGhpcy5zZXR0aW5ncy50YWdnaW5nLm1pZ3JhdGVPbGRUYWdzO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgYXN5bmMgc2F2ZVNldHRpbmdzKCkge1xuICAgICAgICBhd2FpdCB0aGlzLnNhdmVEYXRhKHRoaXMuc2V0dGluZ3MpO1xuICAgIH1cblxuICAgIG9udW5sb2FkKCkge1xuICAgICAgICBpZiAodGhpcy5zZXR0aW5ncz8uZGlhZ25vc3RpY3M/LnByb2ZpbGluZ0VuYWJsZWQgJiYgdGhpcy5zZXR0aW5ncy5kaWFnbm9zdGljcy5sb2dTdW1tYXJ5T25VbmxvYWQpIHtcbiAgICAgICAgICAgIHRoaXMubG9nUGVyZm9ybWFuY2VTbmFwc2hvdCgncGx1Z2luLXVubG9hZCcpO1xuICAgICAgICB9XG4gICAgfVxufTtcblxuLy8gRXhwb3NlZCBmb3IgdGVzdHM7IE9ic2lkaWFuIGxvYWRzIG9ubHkgdGhlIGRlZmF1bHQgZXhwb3J0LlxubW9kdWxlLmV4cG9ydHMuVGFnZ2luZ01hbmFnZXIgPSBUYWdnaW5nTWFuYWdlcjtcbm1vZHVsZS5leHBvcnRzLnBsYW5QYXJhRnJvbnRtYXR0ZXIgPSBwbGFuUGFyYUZyb250bWF0dGVyO1xubW9kdWxlLmV4cG9ydHMucGxhblBhcmFIaXN0b3J5ID0gcGxhblBhcmFIaXN0b3J5O1xuIl0sCiAgIm1hcHBpbmdzIjogIjs7Ozs7O0FBQUE7QUFBQSxnQ0FBQUEsVUFBQUMsU0FBQTtBQUFBLFFBQU1DLHVCQUFOLE1BQTBCO0FBQUEsTUFDdEIsWUFBWSxVQUFVLENBQUMsR0FBRztBQUQ5QjtBQUVRLGFBQUssV0FBVSxhQUFRLFlBQVIsWUFBbUI7QUFDbEMsYUFBSyxpQkFBZ0IsYUFBUSxrQkFBUixZQUF5QjtBQUM5QyxhQUFLLE1BQU07QUFBQSxNQUNmO0FBQUEsTUFFQSxRQUFRO0FBQ0osYUFBSyxTQUFTLG9CQUFJLElBQUk7QUFDdEIsYUFBSyxRQUFRLG9CQUFJLElBQUk7QUFDckIsYUFBSyxXQUFXLG9CQUFJLElBQUk7QUFDeEIsYUFBSyxlQUFlLEtBQUssSUFBSTtBQUM3QixhQUFLLGVBQWU7QUFBQSxNQUN4QjtBQUFBLE1BRUEsTUFBTTtBQUNGLFlBQUksT0FBTyxnQkFBZ0IsZUFBZSxPQUFPLFlBQVksUUFBUSxZQUFZO0FBQzdFLGlCQUFPLFlBQVksSUFBSTtBQUFBLFFBQzNCO0FBQ0EsZUFBTyxLQUFLLElBQUk7QUFBQSxNQUNwQjtBQUFBLE1BRUEsV0FBVyxTQUFTO0FBQ2hCLFlBQUksS0FBSyxZQUFZLFNBQVM7QUFDMUI7QUFBQSxRQUNKO0FBRUEsYUFBSyxVQUFVO0FBQ2YsWUFBSSxTQUFTO0FBQ1QsZUFBSyxNQUFNO0FBQ1gsa0JBQVEsS0FBSyxzQ0FBc0M7QUFBQSxRQUN2RCxPQUFPO0FBQ0gsa0JBQVEsS0FBSyx1Q0FBdUM7QUFBQSxRQUN4RDtBQUFBLE1BQ0o7QUFBQSxNQUVBLFVBQVUsVUFBVSxDQUFDLEdBQUc7QUFDcEIsWUFBSSxPQUFPLFFBQVEsa0JBQWtCLFlBQVksQ0FBQyxPQUFPLE1BQU0sUUFBUSxhQUFhLEdBQUc7QUFDbkYsZUFBSyxnQkFBZ0IsUUFBUTtBQUFBLFFBQ2pDO0FBQUEsTUFDSjtBQUFBLE1BRUEsTUFBTSxPQUFPO0FBQ1QsWUFBSSxDQUFDLEtBQUssV0FBVyxDQUFDLE9BQU87QUFDekIsaUJBQU87QUFBQSxRQUNYO0FBRUEsY0FBTSxTQUFTLEdBQUcsS0FBSyxJQUFJLEtBQUssY0FBYztBQUM5QyxhQUFLLE9BQU8sSUFBSSxRQUFRO0FBQUEsVUFDcEI7QUFBQSxVQUNBLE9BQU8sS0FBSyxJQUFJO0FBQUEsUUFDcEIsQ0FBQztBQUNELGVBQU87QUFBQSxNQUNYO0FBQUEsTUFFQSxJQUFJLFFBQVEsVUFBVSxDQUFDLEdBQUc7QUFDdEIsWUFBSSxDQUFDLEtBQUssV0FBVyxDQUFDLFFBQVE7QUFDMUIsaUJBQU87QUFBQSxRQUNYO0FBRUEsY0FBTSxRQUFRLEtBQUssT0FBTyxJQUFJLE1BQU07QUFDcEMsWUFBSSxDQUFDLE9BQU87QUFDUixpQkFBTztBQUFBLFFBQ1g7QUFFQSxjQUFNLFdBQVcsS0FBSyxJQUFJLElBQUksTUFBTTtBQUNwQyxhQUFLLE9BQU8sT0FBTyxNQUFNO0FBQ3pCLGFBQUssZUFBZSxNQUFNLE9BQU8sVUFBVSxPQUFPO0FBQ2xELGVBQU87QUFBQSxNQUNYO0FBQUEsTUFFQSxNQUFNLEtBQUssT0FBTyxJQUFJLGdCQUFnQjtBQUNsQyxZQUFJLE9BQU8sT0FBTyxZQUFZO0FBQzFCLGlCQUFPO0FBQUEsUUFDWDtBQUVBLFlBQUksQ0FBQyxLQUFLLFNBQVM7QUFDZixpQkFBTyxHQUFHO0FBQUEsUUFDZDtBQUVBLGNBQU0sU0FBUyxLQUFLLE1BQU0sS0FBSztBQUMvQixZQUFJO0FBQ0EsaUJBQU8sTUFBTSxHQUFHO0FBQUEsUUFDcEIsVUFBRTtBQUNFLGdCQUFNLFVBQVUsT0FBTyxtQkFBbUIsYUFDcEMsZUFBZSxJQUNkLGtCQUFrQixDQUFDO0FBQzFCLGVBQUssSUFBSSxRQUFRLE9BQU87QUFBQSxRQUM1QjtBQUFBLE1BQ0o7QUFBQSxNQUVBLGVBQWUsT0FBTyxVQUFVLFVBQVUsQ0FBQyxHQUFHO0FBQzFDLFlBQUksQ0FBQyxLQUFLLFdBQVcsT0FBTyxhQUFhLFVBQVU7QUFDL0M7QUFBQSxRQUNKO0FBRUEsY0FBTSxRQUFRLEtBQUssTUFBTSxJQUFJLEtBQUssS0FBSztBQUFBLFVBQ25DLE9BQU87QUFBQSxVQUNQLFNBQVM7QUFBQSxVQUNULE9BQU87QUFBQSxVQUNQLE9BQU87QUFBQSxVQUNQLGFBQWE7QUFBQSxRQUNqQjtBQUVBLGNBQU0sU0FBUztBQUNmLGNBQU0sV0FBVztBQUNqQixjQUFNLFFBQVEsS0FBSyxJQUFJLE1BQU0sT0FBTyxRQUFRO0FBQzVDLGNBQU0sUUFBUSxNQUFNLFVBQVUsT0FBTyxXQUFXLEtBQUssSUFBSSxNQUFNLE9BQU8sUUFBUTtBQUM5RSxjQUFNLGNBQWM7QUFFcEIsYUFBSyxNQUFNLElBQUksT0FBTyxLQUFLO0FBRTNCLGNBQU0sZ0JBQWdCLFNBQVMsUUFBUSxDQUFDO0FBQ3hDLFlBQUksWUFBWSxLQUFLLGVBQWU7QUFDaEMsa0JBQVEsS0FBSyxzQkFBc0IsS0FBSyxTQUFTLGFBQWEsTUFBTSxPQUFPO0FBQUEsUUFDL0UsT0FBTztBQUNILGtCQUFRLE1BQU0sc0JBQXNCLEtBQUssS0FBSyxhQUFhLE1BQU0sT0FBTztBQUFBLFFBQzVFO0FBQUEsTUFDSjtBQUFBLE1BRUEsVUFBVSxPQUFPO0FBQ2IsWUFBSSxDQUFDLEtBQUssV0FBVyxDQUFDLE9BQU87QUFDekI7QUFBQSxRQUNKO0FBRUEsY0FBTSxTQUFTLEtBQUssU0FBUyxJQUFJLEtBQUssS0FBSyxLQUFLO0FBQ2hELGFBQUssU0FBUyxJQUFJLE9BQU8sS0FBSztBQUM5QixlQUFPO0FBQUEsTUFDWDtBQUFBLE1BRUEsWUFBWTtBQUNSLGNBQU0sUUFBUSxDQUFDO0FBQ2YsbUJBQVcsQ0FBQyxPQUFPLEtBQUssS0FBSyxLQUFLLE1BQU0sUUFBUSxHQUFHO0FBQy9DLGdCQUFNLEtBQUssSUFBSTtBQUFBLFlBQ1gsT0FBTyxNQUFNO0FBQUEsWUFDYixTQUFTLE9BQU8sTUFBTSxRQUFRLFFBQVEsQ0FBQyxDQUFDO0FBQUEsWUFDeEMsT0FBTyxNQUFNLFFBQVEsUUFBUSxNQUFNLFVBQVUsTUFBTSxPQUFPLFFBQVEsQ0FBQyxDQUFDLElBQUk7QUFBQSxZQUN4RSxPQUFPLE9BQU8sTUFBTSxNQUFNLFFBQVEsQ0FBQyxDQUFDO0FBQUEsWUFDcEMsT0FBTyxNQUFNLFVBQVUsT0FBTyxPQUFPLE9BQU8sTUFBTSxNQUFNLFFBQVEsQ0FBQyxDQUFDO0FBQUEsVUFDdEU7QUFBQSxRQUNKO0FBRUEsY0FBTSxXQUFXLENBQUM7QUFDbEIsbUJBQVcsQ0FBQyxPQUFPLEtBQUssS0FBSyxLQUFLLFNBQVMsUUFBUSxHQUFHO0FBQ2xELG1CQUFTLEtBQUssSUFBSTtBQUFBLFFBQ3RCO0FBRUEsZUFBTztBQUFBLFVBQ0gsU0FBUyxLQUFLO0FBQUEsVUFDZCxlQUFlLEtBQUs7QUFBQSxVQUNwQixjQUFjLEtBQUs7QUFBQSxVQUNuQixtQkFBbUIsS0FBSyxJQUFJLElBQUksS0FBSztBQUFBLFVBQ3JDO0FBQUEsVUFDQTtBQUFBLFFBQ0o7QUFBQSxNQUNKO0FBQUEsTUFFQSxXQUFXLFNBQVMsVUFBVTtBQUMxQixZQUFJLENBQUMsS0FBSyxTQUFTO0FBQ2Ysa0JBQVEsS0FBSywyREFBMkQ7QUFDeEUsaUJBQU87QUFBQSxRQUNYO0FBRUEsY0FBTSxVQUFVLEtBQUssVUFBVTtBQUMvQixnQkFBUSxNQUFNLCtCQUErQixNQUFNLEdBQUc7QUFDdEQsZ0JBQVEsS0FBSywwQkFBMEIsUUFBUSxpQkFBaUI7QUFDaEUsZ0JBQVEsS0FBSyx3QkFBd0IsUUFBUSxhQUFhO0FBQzFELGdCQUFRLEtBQUssbUJBQW1CLFFBQVEsUUFBUTtBQUNoRCxnQkFBUSxLQUFLLGlCQUFpQixRQUFRLEtBQUs7QUFDM0MsZ0JBQVEsU0FBUztBQUNqQixlQUFPO0FBQUEsTUFDWDtBQUFBLElBQ0o7QUFFQSxJQUFBRCxRQUFPLFVBQVUsRUFBRSxxQkFBQUMscUJBQW9CO0FBQUE7QUFBQTs7O0FDOUt2QyxJQUFNLEVBQUUsUUFBUSxRQUFRLE9BQU8sa0JBQWtCLFFBQVEsSUFBSSxRQUFRLFVBQVU7QUFDL0UsSUFBTSxFQUFFLG9CQUFvQixJQUFJO0FBTWhDLElBQU0sbUJBQW1CO0FBQUEsRUFDckIsVUFBVTtBQUFBLEVBQ1YsYUFBYTtBQUFBLElBQ1QsT0FBTztBQUFBLElBQ1AsVUFBVTtBQUFBLElBQ1YsT0FBTztBQUFBLElBQ1AsV0FBVztBQUFBLElBQ1gsU0FBUztBQUFBLEVBQ2I7QUFBQSxFQUNBLFdBQVc7QUFBQSxJQUNQLG1CQUFtQjtBQUFBLElBQ25CLHVCQUF1QjtBQUFBLEVBQzNCO0FBQUEsRUFDQSxTQUFTO0FBQUEsSUFDTCxjQUFjO0FBQUE7QUFBQSxJQUNkLHNCQUFzQjtBQUFBLEVBQzFCO0FBQUEsRUFDQSxPQUFPO0FBQUEsSUFDSCxxQkFBcUI7QUFBQTtBQUFBLElBQ3JCLHlCQUF5QjtBQUFBO0FBQUEsRUFDN0I7QUFBQSxFQUNBLGFBQWE7QUFBQSxJQUNULGtCQUFrQjtBQUFBLElBQ2xCLDBCQUEwQjtBQUFBLElBQzFCLG9CQUFvQjtBQUFBLEVBQ3hCO0FBQUEsRUFDQSxnQkFBZ0I7QUFBQSxJQUNaLFNBQVM7QUFBQSxJQUNULFlBQVk7QUFBQSxJQUNaLFNBQVMsQ0FBQztBQUFBLEVBQ2Q7QUFDSjtBQU1BLElBQU0sb0JBQU4sTUFBd0I7QUFBQSxFQUNwQixZQUFZLEtBQUs7QUFDYixTQUFLLE1BQU07QUFDWCxTQUFLLGtCQUFrQjtBQUFBLE1BQ25CLHNCQUFzQjtBQUFBLFFBQ2xCLE1BQU07QUFBQSxRQUNOLGFBQWE7QUFBQSxRQUNiLEtBQUs7QUFBQSxNQUNUO0FBQUEsTUFDQSx5QkFBeUI7QUFBQSxRQUNyQixNQUFNO0FBQUEsUUFDTixhQUFhO0FBQUEsUUFDYixLQUFLO0FBQUEsTUFDVDtBQUFBLElBQ0o7QUFFQSxTQUFLLGtCQUFrQixDQUFDO0FBQUEsRUFDNUI7QUFBQSxFQUVBLE1BQU0sb0JBQW9CO0FBQ3RCLFVBQU0sVUFBVSxDQUFDO0FBQ2pCLFVBQU0sWUFBWSxDQUFDO0FBRW5CLGVBQVcsQ0FBQyxVQUFVLElBQUksS0FBSyxPQUFPLFFBQVEsS0FBSyxlQUFlLEdBQUc7QUFDakUsVUFBSSxLQUFLLGdCQUFnQixRQUFRLEdBQUc7QUFDaEMsa0JBQVUsS0FBSyxLQUFLLElBQUk7QUFBQSxNQUM1QixPQUFPO0FBQ0gsZ0JBQVEsS0FBSyxFQUFFLEdBQUcsTUFBTSxVQUFVLFVBQVUsS0FBSyxDQUFDO0FBQUEsTUFDdEQ7QUFBQSxJQUNKO0FBRUEsZUFBVyxDQUFDLFVBQVUsSUFBSSxLQUFLLE9BQU8sUUFBUSxLQUFLLGVBQWUsR0FBRztBQUNqRSxVQUFJLEtBQUssZ0JBQWdCLFFBQVEsR0FBRztBQUNoQyxrQkFBVSxLQUFLLEtBQUssSUFBSTtBQUFBLE1BQzVCLE9BQU87QUFDSCxnQkFBUSxLQUFLLEVBQUUsR0FBRyxNQUFNLFVBQVUsVUFBVSxNQUFNLENBQUM7QUFBQSxNQUN2RDtBQUFBLElBQ0o7QUFFQSxXQUFPO0FBQUEsTUFDSCxRQUFRLFFBQVEsT0FBTyxPQUFLLEVBQUUsUUFBUSxFQUFFLFdBQVc7QUFBQSxNQUNuRDtBQUFBLE1BQ0E7QUFBQSxJQUNKO0FBQUEsRUFDSjtBQUFBLEVBRUEsa0JBQWtCLFVBQVU7QUFDeEIsV0FBTyxLQUFLLElBQUksUUFBUSxVQUFVLFFBQVEsTUFBTTtBQUFBLEVBQ3BEO0FBQUEsRUFFQSxnQkFBZ0IsVUFBVTtBQUN0QixXQUFPLEtBQUssSUFBSSxRQUFRLGVBQWUsSUFBSSxRQUFRO0FBQUEsRUFDdkQ7QUFBQSxFQUVBLE1BQU0sc0JBQXNCLFNBQVM7QUFDakMsVUFBTSxRQUFRLElBQUksdUJBQXVCLEtBQUssS0FBSyxPQUFPO0FBQzFELFVBQU0sS0FBSztBQUFBLEVBQ2Y7QUFDSjtBQUVBLElBQU0seUJBQU4sY0FBcUMsTUFBTTtBQUFBLEVBQ3ZDLFlBQVksS0FBSyxTQUFTO0FBQ3RCLFVBQU0sR0FBRztBQUNULFNBQUssVUFBVTtBQUFBLEVBQ25CO0FBQUEsRUFFQSxTQUFTO0FBQ0wsVUFBTSxFQUFFLFVBQVUsSUFBSTtBQUN0QixjQUFVLE1BQU07QUFFaEIsY0FBVSxTQUFTLE1BQU0sRUFBRSxNQUFNLHNCQUFzQixDQUFDO0FBRXhELFVBQU0sV0FBVyxLQUFLLFFBQVEsT0FBTyxPQUFLLEVBQUUsUUFBUTtBQUNwRCxVQUFNLFdBQVcsS0FBSyxRQUFRLE9BQU8sT0FBSyxDQUFDLEVBQUUsUUFBUTtBQUVyRCxRQUFJLFNBQVMsU0FBUyxHQUFHO0FBQ3JCLGdCQUFVLFNBQVMsTUFBTSxFQUFFLE1BQU0sNkJBQTZCLENBQUM7QUFDL0QsZ0JBQVUsU0FBUyxLQUFLO0FBQUEsUUFDcEIsTUFBTTtBQUFBLFFBQ04sS0FBSztBQUFBLE1BQ1QsQ0FBQztBQUVELFlBQU0sVUFBVSxVQUFVLFNBQVMsSUFBSTtBQUN2QyxpQkFBVyxVQUFVLFVBQVU7QUFDM0IsY0FBTSxLQUFLLFFBQVEsU0FBUyxJQUFJO0FBQ2hDLFdBQUcsU0FBUyxVQUFVLEVBQUUsTUFBTSxPQUFPLEtBQUssQ0FBQztBQUMzQyxXQUFHLFdBQVcsS0FBSyxPQUFPLFdBQVcsRUFBRTtBQUN2QyxXQUFHLFNBQVMsSUFBSTtBQUNoQixXQUFHLFNBQVMsS0FBSyxFQUFFLE1BQU0sV0FBVyxNQUFNLE9BQU8sSUFBSSxDQUFDO0FBQUEsTUFDMUQ7QUFBQSxJQUNKO0FBRUEsUUFBSSxTQUFTLFNBQVMsR0FBRztBQUNyQixnQkFBVSxTQUFTLE1BQU0sRUFBRSxNQUFNLDZCQUE2QixDQUFDO0FBQy9ELGdCQUFVLFNBQVMsS0FBSztBQUFBLFFBQ3BCLE1BQU07QUFBQSxNQUNWLENBQUM7QUFFRCxZQUFNLFVBQVUsVUFBVSxTQUFTLElBQUk7QUFDdkMsaUJBQVcsVUFBVSxVQUFVO0FBQzNCLGNBQU0sS0FBSyxRQUFRLFNBQVMsSUFBSTtBQUNoQyxXQUFHLFNBQVMsVUFBVSxFQUFFLE1BQU0sT0FBTyxLQUFLLENBQUM7QUFDM0MsV0FBRyxXQUFXLEtBQUssT0FBTyxXQUFXLEVBQUU7QUFDdkMsV0FBRyxTQUFTLElBQUk7QUFDaEIsV0FBRyxTQUFTLEtBQUssRUFBRSxNQUFNLFdBQVcsTUFBTSxPQUFPLElBQUksQ0FBQztBQUFBLE1BQzFEO0FBQUEsSUFDSjtBQUVBLFFBQUksS0FBSyxRQUFRLFdBQVcsR0FBRztBQUMzQixnQkFBVSxTQUFTLEtBQUssRUFBRSxNQUFNLGtDQUFrQyxDQUFDO0FBQUEsSUFDdkU7QUFFQSxVQUFNLGtCQUFrQixVQUFVLFNBQVMsT0FBTyxFQUFFLEtBQUsseUJBQXlCLENBQUM7QUFDbkYsVUFBTSxjQUFjLGdCQUFnQixTQUFTLFVBQVUsRUFBRSxNQUFNLFFBQVEsQ0FBQztBQUN4RSxnQkFBWSxpQkFBaUIsU0FBUyxNQUFNLEtBQUssTUFBTSxDQUFDO0FBQUEsRUFDNUQ7QUFBQSxFQUVBLFVBQVU7QUFDTixVQUFNLEVBQUUsVUFBVSxJQUFJO0FBQ3RCLGNBQVUsTUFBTTtBQUFBLEVBQ3BCO0FBQ0o7QUFNQSxJQUFNLHNCQUFOLE1BQTBCO0FBQUEsRUFDdEIsWUFBWSxLQUFLLFVBQVU7QUFDdkIsU0FBSyxNQUFNO0FBQ1gsU0FBSyxXQUFXO0FBQUEsRUFDcEI7QUFBQSxFQUVBLE1BQU0sMEJBQTBCO0FBQzVCLFVBQU0sV0FBVyxDQUFDO0FBQ2xCLFVBQU0sVUFBVSxLQUFLLElBQUksTUFBTSxrQkFBa0IsRUFDNUMsT0FBTyxPQUFLLEVBQUUsYUFBYSxNQUFTO0FBRXpDLGVBQVcsQ0FBQyxVQUFVLFVBQVUsS0FBSyxPQUFPLFFBQVEsS0FBSyxTQUFTLFdBQVcsR0FBRztBQUM1RSxZQUFNLFNBQVMsUUFBUSxLQUFLLE9BQUssRUFBRSxTQUFTLFVBQVU7QUFDdEQsZUFBUyxRQUFRLElBQUksRUFBRSxRQUFRLE1BQU0sV0FBVztBQUFBLElBQ3BEO0FBRUEsV0FBTztBQUFBLEVBQ1g7QUFBQSxFQUVBLE1BQU0saUJBQWlCLG9CQUFvQixNQUFNO0FBQzdDLFVBQU0sWUFBWSxNQUFNLEtBQUssd0JBQXdCO0FBQ3JELFVBQU0sVUFBVSxDQUFDO0FBQ2pCLFVBQU0sVUFBVSxDQUFDO0FBRWpCLGVBQVcsQ0FBQyxVQUFVLElBQUksS0FBSyxPQUFPLFFBQVEsU0FBUyxHQUFHO0FBQ3RELFVBQUksS0FBSyxVQUFVLG1CQUFtQjtBQUNsQyxnQkFBUSxLQUFLLEtBQUssSUFBSTtBQUN0QjtBQUFBLE1BQ0o7QUFFQSxVQUFJO0FBQ0EsY0FBTSxLQUFLLElBQUksTUFBTSxhQUFhLEtBQUssSUFBSTtBQUMzQyxnQkFBUSxLQUFLLEtBQUssSUFBSTtBQUFBLE1BQzFCLFNBQVMsT0FBTztBQUNaLFlBQUksTUFBTSxRQUFRLFNBQVMsZ0JBQWdCLEdBQUc7QUFDMUMsa0JBQVEsS0FBSyxLQUFLLElBQUk7QUFBQSxRQUMxQixPQUFPO0FBQ0gsa0JBQVEsTUFBTSwyQkFBMkIsS0FBSyxJQUFJLEtBQUssS0FBSztBQUFBLFFBQ2hFO0FBQUEsTUFDSjtBQUFBLElBQ0o7QUFFQSxXQUFPLEVBQUUsU0FBUyxRQUFRO0FBQUEsRUFDOUI7QUFBQSxFQUVBLE1BQU0saUJBQWlCO0FBQ25CLFVBQU0sUUFBUSxJQUFJLGlCQUFpQixLQUFLLEtBQUssSUFBSTtBQUNqRCxVQUFNLEtBQUs7QUFBQSxFQUNmO0FBQ0o7QUFFQSxJQUFNLG1CQUFOLGNBQStCLE1BQU07QUFBQSxFQUNqQyxZQUFZLEtBQUsscUJBQXFCO0FBQ2xDLFVBQU0sR0FBRztBQUNULFNBQUssc0JBQXNCO0FBQzNCLFNBQUssT0FBTztBQUNaLFNBQUssYUFBYTtBQUFBLEVBQ3RCO0FBQUEsRUFFQSxTQUFTO0FBQ0wsU0FBSyxXQUFXO0FBQUEsRUFDcEI7QUFBQSxFQUVBLGFBQWE7QUFDVCxVQUFNLEVBQUUsVUFBVSxJQUFJO0FBQ3RCLGNBQVUsTUFBTTtBQUVoQixjQUFVLFNBQVMsTUFBTSxFQUFFLE1BQU0sMEJBQTBCLEtBQUssSUFBSSxJQUFJLEtBQUssVUFBVSxJQUFJLENBQUM7QUFFNUYsWUFBUSxLQUFLLE1BQU07QUFBQSxNQUNmLEtBQUs7QUFDRCxhQUFLLGtCQUFrQixTQUFTO0FBQ2hDO0FBQUEsTUFDSixLQUFLO0FBQ0QsYUFBSyxpQkFBaUIsU0FBUztBQUMvQjtBQUFBLE1BQ0osS0FBSztBQUNELGFBQUssa0JBQWtCLFNBQVM7QUFDaEM7QUFBQSxJQUNSO0FBQUEsRUFDSjtBQUFBLEVBRUEsa0JBQWtCLFdBQVc7QUFDekIsY0FBVSxTQUFTLEtBQUssRUFBRSxNQUFNLDJGQUEyRixDQUFDO0FBRTVILGNBQVUsU0FBUyxNQUFNLEVBQUUsTUFBTSxnQkFBZ0IsQ0FBQztBQUNsRCxVQUFNLE9BQU8sVUFBVSxTQUFTLElBQUk7QUFDcEMsU0FBSyxTQUFTLE1BQU0sRUFBRSxNQUFNLHVDQUF1QyxDQUFDO0FBQ3BFLFNBQUssU0FBUyxNQUFNLEVBQUUsTUFBTSxrQ0FBa0MsQ0FBQztBQUMvRCxTQUFLLFNBQVMsTUFBTSxFQUFFLE1BQU0saUNBQWlDLENBQUM7QUFDOUQsU0FBSyxTQUFTLE1BQU0sRUFBRSxNQUFNLHVDQUF1QyxDQUFDO0FBRXBFLGNBQVUsU0FBUyxLQUFLLEVBQUUsTUFBTSxvQkFBb0IsQ0FBQztBQUNyRCxVQUFNLFlBQVksVUFBVSxTQUFTLElBQUk7QUFDekMsY0FBVSxTQUFTLE1BQU0sRUFBRSxNQUFNLCtCQUErQixDQUFDO0FBQ2pFLGNBQVUsU0FBUyxNQUFNLEVBQUUsTUFBTSx3QkFBd0IsQ0FBQztBQUMxRCxjQUFVLFNBQVMsTUFBTSxFQUFFLE1BQU0sOEJBQThCLENBQUM7QUFFaEUsU0FBSyxjQUFjLFdBQVcsT0FBTyxJQUFJO0FBQUEsRUFDN0M7QUFBQSxFQUVBLE1BQU0saUJBQWlCLFdBQVc7QUFDOUIsY0FBVSxTQUFTLEtBQUssRUFBRSxNQUFNLHdDQUF3QyxDQUFDO0FBRXpFLFVBQU0sWUFBWSxNQUFNLEtBQUssb0JBQW9CLHdCQUF3QjtBQUV6RSxjQUFVLFNBQVMsTUFBTSxFQUFFLE1BQU0sZUFBZSxDQUFDO0FBQ2pELFVBQU0sUUFBUSxVQUFVLFNBQVMsU0FBUyxFQUFFLEtBQUsscUJBQXFCLENBQUM7QUFFdkUsVUFBTSxTQUFTLE1BQU0sU0FBUyxJQUFJO0FBQ2xDLFdBQU8sU0FBUyxNQUFNLEVBQUUsTUFBTSxXQUFXLENBQUM7QUFDMUMsV0FBTyxTQUFTLE1BQU0sRUFBRSxNQUFNLGNBQWMsQ0FBQztBQUM3QyxXQUFPLFNBQVMsTUFBTSxFQUFFLE1BQU0sU0FBUyxDQUFDO0FBRXhDLGVBQVcsQ0FBQyxVQUFVLElBQUksS0FBSyxPQUFPLFFBQVEsU0FBUyxHQUFHO0FBQ3RELFlBQU0sTUFBTSxNQUFNLFNBQVMsSUFBSTtBQUMvQixVQUFJLFNBQVMsTUFBTSxFQUFFLE1BQU0sU0FBUyxPQUFPLENBQUMsRUFBRSxZQUFZLElBQUksU0FBUyxNQUFNLENBQUMsRUFBRSxDQUFDO0FBQ2pGLFVBQUksU0FBUyxNQUFNLEVBQUUsTUFBTSxLQUFLLEtBQUssQ0FBQztBQUN0QyxZQUFNLGFBQWEsSUFBSSxTQUFTLElBQUk7QUFDcEMsaUJBQVcsU0FBUyxRQUFRO0FBQUEsUUFDeEIsTUFBTSxLQUFLLFNBQVMsV0FBVztBQUFBLFFBQy9CLEtBQUssS0FBSyxTQUFTLGdCQUFnQjtBQUFBLE1BQ3ZDLENBQUM7QUFBQSxJQUNMO0FBRUEsY0FBVSxTQUFTLEtBQUs7QUFBQSxNQUNwQixNQUFNO0FBQUEsTUFDTixLQUFLO0FBQUEsSUFDVCxDQUFDO0FBRUQsU0FBSyxjQUFjLFdBQVcsTUFBTSxJQUFJO0FBQUEsRUFDNUM7QUFBQSxFQUVBLE1BQU0sa0JBQWtCLFdBQVc7QUFDL0IsY0FBVSxTQUFTLEtBQUssRUFBRSxNQUFNLHNCQUFzQixDQUFDO0FBRXZELFVBQU0sU0FBUyxNQUFNLEtBQUssb0JBQW9CLGlCQUFpQixJQUFJO0FBRW5FLGNBQVUsTUFBTTtBQUNoQixjQUFVLFNBQVMsTUFBTSxFQUFFLE1BQU0sa0JBQWtCLENBQUM7QUFFcEQsUUFBSSxPQUFPLFFBQVEsU0FBUyxHQUFHO0FBQzNCLGdCQUFVLFNBQVMsTUFBTSxFQUFFLE1BQU0sa0JBQWtCLENBQUM7QUFDcEQsWUFBTSxjQUFjLFVBQVUsU0FBUyxJQUFJO0FBQzNDLGlCQUFXLFVBQVUsT0FBTyxTQUFTO0FBQ2pDLG9CQUFZLFNBQVMsTUFBTSxFQUFFLE1BQU0sT0FBTyxDQUFDO0FBQUEsTUFDL0M7QUFBQSxJQUNKO0FBRUEsUUFBSSxPQUFPLFFBQVEsU0FBUyxHQUFHO0FBQzNCLGdCQUFVLFNBQVMsTUFBTSxFQUFFLE1BQU0sNkJBQTZCLENBQUM7QUFDL0QsWUFBTSxjQUFjLFVBQVUsU0FBUyxJQUFJO0FBQzNDLGlCQUFXLFVBQVUsT0FBTyxTQUFTO0FBQ2pDLG9CQUFZLFNBQVMsTUFBTSxFQUFFLE1BQU0sT0FBTyxDQUFDO0FBQUEsTUFDL0M7QUFBQSxJQUNKO0FBRUEsY0FBVSxTQUFTLE1BQU0sRUFBRSxNQUFNLGFBQWEsQ0FBQztBQUMvQyxVQUFNLFlBQVksVUFBVSxTQUFTLElBQUk7QUFDekMsY0FBVSxTQUFTLE1BQU0sRUFBRSxNQUFNLGlFQUFpRSxDQUFDO0FBQ25HLGNBQVUsU0FBUyxNQUFNLEVBQUUsTUFBTSw2REFBNkQsQ0FBQztBQUMvRixjQUFVLFNBQVMsTUFBTSxFQUFFLE1BQU0sNkNBQTZDLENBQUM7QUFFL0UsU0FBSyxjQUFjLFdBQVcsT0FBTyxPQUFPLElBQUk7QUFBQSxFQUNwRDtBQUFBLEVBRUEsY0FBYyxXQUFXLFVBQVUsVUFBVSxZQUFZLE9BQU87QUFDNUQsVUFBTSxrQkFBa0IsVUFBVSxTQUFTLE9BQU8sRUFBRSxLQUFLLHlCQUF5QixDQUFDO0FBRW5GLFFBQUksVUFBVTtBQUNWLFlBQU0sYUFBYSxnQkFBZ0IsU0FBUyxVQUFVLEVBQUUsTUFBTSxPQUFPLENBQUM7QUFDdEUsaUJBQVcsaUJBQWlCLFNBQVMsTUFBTTtBQUN2QyxhQUFLO0FBQ0wsYUFBSyxXQUFXO0FBQUEsTUFDcEIsQ0FBQztBQUFBLElBQ0w7QUFFQSxRQUFJLFVBQVU7QUFDVixZQUFNLGFBQWEsZ0JBQWdCLFNBQVMsVUFBVSxFQUFFLE1BQU0sUUFBUSxLQUFLLFVBQVUsQ0FBQztBQUN0RixpQkFBVyxpQkFBaUIsU0FBUyxNQUFNO0FBQ3ZDLGFBQUs7QUFDTCxhQUFLLFdBQVc7QUFBQSxNQUNwQixDQUFDO0FBQUEsSUFDTDtBQUVBLFFBQUksV0FBVztBQUNYLFlBQU0sY0FBYyxnQkFBZ0IsU0FBUyxVQUFVLEVBQUUsTUFBTSxTQUFTLEtBQUssVUFBVSxDQUFDO0FBQ3hGLGtCQUFZLGlCQUFpQixTQUFTLE1BQU0sS0FBSyxNQUFNLENBQUM7QUFBQSxJQUM1RDtBQUVBLFVBQU0sZUFBZSxnQkFBZ0IsU0FBUyxVQUFVLEVBQUUsTUFBTSxTQUFTLENBQUM7QUFDMUUsaUJBQWEsaUJBQWlCLFNBQVMsTUFBTSxLQUFLLE1BQU0sQ0FBQztBQUFBLEVBQzdEO0FBQUEsRUFFQSxVQUFVO0FBQ04sVUFBTSxFQUFFLFVBQVUsSUFBSTtBQUN0QixjQUFVLE1BQU07QUFBQSxFQUNwQjtBQUNKO0FBUUEsU0FBUyxnQkFBZ0IsU0FBUyxFQUFFLE1BQU0sSUFBSSxLQUFLLEdBQUc7QUFDbEQsTUFBSSxDQUFDLFFBQVEsQ0FBQyxNQUFNLFNBQVMsR0FBSSxRQUFPO0FBQ3hDLE1BQUksV0FBVyxRQUFRLENBQUMsTUFBTSxRQUFRLE9BQU8sRUFBRyxRQUFPO0FBQ3ZELFFBQU0sVUFBVSw0QkFBVyxDQUFDO0FBQzVCLFFBQU0sT0FBTyxRQUFRLFFBQVEsU0FBUyxDQUFDO0FBQ3ZDLE1BQUksUUFBUSxLQUFLLFNBQVMsUUFBUSxLQUFLLE9BQU8sTUFBTSxPQUFPLEtBQUssSUFBSSxNQUFNLEtBQU0sUUFBTztBQUN2RixTQUFPLENBQUMsR0FBRyxTQUFTLEVBQUUsTUFBTSxJQUFJLEtBQUssQ0FBQztBQUMxQztBQU9BLFNBQVMsb0JBQW9CLFNBQVMsRUFBRSxjQUFjLGNBQWMsZUFBZSxhQUFhLFlBQVksR0FBRztBQUMzRyxRQUFNLFVBQVUsTUFBTSxRQUFRLFFBQVEsSUFBSSxJQUNwQyxRQUFRLEtBQUssSUFBSSxTQUFPLElBQUksU0FBUyxDQUFDLElBQ3RDLFFBQVEsT0FDSixDQUFDLFFBQVEsS0FBSyxTQUFTLENBQUMsSUFDeEIsQ0FBQztBQUlYLFFBQU0sV0FBVyxRQUFRLE9BQU8sU0FBTztBQUNuQyxVQUFNLFFBQVEsSUFBSSxZQUFZO0FBQzlCLFdBQU8sQ0FBQyxJQUFJLFdBQVcsT0FBTyxLQUMxQixVQUFVLGVBQ1YsVUFBVSxjQUNWLFVBQVUsZUFDVixVQUFVO0FBQUEsRUFDbEIsQ0FBQztBQUNELFFBQU0sV0FBVyxNQUFNLEtBQUssSUFBSSxJQUFJLFFBQVEsQ0FBQztBQUM3QyxhQUFXLGdCQUFnQixlQUFlO0FBQ3RDLFFBQUksQ0FBQyxTQUFTLFNBQVMsWUFBWSxFQUFHLFVBQVMsS0FBSyxZQUFZO0FBQUEsRUFDcEU7QUFFQSxRQUFNLFVBQVUsRUFBRSxNQUFNLENBQUMsT0FBTyxHQUFHLFFBQVEsR0FBRyxDQUFDLFlBQVksR0FBRyxhQUFhO0FBQzNFLE1BQUksZUFBZSxDQUFDLFFBQVEsU0FBVSxTQUFRLFdBQVc7QUFDekQsTUFBSSxDQUFDLFFBQVEsV0FBVyxZQUFhLFNBQVEsVUFBVTtBQUV2RCxRQUFNLFVBQVUsQ0FBQztBQUNqQixhQUFXLENBQUMsS0FBSyxLQUFLLEtBQUssT0FBTyxRQUFRLE9BQU8sR0FBRztBQUNoRCxRQUFJLEtBQUssVUFBVSxRQUFRLEdBQUcsQ0FBQyxNQUFNLEtBQUssVUFBVSxLQUFLLEVBQUcsU0FBUSxHQUFHLElBQUk7QUFBQSxFQUMvRTtBQUNBLFNBQU8sT0FBTyxLQUFLLE9BQU8sRUFBRSxTQUFTLFVBQVU7QUFDbkQ7QUFFQSxJQUFNLGlCQUFOLE1BQXFCO0FBQUEsRUFDakIsWUFBWSxLQUFLLFVBQVUsVUFBVTtBQUNqQyxTQUFLLE1BQU07QUFDWCxTQUFLLFdBQVc7QUFDaEIsU0FBSyxXQUFXO0FBQUEsRUFDcEI7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxFQVdBLGdCQUFnQixVQUFVO0FBQ3RCLFFBQUksZUFBZTtBQUNuQixVQUFNLGdCQUFnQixDQUFDO0FBR3ZCLGVBQVcsQ0FBQyxVQUFVLFVBQVUsS0FBSyxPQUFPLFFBQVEsS0FBSyxTQUFTLFdBQVcsR0FBRztBQUM1RSxZQUFNLGdCQUFnQixTQUFTLFlBQVk7QUFDM0MsWUFBTSxrQkFBa0IsV0FBVyxZQUFZO0FBRS9DLFVBQUksY0FBYyxXQUFXLGtCQUFrQixHQUFHLEtBQUssa0JBQWtCLGlCQUFpQjtBQUN0Rix1QkFBZTtBQUdmLGNBQU0sZ0JBQWdCLFNBQVMsVUFBVSxXQUFXLFNBQVMsQ0FBQztBQUM5RCxjQUFNLFlBQVksY0FBYyxNQUFNLEdBQUc7QUFHekMsWUFBSSxVQUFVLFNBQVMsR0FBRztBQUV0QixnQkFBTSxZQUFZLFVBQVUsQ0FBQztBQUM3QixjQUFJLFdBQVc7QUFFWCxrQkFBTSxlQUFlLFVBQ2hCLFlBQVksRUFDWixRQUFRLFFBQVEsR0FBRyxFQUNuQixRQUFRLGdCQUFnQixFQUFFO0FBRS9CLGdCQUFJLGNBQWM7QUFDZCw0QkFBYyxLQUFLLFlBQVk7QUFBQSxZQUNuQztBQUFBLFVBQ0o7QUFBQSxRQUNKO0FBRUE7QUFBQSxNQUNKO0FBQUEsSUFDSjtBQUVBLFdBQU8sRUFBRSxjQUFjLGNBQWM7QUFBQSxFQUN6QztBQUFBO0FBQUE7QUFBQSxFQUlBLE1BQU0sZUFBZSxNQUFNLEVBQUUsUUFBUSxJQUFJLENBQUMsR0FBRztBQWxlakQ7QUFtZVEsUUFBSSxDQUFDLEtBQU07QUFFWCxVQUFNLFdBQVcsS0FBSztBQUN0QixVQUFNLFNBQVEsVUFBSyxhQUFMLG1CQUFlLE1BQU07QUFDbkMsVUFBTSxVQUFVLEVBQUUsTUFBTSxTQUFTO0FBR2pDLFFBQUksU0FBUyxTQUFTLGFBQWEsS0FBSyxTQUFTLFdBQVcsWUFBWSxHQUFHO0FBQ3ZFLFVBQUksS0FBSyxTQUFTLFlBQVksa0JBQWtCO0FBQUUsZ0JBQVEsSUFBSSx1Q0FBdUMsUUFBUTtBQUFBLE1BQUc7QUFDaEgsaUJBQUssYUFBTCxtQkFBZSxVQUFVO0FBQ3pCLGlCQUFLLGFBQUwsbUJBQWUsSUFBSSxPQUFPLEVBQUUsR0FBRyxTQUFTLFFBQVEsV0FBVztBQUMzRDtBQUFBLElBQ0o7QUFHQSxVQUFNLEVBQUUsY0FBYyxjQUFjLElBQUksS0FBSyxnQkFBZ0IsUUFBUTtBQUdyRSxRQUFJLENBQUMsY0FBYztBQUNmLGlCQUFLLGFBQUwsbUJBQWUsVUFBVTtBQUN6QixpQkFBSyxhQUFMLG1CQUFlLElBQUksT0FBTyxFQUFFLEdBQUcsU0FBUyxRQUFRLGVBQWU7QUFDL0Q7QUFBQSxJQUNKO0FBRUEsUUFBSSxjQUFjO0FBQ2xCLFFBQUk7QUFFQSxZQUFNLFFBQU8sVUFBSyxTQUFMLFlBQWEsTUFBTSxLQUFLLElBQUksTUFBTSxRQUFRLEtBQUssS0FBSyxJQUFJO0FBQ3JFLFVBQUksNkJBQU0sT0FBTztBQUNiLHNCQUFjLElBQUksS0FBSyxLQUFLLEtBQUssRUFBRSxZQUFZLEVBQUUsTUFBTSxHQUFHLEVBQUUsQ0FBQztBQUFBLE1BQ2pFO0FBQUEsSUFDSixTQUFTLFdBQVc7QUFDaEIsY0FBUSxNQUFNLDZDQUE2QyxTQUFTO0FBQUEsSUFDeEU7QUFFQSxVQUFNLGNBQWMsaUJBQWlCLGFBQy9CLG9CQUFJLEtBQUssR0FBRSxZQUFZLEVBQUUsTUFBTSxHQUFHLEVBQUUsQ0FBQyxJQUNyQztBQUVOLFVBQU0sT0FBTztBQUFBLE1BQ1QsY0FBYyxLQUFLLFNBQVMsUUFBUSxnQkFBZ0I7QUFBQSxNQUNwRDtBQUFBLE1BQ0EsZUFBZSxLQUFLLFNBQVMsUUFBUSx1QkFBdUIsZ0JBQWdCLENBQUM7QUFBQSxNQUM3RTtBQUFBLE1BQ0E7QUFBQSxJQUNKO0FBT0EsVUFBTSxPQUFPLFVBQ1AsRUFBRSxNQUFNLEtBQUssZ0JBQWdCLE9BQU8sRUFBRSxjQUFjLElBQUksY0FBYyxPQUFNLG9CQUFJLEtBQUssR0FBRSxZQUFZLEVBQUUsTUFBTSxHQUFHLEVBQUUsQ0FBQyxFQUFFLElBQ25IO0FBQ04sVUFBTSxVQUFTLGdCQUFLLElBQUksa0JBQVQsbUJBQXdCLGFBQWEsVUFBckMsbUJBQTRDO0FBQzNELFVBQU0sZ0JBQWdCLFFBQVEsU0FBUyxnQkFBZ0IsT0FBTyxjQUFjLElBQUksSUFBSTtBQUNwRixRQUFJLFVBQVUsQ0FBQyxvQkFBb0IsUUFBUSxJQUFJLEtBQUssQ0FBQyxlQUFlO0FBQ2hFLGlCQUFLLGFBQUwsbUJBQWUsVUFBVTtBQUN6QixpQkFBSyxhQUFMLG1CQUFlLElBQUksT0FBTyxFQUFFLEdBQUcsU0FBUyxRQUFRLFlBQVk7QUFDNUQ7QUFBQSxJQUNKO0FBRUEsUUFBSTtBQUNBLFlBQU0sS0FBSyxJQUFJLFlBQVksbUJBQW1CLE1BQU0sQ0FBQyxnQkFBZ0I7QUFDakUsZUFBTyxPQUFPLGFBQWEsb0JBQW9CLGFBQWEsSUFBSSxDQUFDO0FBQ2pFLGNBQU0sVUFBVSxRQUFRLGdCQUFnQixZQUFZLGNBQWMsSUFBSTtBQUN0RSxZQUFJLFFBQVMsYUFBWSxlQUFlO0FBQUEsTUFDNUMsQ0FBQztBQUdELFlBQUksVUFBSyxhQUFMLG1CQUFlLGtCQUFlLFVBQUssU0FBUyxVQUFkLG1CQUFxQixpQkFBZ0I7QUFDbkUsZ0JBQVEsSUFBSSxnQ0FBZ0MsS0FBSyxJQUFJLFlBQVksWUFBWSxpQkFBaUIsY0FBYyxLQUFLLElBQUksQ0FBQyxFQUFFO0FBQUEsTUFDNUg7QUFDQSxpQkFBSyxhQUFMLG1CQUFlLFVBQVU7QUFBQSxJQUM3QixTQUFTLE9BQU87QUFDWixjQUFRLE1BQU0sNkJBQTZCLEtBQUs7QUFDaEQsaUJBQUssYUFBTCxtQkFBZSxVQUFVO0FBQUEsSUFDN0IsVUFBRTtBQUNFLGlCQUFLLGFBQUwsbUJBQWUsSUFBSSxPQUFPLEVBQUUsR0FBRyxTQUFTLGFBQWE7QUFBQSxJQUN6RDtBQUFBLEVBQ0o7QUFBQSxFQUVBLE1BQU0sZUFBZSxVQUFVLE1BQU07QUF0akJ6QztBQXVqQlEsVUFBTSxRQUFRLEtBQUssSUFBSSxNQUFNLGlCQUFpQjtBQUM5QyxVQUFNLFNBQVEsVUFBSyxhQUFMLG1CQUFlLE1BQU07QUFDbkMsUUFBSSxVQUFVO0FBQ2QsUUFBSSxVQUFVO0FBQ2QsVUFBTSxTQUFTLENBQUM7QUFFaEIsUUFBSTtBQUNBLFVBQUksU0FBUztBQUVULFlBQUksT0FBTyxpREFBaUQsTUFBTSxNQUFNLFNBQVM7QUFBQSxNQUNyRjtBQUVBLFVBQUksT0FBTywwQkFBMEIsTUFBTSxNQUFNLFdBQVc7QUFHNUQsWUFBTSxhQUFhO0FBQ25CLFlBQU0sVUFBVSxDQUFDO0FBRWpCLGVBQVMsSUFBSSxHQUFHLElBQUksTUFBTSxRQUFRLEtBQUssWUFBWTtBQUMvQyxnQkFBUSxLQUFLLE1BQU0sTUFBTSxHQUFHLElBQUksVUFBVSxDQUFDO0FBQUEsTUFDL0M7QUFHQSxlQUFTLGFBQWEsR0FBRyxhQUFhLFFBQVEsUUFBUSxjQUFjO0FBQ2hFLGNBQU0sUUFBUSxRQUFRLFVBQVU7QUFHaEMsWUFBSSxNQUFNLFNBQVMsT0FBTyxhQUFhLE1BQU0sR0FBRztBQUM1QyxnQkFBTSxXQUFXLEtBQUssTUFBTyxhQUFhLFFBQVEsU0FBVSxHQUFHO0FBQy9ELGNBQUksT0FBTyxhQUFhLFFBQVEsTUFBTSxhQUFhLFVBQVUsSUFBSSxNQUFNLE1BQU0sV0FBVyxHQUFJO0FBQUEsUUFDaEc7QUFHQSxjQUFNLFVBQVUsTUFBTSxRQUFRO0FBQUEsVUFDMUIsTUFBTSxJQUFJLE9BQU8sU0FBUztBQUN0QixnQkFBSTtBQUNBLG9CQUFNLEtBQUssZUFBZSxJQUFJO0FBQzlCLHFCQUFPLEVBQUUsU0FBUyxNQUFNLE1BQU0sS0FBSyxLQUFLO0FBQUEsWUFDNUMsU0FBUyxPQUFPO0FBQ1oscUJBQU87QUFBQSxnQkFDSCxTQUFTO0FBQUEsZ0JBQ1QsTUFBTSxLQUFLO0FBQUEsZ0JBQ1gsT0FBTyxNQUFNO0FBQUEsY0FDakI7QUFBQSxZQUNKO0FBQUEsVUFDSixDQUFDO0FBQUEsUUFDTDtBQUdBLG1CQUFXLFVBQVUsU0FBUztBQUMxQixjQUFJLE9BQU8sV0FBVyxlQUFlLE9BQU8sTUFBTSxTQUFTO0FBQ3ZEO0FBQUEsVUFDSixXQUFXLE9BQU8sV0FBVyxlQUFlLENBQUMsT0FBTyxNQUFNLFNBQVM7QUFDL0QsbUJBQU8sS0FBSyxPQUFPLEtBQUs7QUFBQSxVQUM1QixXQUFXLE9BQU8sV0FBVyxZQUFZO0FBQ3JDLG1CQUFPLEtBQUssRUFBRSxNQUFNLFdBQVcsT0FBTyxPQUFPLE9BQU8sQ0FBQztBQUFBLFVBQ3pEO0FBQUEsUUFDSjtBQUFBLE1BQ0o7QUFHQSxVQUFJLFVBQVUseUJBQXlCLE9BQU87QUFDOUMsVUFBSSxPQUFPLFNBQVMsR0FBRztBQUNuQixtQkFBVyxLQUFLLE9BQU8sTUFBTTtBQUM3QixnQkFBUSxNQUFNLG1DQUFtQyxNQUFNO0FBQUEsTUFDM0Q7QUFDQSxVQUFJLE9BQU8sT0FBTztBQUFBLElBRXRCLFVBQUU7QUFDRSxpQkFBSyxhQUFMLG1CQUFlLElBQUksT0FBTztBQUFBLFFBQ3RCLFlBQVksTUFBTTtBQUFBLFFBQ2xCO0FBQUEsUUFDQTtBQUFBLFFBQ0EsUUFBUSxPQUFPO0FBQUEsTUFDbkI7QUFBQSxJQUNKO0FBQUEsRUFDSjtBQUFBLEVBRUEsTUFBTSxpQkFBaUI7QUFFbkIsU0FBSyxTQUFTLFFBQVEsaUJBQWlCO0FBR3ZDLFVBQU0sS0FBSyxlQUFlLEtBQUs7QUFHL0IsU0FBSyxTQUFTLFFBQVEsaUJBQWlCO0FBRXZDLFFBQUksT0FBTyx3RUFBd0U7QUFBQSxFQUN2RjtBQUFBLEVBRUEsTUFBTSxxQkFBcUI7QUFFdkIsVUFBTSxRQUFRLEtBQUssSUFBSSxNQUFNLGlCQUFpQixFQUFFO0FBQUEsTUFBTyxPQUNuRCxFQUFFLEtBQUssU0FBUyxhQUFhLEtBQUssRUFBRSxLQUFLLFdBQVcsWUFBWTtBQUFBLElBQ3BFO0FBRUEsUUFBSSxNQUFNLFdBQVcsR0FBRztBQUNwQixVQUFJLE9BQU8sbUNBQW1DO0FBQzlDO0FBQUEsSUFDSjtBQUVBLFFBQUksT0FBTyxZQUFZLE1BQU0sTUFBTSxvQkFBb0I7QUFDdkQsUUFBSSxVQUFVO0FBRWQsZUFBVyxRQUFRLE9BQU87QUFDdEIsVUFBSTtBQUNBLGNBQU0sS0FBSyxJQUFJLFlBQVksbUJBQW1CLE1BQU0sQ0FBQyxnQkFBZ0I7QUFDakUsY0FBSSxXQUFXO0FBR2YsY0FBSSxZQUFZLE1BQU07QUFDbEIsbUJBQU8sWUFBWTtBQUNuQix1QkFBVztBQUFBLFVBQ2Y7QUFHQSxjQUFJLFlBQVksTUFBTTtBQUNsQixrQkFBTSxVQUFVLE1BQU0sUUFBUSxZQUFZLElBQUksSUFDeEMsWUFBWSxPQUNaLENBQUMsWUFBWSxJQUFJO0FBRXZCLGtCQUFNLGNBQWMsUUFBUSxPQUFPLFNBQU8sQ0FBQyxPQUFPLEdBQUcsRUFBRSxXQUFXLE9BQU8sQ0FBQztBQUUxRSxnQkFBSSxZQUFZLFdBQVcsUUFBUSxRQUFRO0FBQ3ZDLDBCQUFZLE9BQU87QUFDbkIseUJBQVc7QUFBQSxZQUNmO0FBQUEsVUFDSjtBQUdBLGNBQUksWUFBWSxVQUFVO0FBQ3RCLG1CQUFPLFlBQVk7QUFDbkIsdUJBQVc7QUFBQSxVQUNmO0FBRUEsY0FBSSxVQUFVO0FBQ1Y7QUFDQSxnQkFBSSxLQUFLLFNBQVMsWUFBWSxrQkFBa0I7QUFBRSxzQkFBUSxJQUFJLHNDQUFzQyxLQUFLLElBQUksRUFBRTtBQUFBLFlBQUc7QUFBQSxVQUN0SDtBQUFBLFFBQ0osQ0FBQztBQUFBLE1BQ0wsU0FBUyxPQUFPO0FBQ1osZ0JBQVEsTUFBTSwyQkFBMkIsS0FBSyxJQUFJLEtBQUssS0FBSztBQUFBLE1BQ2hFO0FBQUEsSUFDSjtBQUVBLFFBQUksT0FBTyxXQUFXLE9BQU8sa0JBQWtCO0FBQUEsRUFDbkQ7QUFDSjtBQU1BLElBQU0sa0JBQU4sTUFBc0I7QUFBQSxFQUNsQixZQUFZLEtBQUssVUFBVSxVQUFVO0FBQ2pDLFNBQUssTUFBTTtBQUNYLFNBQUssV0FBVztBQUNoQixTQUFLLFdBQVc7QUFHaEIsU0FBSyxZQUFZO0FBQUEsTUFDYix1QkFBdUI7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxNQStCdkIscUJBQXFCO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxNQTZCckIsd0JBQXdCO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxNQTZCeEIscUJBQXFCO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxNQTZCckIseUJBQXlCO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxNQTZCekIsdUJBQXVCO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUEsTUErQnZCLHdCQUF3QjtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxNQXNEeEIsMkJBQTJCO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FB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V0FBTztBQUFBLEVBQ1g7QUFBQSxFQUVBLE1BQU0saUJBQWlCO0FBRW5CLGVBQVcsWUFBWTtBQUNuQixVQUFJLE9BQU8sMERBQTBEO0FBR3JFLFdBQUssU0FBUyxXQUFXO0FBQ3pCLFlBQU0sS0FBSyxhQUFhO0FBQUEsSUFDNUIsR0FBRyxHQUFJO0FBQUEsRUFDWDtBQUFBLEVBRUEsTUFBTSxlQUFlO0FBMXFGekI7QUEycUZRLFVBQU0sUUFBUyxNQUFNLEtBQUssU0FBUyxLQUFNLENBQUM7QUFJMUMsVUFBTSxXQUFXLEtBQUssTUFBTSxLQUFLLFVBQVUsZ0JBQWdCLENBQUM7QUFDNUQsU0FBSyxXQUFXLE9BQU8sT0FBTyxDQUFDLEdBQUcsVUFBVSxLQUFLO0FBQ2pELGVBQVcsQ0FBQyxPQUFPLGFBQWEsS0FBSyxPQUFPLFFBQVEsUUFBUSxHQUFHO0FBQzNELFVBQUksaUJBQWlCLE9BQU8sa0JBQWtCLFlBQVksQ0FBQyxNQUFNLFFBQVEsYUFBYSxHQUFHO0FBQ3JGLGNBQU0sYUFBYSxNQUFNLEtBQUs7QUFDOUIsYUFBSyxTQUFTLEtBQUssSUFBSSxPQUFPLE9BQU8sZUFBZSxPQUFPLGVBQWUsV0FBVyxhQUFhLE1BQVM7QUFBQSxNQUMvRztBQUFBLElBQ0o7QUFHQSxRQUFJLEtBQUssU0FBUyxvQkFBb0IsQ0FBQyxNQUFNLGdCQUFnQjtBQUN6RCxXQUFJLFVBQUssU0FBUyxnQkFBZCxtQkFBMkIsa0JBQWtCO0FBQUUsZ0JBQVEsSUFBSSwyREFBMkQ7QUFBQSxNQUFHO0FBQzdILFdBQUssU0FBUyxpQkFBaUI7QUFBQSxRQUMzQixTQUFTLEtBQUssU0FBUyxpQkFBaUIsV0FBVztBQUFBLFFBQ25ELFlBQVksS0FBSyxTQUFTLGlCQUFpQixjQUFjO0FBQUEsUUFDekQsU0FBUyxDQUFDO0FBQUEsTUFDZDtBQUFBLElBRUo7QUFHQSxRQUFJLENBQUMsS0FBSyxTQUFTLGVBQWUsWUFBWTtBQUMxQyxXQUFLLFNBQVMsZUFBZSxhQUFhO0FBQUEsSUFDOUM7QUFHQSxRQUFJLEtBQUssU0FBUyxXQUFXLEtBQUssU0FBUyxRQUFRLG1CQUFtQixRQUFXO0FBQzdFLGFBQU8sS0FBSyxTQUFTLFFBQVE7QUFBQSxJQUNqQztBQUFBLEVBQ0o7QUFBQSxFQUVBLE1BQU0sZUFBZTtBQUNqQixVQUFNLEtBQUssU0FBUyxLQUFLLFFBQVE7QUFBQSxFQUNyQztBQUFBLEVBRUEsV0FBVztBQWx0RmY7QUFtdEZRLFVBQUksZ0JBQUssYUFBTCxtQkFBZSxnQkFBZixtQkFBNEIscUJBQW9CLEtBQUssU0FBUyxZQUFZLG9CQUFvQjtBQUM5RixXQUFLLHVCQUF1QixlQUFlO0FBQUEsSUFDL0M7QUFBQSxFQUNKO0FBQ0o7QUFHQSxPQUFPLFFBQVEsaUJBQWlCO0FBQ2hDLE9BQU8sUUFBUSxzQkFBc0I7QUFDckMsT0FBTyxRQUFRLGtCQUFrQjsiLAogICJuYW1lcyI6IFsiZXhwb3J0cyIsICJtb2R1bGUiLCAiUGVyZm9ybWFuY2VQcm9maWxlciIsICJfYSIsICJfYiJdCn0K
