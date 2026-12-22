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
  async updateParaTags(file) {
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
    const cached = (_h = (_g = this.app.metadataCache) == null ? void 0 : _g.getFileCache(file)) == null ? void 0 : _h.frontmatter;
    if (cached && !planParaFrontmatter(cached, plan)) {
      (_i = this.profiler) == null ? void 0 : _i.increment("tagging:skip:unchanged");
      (_j = this.profiler) == null ? void 0 : _j.end(timer, { ...context, reason: "unchanged" });
      return;
    }
    try {
      await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
        Object.assign(frontmatter, planParaFrontmatter(frontmatter, plan));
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
            await this.taggingManager.updateParaTags(file);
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
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsic3JjL3BlcmZvcm1hbmNlLXByb2ZpbGVyLmpzIiwgInNyYy9pbmRleC5qcyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiY2xhc3MgUGVyZm9ybWFuY2VQcm9maWxlciB7XG4gICAgY29uc3RydWN0b3Iob3B0aW9ucyA9IHt9KSB7XG4gICAgICAgIHRoaXMuZW5hYmxlZCA9IG9wdGlvbnMuZW5hYmxlZCA/PyBmYWxzZTtcbiAgICAgICAgdGhpcy5zbG93VGhyZXNob2xkID0gb3B0aW9ucy5zbG93VGhyZXNob2xkID8/IDIwMDtcbiAgICAgICAgdGhpcy5yZXNldCgpO1xuICAgIH1cblxuICAgIHJlc2V0KCkge1xuICAgICAgICB0aGlzLnRpbWVycyA9IG5ldyBNYXAoKTtcbiAgICAgICAgdGhpcy5zdGF0cyA9IG5ldyBNYXAoKTtcbiAgICAgICAgdGhpcy5jb3VudGVycyA9IG5ldyBNYXAoKTtcbiAgICAgICAgdGhpcy5zZXNzaW9uU3RhcnQgPSBEYXRlLm5vdygpO1xuICAgICAgICB0aGlzLnRpbWVyQ291bnRlciA9IDA7XG4gICAgfVxuXG4gICAgbm93KCkge1xuICAgICAgICBpZiAodHlwZW9mIHBlcmZvcm1hbmNlICE9PSAndW5kZWZpbmVkJyAmJiB0eXBlb2YgcGVyZm9ybWFuY2Uubm93ID09PSAnZnVuY3Rpb24nKSB7XG4gICAgICAgICAgICByZXR1cm4gcGVyZm9ybWFuY2Uubm93KCk7XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIERhdGUubm93KCk7XG4gICAgfVxuXG4gICAgc2V0RW5hYmxlZChlbmFibGVkKSB7XG4gICAgICAgIGlmICh0aGlzLmVuYWJsZWQgPT09IGVuYWJsZWQpIHtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIHRoaXMuZW5hYmxlZCA9IGVuYWJsZWQ7XG4gICAgICAgIGlmIChlbmFibGVkKSB7XG4gICAgICAgICAgICB0aGlzLnJlc2V0KCk7XG4gICAgICAgICAgICBjb25zb2xlLmluZm8oJ1tRdWljayBQQVJBXVtQZXJmXSBQcm9maWxpbmcgZW5hYmxlZCcpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgY29uc29sZS5pbmZvKCdbUXVpY2sgUEFSQV1bUGVyZl0gUHJvZmlsaW5nIGRpc2FibGVkJyk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICBjb25maWd1cmUob3B0aW9ucyA9IHt9KSB7XG4gICAgICAgIGlmICh0eXBlb2Ygb3B0aW9ucy5zbG93VGhyZXNob2xkID09PSAnbnVtYmVyJyAmJiAhTnVtYmVyLmlzTmFOKG9wdGlvbnMuc2xvd1RocmVzaG9sZCkpIHtcbiAgICAgICAgICAgIHRoaXMuc2xvd1RocmVzaG9sZCA9IG9wdGlvbnMuc2xvd1RocmVzaG9sZDtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIHN0YXJ0KGxhYmVsKSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8ICFsYWJlbCkge1xuICAgICAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBoYW5kbGUgPSBgJHtsYWJlbH06JHt0aGlzLnRpbWVyQ291bnRlcisrfWA7XG4gICAgICAgIHRoaXMudGltZXJzLnNldChoYW5kbGUsIHtcbiAgICAgICAgICAgIGxhYmVsLFxuICAgICAgICAgICAgc3RhcnQ6IHRoaXMubm93KClcbiAgICAgICAgfSk7XG4gICAgICAgIHJldHVybiBoYW5kbGU7XG4gICAgfVxuXG4gICAgZW5kKGhhbmRsZSwgY29udGV4dCA9IHt9KSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8ICFoYW5kbGUpIHtcbiAgICAgICAgICAgIHJldHVybiBudWxsO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgdGltZXIgPSB0aGlzLnRpbWVycy5nZXQoaGFuZGxlKTtcbiAgICAgICAgaWYgKCF0aW1lcikge1xuICAgICAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBkdXJhdGlvbiA9IHRoaXMubm93KCkgLSB0aW1lci5zdGFydDtcbiAgICAgICAgdGhpcy50aW1lcnMuZGVsZXRlKGhhbmRsZSk7XG4gICAgICAgIHRoaXMucmVjb3JkRHVyYXRpb24odGltZXIubGFiZWwsIGR1cmF0aW9uLCBjb250ZXh0KTtcbiAgICAgICAgcmV0dXJuIGR1cmF0aW9uO1xuICAgIH1cblxuICAgIGFzeW5jIHRpbWUobGFiZWwsIGZuLCBjb250ZXh0QnVpbGRlcikge1xuICAgICAgICBpZiAodHlwZW9mIGZuICE9PSAnZnVuY3Rpb24nKSB7XG4gICAgICAgICAgICByZXR1cm4gbnVsbDtcbiAgICAgICAgfVxuXG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkKSB7XG4gICAgICAgICAgICByZXR1cm4gZm4oKTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IGhhbmRsZSA9IHRoaXMuc3RhcnQobGFiZWwpO1xuICAgICAgICB0cnkge1xuICAgICAgICAgICAgcmV0dXJuIGF3YWl0IGZuKCk7XG4gICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICBjb25zdCBjb250ZXh0ID0gdHlwZW9mIGNvbnRleHRCdWlsZGVyID09PSAnZnVuY3Rpb24nXG4gICAgICAgICAgICAgICAgPyBjb250ZXh0QnVpbGRlcigpXG4gICAgICAgICAgICAgICAgOiAoY29udGV4dEJ1aWxkZXIgfHwge30pO1xuICAgICAgICAgICAgdGhpcy5lbmQoaGFuZGxlLCBjb250ZXh0KTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIHJlY29yZER1cmF0aW9uKGxhYmVsLCBkdXJhdGlvbiwgY29udGV4dCA9IHt9KSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8IHR5cGVvZiBkdXJhdGlvbiAhPT0gJ251bWJlcicpIHtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IHN0YXRzID0gdGhpcy5zdGF0cy5nZXQobGFiZWwpIHx8IHtcbiAgICAgICAgICAgIGNvdW50OiAwLFxuICAgICAgICAgICAgdG90YWxNczogMCxcbiAgICAgICAgICAgIG1heE1zOiAwLFxuICAgICAgICAgICAgbWluTXM6IG51bGwsXG4gICAgICAgICAgICBsYXN0Q29udGV4dDogbnVsbFxuICAgICAgICB9O1xuXG4gICAgICAgIHN0YXRzLmNvdW50ICs9IDE7XG4gICAgICAgIHN0YXRzLnRvdGFsTXMgKz0gZHVyYXRpb247XG4gICAgICAgIHN0YXRzLm1heE1zID0gTWF0aC5tYXgoc3RhdHMubWF4TXMsIGR1cmF0aW9uKTtcbiAgICAgICAgc3RhdHMubWluTXMgPSBzdGF0cy5taW5NcyA9PT0gbnVsbCA/IGR1cmF0aW9uIDogTWF0aC5taW4oc3RhdHMubWluTXMsIGR1cmF0aW9uKTtcbiAgICAgICAgc3RhdHMubGFzdENvbnRleHQgPSBjb250ZXh0O1xuXG4gICAgICAgIHRoaXMuc3RhdHMuc2V0KGxhYmVsLCBzdGF0cyk7XG5cbiAgICAgICAgY29uc3QgZHVyYXRpb25MYWJlbCA9IGR1cmF0aW9uLnRvRml4ZWQoMik7XG4gICAgICAgIGlmIChkdXJhdGlvbiA+PSB0aGlzLnNsb3dUaHJlc2hvbGQpIHtcbiAgICAgICAgICAgIGNvbnNvbGUud2FybihgW1F1aWNrIFBBUkFdW1BlcmZdICR7bGFiZWx9IHRvb2sgJHtkdXJhdGlvbkxhYmVsfW1zYCwgY29udGV4dCk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBjb25zb2xlLmRlYnVnKGBbUXVpY2sgUEFSQV1bUGVyZl0gJHtsYWJlbH06ICR7ZHVyYXRpb25MYWJlbH1tc2AsIGNvbnRleHQpO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgaW5jcmVtZW50KGxhYmVsKSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8ICFsYWJlbCkge1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgY291bnQgPSAodGhpcy5jb3VudGVycy5nZXQobGFiZWwpIHx8IDApICsgMTtcbiAgICAgICAgdGhpcy5jb3VudGVycy5zZXQobGFiZWwsIGNvdW50KTtcbiAgICAgICAgcmV0dXJuIGNvdW50O1xuICAgIH1cblxuICAgIHN1bW1hcml6ZSgpIHtcbiAgICAgICAgY29uc3Qgc3RhdHMgPSB7fTtcbiAgICAgICAgZm9yIChjb25zdCBbbGFiZWwsIGVudHJ5XSBvZiB0aGlzLnN0YXRzLmVudHJpZXMoKSkge1xuICAgICAgICAgICAgc3RhdHNbbGFiZWxdID0ge1xuICAgICAgICAgICAgICAgIGNvdW50OiBlbnRyeS5jb3VudCxcbiAgICAgICAgICAgICAgICB0b3RhbE1zOiBOdW1iZXIoZW50cnkudG90YWxNcy50b0ZpeGVkKDIpKSxcbiAgICAgICAgICAgICAgICBhdmdNczogZW50cnkuY291bnQgPyBOdW1iZXIoKGVudHJ5LnRvdGFsTXMgLyBlbnRyeS5jb3VudCkudG9GaXhlZCgyKSkgOiAwLFxuICAgICAgICAgICAgICAgIG1heE1zOiBOdW1iZXIoZW50cnkubWF4TXMudG9GaXhlZCgyKSksXG4gICAgICAgICAgICAgICAgbWluTXM6IGVudHJ5Lm1pbk1zID09PSBudWxsID8gbnVsbCA6IE51bWJlcihlbnRyeS5taW5Ncy50b0ZpeGVkKDIpKVxuICAgICAgICAgICAgfTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IGNvdW50ZXJzID0ge307XG4gICAgICAgIGZvciAoY29uc3QgW2xhYmVsLCBjb3VudF0gb2YgdGhpcy5jb3VudGVycy5lbnRyaWVzKCkpIHtcbiAgICAgICAgICAgIGNvdW50ZXJzW2xhYmVsXSA9IGNvdW50O1xuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgIGVuYWJsZWQ6IHRoaXMuZW5hYmxlZCxcbiAgICAgICAgICAgIHNsb3dUaHJlc2hvbGQ6IHRoaXMuc2xvd1RocmVzaG9sZCxcbiAgICAgICAgICAgIHNlc3Npb25TdGFydDogdGhpcy5zZXNzaW9uU3RhcnQsXG4gICAgICAgICAgICBzZXNzaW9uRHVyYXRpb25NczogRGF0ZS5ub3coKSAtIHRoaXMuc2Vzc2lvblN0YXJ0LFxuICAgICAgICAgICAgc3RhdHMsXG4gICAgICAgICAgICBjb3VudGVyc1xuICAgICAgICB9O1xuICAgIH1cblxuICAgIGxvZ1N1bW1hcnkocmVhc29uID0gJ21hbnVhbCcpIHtcbiAgICAgICAgaWYgKCF0aGlzLmVuYWJsZWQpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuaW5mbygnW1F1aWNrIFBBUkFdW1BlcmZdIFByb2ZpbGluZyBkaXNhYmxlZDsgbm8gc3VtbWFyeSB0byBsb2cuJyk7XG4gICAgICAgICAgICByZXR1cm4gbnVsbDtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IHN1bW1hcnkgPSB0aGlzLnN1bW1hcml6ZSgpO1xuICAgICAgICBjb25zb2xlLmdyb3VwKGBbUXVpY2sgUEFSQV1bUGVyZl0gU3VtbWFyeSAoJHtyZWFzb259KWApO1xuICAgICAgICBjb25zb2xlLmluZm8oJ1Nlc3Npb24gZHVyYXRpb24gKG1zKTonLCBzdW1tYXJ5LnNlc3Npb25EdXJhdGlvbk1zKTtcbiAgICAgICAgY29uc29sZS5pbmZvKCdTbG93IHRocmVzaG9sZCAobXMpOicsIHN1bW1hcnkuc2xvd1RocmVzaG9sZCk7XG4gICAgICAgIGNvbnNvbGUuaW5mbygnRXZlbnQgY291bnRlcnM6Jywgc3VtbWFyeS5jb3VudGVycyk7XG4gICAgICAgIGNvbnNvbGUuaW5mbygnVGltaW5nIHN0YXRzOicsIHN1bW1hcnkuc3RhdHMpO1xuICAgICAgICBjb25zb2xlLmdyb3VwRW5kKCk7XG4gICAgICAgIHJldHVybiBzdW1tYXJ5O1xuICAgIH1cbn1cblxubW9kdWxlLmV4cG9ydHMgPSB7IFBlcmZvcm1hbmNlUHJvZmlsZXIgfTtcbiIsICJjb25zdCB7IFBsdWdpbiwgTm90aWNlLCBNb2RhbCwgUGx1Z2luU2V0dGluZ1RhYiwgU2V0dGluZyB9ID0gcmVxdWlyZSgnb2JzaWRpYW4nKTtcbmNvbnN0IHsgUGVyZm9ybWFuY2VQcm9maWxlciB9ID0gcmVxdWlyZSgnLi9wZXJmb3JtYW5jZS1wcm9maWxlcicpO1xuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBERUZBVUxUIFNFVFRJTkdTXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG5cbmNvbnN0IERFRkFVTFRfU0VUVElOR1MgPSB7XG4gICAgZmlyc3RSdW46IHRydWUsXG4gICAgcGFyYUZvbGRlcnM6IHtcbiAgICAgICAgaW5ib3g6IFwiMCAtIElOQk9YXCIsXG4gICAgICAgIHByb2plY3RzOiBcIjEgLSBQUk9KRUNUU1wiLFxuICAgICAgICBhcmVhczogXCIyIC0gQVJFQVNcIixcbiAgICAgICAgcmVzb3VyY2VzOiBcIjMgLSBSRVNPVVJDRVNcIixcbiAgICAgICAgYXJjaGl2ZTogXCI0IC0gQVJDSElWRVwiXG4gICAgfSxcbiAgICB0ZW1wbGF0ZXM6IHtcbiAgICAgICAgYXV0b0RlcGxveU9uU2V0dXA6IHRydWUsXG4gICAgICAgIGJhY2t1cEJlZm9yZU92ZXJ3cml0ZTogdHJ1ZVxuICAgIH0sXG4gICAgdGFnZ2luZzoge1xuICAgICAgICBwcm9wZXJ0eU5hbWU6IFwicGFyYVwiLCAgLy8gTG9ja2VkIC0gbm90IHVzZXItY29uZmlndXJhYmxlXG4gICAgICAgIHBlcnNpc3RTdWJmb2xkZXJUYWdzOiB0cnVlXG4gICAgfSxcbiAgICB0YXNrczoge1xuICAgICAgICBhdXRvQ2FuY2VsT25BcmNoaXZlOiBmYWxzZSwgIC8vIERlZmF1bHQ6IGRpc2FibGVkIGZvciBzYWZldHlcbiAgICAgICAgc2hvd0NhbmNlbGxhdGlvbk5vdGljZXM6IHRydWUgIC8vIFNob3cgZmVlZGJhY2sgd2hlbiBhdXRvLWNhbmNlbGxpbmdcbiAgICB9LFxuICAgIGRpYWdub3N0aWNzOiB7XG4gICAgICAgIHByb2ZpbGluZ0VuYWJsZWQ6IGZhbHNlLFxuICAgICAgICBzbG93T3BlcmF0aW9uVGhyZXNob2xkTXM6IDIwMCxcbiAgICAgICAgbG9nU3VtbWFyeU9uVW5sb2FkOiB0cnVlXG4gICAgfSxcbiAgICBwcm9qZWN0VXBkYXRlczoge1xuICAgICAgICBlbmFibGVkOiBmYWxzZSxcbiAgICAgICAga2FuYmFuRmlsZTogXCIwIC0gSU5CT1gvUHJvamVjdCBEYXNoYm9hcmQubWRcIixcbiAgICAgICAgY29uZmlnczogW11cbiAgICB9XG59O1xuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBERVBFTkRFTkNZIE1BTkFHRVJcbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cblxuY2xhc3MgRGVwZW5kZW5jeU1hbmFnZXIge1xuICAgIGNvbnN0cnVjdG9yKGFwcCkge1xuICAgICAgICB0aGlzLmFwcCA9IGFwcDtcbiAgICAgICAgdGhpcy5yZXF1aXJlZFBsdWdpbnMgPSB7XG4gICAgICAgICAgICAndGVtcGxhdGVyLW9ic2lkaWFuJzoge1xuICAgICAgICAgICAgICAgIG5hbWU6ICdUZW1wbGF0ZXInLFxuICAgICAgICAgICAgICAgIGRlc2NyaXB0aW9uOiAnUmVxdWlyZWQgZm9yIHRlbXBsYXRlIHZhcmlhYmxlIHN1YnN0aXR1dGlvbicsXG4gICAgICAgICAgICAgICAgdXJsOiAnaHR0cHM6Ly9naXRodWIuY29tL1NpbGVudFZvaWQxMy9UZW1wbGF0ZXInXG4gICAgICAgICAgICB9LFxuICAgICAgICAgICAgJ29ic2lkaWFuLXRhc2tzLXBsdWdpbic6IHtcbiAgICAgICAgICAgICAgICBuYW1lOiAnVGFza3MnLFxuICAgICAgICAgICAgICAgIGRlc2NyaXB0aW9uOiAnUmVxdWlyZWQgZm9yIHRhc2sgbWFuYWdlbWVudCcsXG4gICAgICAgICAgICAgICAgdXJsOiAnaHR0cHM6Ly9naXRodWIuY29tL29ic2lkaWFuLXRhc2tzLWdyb3VwL29ic2lkaWFuLXRhc2tzJ1xuICAgICAgICAgICAgfVxuICAgICAgICB9O1xuXG4gICAgICAgIHRoaXMub3B0aW9uYWxQbHVnaW5zID0ge307XG4gICAgfVxuXG4gICAgYXN5bmMgY2hlY2tEZXBlbmRlbmNpZXMoKSB7XG4gICAgICAgIGNvbnN0IG1pc3NpbmcgPSBbXTtcbiAgICAgICAgY29uc3QgaW5zdGFsbGVkID0gW107XG5cbiAgICAgICAgZm9yIChjb25zdCBbcGx1Z2luSWQsIGluZm9dIG9mIE9iamVjdC5lbnRyaWVzKHRoaXMucmVxdWlyZWRQbHVnaW5zKSkge1xuICAgICAgICAgICAgaWYgKHRoaXMuaXNQbHVnaW5FbmFibGVkKHBsdWdpbklkKSkge1xuICAgICAgICAgICAgICAgIGluc3RhbGxlZC5wdXNoKGluZm8ubmFtZSk7XG4gICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIG1pc3NpbmcucHVzaCh7IC4uLmluZm8sIHBsdWdpbklkLCByZXF1aXJlZDogdHJ1ZSB9KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIGZvciAoY29uc3QgW3BsdWdpbklkLCBpbmZvXSBvZiBPYmplY3QuZW50cmllcyh0aGlzLm9wdGlvbmFsUGx1Z2lucykpIHtcbiAgICAgICAgICAgIGlmICh0aGlzLmlzUGx1Z2luRW5hYmxlZChwbHVnaW5JZCkpIHtcbiAgICAgICAgICAgICAgICBpbnN0YWxsZWQucHVzaChpbmZvLm5hbWUpO1xuICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICBtaXNzaW5nLnB1c2goeyAuLi5pbmZvLCBwbHVnaW5JZCwgcmVxdWlyZWQ6IGZhbHNlIH0pO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgIGFsbE1ldDogbWlzc2luZy5maWx0ZXIocCA9PiBwLnJlcXVpcmVkKS5sZW5ndGggPT09IDAsXG4gICAgICAgICAgICBpbnN0YWxsZWQsXG4gICAgICAgICAgICBtaXNzaW5nXG4gICAgICAgIH07XG4gICAgfVxuXG4gICAgaXNQbHVnaW5JbnN0YWxsZWQocGx1Z2luSWQpIHtcbiAgICAgICAgcmV0dXJuIHRoaXMuYXBwLnBsdWdpbnMubWFuaWZlc3RzW3BsdWdpbklkXSAhPT0gdW5kZWZpbmVkO1xuICAgIH1cblxuICAgIGlzUGx1Z2luRW5hYmxlZChwbHVnaW5JZCkge1xuICAgICAgICByZXR1cm4gdGhpcy5hcHAucGx1Z2lucy5lbmFibGVkUGx1Z2lucy5oYXMocGx1Z2luSWQpO1xuICAgIH1cblxuICAgIGFzeW5jIHNob3dEZXBlbmRlbmN5V2FybmluZyhtaXNzaW5nKSB7XG4gICAgICAgIGNvbnN0IG1vZGFsID0gbmV3IERlcGVuZGVuY3lXYXJuaW5nTW9kYWwodGhpcy5hcHAsIG1pc3NpbmcpO1xuICAgICAgICBtb2RhbC5vcGVuKCk7XG4gICAgfVxufVxuXG5jbGFzcyBEZXBlbmRlbmN5V2FybmluZ01vZGFsIGV4dGVuZHMgTW9kYWwge1xuICAgIGNvbnN0cnVjdG9yKGFwcCwgbWlzc2luZykge1xuICAgICAgICBzdXBlcihhcHApO1xuICAgICAgICB0aGlzLm1pc3NpbmcgPSBtaXNzaW5nO1xuICAgIH1cblxuICAgIG9uT3BlbigpIHtcbiAgICAgICAgY29uc3QgeyBjb250ZW50RWwgfSA9IHRoaXM7XG4gICAgICAgIGNvbnRlbnRFbC5lbXB0eSgpO1xuXG4gICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDInLCB7IHRleHQ6ICdQbHVnaW4gRGVwZW5kZW5jaWVzJyB9KTtcblxuICAgICAgICBjb25zdCByZXF1aXJlZCA9IHRoaXMubWlzc2luZy5maWx0ZXIocCA9PiBwLnJlcXVpcmVkKTtcbiAgICAgICAgY29uc3Qgb3B0aW9uYWwgPSB0aGlzLm1pc3NpbmcuZmlsdGVyKHAgPT4gIXAucmVxdWlyZWQpO1xuXG4gICAgICAgIGlmIChyZXF1aXJlZC5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ2gzJywgeyB0ZXh0OiAnUmVxdWlyZWQgUGx1Z2lucyAoTWlzc2luZyknIH0pO1xuICAgICAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgICAgIHRleHQ6ICdUaGVzZSBwbHVnaW5zIGFyZSByZXF1aXJlZCBmb3IgUXVpY2sgUEFSQSB0byBmdW5jdGlvbiBwcm9wZXJseS4nLFxuICAgICAgICAgICAgICAgIGNsczogJ21vZC13YXJuaW5nJ1xuICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgIGNvbnN0IHJlcUxpc3QgPSBjb250ZW50RWwuY3JlYXRlRWwoJ3VsJyk7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IHBsdWdpbiBvZiByZXF1aXJlZCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IGxpID0gcmVxTGlzdC5jcmVhdGVFbCgnbGknKTtcbiAgICAgICAgICAgICAgICBsaS5jcmVhdGVFbCgnc3Ryb25nJywgeyB0ZXh0OiBwbHVnaW4ubmFtZSB9KTtcbiAgICAgICAgICAgICAgICBsaS5hcHBlbmRUZXh0KGA6ICR7cGx1Z2luLmRlc2NyaXB0aW9ufWApO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdicicpO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdhJywgeyB0ZXh0OiAnSW5zdGFsbCcsIGhyZWY6IHBsdWdpbi51cmwgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBpZiAob3B0aW9uYWwubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMycsIHsgdGV4dDogJ09wdGlvbmFsIFBsdWdpbnMgKE1pc3NpbmcpJyB9KTtcbiAgICAgICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgICAgICB0ZXh0OiAnVGhlc2UgcGx1Z2lucyBlbmhhbmNlIFF1aWNrIFBBUkEgYnV0IGFyZSBub3QgcmVxdWlyZWQuJ1xuICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgIGNvbnN0IG9wdExpc3QgPSBjb250ZW50RWwuY3JlYXRlRWwoJ3VsJyk7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IHBsdWdpbiBvZiBvcHRpb25hbCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IGxpID0gb3B0TGlzdC5jcmVhdGVFbCgnbGknKTtcbiAgICAgICAgICAgICAgICBsaS5jcmVhdGVFbCgnc3Ryb25nJywgeyB0ZXh0OiBwbHVnaW4ubmFtZSB9KTtcbiAgICAgICAgICAgICAgICBsaS5hcHBlbmRUZXh0KGA6ICR7cGx1Z2luLmRlc2NyaXB0aW9ufWApO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdicicpO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdhJywgeyB0ZXh0OiAnSW5zdGFsbCcsIGhyZWY6IHBsdWdpbi51cmwgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBpZiAodGhpcy5taXNzaW5nLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywgeyB0ZXh0OiAnQWxsIGRlcGVuZGVuY2llcyBhcmUgaW5zdGFsbGVkIScgfSk7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBidXR0b25Db250YWluZXIgPSBjb250ZW50RWwuY3JlYXRlRWwoJ2RpdicsIHsgY2xzOiAnbW9kYWwtYnV0dG9uLWNvbnRhaW5lcicgfSk7XG4gICAgICAgIGNvbnN0IGNsb3NlQnV0dG9uID0gYnV0dG9uQ29udGFpbmVyLmNyZWF0ZUVsKCdidXR0b24nLCB7IHRleHQ6ICdDbG9zZScgfSk7XG4gICAgICAgIGNsb3NlQnV0dG9uLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4gdGhpcy5jbG9zZSgpKTtcbiAgICB9XG5cbiAgICBvbkNsb3NlKCkge1xuICAgICAgICBjb25zdCB7IGNvbnRlbnRFbCB9ID0gdGhpcztcbiAgICAgICAgY29udGVudEVsLmVtcHR5KCk7XG4gICAgfVxufVxuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBQUk9WSVNJT05JTkcgTUFOQUdFUlxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuXG5jbGFzcyBQcm92aXNpb25pbmdNYW5hZ2VyIHtcbiAgICBjb25zdHJ1Y3RvcihhcHAsIHNldHRpbmdzKSB7XG4gICAgICAgIHRoaXMuYXBwID0gYXBwO1xuICAgICAgICB0aGlzLnNldHRpbmdzID0gc2V0dGluZ3M7XG4gICAgfVxuXG4gICAgYXN5bmMgZGV0ZWN0RXhpc3RpbmdTdHJ1Y3R1cmUoKSB7XG4gICAgICAgIGNvbnN0IGRldGVjdGVkID0ge307XG4gICAgICAgIGNvbnN0IGZvbGRlcnMgPSB0aGlzLmFwcC52YXVsdC5nZXRBbGxMb2FkZWRGaWxlcygpXG4gICAgICAgICAgICAuZmlsdGVyKGYgPT4gZi5jaGlsZHJlbiAhPT0gdW5kZWZpbmVkKTsgLy8gT25seSBmb2xkZXJzXG5cbiAgICAgICAgZm9yIChjb25zdCBbbG9jYXRpb24sIGZvbGRlck5hbWVdIG9mIE9iamVjdC5lbnRyaWVzKHRoaXMuc2V0dGluZ3MucGFyYUZvbGRlcnMpKSB7XG4gICAgICAgICAgICBjb25zdCBleGlzdHMgPSBmb2xkZXJzLnNvbWUoZiA9PiBmLnBhdGggPT09IGZvbGRlck5hbWUpO1xuICAgICAgICAgICAgZGV0ZWN0ZWRbbG9jYXRpb25dID0geyBleGlzdHMsIHBhdGg6IGZvbGRlck5hbWUgfTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiBkZXRlY3RlZDtcbiAgICB9XG5cbiAgICBhc3luYyBwcm92aXNpb25Gb2xkZXJzKGNyZWF0ZU1pc3NpbmdPbmx5ID0gdHJ1ZSkge1xuICAgICAgICBjb25zdCBzdHJ1Y3R1cmUgPSBhd2FpdCB0aGlzLmRldGVjdEV4aXN0aW5nU3RydWN0dXJlKCk7XG4gICAgICAgIGNvbnN0IGNyZWF0ZWQgPSBbXTtcbiAgICAgICAgY29uc3Qgc2tpcHBlZCA9IFtdO1xuXG4gICAgICAgIGZvciAoY29uc3QgW2xvY2F0aW9uLCBpbmZvXSBvZiBPYmplY3QuZW50cmllcyhzdHJ1Y3R1cmUpKSB7XG4gICAgICAgICAgICBpZiAoaW5mby5leGlzdHMgJiYgY3JlYXRlTWlzc2luZ09ubHkpIHtcbiAgICAgICAgICAgICAgICBza2lwcGVkLnB1c2goaW5mby5wYXRoKTtcbiAgICAgICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC52YXVsdC5jcmVhdGVGb2xkZXIoaW5mby5wYXRoKTtcbiAgICAgICAgICAgICAgICBjcmVhdGVkLnB1c2goaW5mby5wYXRoKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICAgICAgaWYgKGVycm9yLm1lc3NhZ2UuaW5jbHVkZXMoJ2FscmVhZHkgZXhpc3RzJykpIHtcbiAgICAgICAgICAgICAgICAgICAgc2tpcHBlZC5wdXNoKGluZm8ucGF0aCk7XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcihgRmFpbGVkIHRvIGNyZWF0ZSBmb2xkZXIgJHtpbmZvLnBhdGh9OmAsIGVycm9yKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4geyBjcmVhdGVkLCBza2lwcGVkIH07XG4gICAgfVxuXG4gICAgYXN5bmMgcnVuU2V0dXBXaXphcmQoKSB7XG4gICAgICAgIGNvbnN0IG1vZGFsID0gbmV3IFNldHVwV2l6YXJkTW9kYWwodGhpcy5hcHAsIHRoaXMpO1xuICAgICAgICBtb2RhbC5vcGVuKCk7XG4gICAgfVxufVxuXG5jbGFzcyBTZXR1cFdpemFyZE1vZGFsIGV4dGVuZHMgTW9kYWwge1xuICAgIGNvbnN0cnVjdG9yKGFwcCwgcHJvdmlzaW9uaW5nTWFuYWdlcikge1xuICAgICAgICBzdXBlcihhcHApO1xuICAgICAgICB0aGlzLnByb3Zpc2lvbmluZ01hbmFnZXIgPSBwcm92aXNpb25pbmdNYW5hZ2VyO1xuICAgICAgICB0aGlzLnN0ZXAgPSAxO1xuICAgICAgICB0aGlzLnRvdGFsU3RlcHMgPSAzO1xuICAgIH1cblxuICAgIG9uT3BlbigpIHtcbiAgICAgICAgdGhpcy5yZW5kZXJTdGVwKCk7XG4gICAgfVxuXG4gICAgcmVuZGVyU3RlcCgpIHtcbiAgICAgICAgY29uc3QgeyBjb250ZW50RWwgfSA9IHRoaXM7XG4gICAgICAgIGNvbnRlbnRFbC5lbXB0eSgpO1xuXG4gICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDInLCB7IHRleHQ6IGBRdWljayBQQVJBIFNldHVwIChTdGVwICR7dGhpcy5zdGVwfS8ke3RoaXMudG90YWxTdGVwc30pYCB9KTtcblxuICAgICAgICBzd2l0Y2ggKHRoaXMuc3RlcCkge1xuICAgICAgICAgICAgY2FzZSAxOlxuICAgICAgICAgICAgICAgIHRoaXMucmVuZGVyV2VsY29tZVN0ZXAoY29udGVudEVsKTtcbiAgICAgICAgICAgICAgICBicmVhaztcbiAgICAgICAgICAgIGNhc2UgMjpcbiAgICAgICAgICAgICAgICB0aGlzLnJlbmRlckZvbGRlclN0ZXAoY29udGVudEVsKTtcbiAgICAgICAgICAgICAgICBicmVhaztcbiAgICAgICAgICAgIGNhc2UgMzpcbiAgICAgICAgICAgICAgICB0aGlzLnJlbmRlckNvbmZpcm1TdGVwKGNvbnRlbnRFbCk7XG4gICAgICAgICAgICAgICAgYnJlYWs7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICByZW5kZXJXZWxjb21lU3RlcChjb250ZW50RWwpIHtcbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywgeyB0ZXh0OiAnV2VsY29tZSB0byBRdWljayBQQVJBISBUaGlzIHdpemFyZCB3aWxsIGhlbHAgeW91IHNldCB1cCB5b3VyIHZhdWx0IHdpdGggdGhlIFBBUkEgbWV0aG9kLicgfSk7XG5cbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMycsIHsgdGV4dDogJ1doYXQgaXMgUEFSQT8nIH0pO1xuICAgICAgICBjb25zdCBsaXN0ID0gY29udGVudEVsLmNyZWF0ZUVsKCd1bCcpO1xuICAgICAgICBsaXN0LmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogJ1Byb2plY3RzOiBBY3RpdmUgd29yayB3aXRoIGRlYWRsaW5lcycgfSk7XG4gICAgICAgIGxpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnQXJlYXM6IE9uZ29pbmcgcmVzcG9uc2liaWxpdGllcycgfSk7XG4gICAgICAgIGxpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnUmVzb3VyY2VzOiBSZWZlcmVuY2UgbWF0ZXJpYWxzJyB9KTtcbiAgICAgICAgbGlzdC5jcmVhdGVFbCgnbGknLCB7IHRleHQ6ICdBcmNoaXZlOiBDb21wbGV0ZWQgb3IgaW5hY3RpdmUgaXRlbXMnIH0pO1xuXG4gICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgncCcsIHsgdGV4dDogJ1RoaXMgd2l6YXJkIHdpbGw6JyB9KTtcbiAgICAgICAgY29uc3Qgc2V0dXBMaXN0ID0gY29udGVudEVsLmNyZWF0ZUVsKCdvbCcpO1xuICAgICAgICBzZXR1cExpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnQ3JlYXRlIFBBUkEgZm9sZGVyIHN0cnVjdHVyZScgfSk7XG4gICAgICAgIHNldHVwTGlzdC5jcmVhdGVFbCgnbGknLCB7IHRleHQ6ICdEZXBsb3kgbm90ZSB0ZW1wbGF0ZXMnIH0pO1xuICAgICAgICBzZXR1cExpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnQ29uZmlndXJlIGF1dG9tYXRpYyB0YWdnaW5nJyB9KTtcblxuICAgICAgICB0aGlzLnJlbmRlckJ1dHRvbnMoY29udGVudEVsLCBmYWxzZSwgdHJ1ZSk7XG4gICAgfVxuXG4gICAgYXN5bmMgcmVuZGVyRm9sZGVyU3RlcChjb250ZW50RWwpIHtcbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywgeyB0ZXh0OiAnQ2hlY2tpbmcgZXhpc3RpbmcgZm9sZGVyIHN0cnVjdHVyZS4uLicgfSk7XG5cbiAgICAgICAgY29uc3Qgc3RydWN0dXJlID0gYXdhaXQgdGhpcy5wcm92aXNpb25pbmdNYW5hZ2VyLmRldGVjdEV4aXN0aW5nU3RydWN0dXJlKCk7XG5cbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMycsIHsgdGV4dDogJ1BBUkEgRm9sZGVycycgfSk7XG4gICAgICAgIGNvbnN0IHRhYmxlID0gY29udGVudEVsLmNyZWF0ZUVsKCd0YWJsZScsIHsgY2xzOiAncGFyYS1mb2xkZXJzLXRhYmxlJyB9KTtcblxuICAgICAgICBjb25zdCBoZWFkZXIgPSB0YWJsZS5jcmVhdGVFbCgndHInKTtcbiAgICAgICAgaGVhZGVyLmNyZWF0ZUVsKCd0aCcsIHsgdGV4dDogJ0xvY2F0aW9uJyB9KTtcbiAgICAgICAgaGVhZGVyLmNyZWF0ZUVsKCd0aCcsIHsgdGV4dDogJ0ZvbGRlciBQYXRoJyB9KTtcbiAgICAgICAgaGVhZGVyLmNyZWF0ZUVsKCd0aCcsIHsgdGV4dDogJ1N0YXR1cycgfSk7XG5cbiAgICAgICAgZm9yIChjb25zdCBbbG9jYXRpb24sIGluZm9dIG9mIE9iamVjdC5lbnRyaWVzKHN0cnVjdHVyZSkpIHtcbiAgICAgICAgICAgIGNvbnN0IHJvdyA9IHRhYmxlLmNyZWF0ZUVsKCd0cicpO1xuICAgICAgICAgICAgcm93LmNyZWF0ZUVsKCd0ZCcsIHsgdGV4dDogbG9jYXRpb24uY2hhckF0KDApLnRvVXBwZXJDYXNlKCkgKyBsb2NhdGlvbi5zbGljZSgxKSB9KTtcbiAgICAgICAgICAgIHJvdy5jcmVhdGVFbCgndGQnLCB7IHRleHQ6IGluZm8ucGF0aCB9KTtcbiAgICAgICAgICAgIGNvbnN0IHN0YXR1c0NlbGwgPSByb3cuY3JlYXRlRWwoJ3RkJyk7XG4gICAgICAgICAgICBzdGF0dXNDZWxsLmNyZWF0ZUVsKCdzcGFuJywge1xuICAgICAgICAgICAgICAgIHRleHQ6IGluZm8uZXhpc3RzID8gJ0V4aXN0cycgOiAnV2lsbCBjcmVhdGUnLFxuICAgICAgICAgICAgICAgIGNsczogaW5mby5leGlzdHMgPyAncGFyYS1leGlzdHMnIDogJ3BhcmEtY3JlYXRlJ1xuICAgICAgICAgICAgfSk7XG4gICAgICAgIH1cblxuICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnRXhpc3RpbmcgZm9sZGVycyB3aWxsIG5vdCBiZSBtb2RpZmllZC4gT25seSBtaXNzaW5nIGZvbGRlcnMgd2lsbCBiZSBjcmVhdGVkLicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMucmVuZGVyQnV0dG9ucyhjb250ZW50RWwsIHRydWUsIHRydWUpO1xuICAgIH1cblxuICAgIGFzeW5jIHJlbmRlckNvbmZpcm1TdGVwKGNvbnRlbnRFbCkge1xuICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ3AnLCB7IHRleHQ6ICdDcmVhdGluZyBmb2xkZXJzLi4uJyB9KTtcblxuICAgICAgICBjb25zdCByZXN1bHQgPSBhd2FpdCB0aGlzLnByb3Zpc2lvbmluZ01hbmFnZXIucHJvdmlzaW9uRm9sZGVycyh0cnVlKTtcblxuICAgICAgICBjb250ZW50RWwuZW1wdHkoKTtcbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMicsIHsgdGV4dDogJ1NldHVwIENvbXBsZXRlIScgfSk7XG5cbiAgICAgICAgaWYgKHJlc3VsdC5jcmVhdGVkLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDMnLCB7IHRleHQ6ICdDcmVhdGVkIEZvbGRlcnMnIH0pO1xuICAgICAgICAgICAgY29uc3QgY3JlYXRlZExpc3QgPSBjb250ZW50RWwuY3JlYXRlRWwoJ3VsJyk7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IGZvbGRlciBvZiByZXN1bHQuY3JlYXRlZCkge1xuICAgICAgICAgICAgICAgIGNyZWF0ZWRMaXN0LmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogZm9sZGVyIH0pO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgaWYgKHJlc3VsdC5za2lwcGVkLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDMnLCB7IHRleHQ6ICdFeGlzdGluZyBGb2xkZXJzIChTa2lwcGVkKScgfSk7XG4gICAgICAgICAgICBjb25zdCBza2lwcGVkTGlzdCA9IGNvbnRlbnRFbC5jcmVhdGVFbCgndWwnKTtcbiAgICAgICAgICAgIGZvciAoY29uc3QgZm9sZGVyIG9mIHJlc3VsdC5za2lwcGVkKSB7XG4gICAgICAgICAgICAgICAgc2tpcHBlZExpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiBmb2xkZXIgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ2gzJywgeyB0ZXh0OiAnTmV4dCBTdGVwcycgfSk7XG4gICAgICAgIGNvbnN0IG5leHRTdGVwcyA9IGNvbnRlbnRFbC5jcmVhdGVFbCgnb2wnKTtcbiAgICAgICAgbmV4dFN0ZXBzLmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogJ0luc3RhbGwgVGVtcGxhdGVyIGFuZCBUYXNrcyBwbHVnaW5zIChpZiBub3QgYWxyZWFkeSBpbnN0YWxsZWQpJyB9KTtcbiAgICAgICAgbmV4dFN0ZXBzLmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogJ0RlcGxveSB0ZW1wbGF0ZXMgdXNpbmcgdGhlIFwiRGVwbG95IFBBUkEgdGVtcGxhdGVzXCIgY29tbWFuZCcgfSk7XG4gICAgICAgIG5leHRTdGVwcy5jcmVhdGVFbCgnbGknLCB7IHRleHQ6ICdTdGFydCBjcmVhdGluZyBub3RlcyBpbiB5b3VyIFBBUkEgZm9sZGVycyEnIH0pO1xuXG4gICAgICAgIHRoaXMucmVuZGVyQnV0dG9ucyhjb250ZW50RWwsIGZhbHNlLCBmYWxzZSwgdHJ1ZSk7XG4gICAgfVxuXG4gICAgcmVuZGVyQnV0dG9ucyhjb250ZW50RWwsIHNob3dCYWNrLCBzaG93TmV4dCwgc2hvd0Nsb3NlID0gZmFsc2UpIHtcbiAgICAgICAgY29uc3QgYnV0dG9uQ29udGFpbmVyID0gY29udGVudEVsLmNyZWF0ZUVsKCdkaXYnLCB7IGNsczogJ21vZGFsLWJ1dHRvbi1jb250YWluZXInIH0pO1xuXG4gICAgICAgIGlmIChzaG93QmFjaykge1xuICAgICAgICAgICAgY29uc3QgYmFja0J1dHRvbiA9IGJ1dHRvbkNvbnRhaW5lci5jcmVhdGVFbCgnYnV0dG9uJywgeyB0ZXh0OiAnQmFjaycgfSk7XG4gICAgICAgICAgICBiYWNrQnV0dG9uLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4ge1xuICAgICAgICAgICAgICAgIHRoaXMuc3RlcC0tO1xuICAgICAgICAgICAgICAgIHRoaXMucmVuZGVyU3RlcCgpO1xuICAgICAgICAgICAgfSk7XG4gICAgICAgIH1cblxuICAgICAgICBpZiAoc2hvd05leHQpIHtcbiAgICAgICAgICAgIGNvbnN0IG5leHRCdXR0b24gPSBidXR0b25Db250YWluZXIuY3JlYXRlRWwoJ2J1dHRvbicsIHsgdGV4dDogJ05leHQnLCBjbHM6ICdtb2QtY3RhJyB9KTtcbiAgICAgICAgICAgIG5leHRCdXR0b24uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiB7XG4gICAgICAgICAgICAgICAgdGhpcy5zdGVwKys7XG4gICAgICAgICAgICAgICAgdGhpcy5yZW5kZXJTdGVwKCk7XG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfVxuXG4gICAgICAgIGlmIChzaG93Q2xvc2UpIHtcbiAgICAgICAgICAgIGNvbnN0IGNsb3NlQnV0dG9uID0gYnV0dG9uQ29udGFpbmVyLmNyZWF0ZUVsKCdidXR0b24nLCB7IHRleHQ6ICdDbG9zZScsIGNsczogJ21vZC1jdGEnIH0pO1xuICAgICAgICAgICAgY2xvc2VCdXR0b24uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiB0aGlzLmNsb3NlKCkpO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgY2FuY2VsQnV0dG9uID0gYnV0dG9uQ29udGFpbmVyLmNyZWF0ZUVsKCdidXR0b24nLCB7IHRleHQ6ICdDYW5jZWwnIH0pO1xuICAgICAgICBjYW5jZWxCdXR0b24uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiB0aGlzLmNsb3NlKCkpO1xuICAgIH1cblxuICAgIG9uQ2xvc2UoKSB7XG4gICAgICAgIGNvbnN0IHsgY29udGVudEVsIH0gPSB0aGlzO1xuICAgICAgICBjb250ZW50RWwuZW1wdHkoKTtcbiAgICB9XG59XG5cbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cbi8vIFRBR0dJTkcgTUFOQUdFUlxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuXG4vKipcbiAqIFdvcmsgb3V0IHdoaWNoIHBsdWdpbi1vd25lZCBmcm9udG1hdHRlciBrZXlzIG5lZWQgdG8gY2hhbmdlIGZvciBhIG5vdGUuXG4gKiBQdXJlOiByZWFkcyBgY3VycmVudGAsIG5ldmVyIG11dGF0ZXMgaXQuIFJldHVybnMgb25seSB0aGUga2V5cyB3aG9zZSB2YWx1ZXNcbiAqIGRpZmZlciwgb3IgbnVsbCB3aGVuIHRoZSBub3RlIGFscmVhZHkgbWF0Y2hlcyAoY29udHJhY3QgY2xhdXNlIEcxNCkuXG4gKi9cbmZ1bmN0aW9uIHBsYW5QYXJhRnJvbnRtYXR0ZXIoY3VycmVudCwgeyBwcm9wZXJ0eU5hbWUsIHBhcmFMb2NhdGlvbiwgc3ViZm9sZGVyVGFncywgYXJjaGl2ZURhdGUsIGNyZWF0ZWREYXRlIH0pIHtcbiAgICBjb25zdCByYXdUYWdzID0gQXJyYXkuaXNBcnJheShjdXJyZW50LnRhZ3MpXG4gICAgICAgID8gY3VycmVudC50YWdzLm1hcCh0YWcgPT4gdGFnLnRvU3RyaW5nKCkpXG4gICAgICAgIDogY3VycmVudC50YWdzXG4gICAgICAgICAgICA/IFtjdXJyZW50LnRhZ3MudG9TdHJpbmcoKV1cbiAgICAgICAgICAgIDogW107XG5cbiAgICAvLyBEcm9wIG9sZCBwYXJhLyogdGFncyBhbmQgdGFncyB0aGUgcGx1Z2luIG1hbmFnZXMsIGtlZXAgZXZlcnl0aGluZyBlbHNlXG4gICAgLy8gKGluY2x1ZGluZyBjb250ZXh0IHRhZ3MgZnJvbSBlYXJsaWVyIGxvY2F0aW9ucylcbiAgICBjb25zdCBrZXB0VGFncyA9IHJhd1RhZ3MuZmlsdGVyKHRhZyA9PiB7XG4gICAgICAgIGNvbnN0IGxvd2VyID0gdGFnLnRvTG93ZXJDYXNlKCk7XG4gICAgICAgIHJldHVybiAhdGFnLnN0YXJ0c1dpdGgoJ3BhcmEvJykgJiZcbiAgICAgICAgICAgIGxvd2VyICE9PSAndGVtcGxhdGVzJyAmJlxuICAgICAgICAgICAgbG93ZXIgIT09ICd0ZW1wbGF0ZScgJiZcbiAgICAgICAgICAgIGxvd2VyICE9PSAncmVzb3VyY2VzJyAmJlxuICAgICAgICAgICAgbG93ZXIgIT09ICdhbGwnO1xuICAgIH0pO1xuICAgIGNvbnN0IG5leHRUYWdzID0gQXJyYXkuZnJvbShuZXcgU2V0KGtlcHRUYWdzKSk7XG4gICAgZm9yIChjb25zdCBzdWJmb2xkZXJUYWcgb2Ygc3ViZm9sZGVyVGFncykge1xuICAgICAgICBpZiAoIW5leHRUYWdzLmluY2x1ZGVzKHN1YmZvbGRlclRhZykpIG5leHRUYWdzLnB1c2goc3ViZm9sZGVyVGFnKTtcbiAgICB9XG5cbiAgICBjb25zdCBkZXNpcmVkID0geyB0YWdzOiBbJ2FsbCcsIC4uLm5leHRUYWdzXSwgW3Byb3BlcnR5TmFtZV06IHBhcmFMb2NhdGlvbiB9O1xuICAgIGlmIChhcmNoaXZlRGF0ZSAmJiAhY3VycmVudC5hcmNoaXZlZCkgZGVzaXJlZC5hcmNoaXZlZCA9IGFyY2hpdmVEYXRlO1xuICAgIGlmICghY3VycmVudC5jcmVhdGVkICYmIGNyZWF0ZWREYXRlKSBkZXNpcmVkLmNyZWF0ZWQgPSBjcmVhdGVkRGF0ZTtcblxuICAgIGNvbnN0IGNoYW5nZXMgPSB7fTtcbiAgICBmb3IgKGNvbnN0IFtrZXksIHZhbHVlXSBvZiBPYmplY3QuZW50cmllcyhkZXNpcmVkKSkge1xuICAgICAgICBpZiAoSlNPTi5zdHJpbmdpZnkoY3VycmVudFtrZXldKSAhPT0gSlNPTi5zdHJpbmdpZnkodmFsdWUpKSBjaGFuZ2VzW2tleV0gPSB2YWx1ZTtcbiAgICB9XG4gICAgcmV0dXJuIE9iamVjdC5rZXlzKGNoYW5nZXMpLmxlbmd0aCA/IGNoYW5nZXMgOiBudWxsO1xufVxuXG5jbGFzcyBUYWdnaW5nTWFuYWdlciB7XG4gICAgY29uc3RydWN0b3IoYXBwLCBzZXR0aW5ncywgcHJvZmlsZXIpIHtcbiAgICAgICAgdGhpcy5hcHAgPSBhcHA7XG4gICAgICAgIHRoaXMuc2V0dGluZ3MgPSBzZXR0aW5ncztcbiAgICAgICAgdGhpcy5wcm9maWxlciA9IHByb2ZpbGVyO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIERldGVybWluZSBQQVJBIGxvY2F0aW9uIGFuZCBzdWJmb2xkZXIgdGFnKHMpIGJhc2VkIG9uIGZpbGUgcGF0aFxuICAgICAqXG4gICAgICogTG9naWM6XG4gICAgICogLSBQQVJBIGxvY2F0aW9uIGlzIHN0b3JlZCBhcyBhIHByb3BlcnR5IChlLmcuLCBwYXJhOiBcInByb2plY3RzXCIpXG4gICAgICogLSBTdWJmb2xkZXIgdGFncyBhcmUgYXBwbGllZCBzZXBhcmF0ZWx5IGFuZCBwZXJzaXN0IGFjcm9zcyBtb3Zlc1xuICAgICAqIC0gRXhhbXBsZTogXCIxIC0gUHJvamVjdHMvUEJTV0kvU29tZSBQcm9qZWN0Lm1kXCJcbiAgICAgKiAgIFJlc3VsdHMgaW46IHBhcmEgcHJvcGVydHkgPSBcInByb2plY3RzXCIsIHRhZ3MgaW5jbHVkZSBcInBic3dpXCJcbiAgICAgKi9cbiAgICBnZXRUYWdzRnJvbVBhdGgoZmlsZVBhdGgpIHtcbiAgICAgICAgbGV0IHBhcmFMb2NhdGlvbiA9IG51bGw7XG4gICAgICAgIGNvbnN0IHN1YmZvbGRlclRhZ3MgPSBbXTtcblxuICAgICAgICAvLyBGaW5kIG1hdGNoaW5nIFBBUkEgcm9vdCBmb2xkZXIgKGNhc2UtaW5zZW5zaXRpdmUpXG4gICAgICAgIGZvciAoY29uc3QgW2xvY2F0aW9uLCBmb2xkZXJOYW1lXSBvZiBPYmplY3QuZW50cmllcyh0aGlzLnNldHRpbmdzLnBhcmFGb2xkZXJzKSkge1xuICAgICAgICAgICAgY29uc3QgbG93ZXJGaWxlUGF0aCA9IGZpbGVQYXRoLnRvTG93ZXJDYXNlKCk7XG4gICAgICAgICAgICBjb25zdCBsb3dlckZvbGRlck5hbWUgPSBmb2xkZXJOYW1lLnRvTG93ZXJDYXNlKCk7XG5cbiAgICAgICAgICAgIGlmIChsb3dlckZpbGVQYXRoLnN0YXJ0c1dpdGgobG93ZXJGb2xkZXJOYW1lICsgJy8nKSB8fCBsb3dlckZpbGVQYXRoID09PSBsb3dlckZvbGRlck5hbWUpIHtcbiAgICAgICAgICAgICAgICBwYXJhTG9jYXRpb24gPSBsb2NhdGlvbjtcblxuICAgICAgICAgICAgICAgIC8vIEV4dHJhY3Qgc3ViZm9sZGVyIHBhdGggYWZ0ZXIgdGhlIFBBUkEgcm9vdCAodXNlIG9yaWdpbmFsIGNhc2UgZm9yIGV4dHJhY3Rpb24pXG4gICAgICAgICAgICAgICAgY29uc3QgcmVtYWluaW5nUGF0aCA9IGZpbGVQYXRoLnN1YnN0cmluZyhmb2xkZXJOYW1lLmxlbmd0aCArIDEpO1xuICAgICAgICAgICAgICAgIGNvbnN0IHBhdGhQYXJ0cyA9IHJlbWFpbmluZ1BhdGguc3BsaXQoJy8nKTtcblxuICAgICAgICAgICAgICAgIC8vIElmIHRoZXJlIGFyZSBzdWJmb2xkZXJzIChub3QganVzdCB0aGUgZmlsZW5hbWUpLCBhZGQgdGhlbSBhcyB0YWdzXG4gICAgICAgICAgICAgICAgaWYgKHBhdGhQYXJ0cy5sZW5ndGggPiAxKSB7XG4gICAgICAgICAgICAgICAgICAgIC8vIEZpcnN0IHN1YmZvbGRlciBiZWNvbWVzIGEgdGFnIChsb3dlcmNhc2UsIG5vIHNwYWNlcylcbiAgICAgICAgICAgICAgICAgICAgY29uc3Qgc3ViZm9sZGVyID0gcGF0aFBhcnRzWzBdO1xuICAgICAgICAgICAgICAgICAgICBpZiAoc3ViZm9sZGVyKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAvLyBDb252ZXJ0IHRvIGxvd2VyY2FzZSBrZWJhYi1jYXNlXG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBzdWJmb2xkZXJUYWcgPSBzdWJmb2xkZXJcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAudG9Mb3dlckNhc2UoKVxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIC5yZXBsYWNlKC9cXHMrL2csICctJylcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAucmVwbGFjZSgvW15hLXowLTlcXC1dL2csICcnKTtcblxuICAgICAgICAgICAgICAgICAgICAgICAgaWYgKHN1YmZvbGRlclRhZykge1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIHN1YmZvbGRlclRhZ3MucHVzaChzdWJmb2xkZXJUYWcpO1xuICAgICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgYnJlYWs7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4geyBwYXJhTG9jYXRpb24sIHN1YmZvbGRlclRhZ3MgfTtcbiAgICB9XG5cbiAgICBhc3luYyB1cGRhdGVQYXJhVGFncyhmaWxlKSB7XG4gICAgICAgIGlmICghZmlsZSkgcmV0dXJuO1xuXG4gICAgICAgIGNvbnN0IGZpbGVQYXRoID0gZmlsZS5wYXRoO1xuICAgICAgICBjb25zdCB0aW1lciA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCd0YWdnaW5nOnVwZGF0ZScpO1xuICAgICAgICBjb25zdCBjb250ZXh0ID0geyBwYXRoOiBmaWxlUGF0aCB9O1xuXG4gICAgICAgIC8vIFNraXAgZmlsZXMgaW4gVEVNUExBVEVTIGZvbGRlciAtIHRlbXBsYXRlcyBzaG91bGRuJ3QgZ2V0IFBBUkEgcHJvcGVydGllc1xuICAgICAgICBpZiAoZmlsZVBhdGguaW5jbHVkZXMoJy9URU1QTEFURVMvJykgfHwgZmlsZVBhdGguc3RhcnRzV2l0aCgnVEVNUExBVEVTLycpKSB7XG4gICAgICAgICAgICBpZiAodGhpcy5zZXR0aW5ncy5kaWFnbm9zdGljcy5wcm9maWxpbmdFbmFibGVkKSB7IGNvbnNvbGUubG9nKCdRdWljayBQQVJBOiBTa2lwcGluZyB0ZW1wbGF0ZSBmaWxlOicsIGZpbGVQYXRoKTsgfVxuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uaW5jcmVtZW50KCd0YWdnaW5nOnNraXA6dGVtcGxhdGVzJyk7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHsgLi4uY29udGV4dCwgcmVhc29uOiAndGVtcGxhdGUnIH0pO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgLy8gRGV0ZXJtaW5lIFBBUkEgbG9jYXRpb24gYW5kIHN1YmZvbGRlciB0YWdzXG4gICAgICAgIGNvbnN0IHsgcGFyYUxvY2F0aW9uLCBzdWJmb2xkZXJUYWdzIH0gPSB0aGlzLmdldFRhZ3NGcm9tUGF0aChmaWxlUGF0aCk7XG5cbiAgICAgICAgLy8gSWYgZmlsZSBpcyBub3QgaW4gYSBQQVJBIGZvbGRlciwgc2tpcFxuICAgICAgICBpZiAoIXBhcmFMb2NhdGlvbikge1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uaW5jcmVtZW50KCd0YWdnaW5nOnNraXA6bm9uLXBhcmEnKTtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZCh0aW1lciwgeyAuLi5jb250ZXh0LCByZWFzb246ICdvdXRzaWRlLXBhcmEnIH0pO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgbGV0IGNyZWF0ZWREYXRlID0gbnVsbDtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIC8vIFVzZSBjYWNoZWQgc3RhdCBmaXJzdDsgZmFsbCBiYWNrIHRvIGFkYXB0ZXIuc3RhdCB3aGljaCBpcyBhc3luY1xuICAgICAgICAgICAgY29uc3Qgc3RhdCA9IGZpbGUuc3RhdCA/PyBhd2FpdCB0aGlzLmFwcC52YXVsdC5hZGFwdGVyLnN0YXQoZmlsZS5wYXRoKTtcbiAgICAgICAgICAgIGlmIChzdGF0Py5jdGltZSkge1xuICAgICAgICAgICAgICAgIGNyZWF0ZWREYXRlID0gbmV3IERhdGUoc3RhdC5jdGltZSkudG9JU09TdHJpbmcoKS5zcGxpdCgnVCcpWzBdO1xuICAgICAgICAgICAgfVxuICAgICAgICB9IGNhdGNoIChzdGF0RXJyb3IpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ1F1aWNrIFBBUkE6IEZhaWxlZCB0byByZWFkIGZpbGUgc3RhdCBkYXRhJywgc3RhdEVycm9yKTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IGFyY2hpdmVEYXRlID0gcGFyYUxvY2F0aW9uID09PSAnYXJjaGl2ZSdcbiAgICAgICAgICAgID8gbmV3IERhdGUoKS50b0lTT1N0cmluZygpLnNwbGl0KCdUJylbMF1cbiAgICAgICAgICAgIDogbnVsbDtcblxuICAgICAgICBjb25zdCBwbGFuID0ge1xuICAgICAgICAgICAgcHJvcGVydHlOYW1lOiB0aGlzLnNldHRpbmdzLnRhZ2dpbmcucHJvcGVydHlOYW1lIHx8ICdwYXJhJyxcbiAgICAgICAgICAgIHBhcmFMb2NhdGlvbixcbiAgICAgICAgICAgIHN1YmZvbGRlclRhZ3M6IHRoaXMuc2V0dGluZ3MudGFnZ2luZy5wZXJzaXN0U3ViZm9sZGVyVGFncyA/IHN1YmZvbGRlclRhZ3MgOiBbXSxcbiAgICAgICAgICAgIGFyY2hpdmVEYXRlLFxuICAgICAgICAgICAgY3JlYXRlZERhdGVcbiAgICAgICAgfTtcblxuICAgICAgICAvLyBHMTQ6IHdyaXRlIG9ubHkgd2hlbiBhIHBsdWdpbi1vd25lZCB2YWx1ZSB3b3VsZCBjaGFuZ2UsIHNvIG5vdGVzIHRoYXRcbiAgICAgICAgLy8gYWxyZWFkeSBtYXRjaCB0aGVpciBmb2xkZXIgKGUuZy4gYSBwcmUtd3JpdHRlbiBidWxrIG1vdmUpIGFyZSBsZWZ0IGFsb25lLlxuICAgICAgICAvLyBUaGUgY2FjaGUgY2FuIGxhZyBhbiBlZGl0IG1hZGUgaW4gdGhlIHNhbWUgaW5zdGFudDsgYSBza2lwIGl0IGNhdXNlcyBpc1xuICAgICAgICAvLyBsZWZ0IGZvciB0aGUgcmVjb25jaWxlIGNvbW1hbmQgKEcxNSkgcmF0aGVyIHRoYW4gcmUtcmVhZGluZyBldmVyeSBmaWxlLlxuICAgICAgICAvLyBObyBjYWNoZSBlbnRyeSB5ZXQgZmFsbHMgdGhyb3VnaCB0byBhIHdyaXRlLlxuICAgICAgICBjb25zdCBjYWNoZWQgPSB0aGlzLmFwcC5tZXRhZGF0YUNhY2hlPy5nZXRGaWxlQ2FjaGUoZmlsZSk/LmZyb250bWF0dGVyO1xuICAgICAgICBpZiAoY2FjaGVkICYmICFwbGFuUGFyYUZyb250bWF0dGVyKGNhY2hlZCwgcGxhbikpIHtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmluY3JlbWVudCgndGFnZ2luZzpza2lwOnVuY2hhbmdlZCcpO1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKHRpbWVyLCB7IC4uLmNvbnRleHQsIHJlYXNvbjogJ3VuY2hhbmdlZCcgfSk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cblxuICAgICAgICB0cnkge1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5hcHAuZmlsZU1hbmFnZXIucHJvY2Vzc0Zyb250TWF0dGVyKGZpbGUsIChmcm9udG1hdHRlcikgPT4ge1xuICAgICAgICAgICAgICAgIE9iamVjdC5hc3NpZ24oZnJvbnRtYXR0ZXIsIHBsYW5QYXJhRnJvbnRtYXR0ZXIoZnJvbnRtYXR0ZXIsIHBsYW4pKTtcbiAgICAgICAgICAgIH0pO1xuXG4gICAgICAgICAgICAvLyBPbmx5IGxvZyBpbiB2ZXJib3NlIG1vZGUgb3Igd2hlbiBwcm9maWxpbmdcbiAgICAgICAgICAgIGlmICh0aGlzLnByb2ZpbGVyPy5pc0VuYWJsZWQoKSB8fCB0aGlzLnNldHRpbmdzLmRlYnVnPy52ZXJib3NlTG9nZ2luZykge1xuICAgICAgICAgICAgICAgIGNvbnNvbGUubG9nKGBRdWljayBQQVJBOiBVcGRhdGVkIHRhZ3MgZm9yICR7ZmlsZS5uYW1lfSAtIFBBUkE6ICR7cGFyYUxvY2F0aW9ufSwgU3ViZm9sZGVyczogJHtzdWJmb2xkZXJUYWdzLmpvaW4oJywgJyl9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5pbmNyZW1lbnQoJ3RhZ2dpbmc6dXBkYXRlZCcpO1xuICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcignRXJyb3IgdXBkYXRpbmcgUEFSQSB0YWdzOicsIGVycm9yKTtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmluY3JlbWVudCgndGFnZ2luZzplcnJvcnMnKTtcbiAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZCh0aW1lciwgeyAuLi5jb250ZXh0LCBwYXJhTG9jYXRpb24gfSk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICBhc3luYyBidWxrVXBkYXRlVGFncyhwcmV2aWV3ID0gdHJ1ZSkge1xuICAgICAgICBjb25zdCBmaWxlcyA9IHRoaXMuYXBwLnZhdWx0LmdldE1hcmtkb3duRmlsZXMoKTtcbiAgICAgICAgY29uc3QgdGltZXIgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgndGFnZ2luZzpidWxrLXVwZGF0ZScpO1xuICAgICAgICBsZXQgdXBkYXRlZCA9IDA7XG4gICAgICAgIGxldCBza2lwcGVkID0gMDtcbiAgICAgICAgY29uc3QgZXJyb3JzID0gW107XG5cbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGlmIChwcmV2aWV3KSB7XG4gICAgICAgICAgICAgICAgLy8gVE9ETzogSW1wbGVtZW50IHByZXZpZXcgbW9kZVxuICAgICAgICAgICAgICAgIG5ldyBOb3RpY2UoYFByZXZpZXcgbW9kZSBub3QgeWV0IGltcGxlbWVudGVkLiBXaWxsIHVwZGF0ZSAke2ZpbGVzLmxlbmd0aH0gZmlsZXMuYCk7XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIG5ldyBOb3RpY2UoYFVwZGF0aW5nIFBBUkEgdGFncyBmb3IgJHtmaWxlcy5sZW5ndGh9IGZpbGVzLi4uYCk7XG5cbiAgICAgICAgICAgIC8vIFByb2Nlc3MgZmlsZXMgaW4gYmF0Y2hlcyBmb3IgYmV0dGVyIHBlcmZvcm1hbmNlXG4gICAgICAgICAgICBjb25zdCBCQVRDSF9TSVpFID0gNTA7IC8vIFByb2Nlc3MgNTAgZmlsZXMgY29uY3VycmVudGx5XG4gICAgICAgICAgICBjb25zdCBiYXRjaGVzID0gW107XG5cbiAgICAgICAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgZmlsZXMubGVuZ3RoOyBpICs9IEJBVENIX1NJWkUpIHtcbiAgICAgICAgICAgICAgICBiYXRjaGVzLnB1c2goZmlsZXMuc2xpY2UoaSwgaSArIEJBVENIX1NJWkUpKTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgLy8gUHJvY2VzcyBlYWNoIGJhdGNoXG4gICAgICAgICAgICBmb3IgKGxldCBiYXRjaEluZGV4ID0gMDsgYmF0Y2hJbmRleCA8IGJhdGNoZXMubGVuZ3RoOyBiYXRjaEluZGV4KyspIHtcbiAgICAgICAgICAgICAgICBjb25zdCBiYXRjaCA9IGJhdGNoZXNbYmF0Y2hJbmRleF07XG5cbiAgICAgICAgICAgICAgICAvLyBTaG93IHByb2dyZXNzIGZvciBsYXJnZSBvcGVyYXRpb25zXG4gICAgICAgICAgICAgICAgaWYgKGZpbGVzLmxlbmd0aCA+IDEwMCAmJiBiYXRjaEluZGV4ICUgNSA9PT0gMCkge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBwcm9ncmVzcyA9IE1hdGgucm91bmQoKGJhdGNoSW5kZXggLyBiYXRjaGVzLmxlbmd0aCkgKiAxMDApO1xuICAgICAgICAgICAgICAgICAgICBuZXcgTm90aWNlKGBQcm9ncmVzczogJHtwcm9ncmVzc30lICgke2JhdGNoSW5kZXggKiBCQVRDSF9TSVpFfS8ke2ZpbGVzLmxlbmd0aH0gZmlsZXMpYCwgMjAwMCk7XG4gICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgLy8gUHJvY2VzcyBiYXRjaCBpbiBwYXJhbGxlbFxuICAgICAgICAgICAgICAgIGNvbnN0IHJlc3VsdHMgPSBhd2FpdCBQcm9taXNlLmFsbFNldHRsZWQoXG4gICAgICAgICAgICAgICAgICAgIGJhdGNoLm1hcChhc3luYyAoZmlsZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnVwZGF0ZVBhcmFUYWdzKGZpbGUpO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIHJldHVybiB7IHN1Y2Nlc3M6IHRydWUsIGZpbGU6IGZpbGUubmFtZSB9O1xuICAgICAgICAgICAgICAgICAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICByZXR1cm4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBzdWNjZXNzOiBmYWxzZSxcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgZmlsZTogZmlsZS5uYW1lLFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBlcnJvcjogZXJyb3IubWVzc2FnZVxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIH07XG4gICAgICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIH0pXG4gICAgICAgICAgICAgICAgKTtcblxuICAgICAgICAgICAgICAgIC8vIENvdW50IHJlc3VsdHNcbiAgICAgICAgICAgICAgICBmb3IgKGNvbnN0IHJlc3VsdCBvZiByZXN1bHRzKSB7XG4gICAgICAgICAgICAgICAgICAgIGlmIChyZXN1bHQuc3RhdHVzID09PSAnZnVsZmlsbGVkJyAmJiByZXN1bHQudmFsdWUuc3VjY2Vzcykge1xuICAgICAgICAgICAgICAgICAgICAgICAgdXBkYXRlZCsrO1xuICAgICAgICAgICAgICAgICAgICB9IGVsc2UgaWYgKHJlc3VsdC5zdGF0dXMgPT09ICdmdWxmaWxsZWQnICYmICFyZXN1bHQudmFsdWUuc3VjY2Vzcykge1xuICAgICAgICAgICAgICAgICAgICAgICAgZXJyb3JzLnB1c2gocmVzdWx0LnZhbHVlKTtcbiAgICAgICAgICAgICAgICAgICAgfSBlbHNlIGlmIChyZXN1bHQuc3RhdHVzID09PSAncmVqZWN0ZWQnKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBlcnJvcnMucHVzaCh7IGZpbGU6ICd1bmtub3duJywgZXJyb3I6IHJlc3VsdC5yZWFzb24gfSk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIC8vIFNob3cgZmluYWwgc3VtbWFyeVxuICAgICAgICAgICAgbGV0IG1lc3NhZ2UgPSBgVXBkYXRlZCBQQVJBIHRhZ3MgZm9yICR7dXBkYXRlZH0gZmlsZXMhYDtcbiAgICAgICAgICAgIGlmIChlcnJvcnMubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgICAgIG1lc3NhZ2UgKz0gYCAoJHtlcnJvcnMubGVuZ3RofSBlcnJvcnMpYDtcbiAgICAgICAgICAgICAgICBjb25zb2xlLmVycm9yKCdRdWljayBQQVJBOiBCdWxrIHVwZGF0ZSBlcnJvcnM6JywgZXJyb3JzKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIG5ldyBOb3RpY2UobWVzc2FnZSk7XG5cbiAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZCh0aW1lciwge1xuICAgICAgICAgICAgICAgIHRvdGFsRmlsZXM6IGZpbGVzLmxlbmd0aCxcbiAgICAgICAgICAgICAgICB1cGRhdGVkLFxuICAgICAgICAgICAgICAgIHNraXBwZWQsXG4gICAgICAgICAgICAgICAgZXJyb3JzOiBlcnJvcnMubGVuZ3RoXG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIGFzeW5jIG1pZ3JhdGVPbGRUYWdzKCkge1xuICAgICAgICAvLyBFbmFibGUgbWlncmF0aW9uIHNldHRpbmdcbiAgICAgICAgdGhpcy5zZXR0aW5ncy50YWdnaW5nLm1pZ3JhdGVPbGRUYWdzID0gdHJ1ZTtcblxuICAgICAgICAvLyBSdW4gYnVsayB1cGRhdGVcbiAgICAgICAgYXdhaXQgdGhpcy5idWxrVXBkYXRlVGFncyhmYWxzZSk7XG5cbiAgICAgICAgLy8gRGlzYWJsZSBtaWdyYXRpb24gc2V0dGluZ1xuICAgICAgICB0aGlzLnNldHRpbmdzLnRhZ2dpbmcubWlncmF0ZU9sZFRhZ3MgPSBmYWxzZTtcblxuICAgICAgICBuZXcgTm90aWNlKCdNaWdyYXRpb24gY29tcGxldGUhIE9sZCBwYXJhLyogdGFncyBoYXZlIGJlZW4gY29udmVydGVkIHRvIHByb3BlcnRpZXMuJyk7XG4gICAgfVxuXG4gICAgYXN5bmMgY2xlYW5UZW1wbGF0ZUZpbGVzKCkge1xuICAgICAgICAvLyBGaW5kIGFsbCBmaWxlcyBpbiBURU1QTEFURVMgZm9sZGVyc1xuICAgICAgICBjb25zdCBmaWxlcyA9IHRoaXMuYXBwLnZhdWx0LmdldE1hcmtkb3duRmlsZXMoKS5maWx0ZXIoZiA9PlxuICAgICAgICAgICAgZi5wYXRoLmluY2x1ZGVzKCcvVEVNUExBVEVTLycpIHx8IGYucGF0aC5zdGFydHNXaXRoKCdURU1QTEFURVMvJylcbiAgICAgICAgKTtcblxuICAgICAgICBpZiAoZmlsZXMubGVuZ3RoID09PSAwKSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKCdObyB0ZW1wbGF0ZSBmaWxlcyBmb3VuZCB0byBjbGVhbi4nKTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIG5ldyBOb3RpY2UoYENsZWFuaW5nICR7ZmlsZXMubGVuZ3RofSB0ZW1wbGF0ZSBmaWxlcy4uLmApO1xuICAgICAgICBsZXQgY2xlYW5lZCA9IDA7XG5cbiAgICAgICAgZm9yIChjb25zdCBmaWxlIG9mIGZpbGVzKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMuYXBwLmZpbGVNYW5hZ2VyLnByb2Nlc3NGcm9udE1hdHRlcihmaWxlLCAoZnJvbnRtYXR0ZXIpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgbGV0IG1vZGlmaWVkID0gZmFsc2U7XG5cbiAgICAgICAgICAgICAgICAgICAgLy8gUmVtb3ZlIHBhcmEgcHJvcGVydHlcbiAgICAgICAgICAgICAgICAgICAgaWYgKGZyb250bWF0dGVyLnBhcmEpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGRlbGV0ZSBmcm9udG1hdHRlci5wYXJhO1xuICAgICAgICAgICAgICAgICAgICAgICAgbW9kaWZpZWQgPSB0cnVlO1xuICAgICAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICAgICAgLy8gUmVtb3ZlIHBhcmEvKiB0YWdzXG4gICAgICAgICAgICAgICAgICAgIGlmIChmcm9udG1hdHRlci50YWdzKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCByYXdUYWdzID0gQXJyYXkuaXNBcnJheShmcm9udG1hdHRlci50YWdzKVxuICAgICAgICAgICAgICAgICAgICAgICAgICAgID8gZnJvbnRtYXR0ZXIudGFnc1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIDogW2Zyb250bWF0dGVyLnRhZ3NdO1xuXG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBjbGVhbmVkVGFncyA9IHJhd1RhZ3MuZmlsdGVyKHRhZyA9PiAhU3RyaW5nKHRhZykuc3RhcnRzV2l0aCgncGFyYS8nKSk7XG5cbiAgICAgICAgICAgICAgICAgICAgICAgIGlmIChjbGVhbmVkVGFncy5sZW5ndGggIT09IHJhd1RhZ3MubGVuZ3RoKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgZnJvbnRtYXR0ZXIudGFncyA9IGNsZWFuZWRUYWdzO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIG1vZGlmaWVkID0gdHJ1ZTtcbiAgICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgICAgIC8vIFJlbW92ZSBhcmNoaXZlZCBkYXRlICh0ZW1wbGF0ZXMgc2hvdWxkbid0IGhhdmUgdGhpcylcbiAgICAgICAgICAgICAgICAgICAgaWYgKGZyb250bWF0dGVyLmFyY2hpdmVkKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBkZWxldGUgZnJvbnRtYXR0ZXIuYXJjaGl2ZWQ7XG4gICAgICAgICAgICAgICAgICAgICAgICBtb2RpZmllZCA9IHRydWU7XG4gICAgICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgICAgICBpZiAobW9kaWZpZWQpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGNsZWFuZWQrKztcbiAgICAgICAgICAgICAgICAgICAgICAgIGlmICh0aGlzLnNldHRpbmdzLmRpYWdub3N0aWNzLnByb2ZpbGluZ0VuYWJsZWQpIHsgY29uc29sZS5sb2coYFF1aWNrIFBBUkE6IENsZWFuZWQgdGVtcGxhdGUgZmlsZTogJHtmaWxlLnBhdGh9YCk7IH1cbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgICAgICBjb25zb2xlLmVycm9yKGBFcnJvciBjbGVhbmluZyB0ZW1wbGF0ZSAke2ZpbGUucGF0aH06YCwgZXJyb3IpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgbmV3IE5vdGljZShgQ2xlYW5lZCAke2NsZWFuZWR9IHRlbXBsYXRlIGZpbGVzIWApO1xuICAgIH1cbn1cblxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuLy8gVEVNUExBVEUgTUFOQUdFUlxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuXG5jbGFzcyBUZW1wbGF0ZU1hbmFnZXIge1xuICAgIGNvbnN0cnVjdG9yKGFwcCwgc2V0dGluZ3MsIHByb2ZpbGVyKSB7XG4gICAgICAgIHRoaXMuYXBwID0gYXBwO1xuICAgICAgICB0aGlzLnNldHRpbmdzID0gc2V0dGluZ3M7XG4gICAgICAgIHRoaXMucHJvZmlsZXIgPSBwcm9maWxlcjtcblxuICAgICAgICAvLyBFbWJlZGRlZCB0ZW1wbGF0ZXMgLSB0aGVzZSB3aWxsIGJlIGRlcGxveWVkIHRvIHRoZSB2YXVsdFxuICAgICAgICB0aGlzLnRlbXBsYXRlcyA9IHtcbiAgICAgICAgICAgICdkZWZhdWx0LXRlbXBsYXRlLm1kJzogYC0tLVxudGFnczpcbiAgLSBhbGxcbmNyZWF0ZWQ6IDwlIHRwLmZpbGUuY3JlYXRpb25fZGF0ZSgpICU+XG4tLS1cblxuIyMgXHVEODNEXHVEREQyIFRhc2tzIGluIHRoaXMgbm90ZVxuXFxgXFxgXFxgdGFza3NcbnBhdGggaW5jbHVkZXMge3txdWVyeS5maWxlLnBhdGh9fVxubm90IGRvbmVcbnNvcnQgYnkgZHVlXG5zb3J0IGJ5IHByaW9yaXR5XG5cblxuXFxgXFxgXFxgXG5cbi0tLVxuIyMgUmVzb3VyY2VzXG4qQWRkIGxpbmtzIHRvIGZyZXF1ZW50IHJlZmVyZW5jZSBvciB3b3JraW5nIGRvY3VtZW50cypcblxuXG5cblxuLS0tXG4jIyBOb3Rlc1xuKlRvIGRvIGl0ZW1zIHdpbGwgYWxsIGJlIGNvbGxlY3RlZCBhdCB0aGUgdG9wIG9mIHRoZSBub3RlLipcbi0gWyBdIFN0YXJ0IG5vdGVzXG4tIFsgXVxuXG5cbmAsXG4gICAgICAgICAgICAnaW5ib3gtdGVtcGxhdGUubWQnOiBgLS0tXG50YWdzOlxuICAtIGFsbFxuY3JlYXRlZDogPCUgdHAuZmlsZS5jcmVhdGlvbl9kYXRlKCkgJT5cbi0tLVxuXG4jIyBcdUQ4M0RcdURERDIgVGFza3MgaW4gdGhpcyBub3RlXG5cXGBcXGBcXGB0YXNrc1xucGF0aCBpbmNsdWRlcyB7e3F1ZXJ5LmZpbGUucGF0aH19XG5ub3QgZG9uZVxuc29ydCBieSBkdWVcbnNvcnQgYnkgcHJpb3JpdHlcblxuXG5cXGBcXGBcXGBcblxuLS0tXG4jIyBSZXNvdXJjZXNcbipBZGQgbGlua3MgdG8gZnJlcXVlbnQgcmVmZXJlbmNlIG9yIHdvcmtpbmcgZG9jdW1lbnRzKlxuXG5cblxuXG4tLS1cbiMjIE5vdGVzXG4qVG8gZG8gaXRlbXMgd2lsbCBhbGwgYmUgY29sbGVjdGVkIGF0IHRoZSB0b3Agb2YgdGhlIG5vdGUuKlxuLSBbIF0gU3RhcnQgbm90ZXNcbi0gWyBdXG5gLFxuICAgICAgICAgICAgJ3Byb2plY3RzLXRlbXBsYXRlLm1kJzogYC0tLVxudGFnczpcbiAgLSBhbGxcbmNyZWF0ZWQ6IDwlIHRwLmZpbGUuY3JlYXRpb25fZGF0ZSgpICU+XG4tLS1cblxuIyMgXHVEODNEXHVEREQyIFRhc2tzIGluIHRoaXMgbm90ZVxuXFxgXFxgXFxgdGFza3NcbnBhdGggaW5jbHVkZXMge3txdWVyeS5maWxlLnBhdGh9fVxubm90IGRvbmVcbnNvcnQgYnkgZHVlXG5zb3J0IGJ5IHByaW9yaXR5XG5cblxuXFxgXFxgXFxgXG5cbi0tLVxuIyMgUmVzb3VyY2VzXG4qQWRkIGxpbmtzIHRvIGZyZXF1ZW50IHJlZmVyZW5jZSBvciB3b3JraW5nIGRvY3VtZW50cypcblxuXG5cblxuLS0tXG4jIyBOb3Rlc1xuKlRvIGRvIGl0ZW1zIHdpbGwgYWxsIGJlIGNvbGxlY3RlZCBhdCB0aGUgdG9wIG9mIHRoZSBub3RlLipcbi0gWyBdIFN0YXJ0IG5vdGVzXG4tIFsgXVxuYCxcbiAgICAgICAgICAgICdhcmVhcy10ZW1wbGF0ZS5tZCc6IGAtLS1cbnRhZ3M6XG4gIC0gYWxsXG5jcmVhdGVkOiA8JSB0cC5maWxlLmNyZWF0aW9uX2RhdGUoKSAlPlxuLS0tXG5cbiMjIFx1RDgzRFx1REREMiBUYXNrcyBpbiB0aGlzIG5vdGVcblxcYFxcYFxcYHRhc2tzXG5wYXRoIGluY2x1ZGVzIHt7cXVlcnkuZmlsZS5wYXRofX1cbm5vdCBkb25lXG5zb3J0IGJ5IGR1ZVxuc29ydCBieSBwcmlvcml0eVxuXG5cblxcYFxcYFxcYFxuXG4tLS1cbiMjIFJlc291cmNlc1xuKkFkZCBsaW5rcyB0byBmcmVxdWVudCByZWZlcmVuY2Ugb3Igd29ya2luZyBkb2N1bWVudHMqXG5cblxuXG5cbi0tLVxuIyMgTm90ZXNcbipUbyBkbyBpdGVtcyB3aWxsIGFsbCBiZSBjb2xsZWN0ZWQgYXQgdGhlIHRvcCBvZiB0aGUgbm90ZS4qXG4tIFsgXSBTdGFydCBub3Rlc1xuLSBbIF1cbmAsXG4gICAgICAgICAgICAncmVzb3VyY2VzLXRlbXBsYXRlLm1kJzogYC0tLVxudGFnczpcbiAgLSBhbGxcbmNyZWF0ZWQ6IDwlIHRwLmZpbGUuY3JlYXRpb25fZGF0ZSgpICU+XG4tLS1cblxuIyMgXHVEODNEXHVEREQyIFRhc2tzIGluIHRoaXMgbm90ZVxuXFxgXFxgXFxgdGFza3NcbnBhdGggaW5jbHVkZXMge3txdWVyeS5maWxlLnBhdGh9fVxubm90IGRvbmVcbnNvcnQgYnkgZHVlXG5zb3J0IGJ5IHByaW9yaXR5XG5cblxuXFxgXFxgXFxgXG5cbi0tLVxuIyMgUmVzb3VyY2VzXG4qQWRkIGxpbmtzIHRvIGZyZXF1ZW50IHJlZmVyZW5jZSBvciB3b3JraW5nIGRvY3VtZW50cypcblxuXG5cblxuLS0tXG4jIyBOb3Rlc1xuKlRvIGRvIGl0ZW1zIHdpbGwgYWxsIGJlIGNvbGxlY3RlZCBhdCB0aGUgdG9wIG9mIHRoZSBub3RlLipcbi0gWyBdIFN0YXJ0IG5vdGVzXG4tIFsgXVxuYCxcbiAgICAgICAgICAgICdhcmNoaXZlLXRlbXBsYXRlLm1kJzogYC0tLVxudGFnczpcbiAgLSBhbGxcbmNyZWF0ZWQ6IDwlIHRwLmZpbGUuY3JlYXRpb25fZGF0ZSgpICU+XG5hcmNoaXZlZDogPCUgdHAuZmlsZS5jcmVhdGlvbl9kYXRlKCkgJT5cbi0tLVxuXG4jIyBcdUQ4M0RcdURERDIgVGFza3MgaW4gdGhpcyBub3RlXG5cXGBcXGBcXGB0YXNrc1xucGF0aCBpbmNsdWRlcyB7e3F1ZXJ5LmZpbGUucGF0aH19XG5ub3QgZG9uZVxuc29ydCBieSBkdWVcbnNvcnQgYnkgcHJpb3JpdHlcblxuXG5cXGBcXGBcXGBcblxuLS0tXG4jIyBSZXNvdXJjZXNcbipBZGQgbGlua3MgdG8gZnJlcXVlbnQgcmVmZXJlbmNlIG9yIHdvcmtpbmcgZG9jdW1lbnRzKlxuXG5cblxuXG4tLS1cbiMjIE5vdGVzXG4qVG8gZG8gaXRlbXMgd2lsbCBhbGwgYmUgY29sbGVjdGVkIGF0IHRoZSB0b3Agb2YgdGhlIG5vdGUuKlxuLSBbIF0gU3RhcnQgbm90ZXNcbi0gWyBdXG5cbmAsXG4gICAgICAgICAgICAnUHJvamVjdCBEYXNoYm9hcmQubWQnOiBgLS0tXG5rYW5iYW4tcGx1Z2luOiBib2FyZFxudGFnczpcbiAgLSBhbGxcbmNyZWF0ZWQ6IDwlIHRwLmZpbGUuY3JlYXRpb25fZGF0ZSgpICU+XG4tLS1cblxuIyMgSU5CT1hcblxuXG5cbiMjIEJBQ0tCVVJORVJcblxuXG5cbiMjIE5FWFQgV0VFS1xuXG5cblxuIyMgVEhJUyBXRUVLXG5cblxuXG4jIyBCbG9ja2VkXG5cblxuXG4jIyBUT01PUlJPV1xuXG5cblxuIyMgVE9EQVlcblxuLSBbIF0gIyMjIFtbRGFpbHkgYW5kIFdlZWtseSBUYXNrc11dIFx1MjAxNCBkbyB0aGVzZSBUT0RBWSFcblxuXFxgXFxgXFxgdGFza3NcbnBhdGggaW5jbHVkZXMgRGFpbHkgYW5kIFdlZWtseSBUYXNrc1xubm90IGRvbmVcbihkdWUgdG9kYXkpIE9SIChkdWUgYmVmb3JlIHRvbW9ycm93KVxuaGlkZSByZWN1cnJlbmNlIHJ1bGVcbmhpZGUgZWRpdCBidXR0b25cbnNvcnQgYnkgZGVzY3JpcHRpb25cblxcYFxcYFxcYFxuXG5cbiMjIERvaW5nXG5cblxuXG4jIyBEb25lXG5cbioqQ29tcGxldGUqKlxuXG5gLFxuICAgICAgICAgICAgJ1BBUkEgTWV0aG9kIE92ZXJ2aWV3Lm1kJzogYC0tLVxudGFnczpcbiAgLSBhbGxcbiAgLSBwYXJhLW1ldGhvZG9sb2d5XG5jcmVhdGVkOiA8JSB0cC5maWxlLmNyZWF0aW9uX2RhdGUoKSAlPlxucGFyYTogcmVzb3VyY2VzXG4tLS1cblxuIyBQQVJBIE1ldGhvZCBPdmVydmlld1xuXG5XZWxjb21lIHRvIHlvdXIgUEFSQS1vcmdhbml6ZWQgdmF1bHQhIFRoaXMgbm90ZSBleHBsYWlucyB0aGUgUEFSQSBtZXRob2QgYW5kIGhvdyB0aGUgUXVpY2sgUEFSQSBwbHVnaW4gaW1wbGVtZW50cyBpdC5cblxuIyMgV2hhdCBpcyBQQVJBP1xuXG5QQVJBIGlzIGFuIG9yZ2FuaXphdGlvbmFsIHN5c3RlbSBjcmVhdGVkIGJ5IFRpYWdvIEZvcnRlIHRoYXQgZGl2aWRlcyBhbGwgaW5mb3JtYXRpb24gaW50byBmb3VyIGNhdGVnb3JpZXMgYmFzZWQgb24gKiphY3Rpb25hYmlsaXR5KiogYW5kICoqdGltZSBob3Jpem9uKiouXG5cbiMjIyBUaGUgRm91ciBDYXRlZ29yaWVzXG5cbiMjIyMgXHVEODNEXHVEQ0U1ICoqUHJvamVjdHMqKiAoXFxgMSAtIFBST0pFQ1RTXFxgKVxuKipEZWZpbml0aW9uKio6IFNob3J0LXRlcm0gZWZmb3J0cyB3aXRoIGEgc3BlY2lmaWMgZ29hbCBhbmQgZGVhZGxpbmUuXG5cbioqQ2hhcmFjdGVyaXN0aWNzKio6XG4tIEhhcyBhIGNsZWFyIGVuZCBzdGF0ZSBvciBkZWxpdmVyYWJsZVxuLSBUaW1lLWJvdW5kIChkZWFkbGluZSBvciB0YXJnZXQgZGF0ZSlcbi0gUmVxdWlyZXMgbXVsdGlwbGUgc3RlcHMgdG8gY29tcGxldGVcbi0gQWN0aXZlIHdvcmsgaW4gcHJvZ3Jlc3NcblxuKipFeGFtcGxlcyoqOlxuLSBQbGFuIFE0IG1hcmtldGluZyBjYW1wYWlnblxuLSBXcml0ZSBhbm51YWwgcmVwb3J0XG4tIE9yZ2FuaXplIHRlYW0gb2Zmc2l0ZVxuLSBMYXVuY2ggbmV3IHdlYnNpdGUgZmVhdHVyZVxuXG4qKlF1aWNrIFBBUkEgQmVoYXZpb3IqKjpcbi0gTm90ZXMgaW4gUHJvamVjdHMgZ2V0IFxcYHBhcmE6IHByb2plY3RzXFxgIHByb3BlcnR5XG4tIFN1YmZvbGRlciBuYW1lcyBiZWNvbWUgcGVyc2lzdGVudCB0YWdzIChlLmcuLCBcXGBwYnN3aVxcYCwgXFxgcGVyc29uYWxcXGApXG4tIFdoZW4gbW92ZWQgdG8gQXJjaGl2ZSwgcHJvamVjdHMgZ2V0IFxcYGFyY2hpdmVkXFxgIGRhdGUgcHJvcGVydHlcblxuLS0tXG5cbiMjIyMgXHVEODNDXHVERkFGICoqQXJlYXMqKiAoXFxgMiAtIEFSRUFTXFxgKVxuKipEZWZpbml0aW9uKio6IE9uZ29pbmcgcmVzcG9uc2liaWxpdGllcyB0aGF0IHJlcXVpcmUgcmVndWxhciBhdHRlbnRpb24gYnV0IGhhdmUgbm8gZW5kIGRhdGUuXG5cbioqQ2hhcmFjdGVyaXN0aWNzKio6XG4tIE5vIGRlZmluZWQgZW5kcG9pbnQgLSBjb250aW51ZXMgaW5kZWZpbml0ZWx5XG4tIFN0YW5kYXJkcyB0byBtYWludGFpbiByYXRoZXIgdGhhbiBnb2FscyB0byBhY2hpZXZlXG4tIFJlcXVpcmVzIGNvbnNpc3RlbnQsIHJlY3VycmluZyBhdHRlbnRpb25cbi0gU3VjY2VzcyA9IG1haW50YWluaW5nIGEgc3RhbmRhcmQgb3ZlciB0aW1lXG5cbioqRXhhbXBsZXMqKjpcbi0gSGVhbHRoICYgZml0bmVzc1xuLSBQcm9mZXNzaW9uYWwgZGV2ZWxvcG1lbnRcbi0gVGVhbSBtYW5hZ2VtZW50XG4tIEZpbmFuY2lhbCBwbGFubmluZ1xuLSBSZWxhdGlvbnNoaXBzXG5cbioqUXVpY2sgUEFSQSBCZWhhdmlvcioqOlxuLSBOb3RlcyBpbiBBcmVhcyBnZXQgXFxgcGFyYTogYXJlYXNcXGAgcHJvcGVydHlcbi0gQXJlYXMgcmVwcmVzZW50IGxvbmctdGVybSBjb21taXRtZW50c1xuLSBNb3ZpbmcgYmV0d2VlbiBQcm9qZWN0cyBhbmQgQXJlYXMgY2hhbmdlcyB0aGUgcHJvcGVydHkgYnV0IHByZXNlcnZlcyBjb250ZXh0IHRhZ3NcblxuLS0tXG5cbiMjIyMgXHVEODNEXHVEQ0RBICoqUmVzb3VyY2VzKiogKFxcYDMgLSBSRVNPVVJDRVNcXGApXG4qKkRlZmluaXRpb24qKjogUmVmZXJlbmNlIG1hdGVyaWFscyBhbmQgaW5mb3JtYXRpb24geW91IHdhbnQgdG8ga2VlcCBmb3IgZnV0dXJlIHVzZS5cblxuKipDaGFyYWN0ZXJpc3RpY3MqKjpcbi0gTm90IGN1cnJlbnRseSBhY3Rpb25hYmxlXG4tIFZhbHVhYmxlIGZvciByZWZlcmVuY2Ugb3IgaW5zcGlyYXRpb25cbi0gQ291bGQgYmVjb21lIHJlbGV2YW50IHRvIFByb2plY3RzIG9yIEFyZWFzIGxhdGVyXG4tIE9yZ2FuaXplZCBieSB0b3BpYyBvciB0aGVtZVxuXG4qKkV4YW1wbGVzKio6XG4tIFJlc2VhcmNoIGFydGljbGVzXG4tIFRlbXBsYXRlc1xuLSBIb3ctdG8gZ3VpZGVzXG4tIE1lZXRpbmcgbm90ZXMgYXJjaGl2ZVxuLSBEb2N1bWVudGF0aW9uXG4tIExlYXJuaW5nIG1hdGVyaWFsc1xuXG4qKlF1aWNrIFBBUkEgQmVoYXZpb3IqKjpcbi0gTm90ZXMgaW4gUmVzb3VyY2VzIGdldCBcXGBwYXJhOiByZXNvdXJjZXNcXGAgcHJvcGVydHlcbi0gVGVtcGxhdGVzIHN0b3JlZCBpbiBcXGBURU1QTEFURVMvXFxgIHN1YmZvbGRlciBhcmUgZXhjbHVkZWQgZnJvbSBhdXRvLXRhZ2dpbmdcbi0gVGhpcyBpcyB3aGVyZSB5b3Uga2VlcCByZXVzYWJsZSBhc3NldHNcblxuLS0tXG5cbiMjIyMgXHVEODNEXHVEQ0U2ICoqQXJjaGl2ZSoqIChcXGA0IC0gQVJDSElWRVxcYClcbioqRGVmaW5pdGlvbioqOiBDb21wbGV0ZWQgcHJvamVjdHMgYW5kIGluYWN0aXZlIGl0ZW1zIGZyb20gb3RoZXIgY2F0ZWdvcmllcy5cblxuKipDaGFyYWN0ZXJpc3RpY3MqKjpcbi0gTm8gbG9uZ2VyIGFjdGl2ZSBvciByZWxldmFudFxuLSBLZXB0IGZvciBoaXN0b3JpY2FsIHJlZmVyZW5jZVxuLSBPdXQgb2Ygc2lnaHQgYnV0IHJldHJpZXZhYmxlIGlmIG5lZWRlZFxuLSBPcmdhbml6ZWQgYnkgb3JpZ2luYWwgY2F0ZWdvcnlcblxuKipFeGFtcGxlcyoqOlxuLSBDb21wbGV0ZWQgcHJvamVjdHNcbi0gT2xkIGFyZWFzIHlvdSdyZSBubyBsb25nZXIgcmVzcG9uc2libGUgZm9yXG4tIE91dGRhdGVkIHJlc291cmNlc1xuLSBQYXN0IG1lZXRpbmcgbm90ZXNcblxuKipRdWljayBQQVJBIEJlaGF2aW9yKio6XG4tIE5vdGVzIG1vdmVkIHRvIEFyY2hpdmUgZ2V0IFxcYHBhcmE6IGFyY2hpdmVcXGAgcHJvcGVydHlcbi0gQXV0b21hdGljYWxseSBhZGRzIFxcYGFyY2hpdmVkOiBZWVlZLU1NLUREXFxgIGRhdGUgcHJvcGVydHlcbi0gUHJldmlvdXMgY29udGV4dCB0YWdzIHBlcnNpc3QgZm9yIHNlYXJjaGFiaWxpdHlcblxuLS0tXG5cbiMjIEhvdyBRdWljayBQQVJBIEltcGxlbWVudHMgVGhpc1xuXG4jIyMgQXV0b21hdGljIFByb3BlcnRpZXNcblxuVGhlIHBsdWdpbiBhdXRvbWF0aWNhbGx5IG1haW50YWlucyBhIFxcYHBhcmFcXGAgcHJvcGVydHkgaW4gZXZlcnkgbm90ZSdzIGZyb250bWF0dGVyIHRoYXQgcmVmbGVjdHMgaXRzIGN1cnJlbnQgUEFSQSBsb2NhdGlvbi5cblxuKipWYWx1ZXMqKjogXFxgaW5ib3hcXGAsIFxcYHByb2plY3RzXFxgLCBcXGBhcmVhc1xcYCwgXFxgcmVzb3VyY2VzXFxgLCBcXGBhcmNoaXZlXFxgXG5cbiMjIyBQZXJzaXN0ZW50IENvbnRleHQgVGFnc1xuXG5BcyBub3RlcyBtb3ZlIGRlZXBlciBpbnRvIHN1YmZvbGRlcnMsIHRoZSBwbHVnaW4gY3JlYXRlcyAqKnBlcnNpc3RlbnQgdGFncyoqIGZyb20gZm9sZGVyIG5hbWVzLlxuXG4qKldoZW4geW91IG1vdmUgdGhpcyBub3RlIHRvIEFyY2hpdmUqKiwgaXQgYmVjb21lczpcbi0gUHJvcGVydHk6IFxcYHBhcmE6IGFyY2hpdmVcXGAgKHVwZGF0ZWQpXG4tIFRhZ3MgcHJlc2VydmUgcHJvamVjdCBjb250ZXh0XG5cblRoaXMgcHJlc2VydmVzIHByb2plY3QgY29udGV4dCBldmVuIGFmdGVyIGFyY2hpdmluZy5cblxuIyMjIFRoZSBJbmJveFxuXG5UaGUgXFxgMCAtIElOQk9YXFxgIGZvbGRlciBpcyBhIHNwZWNpYWwgc3RhZ2luZyBhcmVhOlxuXG4qKlB1cnBvc2UqKjogQ2FwdHVyZSBpZGVhcyBxdWlja2x5IHdpdGhvdXQgZGVjaWRpbmcgd2hlcmUgdGhleSBiZWxvbmdcblxuKipXb3JrZmxvdyoqOlxuMS4gQ3JlYXRlIG5ldyBub3RlcyBpbiBJbmJveFxuMi4gUHJvY2VzcyByZWd1bGFybHkgKGRhaWx5L3dlZWtseSlcbjMuIE1vdmUgdG8gYXBwcm9wcmlhdGUgUEFSQSBjYXRlZ29yeSBvbmNlIHlvdSBrbm93IHdoYXQgaXQgaXNcblxuKipQcm9qZWN0IFVwZGF0ZXMqKjogQXV0b21hdGljIHByb2plY3Qgc3RhdHVzIHJlcG9ydHMgYXJlIGNyZWF0ZWQgaGVyZSBmb3IgcHJvY2Vzc2luZy5cblxuLS0tXG5cbiMjIFBBUkEgV29ya2Zsb3dcblxuIyMjIERhaWx5L1dlZWtseSBQcm9jZXNzaW5nXG5cbioqUmV2aWV3IHlvdXIgSW5ib3gqKjpcbjEuIElkZW50aWZ5IHdoaWNoIGNhdGVnb3J5IGVhY2ggaXRlbSBiZWxvbmdzIHRvXG4yLiBNb3ZlIG5vdGVzIHRvIFByb2plY3RzLCBBcmVhcywgUmVzb3VyY2VzLCBvciBBcmNoaXZlXG4zLiBLZWVwIEluYm94IGFzIGNsb3NlIHRvIGVtcHR5IGFzIHBvc3NpYmxlXG5cbioqVXNlIHRoZSBQcm9qZWN0IERhc2hib2FyZCoqOlxuLSBLYW5iYW4gYm9hcmQgaW4gSW5ib3ggZm9yIHRyYWNraW5nIGFjdGl2ZSB3b3JrXG4tIFZpc3VhbGl6ZSB3aGF0J3MgVE9EQVksIFRPTU9SUk9XLCBUSElTIFdFRUtcbi0gU2VlIEJMT0NLRUQgaXRlbXMgdGhhdCBuZWVkIGF0dGVudGlvblxuXG4tLS1cblxuIyMgTGVhcm5pbmcgTW9yZVxuXG4jIyMgT2ZmaWNpYWwgUEFSQSBSZXNvdXJjZXNcblxuKipUaWFnbyBGb3J0ZSdzIE9yaWdpbmFsIEFydGljbGUqKjpcbmh0dHBzOi8vZm9ydGVsYWJzLmNvbS9ibG9nL3BhcmEvXG5cbioqQnVpbGRpbmcgYSBTZWNvbmQgQnJhaW4qKjpcbkJvb2sgYnkgVGlhZ28gRm9ydGUgY292ZXJpbmcgUEFSQSBhbmQgcGVyc29uYWwga25vd2xlZGdlIG1hbmFnZW1lbnRcbmh0dHBzOi8vd3d3LmJ1aWxkaW5nYXNlY29uZGJyYWluLmNvbS9cblxuKipGb3J0ZSBMYWJzIEJsb2cqKjpcbmh0dHBzOi8vZm9ydGVsYWJzLmNvbS9ibG9nL1xuXG4jIyMgV2l0aGluIFlvdXIgVmF1bHRcblxuKipUZW1wbGF0ZXMqKjogU2VlIFxcYDMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL1xcYCBmb3IgYWxsIGF2YWlsYWJsZSB0ZW1wbGF0ZXNcblxuKipQcm9qZWN0IERhc2hib2FyZCoqOiBFeGFtcGxlIGthbmJhbiBib2FyZCBpbiBcXGAwIC0gSU5CT1gvUHJvamVjdCBEYXNoYm9hcmQubWRcXGBcblxuKipQbHVnaW4gRG9jdW1lbnRhdGlvbioqOiBDaGVjayB0aGUgUXVpY2sgUEFSQSBwbHVnaW4gUkVBRE1FIGZvciB0ZWNobmljYWwgZGV0YWlsc1xuXG4tLS1cblxuKipMYXN0IFVwZGF0ZWQqKjogMjAyNS0xMS0wNVxuKipQbHVnaW4gVmVyc2lvbioqOiAwLjIuMFxuKipNZXRob2QgU291cmNlKio6IEZvcnRlIExhYnMgUEFSQSBTeXN0ZW1cbmBcbiAgICAgICAgfTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBMaXN0IGFsbCBhdmFpbGFibGUgdGVtcGxhdGVzXG4gICAgICovXG4gICAgbGlzdEF2YWlsYWJsZVRlbXBsYXRlcygpIHtcbiAgICAgICAgcmV0dXJuIE9iamVjdC5rZXlzKHRoaXMudGVtcGxhdGVzKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBHZXQgdGVtcGxhdGUgY29udGVudFxuICAgICAqL1xuICAgIGdldFRlbXBsYXRlKHRlbXBsYXRlTmFtZSkge1xuICAgICAgICByZXR1cm4gdGhpcy50ZW1wbGF0ZXNbdGVtcGxhdGVOYW1lXTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBEZXBsb3kgYSBzaW5nbGUgdGVtcGxhdGUgdG8gdGhlIHZhdWx0XG4gICAgICogU21hcnQgcmVnZW5lcmF0aW9uOiBPbmx5IGNyZWF0ZXMgbWlzc2luZyBmaWxlcywgbmV2ZXIgb3ZlcndyaXRlcyBleGlzdGluZyB0ZW1wbGF0ZXNcbiAgICAgKi9cbiAgICBhc3luYyBkZXBsb3lUZW1wbGF0ZSh0ZW1wbGF0ZU5hbWUsIGRlc3RpbmF0aW9uKSB7XG4gICAgICAgIGNvbnN0IHRpbWVyID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ3RlbXBsYXRlczpkZXBsb3knKTtcbiAgICAgICAgY29uc3QgY29udGV4dCA9IHsgdGVtcGxhdGVOYW1lLCBkZXN0aW5hdGlvbiB9O1xuICAgICAgICBjb25zdCBjb250ZW50ID0gdGhpcy5nZXRUZW1wbGF0ZSh0ZW1wbGF0ZU5hbWUpO1xuXG4gICAgICAgIGlmICghY29udGVudCkge1xuICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBUZW1wbGF0ZSBub3QgZm91bmQ6ICR7dGVtcGxhdGVOYW1lfWApO1xuICAgICAgICB9XG5cbiAgICAgICAgLy8gRW5zdXJlIGRlc3RpbmF0aW9uIGZvbGRlciBleGlzdHNcbiAgICAgICAgY29uc3QgZm9sZGVyUGF0aCA9IGRlc3RpbmF0aW9uLnN1YnN0cmluZygwLCBkZXN0aW5hdGlvbi5sYXN0SW5kZXhPZignLycpKTtcbiAgICAgICAgaWYgKGZvbGRlclBhdGggJiYgIXRoaXMuYXBwLnZhdWx0LmdldEFic3RyYWN0RmlsZUJ5UGF0aChmb2xkZXJQYXRoKSkge1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5hcHAudmF1bHQuY3JlYXRlRm9sZGVyKGZvbGRlclBhdGgpO1xuICAgICAgICB9XG5cbiAgICAgICAgLy8gQ2hlY2sgaWYgZmlsZSBhbHJlYWR5IGV4aXN0c1xuICAgICAgICBjb25zdCBleGlzdGluZ0ZpbGUgPSB0aGlzLmFwcC52YXVsdC5nZXRBYnN0cmFjdEZpbGVCeVBhdGgoZGVzdGluYXRpb24pO1xuXG4gICAgICAgIGxldCByZXN1bHQgPSB7IHN0YXR1czogJ3NraXBwZWQnLCByZWFzb246ICdleGlzdHMnIH07XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBpZiAoZXhpc3RpbmdGaWxlKSB7XG4gICAgICAgICAgICAgICAgLy8gRmlsZSBleGlzdHMgLSBza2lwIHRvIHByZXNlcnZlIHVzZXIgY3VzdG9taXphdGlvbnNcbiAgICAgICAgICAgICAgICByZXN1bHQgPSB7IHN0YXR1czogJ3NraXBwZWQnLCByZWFzb246ICdleGlzdHMnIH07XG4gICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIC8vIEZpbGUgZG9lc24ndCBleGlzdCAtIGNyZWF0ZSBmcm9tIHRlbXBsYXRlXG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5hcHAudmF1bHQuY3JlYXRlKGRlc3RpbmF0aW9uLCBjb250ZW50KTtcbiAgICAgICAgICAgICAgICByZXN1bHQgPSB7IHN0YXR1czogJ2NyZWF0ZWQnIH07XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm4gcmVzdWx0O1xuICAgICAgICB9IGZpbmFsbHkge1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKHRpbWVyLCB7IC4uLmNvbnRleHQsIHN0YXR1czogcmVzdWx0LnN0YXR1cyB9KTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIC8qKlxuICAgICAqIERlcGxveSBhbGwgdGVtcGxhdGVzIHRvIGRlZmF1bHQgbG9jYXRpb25zXG4gICAgICogVXNlcyBzbWFydCByZWdlbmVyYXRpb246IG9ubHkgY3JlYXRlcyBtaXNzaW5nIHRlbXBsYXRlc1xuICAgICAqL1xuICAgIGFzeW5jIGRlcGxveUFsbFRlbXBsYXRlcygpIHtcbiAgICAgICAgY29uc3QgdGltZXIgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgndGVtcGxhdGVzOmRlcGxveS1hbGwnKTtcbiAgICAgICAgbGV0IGNyZWF0ZWQgPSAwO1xuICAgICAgICBsZXQgc2tpcHBlZCA9IDA7XG4gICAgICAgIGxldCBlcnJvcnMgPSAwO1xuXG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKCdEZXBsb3lpbmcgUEFSQSB0ZW1wbGF0ZXMuLi4nKTtcblxuICAgICAgICAgICAgY29uc3QgZGVmYXVsdERlc3RpbmF0aW9ucyA9IHtcbiAgICAgICAgICAgICAgICAnZGVmYXVsdC10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9kZWZhdWx0LXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAnaW5ib3gtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvaW5ib3gtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdwcm9qZWN0cy10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9wcm9qZWN0cy10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ2FyZWFzLXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL2FyZWFzLXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAncmVzb3VyY2VzLXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL3Jlc291cmNlcy10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ2FyY2hpdmUtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvYXJjaGl2ZS10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ1Byb2plY3QgRGFzaGJvYXJkLm1kJzogJzAgLSBJTkJPWC9Qcm9qZWN0IERhc2hib2FyZC5tZCcsXG4gICAgICAgICAgICAgICAgJ1BBUkEgTWV0aG9kIE92ZXJ2aWV3Lm1kJzogJzMgLSBSRVNPVVJDRVMvUEFSQSBNZXRob2QgT3ZlcnZpZXcubWQnXG4gICAgICAgICAgICB9O1xuXG4gICAgICAgICAgICBmb3IgKGNvbnN0IFt0ZW1wbGF0ZU5hbWUsIGRlc3RpbmF0aW9uXSBvZiBPYmplY3QuZW50cmllcyhkZWZhdWx0RGVzdGluYXRpb25zKSkge1xuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IHRoaXMuZGVwbG95VGVtcGxhdGUodGVtcGxhdGVOYW1lLCBkZXN0aW5hdGlvbik7XG4gICAgICAgICAgICAgICAgICAgIGlmIChyZXN1bHQuc3RhdHVzID09PSAnY3JlYXRlZCcpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGNyZWF0ZWQrKztcbiAgICAgICAgICAgICAgICAgICAgfSBlbHNlIGlmIChyZXN1bHQuc3RhdHVzID09PSAnc2tpcHBlZCcpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHNraXBwZWQrKztcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoYEZhaWxlZCB0byBkZXBsb3kgJHt0ZW1wbGF0ZU5hbWV9OmAsIGVycm9yKTtcbiAgICAgICAgICAgICAgICAgICAgZXJyb3JzKys7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAvLyBSZXBvcnQgcmVzdWx0c1xuICAgICAgICAgICAgY29uc3QgcGFydHMgPSBbXTtcbiAgICAgICAgICAgIGlmIChjcmVhdGVkID4gMCkgcGFydHMucHVzaChgJHtjcmVhdGVkfSBjcmVhdGVkYCk7XG4gICAgICAgICAgICBpZiAoc2tpcHBlZCA+IDApIHBhcnRzLnB1c2goYCR7c2tpcHBlZH0gc2tpcHBlZGApO1xuICAgICAgICAgICAgaWYgKGVycm9ycyA+IDApIHBhcnRzLnB1c2goYCR7ZXJyb3JzfSBlcnJvcnNgKTtcblxuICAgICAgICAgICAgbmV3IE5vdGljZShgVGVtcGxhdGVzOiAke3BhcnRzLmpvaW4oJywgJyl9YCk7XG4gICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKCdFcnJvciBkZXBsb3lpbmcgdGVtcGxhdGVzOicsIGVycm9yKTtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoYEVycm9yIGRlcGxveWluZyB0ZW1wbGF0ZXM6ICR7ZXJyb3IubWVzc2FnZX1gLCA1MDAwKTtcbiAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZCh0aW1lciwgeyBjcmVhdGVkLCBza2lwcGVkLCBlcnJvcnMgfSk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBGb3JjZSByZWdlbmVyYXRlIGFsbCB0ZW1wbGF0ZXMgKGNhbGxlZCBieSBSZXNldCBTZXR0aW5ncylcbiAgICAgKiBUaGlzIGlzIHRoZSBPTkxZIG1ldGhvZCB0aGF0IG92ZXJ3cml0ZXMgZXhpc3RpbmcgdGVtcGxhdGVzXG4gICAgICovXG4gICAgYXN5bmMgZm9yY2VSZWdlbmVyYXRlQWxsVGVtcGxhdGVzKCkge1xuICAgICAgICBjb25zdCB0aW1lciA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCd0ZW1wbGF0ZXM6Zm9yY2UtcmVnZW5lcmF0ZScpO1xuICAgICAgICBsZXQgcmVnZW5lcmF0ZWQgPSAwO1xuXG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKCdSZWdlbmVyYXRpbmcgYWxsIHRlbXBsYXRlcyBmcm9tIGRlZmF1bHRzLi4uJyk7XG5cbiAgICAgICAgICAgIGNvbnN0IGRlZmF1bHREZXN0aW5hdGlvbnMgPSB7XG4gICAgICAgICAgICAgICAgJ2RlZmF1bHQtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvZGVmYXVsdC10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ2luYm94LXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL2luYm94LXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAncHJvamVjdHMtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvcHJvamVjdHMtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdhcmVhcy10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9hcmVhcy10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ3Jlc291cmNlcy10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9yZXNvdXJjZXMtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdhcmNoaXZlLXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL2FyY2hpdmUtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdQcm9qZWN0IERhc2hib2FyZC5tZCc6ICcwIC0gSU5CT1gvUHJvamVjdCBEYXNoYm9hcmQubWQnLFxuICAgICAgICAgICAgICAgICdQQVJBIE1ldGhvZCBPdmVydmlldy5tZCc6ICczIC0gUkVTT1VSQ0VTL1BBUkEgTWV0aG9kIE92ZXJ2aWV3Lm1kJ1xuICAgICAgICAgICAgfTtcblxuICAgICAgICAgICAgZm9yIChjb25zdCBbdGVtcGxhdGVOYW1lLCBkZXN0aW5hdGlvbl0gb2YgT2JqZWN0LmVudHJpZXMoZGVmYXVsdERlc3RpbmF0aW9ucykpIHtcbiAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBjb250ZW50ID0gdGhpcy5nZXRUZW1wbGF0ZSh0ZW1wbGF0ZU5hbWUpO1xuXG4gICAgICAgICAgICAgICAgICAgIC8vIEVuc3VyZSBmb2xkZXIgZXhpc3RzXG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGZvbGRlclBhdGggPSBkZXN0aW5hdGlvbi5zdWJzdHJpbmcoMCwgZGVzdGluYXRpb24ubGFzdEluZGV4T2YoJy8nKSk7XG4gICAgICAgICAgICAgICAgICAgIGlmIChmb2xkZXJQYXRoICYmICF0aGlzLmFwcC52YXVsdC5nZXRBYnN0cmFjdEZpbGVCeVBhdGgoZm9sZGVyUGF0aCkpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMuYXBwLnZhdWx0LmNyZWF0ZUZvbGRlcihmb2xkZXJQYXRoKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGV4aXN0aW5nRmlsZSA9IHRoaXMuYXBwLnZhdWx0LmdldEFic3RyYWN0RmlsZUJ5UGF0aChkZXN0aW5hdGlvbik7XG5cbiAgICAgICAgICAgICAgICAgICAgaWYgKGV4aXN0aW5nRmlsZSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgLy8gT3ZlcndyaXRlIGV4aXN0aW5nXG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC52YXVsdC5tb2RpZnkoZXhpc3RpbmdGaWxlLCBjb250ZW50KTtcbiAgICAgICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIC8vIENyZWF0ZSBuZXdcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMuYXBwLnZhdWx0LmNyZWF0ZShkZXN0aW5hdGlvbiwgY29udGVudCk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgcmVnZW5lcmF0ZWQrKztcbiAgICAgICAgICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgICAgICAgICBjb25zb2xlLmVycm9yKGBGYWlsZWQgdG8gcmVnZW5lcmF0ZSAke3RlbXBsYXRlTmFtZX06YCwgZXJyb3IpO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgbmV3IE5vdGljZShgUmVnZW5lcmF0ZWQgJHtyZWdlbmVyYXRlZH0gdGVtcGxhdGVzIGZyb20gZGVmYXVsdHMhYCk7XG4gICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKCdFcnJvciByZWdlbmVyYXRpbmcgdGVtcGxhdGVzOicsIGVycm9yKTtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoYEVycm9yIHJlZ2VuZXJhdGluZyB0ZW1wbGF0ZXM6ICR7ZXJyb3IubWVzc2FnZX1gLCA1MDAwKTtcbiAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZCh0aW1lciwgeyByZWdlbmVyYXRlZCB9KTtcbiAgICAgICAgfVxuICAgIH1cbn1cblxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuLy8gQUdFTkRBIE1BTkFHRVJcbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cblxuY2xhc3MgQWdlbmRhTWFuYWdlciB7XG4gICAgY29uc3RydWN0b3IoYXBwLCBzZXR0aW5ncywgcHJvZmlsZXIpIHtcbiAgICAgICAgdGhpcy5hcHAgPSBhcHA7XG4gICAgICAgIHRoaXMuc2V0dGluZ3MgPSBzZXR0aW5ncztcbiAgICAgICAgdGhpcy5wcm9maWxlciA9IHByb2ZpbGVyO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIEdldCB0aGUgZGF0ZSBvZiB0aGUgdXBjb21pbmcgTW9uZGF5IGluIE1NL0REL1lZIGZvcm1hdFxuICAgICAqIElmIHRvZGF5IGlzIE1vbmRheSwgcmV0dXJucyB0b2RheSdzIGRhdGVcbiAgICAgKi9cbiAgICBnZXROZXh0TW9uZGF5RGF0ZSgpIHtcbiAgICAgICAgY29uc3QgdG9kYXkgPSBuZXcgRGF0ZSgpO1xuICAgICAgICBjb25zdCBkYXlPZldlZWsgPSB0b2RheS5nZXREYXkoKTsgLy8gMCA9IFN1bmRheSwgMSA9IE1vbmRheSwgZXRjLlxuXG4gICAgICAgIGxldCBkYXlzVW50aWxNb25kYXk7XG4gICAgICAgIGlmIChkYXlPZldlZWsgPT09IDEpIHtcbiAgICAgICAgICAgIC8vIFRvZGF5IGlzIE1vbmRheVxuICAgICAgICAgICAgZGF5c1VudGlsTW9uZGF5ID0gMDtcbiAgICAgICAgfSBlbHNlIGlmIChkYXlPZldlZWsgPT09IDApIHtcbiAgICAgICAgICAgIC8vIFRvZGF5IGlzIFN1bmRheSwgbmV4dCBNb25kYXkgaXMgMSBkYXkgYXdheVxuICAgICAgICAgICAgZGF5c1VudGlsTW9uZGF5ID0gMTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgIC8vIENhbGN1bGF0ZSBkYXlzIHVudGlsIG5leHQgTW9uZGF5XG4gICAgICAgICAgICBkYXlzVW50aWxNb25kYXkgPSA4IC0gZGF5T2ZXZWVrO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgbW9uZGF5ID0gbmV3IERhdGUodG9kYXkpO1xuICAgICAgICBtb25kYXkuc2V0RGF0ZSh0b2RheS5nZXREYXRlKCkgKyBkYXlzVW50aWxNb25kYXkpO1xuXG4gICAgICAgIGNvbnN0IG1vbnRoID0gU3RyaW5nKG1vbmRheS5nZXRNb250aCgpICsgMSkucGFkU3RhcnQoMiwgJzAnKTtcbiAgICAgICAgY29uc3QgZGF5ID0gU3RyaW5nKG1vbmRheS5nZXREYXRlKCkpLnBhZFN0YXJ0KDIsICcwJyk7XG4gICAgICAgIGNvbnN0IHllYXIgPSBTdHJpbmcobW9uZGF5LmdldEZ1bGxZZWFyKCkpLnNsaWNlKC0yKTtcblxuICAgICAgICByZXR1cm4gYCR7bW9udGh9LyR7ZGF5fS8ke3llYXJ9YDtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBQYXJzZSB0aGUgUHJvamVjdCBEYXNoYm9hcmQga2FuYmFuIGJvYXJkXG4gICAgICogUmV0dXJucyBzZWN0aW9uczogZG9uZSwgZG9pbmcsIHRvZGF5LCB0b21vcnJvdywgdGhpc193ZWVrLCBibG9ja2VkXG4gICAgICovXG4gICAgYXN5bmMgcGFyc2VLYW5iYW5Cb2FyZChrYW5iYW5QYXRoKSB7XG4gICAgICAgIC8vIFVzZSBwcm92aWRlZCBwYXRoIG9yIGZhbGwgYmFjayB0byBzZXR0aW5nc1xuICAgICAgICBjb25zdCBib2FyZFBhdGggPSBrYW5iYW5QYXRoIHx8IHRoaXMuc2V0dGluZ3MucHJvamVjdFVwZGF0ZXM/LmthbmJhbkZpbGUgfHwgJzAgLSBJTkJPWC9Qcm9qZWN0IERhc2hib2FyZC5tZCc7XG4gICAgICAgIGNvbnN0IHRpbWVyID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ2FnZW5kYTpwYXJzZS1rYW5iYW4nKTtcbiAgICAgICAgY29uc3QgY29udGV4dCA9IHsgYm9hcmRQYXRoIH07XG4gICAgICAgIGxldCBmaWxlID0gdGhpcy5hcHAudmF1bHQuZ2V0QWJzdHJhY3RGaWxlQnlQYXRoKGJvYXJkUGF0aCk7XG4gICAgICAgIGxldCBzZWN0aW9ucyA9IG51bGw7XG5cbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGlmICghZmlsZSkge1xuICAgICAgICAgICAgICAgIC8vIFRyeSB0byByZWNyZWF0ZSBmcm9tIHRlbXBsYXRlXG4gICAgICAgICAgICAgICAgbmV3IE5vdGljZSgnUHJvamVjdCBEYXNoYm9hcmQgbm90IGZvdW5kLiBDcmVhdGluZyBmcm9tIHRlbXBsYXRlLi4uJyk7XG4gICAgICAgICAgICAgICAgY29uc3QgdGVtcGxhdGVNYW5hZ2VyID0gbmV3IFRlbXBsYXRlTWFuYWdlcih0aGlzLmFwcCwgdGhpcy5zZXR0aW5ncywgdGhpcy5wcm9maWxlcik7XG5cbiAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0ZW1wbGF0ZU1hbmFnZXIuZGVwbG95VGVtcGxhdGUoJ1Byb2plY3QgRGFzaGJvYXJkLm1kJywgYm9hcmRQYXRoKTtcbiAgICAgICAgICAgICAgICAgICAgZmlsZSA9IHRoaXMuYXBwLnZhdWx0LmdldEFic3RyYWN0RmlsZUJ5UGF0aChib2FyZFBhdGgpO1xuXG4gICAgICAgICAgICAgICAgICAgIGlmICghZmlsZSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBGYWlsZWQgdG8gY3JlYXRlIGthbmJhbiBib2FyZCBhdDogJHtib2FyZFBhdGh9YCk7XG4gICAgICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgICAgICBuZXcgTm90aWNlKCdQcm9qZWN0IERhc2hib2FyZCBjcmVhdGVkIHN1Y2Nlc3NmdWxseSEnKTtcbiAgICAgICAgICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgICAgICAgICBjb25zb2xlLmVycm9yKCdFcnJvciBjcmVhdGluZyBQcm9qZWN0IERhc2hib2FyZDonLCBlcnJvcik7XG4gICAgICAgICAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgS2FuYmFuIGJvYXJkIG5vdCBmb3VuZCBhbmQgY291bGQgbm90IGJlIGNyZWF0ZWQ6ICR7Ym9hcmRQYXRofWApO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgY29uc3QgY29udGVudCA9IGF3YWl0IHRoaXMuYXBwLnZhdWx0LnJlYWQoZmlsZSk7XG5cbiAgICAgICAgICAgIHNlY3Rpb25zID0ge1xuICAgICAgICAgICAgICAgIGRvbmU6IFtdLFxuICAgICAgICAgICAgICAgIGRvaW5nOiBbXSxcbiAgICAgICAgICAgICAgICB0b2RheTogW10sXG4gICAgICAgICAgICAgICAgdG9tb3Jyb3c6IFtdLFxuICAgICAgICAgICAgICAgIHRoaXNfd2VlazogW10sXG4gICAgICAgICAgICAgICAgYmxvY2tlZDogW11cbiAgICAgICAgICAgIH07XG5cbiAgICAgICAgICAgIC8vIEV4dHJhY3Qgc2VjdGlvbnMgdXNpbmcgcmVnZXhcbiAgICAgICAgICAgIC8vIFBhdHRlcm46ICMjIFNFQ1RJT05fTkFNRSBmb2xsb3dlZCBieSBjb250ZW50IHVudGlsIG5leHQgIyMgb3IgZW5kXG4gICAgICAgICAgICBjb25zdCBzZWN0aW9uUmVnZXggPSAvXiMjXFxzKyguKz8pJFxcbiguKj8pKD89XiMjfFxcWikvZ21zO1xuICAgICAgICAgICAgY29uc3QgbWF0Y2hlcyA9IFsuLi5jb250ZW50Lm1hdGNoQWxsKHNlY3Rpb25SZWdleCldO1xuXG4gICAgICAgICAgICBmb3IgKGNvbnN0IG1hdGNoIG9mIG1hdGNoZXMpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBzZWN0aW9uTmFtZSA9IG1hdGNoWzFdLnRyaW0oKS50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgICAgICAgIGNvbnN0IHNlY3Rpb25Db250ZW50ID0gbWF0Y2hbMl07XG5cbiAgICAgICAgICAgICAgICAvLyBNYXAgc2VjdGlvbiBuYW1lcyB0byBvdXIga2V5c1xuICAgICAgICAgICAgICAgIGxldCBrZXkgPSBudWxsO1xuICAgICAgICAgICAgICAgIGlmIChzZWN0aW9uTmFtZSA9PT0gJ2RvbmUnKSBrZXkgPSAnZG9uZSc7XG4gICAgICAgICAgICAgICAgZWxzZSBpZiAoc2VjdGlvbk5hbWUgPT09ICdkb2luZycpIGtleSA9ICdkb2luZyc7XG4gICAgICAgICAgICAgICAgZWxzZSBpZiAoc2VjdGlvbk5hbWUgPT09ICd0b2RheScpIGtleSA9ICd0b2RheSc7XG4gICAgICAgICAgICAgICAgZWxzZSBpZiAoc2VjdGlvbk5hbWUgPT09ICd0b21vcnJvdycpIGtleSA9ICd0b21vcnJvdyc7XG4gICAgICAgICAgICAgICAgZWxzZSBpZiAoc2VjdGlvbk5hbWUgPT09ICd0aGlzIHdlZWsnKSBrZXkgPSAndGhpc193ZWVrJztcbiAgICAgICAgICAgICAgICBlbHNlIGlmIChzZWN0aW9uTmFtZSA9PT0gJ2Jsb2NrZWQnKSBrZXkgPSAnYmxvY2tlZCc7XG5cbiAgICAgICAgICAgICAgICBpZiAoa2V5KSB7XG4gICAgICAgICAgICAgICAgICAgIHNlY3Rpb25zW2tleV0gPSB0aGlzLmV4dHJhY3RUYXNrcyhzZWN0aW9uQ29udGVudCk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuIHNlY3Rpb25zO1xuICAgICAgICB9IGZpbmFsbHkge1xuICAgICAgICAgICAgY29uc3Qgc2VjdGlvbkNvdW50ID0gc2VjdGlvbnMgPyBPYmplY3Qua2V5cyhzZWN0aW9ucykubGVuZ3RoIDogMDtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZCh0aW1lciwgeyAuLi5jb250ZXh0LCBzZWN0aW9uQ291bnQgfSk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBFeHRyYWN0IHRhc2sgaXRlbXMgZnJvbSBzZWN0aW9uIGNvbnRlbnRcbiAgICAgKi9cbiAgICBleHRyYWN0VGFza3Moc2VjdGlvbkNvbnRlbnQpIHtcbiAgICAgICAgY29uc3QgdGFza3MgPSBbXTtcbiAgICAgICAgY29uc3QgbGluZXMgPSBzZWN0aW9uQ29udGVudC5zcGxpdCgnXFxuJyk7XG5cbiAgICAgICAgZm9yIChjb25zdCBsaW5lIG9mIGxpbmVzKSB7XG4gICAgICAgICAgICAvLyBNYXRjaCBjaGVja2JveCBpdGVtczogLSBbIF0gb3IgLSBbeF1cbiAgICAgICAgICAgIGlmICgvXlxccyotXFxzK1xcW1sgeF1cXF0vaS50ZXN0KGxpbmUpKSB7XG4gICAgICAgICAgICAgICAgdGFza3MucHVzaChsaW5lLnRyaW0oKSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4gdGFza3M7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogVXBkYXRlIGEgcHJvamVjdCB1cGRhdGUgYWdlbmRhIHdpdGggZGF0YSBmcm9tIGthbmJhbiBib2FyZFxuICAgICAqXG4gICAgICogQHBhcmFtIHtzdHJpbmd9IGFnZW5kYVBhdGggLSBQYXRoIHRvIHRoZSBhZ2VuZGEgZmlsZSAoZS5nLiwgXCIwIC0gSU5CT1gvVVBEQVRFIFx1MjAxNCBQcm9qZWN0IE5hbWUubWRcIilcbiAgICAgKiBAcGFyYW0ge3N0cmluZ30ga2FuYmFuUGF0aCAtIE9wdGlvbmFsIHBhdGggdG8ga2FuYmFuIGJvYXJkIChkZWZhdWx0cyB0byBzZXR0aW5ncylcbiAgICAgKiBAcGFyYW0ge3N0cmluZ30gcHJvamVjdEZvbGRlciAtIE9wdGlvbmFsIHByb2plY3QgZm9sZGVyIHRvIGZpbHRlciB0YXNrcyAoZGVmYXVsdHMgdG8gYWxsIHByb2plY3RzKVxuICAgICAqL1xuICAgIGFzeW5jIHVwZGF0ZVByb2plY3RBZ2VuZGEoYWdlbmRhUGF0aCwga2FuYmFuUGF0aCA9IG51bGwsIHByb2plY3RGb2xkZXIgPSBudWxsKSB7XG4gICAgICAgIGNvbnN0IHRpbWVyID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ2FnZW5kYTp1cGRhdGUnKTtcbiAgICAgICAgY29uc3QgY29udGV4dCA9IHtcbiAgICAgICAgICAgIGFnZW5kYVBhdGgsXG4gICAgICAgICAgICBrYW5iYW5QYXRoOiBrYW5iYW5QYXRoIHx8IHRoaXMuc2V0dGluZ3MucHJvamVjdFVwZGF0ZXM/LmthbmJhbkZpbGUsXG4gICAgICAgICAgICBwcm9qZWN0Rm9sZGVyXG4gICAgICAgIH07XG4gICAgICAgIGxldCBzdWNjZXNzID0gZmFsc2U7XG5cbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoJ1VwZGF0aW5nIHByb2plY3QgYWdlbmRhLi4uJyk7XG5cbiAgICAgICAgICAgIC8vIFBhcnNlIGthbmJhbiBib2FyZFxuICAgICAgICAgICAgY29uc3Qga2FuYmFuRGF0YSA9IGF3YWl0IHRoaXMucGFyc2VLYW5iYW5Cb2FyZChrYW5iYW5QYXRoKTtcblxuICAgICAgICAgICAgLy8gR2V0IG5leHQgTW9uZGF5IGRhdGVcbiAgICAgICAgICAgIGNvbnN0IG1vbmRheURhdGUgPSB0aGlzLmdldE5leHRNb25kYXlEYXRlKCk7XG5cbiAgICAgICAgICAgIC8vIEdldCBhZ2VuZGEgZmlsZVxuICAgICAgICAgICAgY29uc3QgZmlsZSA9IHRoaXMuYXBwLnZhdWx0LmdldEFic3RyYWN0RmlsZUJ5UGF0aChhZ2VuZGFQYXRoKTtcblxuICAgICAgICAgICAgaWYgKCFmaWxlKSB7XG4gICAgICAgICAgICAgICAgbmV3IE5vdGljZShgQWdlbmRhIGZpbGUgbm90IGZvdW5kOiAke2FnZW5kYVBhdGh9YCwgNTAwMCk7XG4gICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICBjb25zdCBjb250ZW50ID0gYXdhaXQgdGhpcy5hcHAudmF1bHQucmVhZChmaWxlKTtcblxuICAgICAgICAgICAgLy8gQ2hlY2sgaWYgTW9uZGF5IHNlY3Rpb24gZXhpc3RzXG4gICAgICAgICAgICBjb25zdCBtb25kYXlQYXR0ZXJuID0gbmV3IFJlZ0V4cChgIyMjICR7dGhpcy5lc2NhcGVSZWdleChtb25kYXlEYXRlKX1gKTtcbiAgICAgICAgICAgIGNvbnN0IGhhc01vbmRheVNlY3Rpb24gPSBtb25kYXlQYXR0ZXJuLnRlc3QoY29udGVudCk7XG5cbiAgICAgICAgICAgIGxldCB1cGRhdGVkQ29udGVudCA9IGNvbnRlbnQ7XG5cbiAgICAgICAgICAgIGlmICghaGFzTW9uZGF5U2VjdGlvbikge1xuICAgICAgICAgICAgICAgIC8vIENyZWF0ZSBuZXcgTW9uZGF5IHNlY3Rpb25cbiAgICAgICAgICAgICAgICB1cGRhdGVkQ29udGVudCA9IHRoaXMuY3JlYXRlTW9uZGF5U2VjdGlvbihjb250ZW50LCBtb25kYXlEYXRlKTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgLy8gVXBkYXRlIHRoZSBNb25kYXkgc2VjdGlvbiB3aXRoIGthbmJhbiBkYXRhIChub3cgYXN5bmMpXG4gICAgICAgICAgICB1cGRhdGVkQ29udGVudCA9IGF3YWl0IHRoaXMudXBkYXRlTW9uZGF5U2VjdGlvbih1cGRhdGVkQ29udGVudCwgbW9uZGF5RGF0ZSwga2FuYmFuRGF0YSwgcHJvamVjdEZvbGRlcik7XG5cbiAgICAgICAgICAgIC8vIFdyaXRlIGJhY2sgdG8gZmlsZVxuICAgICAgICAgICAgYXdhaXQgdGhpcy5hcHAudmF1bHQubW9kaWZ5KGZpbGUsIHVwZGF0ZWRDb250ZW50KTtcblxuICAgICAgICAgICAgbmV3IE5vdGljZSgnUHJvamVjdCBhZ2VuZGEgdXBkYXRlZCBzdWNjZXNzZnVsbHkhJyk7XG4gICAgICAgICAgICBzdWNjZXNzID0gdHJ1ZTtcbiAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ0Vycm9yIHVwZGF0aW5nIHByb2plY3QgYWdlbmRhOicsIGVycm9yKTtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoYEVycm9yIHVwZGF0aW5nIGFnZW5kYTogJHtlcnJvci5tZXNzYWdlfWAsIDUwMDApO1xuICAgICAgICB9IGZpbmFsbHkge1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKHRpbWVyLCB7IC4uLmNvbnRleHQsIHN1Y2Nlc3MgfSk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBDcmVhdGUgYSBuZXcgTW9uZGF5IHNlY3Rpb24gaW4gdGhlIGFnZW5kYVxuICAgICAqL1xuICAgIGNyZWF0ZU1vbmRheVNlY3Rpb24oY29udGVudCwgbW9uZGF5RGF0ZSkge1xuICAgICAgICBjb25zdCBuZXdTZWN0aW9uID0gYCMjIyAke21vbmRheURhdGV9XG5cbiMjIyMgUHJvamVjdHNcbjwhLS0gQVVUTy1NQU5BR0VEIC0tPlxuKkF1dG8tdXBkYXRlZCBmcm9tIFByb2plY3QgRGFzaGJvYXJkKlxuXG48IS0tIEVORCBBVVRPLU1BTkFHRUQgLS0+XG5cbiMjIyMgQmxvY2tlZC9mZWVkYmFjayBuZWVkZWRcbjwhLS0gQVVUTy1NQU5BR0VEIC0tPlxuKkF1dG8tdXBkYXRlZCBmcm9tIFByb2plY3QgRGFzaGJvYXJkIFwiQmxvY2tlZFwiIHNlY3Rpb24qXG5cbjwhLS0gRU5EIEFVVE8tTUFOQUdFRCAtLT5cblxuIyMjIyBEYWlseSBIaWdobGlnaHRzIChUaGlzIFdlZWspXG48IS0tIEFVVE8tTUFOQUdFRCAtLT5cbipDb21wbGV0ZWQgdGFza3MgZnJvbSBQcm9qZWN0IERhc2hib2FyZCBcIkRvbmVcIiBzZWN0aW9uKlxuXG48IS0tIEVORCBBVVRPLU1BTkFHRUQgLS0+XG5cbiMjIyMgRmVlZGJhY2svdXBkYXRlcy9ub3RlcyBmcm9tIG1lZXRpbmdcbiAgKiAqKGFkZCBhbnkgbm90ZXMgYW5kIGFjdGlvbiBpdGVtcyBoZXJlIGFmdGVyIHRoZSBtZWV0aW5nKSpcblxuLS0tXG5cbmA7XG5cbiAgICAgICAgLy8gSW5zZXJ0IGFmdGVyIFwiIyMgTm90ZXNcIiBzZWN0aW9uXG4gICAgICAgIGNvbnN0IG5vdGVzUGF0dGVybiA9IC8oIyMgTm90ZXMuKj9cXG4uKj9cXG4pL3M7XG4gICAgICAgIGNvbnN0IG1hdGNoID0gY29udGVudC5tYXRjaChub3Rlc1BhdHRlcm4pO1xuXG4gICAgICAgIGlmIChtYXRjaCkge1xuICAgICAgICAgICAgY29uc3QgaW5zZXJ0UG9zID0gbWF0Y2guaW5kZXggKyBtYXRjaFswXS5sZW5ndGg7XG4gICAgICAgICAgICByZXR1cm4gY29udGVudC5zbGljZSgwLCBpbnNlcnRQb3MpICsgJ1xcbicgKyBuZXdTZWN0aW9uICsgY29udGVudC5zbGljZShpbnNlcnRQb3MpO1xuICAgICAgICB9XG5cbiAgICAgICAgLy8gRmFsbGJhY2s6IGFwcGVuZCBhdCBlbmRcbiAgICAgICAgcmV0dXJuIGNvbnRlbnQgKyAnXFxuXFxuJyArIG5ld1NlY3Rpb247XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogVXBkYXRlIHRoZSBNb25kYXkgc2VjdGlvbiB3aXRoIGthbmJhbiBkYXRhXG4gICAgICpcbiAgICAgKiBAcGFyYW0ge3N0cmluZ30gY29udGVudCAtIEZ1bGwgYWdlbmRhIGZpbGUgY29udGVudFxuICAgICAqIEBwYXJhbSB7c3RyaW5nfSBtb25kYXlEYXRlIC0gRm9ybWF0dGVkIE1vbmRheSBkYXRlXG4gICAgICogQHBhcmFtIHtPYmplY3R9IGthbmJhbkRhdGEgLSBQYXJzZWQga2FuYmFuIGJvYXJkIGRhdGFcbiAgICAgKiBAcGFyYW0ge3N0cmluZ30gcHJvamVjdEZvbGRlciAtIE9wdGlvbmFsIHByb2plY3QgZm9sZGVyIHRvIGZpbHRlciB0YXNrc1xuICAgICAqL1xuICAgIGFzeW5jIHVwZGF0ZU1vbmRheVNlY3Rpb24oY29udGVudCwgbW9uZGF5RGF0ZSwga2FuYmFuRGF0YSwgcHJvamVjdEZvbGRlciA9IG51bGwpIHtcbiAgICAgICAgLy8gRmluZCB0aGUgTW9uZGF5IHNlY3Rpb25cbiAgICAgICAgY29uc3Qgc2VjdGlvblBhdHRlcm4gPSBuZXcgUmVnRXhwKFxuICAgICAgICAgICAgYCgjIyMgJHt0aGlzLmVzY2FwZVJlZ2V4KG1vbmRheURhdGUpfVxcXFxzKlxcXFxuKSguKj8pKD89XFxcXG4jIyMgfFxcXFxuLS0tfFxcXFxaKWAsXG4gICAgICAgICAgICAncydcbiAgICAgICAgKTtcbiAgICAgICAgY29uc3QgbWF0Y2ggPSBjb250ZW50Lm1hdGNoKHNlY3Rpb25QYXR0ZXJuKTtcblxuICAgICAgICBpZiAoIW1hdGNoKSB7XG4gICAgICAgICAgICBpZiAodGhpcy5zZXR0aW5ncy5kaWFnbm9zdGljcy5wcm9maWxpbmdFbmFibGVkKSB7IGNvbnNvbGUud2FybihgQ291bGQgbm90IGZpbmQgTW9uZGF5IHNlY3Rpb24gZm9yICR7bW9uZGF5RGF0ZX1gKTsgfVxuICAgICAgICAgICAgcmV0dXJuIGNvbnRlbnQ7XG4gICAgICAgIH1cblxuICAgICAgICBsZXQgc2VjdGlvbkJvZHkgPSBtYXRjaFsyXTtcblxuICAgICAgICAvLyBVcGRhdGUgUHJvamVjdHMgc2VjdGlvbiB3aXRoIG9wdGlvbmFsIGZvbGRlciBmaWx0ZXIgKG5vdyBhc3luYylcbiAgICAgICAgLy8gUHJvamVjdHMgc2VjdGlvbiBub3cgaW5jbHVkZXMgYm90aCBvcGVuIGFuZCBjb21wbGV0ZWQgdGFza3MgZ3JvdXBlZCBieSBwcm9qZWN0XG4gICAgICAgIGNvbnN0IHByb2plY3RzQ29udGVudCA9IGF3YWl0IHRoaXMuZm9ybWF0UHJvamVjdHNTZWN0aW9uKGthbmJhbkRhdGEsIHByb2plY3RGb2xkZXIpO1xuICAgICAgICBzZWN0aW9uQm9keSA9IHRoaXMudXBkYXRlQXV0b1NlY3Rpb24oc2VjdGlvbkJvZHksICdQcm9qZWN0cycsIHByb2plY3RzQ29udGVudCk7XG5cbiAgICAgICAgLy8gVXBkYXRlIEJsb2NrZWQgc2VjdGlvblxuICAgICAgICBjb25zdCBibG9ja2VkQ29udGVudCA9IHRoaXMuZm9ybWF0QmxvY2tlZFNlY3Rpb24oa2FuYmFuRGF0YSk7XG4gICAgICAgIHNlY3Rpb25Cb2R5ID0gdGhpcy51cGRhdGVBdXRvU2VjdGlvbihzZWN0aW9uQm9keSwgJ0Jsb2NrZWQvZmVlZGJhY2sgbmVlZGVkJywgYmxvY2tlZENvbnRlbnQpO1xuXG4gICAgICAgIC8vIE5vdGU6IERhaWx5IEhpZ2hsaWdodHMgc2VjdGlvbiByZW1vdmVkIC0gY29tcGxldGVkIHRhc2tzIG5vdyBpbnRlZ3JhdGVkIHVuZGVyIHRoZWlyIHByb2plY3RzXG5cbiAgICAgICAgLy8gUmVjb25zdHJ1Y3QgY29udGVudFxuICAgICAgICByZXR1cm4gY29udGVudC5zbGljZSgwLCBtYXRjaC5pbmRleCkgKyBtYXRjaFsxXSArIHNlY3Rpb25Cb2R5ICsgY29udGVudC5zbGljZShtYXRjaC5pbmRleCArIG1hdGNoWzBdLmxlbmd0aCk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogVXBkYXRlIGFuIGF1dG8tbWFuYWdlZCBzZWN0aW9uXG4gICAgICovXG4gICAgdXBkYXRlQXV0b1NlY3Rpb24oYm9keSwgc2VjdGlvbk5hbWUsIG5ld0NvbnRlbnQpIHtcbiAgICAgICAgY29uc3QgcGF0dGVybiA9IG5ldyBSZWdFeHAoXG4gICAgICAgICAgICBgKCMjIyNcXFxccyske3NlY3Rpb25OYW1lfVxcXFxzKlxcXFxuKSguKj8pKDwhLS1cXFxccypBVVRPLU1BTkFHRURcXFxccyotLT4pKC4qPykoPCEtLVxcXFxzKkVORCBBVVRPLU1BTkFHRURcXFxccyotLT4pYCxcbiAgICAgICAgICAgICdzJ1xuICAgICAgICApO1xuICAgICAgICBjb25zdCBtYXRjaCA9IGJvZHkubWF0Y2gocGF0dGVybik7XG5cbiAgICAgICAgaWYgKG1hdGNoKSB7XG4gICAgICAgICAgICBjb25zdCBoZWFkZXIgPSBtYXRjaFsxXTtcbiAgICAgICAgICAgIGNvbnN0IHByZUF1dG8gPSBtYXRjaFsyXTtcbiAgICAgICAgICAgIGNvbnN0IGF1dG9TdGFydCA9IG1hdGNoWzNdO1xuICAgICAgICAgICAgY29uc3QgYXV0b0VuZCA9IG1hdGNoWzVdO1xuXG4gICAgICAgICAgICByZXR1cm4gYm9keS5zbGljZSgwLCBtYXRjaC5pbmRleCkgK1xuICAgICAgICAgICAgICAgICAgIGhlYWRlciArIHByZUF1dG8gKyBhdXRvU3RhcnQgKyAnXFxuJyArIG5ld0NvbnRlbnQgKyAnXFxuJyArIGF1dG9FbmQgK1xuICAgICAgICAgICAgICAgICAgIGJvZHkuc2xpY2UobWF0Y2guaW5kZXggKyBtYXRjaFswXS5sZW5ndGgpO1xuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIGJvZHk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogRm9ybWF0IHRoZSBQcm9qZWN0cyBzZWN0aW9uIGNvbnRlbnRcbiAgICAgKlxuICAgICAqIEBwYXJhbSB7T2JqZWN0fSBrYW5iYW5EYXRhIC0gUGFyc2VkIGthbmJhbiBib2FyZCBkYXRhXG4gICAgICogQHBhcmFtIHtzdHJpbmd9IHByb2plY3RGb2xkZXIgLSBPcHRpb25hbCBwcm9qZWN0IGZvbGRlciBwYXRoIHRvIGZpbHRlciB0YXNrc1xuICAgICAqL1xuICAgIGFzeW5jIGZvcm1hdFByb2plY3RzU2VjdGlvbihrYW5iYW5EYXRhLCBwcm9qZWN0Rm9sZGVyID0gbnVsbCkge1xuICAgICAgICBjb25zdCB0aW1lciA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCdhZ2VuZGE6Zm9ybWF0LXByb2plY3RzJyk7XG4gICAgICAgIGNvbnN0IGxpbmVzID0gWycqQXV0by11cGRhdGVkIGZyb20gUHJvamVjdCBEYXNoYm9hcmQgYW5kIHByb2plY3QgZm9sZGVyIHRhc2tzKicsICcnXTtcblxuICAgICAgICAvLyBDb21iaW5lIGFjdGl2ZSB3b3JrIHNlY3Rpb25zIGZyb20ga2FuYmFuXG4gICAgICAgIGNvbnN0IGFjdGl2ZVRhc2tzID0gW1xuICAgICAgICAgICAgLi4ua2FuYmFuRGF0YS5kb2luZyxcbiAgICAgICAgICAgIC4uLmthbmJhbkRhdGEudG9kYXksXG4gICAgICAgICAgICAuLi5rYW5iYW5EYXRhLnRvbW9ycm93LFxuICAgICAgICAgICAgLi4ua2FuYmFuRGF0YS50aGlzX3dlZWtcbiAgICAgICAgXTtcblxuICAgICAgICAvLyBHZXQgY29tcGxldGVkIHRhc2tzIGZyb20ga2FuYmFuIFwiRG9uZVwiIHNlY3Rpb25cbiAgICAgICAgY29uc3QgY29tcGxldGVkVGFza3MgPSB0aGlzLmZpbHRlclJlY2VudFRhc2tzKGthbmJhbkRhdGEuZG9uZSwgNyk7XG5cbiAgICAgICAgLy8gQnVpbGQgbWFwIG9mIHByb2plY3Qgbm90ZXMgd2l0aCB0aGVpciB0YXNrc1xuICAgICAgICBjb25zdCBwcm9qZWN0TWFwID0gbmV3IE1hcCgpOyAvLyBwcm9qZWN0IHdpa2lsaW5rIC0+IHtvcGVuOiBbXSwgY29tcGxldGVkOiBbXX1cblxuICAgICAgICAvLyBQcm9jZXNzIGFjdGl2ZSB0YXNrcyBmcm9tIGthbmJhblxuICAgICAgICBmb3IgKGNvbnN0IHRhc2sgb2YgYWN0aXZlVGFza3MpIHtcbiAgICAgICAgICAgIGNvbnN0IHdpa2lsaW5rcyA9IHRhc2subWF0Y2goL1xcW1xcWyhbXlxcXV0rKVxcXVxcXS9nKTtcbiAgICAgICAgICAgIGlmICh3aWtpbGlua3MpIHtcbiAgICAgICAgICAgICAgICBmb3IgKGNvbnN0IGxpbmsgb2Ygd2lraWxpbmtzKSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IHByb2plY3ROYW1lID0gbGluay5zbGljZSgyLCAtMik7XG5cbiAgICAgICAgICAgICAgICAgICAgLy8gQ2hlY2sgaWYgcHJvamVjdCBleGlzdHMgaW4gZm9sZGVyXG4gICAgICAgICAgICAgICAgICAgIGlmIChwcm9qZWN0Rm9sZGVyKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBwcm9qZWN0RmlsZSA9IHRoaXMuYXBwLnZhdWx0LmdldEFic3RyYWN0RmlsZUJ5UGF0aChgJHtwcm9qZWN0Rm9sZGVyfS8ke3Byb2plY3ROYW1lfS5tZGApO1xuICAgICAgICAgICAgICAgICAgICAgICAgaWYgKCFwcm9qZWN0RmlsZSkgY29udGludWU7XG4gICAgICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgICAgICBpZiAoIXByb2plY3RNYXAuaGFzKGxpbmspKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBwcm9qZWN0TWFwLnNldChsaW5rLCB7IG9wZW46IFtdLCBjb21wbGV0ZWQ6IFtdIH0pO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIHByb2plY3RNYXAuZ2V0KGxpbmspLm9wZW4ucHVzaCh0YXNrKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICAvLyBQcm9jZXNzIGNvbXBsZXRlZCB0YXNrcyBmcm9tIGthbmJhblxuICAgICAgICBmb3IgKGNvbnN0IHRhc2sgb2YgY29tcGxldGVkVGFza3MpIHtcbiAgICAgICAgICAgIGNvbnN0IHdpa2lsaW5rcyA9IHRhc2subWF0Y2goL1xcW1xcWyhbXlxcXV0rKVxcXVxcXS9nKTtcbiAgICAgICAgICAgIGlmICh3aWtpbGlua3MpIHtcbiAgICAgICAgICAgICAgICBmb3IgKGNvbnN0IGxpbmsgb2Ygd2lraWxpbmtzKSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IHByb2plY3ROYW1lID0gbGluay5zbGljZSgyLCAtMik7XG5cbiAgICAgICAgICAgICAgICAgICAgLy8gQ2hlY2sgaWYgcHJvamVjdCBleGlzdHMgaW4gZm9sZGVyXG4gICAgICAgICAgICAgICAgICAgIGlmIChwcm9qZWN0Rm9sZGVyKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBwcm9qZWN0RmlsZSA9IHRoaXMuYXBwLnZhdWx0LmdldEFic3RyYWN0RmlsZUJ5UGF0aChgJHtwcm9qZWN0Rm9sZGVyfS8ke3Byb2plY3ROYW1lfS5tZGApO1xuICAgICAgICAgICAgICAgICAgICAgICAgaWYgKCFwcm9qZWN0RmlsZSkgY29udGludWU7XG4gICAgICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgICAgICBpZiAoIXByb2plY3RNYXAuaGFzKGxpbmspKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBwcm9qZWN0TWFwLnNldChsaW5rLCB7IG9wZW46IFtdLCBjb21wbGV0ZWQ6IFtdIH0pO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIHByb2plY3RNYXAuZ2V0KGxpbmspLmNvbXBsZXRlZC5wdXNoKHRhc2spO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIC8vIElmIHByb2plY3RGb2xkZXIgc3BlY2lmaWVkLCBhbHNvIGV4dHJhY3QgdGFza3MgZGlyZWN0bHkgZnJvbSBwcm9qZWN0IG5vdGVzXG4gICAgICAgIGlmIChwcm9qZWN0Rm9sZGVyKSB7XG4gICAgICAgICAgICBjb25zdCBmaWxlcyA9IHRoaXMuYXBwLnZhdWx0LmdldE1hcmtkb3duRmlsZXMoKVxuICAgICAgICAgICAgICAgIC5maWx0ZXIoZmlsZSA9PiBmaWxlLnBhdGguc3RhcnRzV2l0aChwcm9qZWN0Rm9sZGVyICsgJy8nKSk7XG5cbiAgICAgICAgICAgIGZvciAoY29uc3QgZmlsZSBvZiBmaWxlcykge1xuICAgICAgICAgICAgICAgIGNvbnN0IGNvbnRlbnQgPSBhd2FpdCB0aGlzLmFwcC52YXVsdC5yZWFkKGZpbGUpO1xuICAgICAgICAgICAgICAgIGNvbnN0IGxpbmsgPSBgW1ske2ZpbGUuYmFzZW5hbWV9XV1gO1xuXG4gICAgICAgICAgICAgICAgaWYgKCFwcm9qZWN0TWFwLmhhcyhsaW5rKSkge1xuICAgICAgICAgICAgICAgICAgICBwcm9qZWN0TWFwLnNldChsaW5rLCB7IG9wZW46IFtdLCBjb21wbGV0ZWQ6IFtdIH0pO1xuICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgIC8vIEV4dHJhY3QgdGFza3MgZnJvbSBub3RlXG4gICAgICAgICAgICAgICAgY29uc3QgdGFza1JlZ2V4ID0gL15bXFxzLV0qXFxbWyB4WF1cXF1cXHMrKC4rKSQvZ207XG4gICAgICAgICAgICAgICAgY29uc3QgbWF0Y2hlcyA9IFsuLi5jb250ZW50Lm1hdGNoQWxsKHRhc2tSZWdleCldO1xuXG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCBtYXRjaCBvZiBtYXRjaGVzKSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGZ1bGxMaW5lID0gbWF0Y2hbMF07XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGlzQ29tcGxldGVkID0gL1xcW3hcXF0vaS50ZXN0KGZ1bGxMaW5lKTtcblxuICAgICAgICAgICAgICAgICAgICBpZiAoaXNDb21wbGV0ZWQpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIC8vIENoZWNrIGlmIGNvbXBsZXRlZCByZWNlbnRseVxuICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgZGF0ZU1hdGNoID0gZnVsbExpbmUubWF0Y2goL1x1MjcwNVxccysoXFxkezR9KS0oXFxkezJ9KS0oXFxkezJ9KS8pO1xuICAgICAgICAgICAgICAgICAgICAgICAgaWYgKGRhdGVNYXRjaCkge1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IHRhc2tEYXRlID0gbmV3IERhdGUoZGF0ZU1hdGNoWzFdLCBkYXRlTWF0Y2hbMl0gLSAxLCBkYXRlTWF0Y2hbM10pO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IGN1dG9mZkRhdGUgPSBuZXcgRGF0ZSgpO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIGN1dG9mZkRhdGUuc2V0RGF0ZShjdXRvZmZEYXRlLmdldERhdGUoKSAtIDcpO1xuXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgaWYgKHRhc2tEYXRlID49IGN1dG9mZkRhdGUpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgcHJvamVjdE1hcC5nZXQobGluaykuY29tcGxldGVkLnB1c2goZnVsbExpbmUpO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHByb2plY3RNYXAuZ2V0KGxpbmspLm9wZW4ucHVzaChmdWxsTGluZSk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICAvLyBGb3JtYXQgb3V0cHV0IGdyb3VwZWQgYnkgcHJvamVjdFxuICAgICAgICBpZiAocHJvamVjdE1hcC5zaXplID4gMCkge1xuICAgICAgICAgICAgY29uc3Qgc29ydGVkUHJvamVjdHMgPSBBcnJheS5mcm9tKHByb2plY3RNYXAua2V5cygpKS5zb3J0KCk7XG5cbiAgICAgICAgICAgIGZvciAoY29uc3QgcHJvamVjdExpbmsgb2Ygc29ydGVkUHJvamVjdHMpIHtcbiAgICAgICAgICAgICAgICBjb25zdCB0YXNrcyA9IHByb2plY3RNYXAuZ2V0KHByb2plY3RMaW5rKTtcblxuICAgICAgICAgICAgICAgIC8vIE9ubHkgc2hvdyBwcm9qZWN0cyB3aXRoIHRhc2tzXG4gICAgICAgICAgICAgICAgaWYgKHRhc2tzLm9wZW4ubGVuZ3RoID4gMCB8fCB0YXNrcy5jb21wbGV0ZWQubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgICAgICAgICBsaW5lcy5wdXNoKCcnKTtcbiAgICAgICAgICAgICAgICAgICAgbGluZXMucHVzaChgKioke3Byb2plY3RMaW5rfSoqYCk7XG5cbiAgICAgICAgICAgICAgICAgICAgLy8gU2hvdyBvcGVuIHRhc2tzXG4gICAgICAgICAgICAgICAgICAgIGZvciAoY29uc3QgdGFzayBvZiB0YXNrcy5vcGVuKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBsaW5lcy5wdXNoKHRhc2spO1xuICAgICAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICAgICAgLy8gU2hvdyBjb21wbGV0ZWQgdGFza3NcbiAgICAgICAgICAgICAgICAgICAgZm9yIChjb25zdCB0YXNrIG9mIHRhc2tzLmNvbXBsZXRlZCkge1xuICAgICAgICAgICAgICAgICAgICAgICAgbGluZXMucHVzaCh0YXNrKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgLy8gQ2F0Y2gtYWxsIHNlY3Rpb24gZm9yIG9ycGhhbmVkIGNvbXBsZXRlZCB0YXNrc1xuICAgICAgICAgICAgY29uc3Qgb3JwaGFuZWRDb21wbGV0ZWQgPSBbXTtcbiAgICAgICAgICAgIGZvciAoY29uc3QgdGFzayBvZiBjb21wbGV0ZWRUYXNrcykge1xuICAgICAgICAgICAgICAgIGNvbnN0IHdpa2lsaW5rcyA9IHRhc2subWF0Y2goL1xcW1xcWyhbXlxcXV0rKVxcXVxcXS9nKTtcbiAgICAgICAgICAgICAgICBpZiAoIXdpa2lsaW5rcyB8fCB3aWtpbGlua3MubGVuZ3RoID09PSAwKSB7XG4gICAgICAgICAgICAgICAgICAgIG9ycGhhbmVkQ29tcGxldGVkLnB1c2godGFzayk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICBpZiAob3JwaGFuZWRDb21wbGV0ZWQubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgICAgIGxpbmVzLnB1c2goJycpO1xuICAgICAgICAgICAgICAgIGxpbmVzLnB1c2goJypPdGhlciBjb21wbGV0ZWQgaXRlbXMgKG5vdCBsaW5rZWQgdG8gc3BlY2lmaWMgcHJvamVjdCBub3Rlcyk6KicpO1xuICAgICAgICAgICAgICAgIGZvciAoY29uc3QgdGFzayBvZiBvcnBoYW5lZENvbXBsZXRlZCkge1xuICAgICAgICAgICAgICAgICAgICBsaW5lcy5wdXNoKHRhc2spO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgIGxpbmVzLnB1c2goJy0gKihubyBhY3RpdmUgcHJvamVjdHMgdGhpcyB3ZWVrKSonKTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IHJlc3VsdCA9IGxpbmVzLmpvaW4oJ1xcbicpO1xuICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHsgcHJvamVjdEZvbGRlciwgcHJvamVjdENvdW50OiBwcm9qZWN0TWFwLnNpemUgfSk7XG4gICAgICAgIHJldHVybiByZXN1bHQ7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogRm9ybWF0IHRoZSBCbG9ja2VkIHNlY3Rpb24gY29udGVudFxuICAgICAqL1xuICAgIGZvcm1hdEJsb2NrZWRTZWN0aW9uKGthbmJhbkRhdGEpIHtcbiAgICAgICAgY29uc3QgbGluZXMgPSBbJypBdXRvLXVwZGF0ZWQgZnJvbSBQcm9qZWN0IERhc2hib2FyZCBcIkJsb2NrZWRcIiBzZWN0aW9uKicsICcnXTtcblxuICAgICAgICBpZiAoa2FuYmFuRGF0YS5ibG9ja2VkLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIGZvciAoY29uc3QgdGFzayBvZiBrYW5iYW5EYXRhLmJsb2NrZWQpIHtcbiAgICAgICAgICAgICAgICAvLyBSZW1vdmUgY2hlY2tib3ggYW5kIGZvcm1hdFxuICAgICAgICAgICAgICAgIGNvbnN0IHRleHQgPSB0YXNrLnJlcGxhY2UoL14tXFxzK1xcW1sgeF1cXF1cXHMrL2ksICcnKTtcbiAgICAgICAgICAgICAgICBsaW5lcy5wdXNoKGAtICR7dGV4dH1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgIGxpbmVzLnB1c2goJy0gKihub25lKSonKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiBsaW5lcy5qb2luKCdcXG4nKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBGb3JtYXQgdGhlIEhpZ2hsaWdodHMgc2VjdGlvbiBjb250ZW50XG4gICAgICovXG4gICAgZm9ybWF0SGlnaGxpZ2h0c1NlY3Rpb24oa2FuYmFuRGF0YSkge1xuICAgICAgICBjb25zdCBsaW5lcyA9IFsnKkNvbXBsZXRlZCB0YXNrcyBmcm9tIFByb2plY3QgRGFzaGJvYXJkIFwiRG9uZVwiIHNlY3Rpb24qJywgJyddO1xuXG4gICAgICAgIGlmIChrYW5iYW5EYXRhLmRvbmUubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgLy8gR2V0IHRhc2tzIGZyb20gbGFzdCA3IGRheXNcbiAgICAgICAgICAgIGNvbnN0IHJlY2VudFRhc2tzID0gdGhpcy5maWx0ZXJSZWNlbnRUYXNrcyhrYW5iYW5EYXRhLmRvbmUsIDcpO1xuICAgICAgICAgICAgaWYgKHJlY2VudFRhc2tzLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgICAgICBsaW5lcy5wdXNoKC4uLnJlY2VudFRhc2tzLnNsaWNlKDAsIDEwKSk7XG4gICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIGxpbmVzLnB1c2goJy0gKihubyBjb21wbGV0ZWQgdGFza3MgdGhpcyB3ZWVrKSonKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgIGxpbmVzLnB1c2goJy0gKihubyBjb21wbGV0ZWQgdGFza3MgdGhpcyB3ZWVrKSonKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiBsaW5lcy5qb2luKCdcXG4nKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBGaWx0ZXIgdGFza3MgY29tcGxldGVkIGluIHRoZSBsYXN0IE4gZGF5c1xuICAgICAqL1xuICAgIGZpbHRlclJlY2VudFRhc2tzKHRhc2tzLCBkYXlzKSB7XG4gICAgICAgIGNvbnN0IGN1dG9mZkRhdGUgPSBuZXcgRGF0ZSgpO1xuICAgICAgICBjdXRvZmZEYXRlLnNldERhdGUoY3V0b2ZmRGF0ZS5nZXREYXRlKCkgLSBkYXlzKTtcblxuICAgICAgICByZXR1cm4gdGFza3MuZmlsdGVyKHRhc2sgPT4ge1xuICAgICAgICAgICAgY29uc3QgZGF0ZU1hdGNoID0gdGFzay5tYXRjaCgvXHUyNzA1XFxzKyhcXGR7NH0pLShcXGR7Mn0pLShcXGR7Mn0pLyk7XG4gICAgICAgICAgICBpZiAoZGF0ZU1hdGNoKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgdGFza0RhdGUgPSBuZXcgRGF0ZShkYXRlTWF0Y2hbMV0sIGRhdGVNYXRjaFsyXSAtIDEsIGRhdGVNYXRjaFszXSk7XG4gICAgICAgICAgICAgICAgcmV0dXJuIHRhc2tEYXRlID49IGN1dG9mZkRhdGU7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm4gdHJ1ZTsgLy8gSW5jbHVkZSB0YXNrcyB3aXRob3V0IGRhdGVzXG4gICAgICAgIH0pO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIEV4dHJhY3QgdGFza3MgZnJvbSBub3RlcyBpbiBhIHByb2plY3QgZm9sZGVyXG4gICAgICogUmV0dXJucyBhbiBvYmplY3Qgd2l0aCBhY3RpdmUgYW5kIGNvbXBsZXRlZCB0YXNrc1xuICAgICAqL1xuICAgIGFzeW5jIGV4dHJhY3RUYXNrc0Zyb21Qcm9qZWN0Rm9sZGVyKHByb2plY3RGb2xkZXIpIHtcbiAgICAgICAgY29uc3QgYWN0aXZlVGFza3MgPSBbXTtcbiAgICAgICAgY29uc3QgY29tcGxldGVkVGFza3MgPSBbXTtcblxuICAgICAgICB0cnkge1xuICAgICAgICAgICAgLy8gR2V0IGFsbCBtYXJrZG93biBmaWxlcyBpbiB0aGUgcHJvamVjdCBmb2xkZXJcbiAgICAgICAgICAgIGNvbnN0IGZpbGVzID0gdGhpcy5hcHAudmF1bHQuZ2V0TWFya2Rvd25GaWxlcygpXG4gICAgICAgICAgICAgICAgLmZpbHRlcihmaWxlID0+IGZpbGUucGF0aC5zdGFydHNXaXRoKHByb2plY3RGb2xkZXIgKyAnLycpKTtcblxuICAgICAgICAgICAgZm9yIChjb25zdCBmaWxlIG9mIGZpbGVzKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgY29udGVudCA9IGF3YWl0IHRoaXMuYXBwLnZhdWx0LnJlYWQoZmlsZSk7XG5cbiAgICAgICAgICAgICAgICAvLyBFeHRyYWN0IHRhc2sgbGluZXMgKGJvdGggY29tcGxldGVkIGFuZCBpbmNvbXBsZXRlKVxuICAgICAgICAgICAgICAgIGNvbnN0IHRhc2tSZWdleCA9IC9eW1xccy1dKlxcW1sgeFhdXFxdXFxzKyguKykkL2dtO1xuICAgICAgICAgICAgICAgIGNvbnN0IG1hdGNoZXMgPSBbLi4uY29udGVudC5tYXRjaEFsbCh0YXNrUmVnZXgpXTtcblxuICAgICAgICAgICAgICAgIGZvciAoY29uc3QgbWF0Y2ggb2YgbWF0Y2hlcykge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBmdWxsTGluZSA9IG1hdGNoWzBdO1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBpc0NvbXBsZXRlZCA9IC9cXFt4XFxdL2kudGVzdChmdWxsTGluZSk7XG5cbiAgICAgICAgICAgICAgICAgICAgaWYgKGlzQ29tcGxldGVkKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb21wbGV0ZWRUYXNrcy5wdXNoKGZ1bGxMaW5lKTtcbiAgICAgICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGFjdGl2ZVRhc2tzLnB1c2goZnVsbExpbmUpO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcihgRXJyb3IgZXh0cmFjdGluZyB0YXNrcyBmcm9tICR7cHJvamVjdEZvbGRlcn06YCwgZXJyb3IpO1xuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIHsgYWN0aXZlVGFza3MsIGNvbXBsZXRlZFRhc2tzIH07XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogRXNjYXBlIHNwZWNpYWwgcmVnZXggY2hhcmFjdGVyc1xuICAgICAqL1xuICAgIGVzY2FwZVJlZ2V4KHN0cikge1xuICAgICAgICByZXR1cm4gc3RyLnJlcGxhY2UoL1suKis/XiR7fSgpfFtcXF1cXFxcXS9nLCAnXFxcXCQmJyk7XG4gICAgfVxufVxuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBUQVNLIE1BTkFHRVJcbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cblxuY2xhc3MgVGFza01hbmFnZXIge1xuICAgIGNvbnN0cnVjdG9yKGFwcCwgc2V0dGluZ3MsIHByb2ZpbGVyKSB7XG4gICAgICAgIHRoaXMuYXBwID0gYXBwO1xuICAgICAgICB0aGlzLnNldHRpbmdzID0gc2V0dGluZ3M7XG4gICAgICAgIHRoaXMucHJvZmlsZXIgPSBwcm9maWxlcjtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBDYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4gYSBmaWxlIGJ5IHJlcGxhY2luZyBjaGVja2JveGVzXG4gICAgICogQ29udmVydHM6IC0gWyBdIHRhc2sgLT4gLSBbLV0gdGFza1xuICAgICAqIEFsc28gaGFuZGxlczogKiBbIF0gdGFzayBhbmQgKyBbIF0gdGFza1xuICAgICAqL1xuICAgIGFzeW5jIGNhbmNlbFRhc2tzSW5GaWxlKGZpbGUpIHtcbiAgICAgICAgaWYgKCFmaWxlKSByZXR1cm4geyBtb2RpZmllZDogZmFsc2UsIHRhc2tDb3VudDogMCB9O1xuXG4gICAgICAgIGNvbnN0IGhhbmRsZSA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCd0YXNrczpjYW5jZWwtZmlsZScpO1xuXG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBjb25zdCBjb250ZW50ID0gYXdhaXQgdGhpcy5hcHAudmF1bHQucmVhZChmaWxlKTtcbiAgICAgICAgICAgIGNvbnN0IGxpbmVzID0gY29udGVudC5zcGxpdCgnXFxuJyk7XG4gICAgICAgICAgICBsZXQgbW9kaWZpZWQgPSBmYWxzZTtcbiAgICAgICAgICAgIGxldCB0YXNrQ291bnQgPSAwO1xuXG4gICAgICAgICAgICBjb25zdCBuZXdMaW5lcyA9IGxpbmVzLm1hcChsaW5lID0+IHtcbiAgICAgICAgICAgICAgICAvLyBNYXRjaCB0YXNrIGxpbmVzIHdpdGggb3BlbiBjaGVja2JveGVzOiAtIFsgXSwgKiBbIF0sIG9yICsgWyBdXG4gICAgICAgICAgICAgICAgLy8gUmVnZXggZXhwbGFuYXRpb246XG4gICAgICAgICAgICAgICAgLy8gXihcXHMqKSAgICAgIC0gU3RhcnQgb2YgbGluZSwgY2FwdHVyZSBsZWFkaW5nIHdoaXRlc3BhY2VcbiAgICAgICAgICAgICAgICAvLyAoWy0qK10pICAgICAtIENhcHR1cmUgbGlzdCBtYXJrZXJcbiAgICAgICAgICAgICAgICAvLyBcXHMrICAgICAgICAgLSBPbmUgb3IgbW9yZSBzcGFjZXMgYWZ0ZXIgbWFya2VyXG4gICAgICAgICAgICAgICAgLy8gXFxbICAgICAgICAgIC0gT3BlbmluZyBicmFja2V0IChlc2NhcGVkKVxuICAgICAgICAgICAgICAgIC8vIFxccyAgICAgICAgICAtIFNwYWNlIGluc2lkZSBjaGVja2JveFxuICAgICAgICAgICAgICAgIC8vIFxcXSAgICAgICAgICAtIENsb3NpbmcgYnJhY2tldCAoZXNjYXBlZClcbiAgICAgICAgICAgICAgICAvLyAoLiopICAgICAgICAtIENhcHR1cmUgZXZlcnl0aGluZyBhZnRlciBjaGVja2JveCAoaW5jbHVkaW5nIGVtcHR5KVxuICAgICAgICAgICAgICAgIGNvbnN0IHRhc2tNYXRjaCA9IGxpbmUubWF0Y2goL14oXFxzKikoWy0qK10pXFxzK1xcW1xcc1xcXSguKikvKTtcblxuICAgICAgICAgICAgICAgIGlmICh0YXNrTWF0Y2gpIHtcbiAgICAgICAgICAgICAgICAgICAgdGFza0NvdW50Kys7XG4gICAgICAgICAgICAgICAgICAgIG1vZGlmaWVkID0gdHJ1ZTtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgWywgaW5kZW50LCBtYXJrZXIsIHRhc2tUZXh0XSA9IHRhc2tNYXRjaDtcbiAgICAgICAgICAgICAgICAgICAgLy8gUmV0dXJuIGNhbmNlbGxlZCB0YXNrIGZvcm1hdFxuICAgICAgICAgICAgICAgICAgICAvLyB0YXNrVGV4dCBhbHJlYWR5IGluY2x1ZGVzIGFueSBsZWFkaW5nL3RyYWlsaW5nIHNwYWNlc1xuICAgICAgICAgICAgICAgICAgICByZXR1cm4gYCR7aW5kZW50fSR7bWFya2VyfSBbLV0ke3Rhc2tUZXh0fWA7XG4gICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgcmV0dXJuIGxpbmU7XG4gICAgICAgICAgICB9KTtcblxuICAgICAgICAgICAgaWYgKG1vZGlmaWVkKSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5hcHAudmF1bHQubW9kaWZ5KGZpbGUsIG5ld0xpbmVzLmpvaW4oJ1xcbicpKTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKGhhbmRsZSwgeyBmaWxlOiBmaWxlLm5hbWUsIHRhc2tDb3VudCwgbW9kaWZpZWQgfSk7XG5cbiAgICAgICAgICAgIHJldHVybiB7IG1vZGlmaWVkLCB0YXNrQ291bnQgfTtcbiAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoYFF1aWNrIFBBUkE6IEVycm9yIGNhbmNlbGxpbmcgdGFza3MgaW4gJHtmaWxlLm5hbWV9OmAsIGVycm9yKTtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUpO1xuICAgICAgICAgICAgcmV0dXJuIHsgbW9kaWZpZWQ6IGZhbHNlLCB0YXNrQ291bnQ6IDAsIGVycm9yIH07XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBDYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4gQXJjaGl2ZSBmb2xkZXJcbiAgICAgKi9cbiAgICBhc3luYyBjYW5jZWxBcmNoaXZlVGFza3MoKSB7XG4gICAgICAgIGNvbnN0IGhhbmRsZSA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCd0YXNrczpjYW5jZWwtYXJjaGl2ZScpO1xuICAgICAgICBjb25zdCBhcmNoaXZlRm9sZGVyUGF0aCA9IHRoaXMuc2V0dGluZ3MucGFyYUZvbGRlcnM/LmFyY2hpdmUgfHwgJzQgLSBBUkNISVZFJztcblxuICAgICAgICAvLyBHZXQgYWxsIG1hcmtkb3duIGZpbGVzIGluIHRoZSBhcmNoaXZlIGZvbGRlclxuICAgICAgICBjb25zdCBhbGxGaWxlcyA9IHRoaXMuYXBwLnZhdWx0LmdldE1hcmtkb3duRmlsZXMoKTtcbiAgICAgICAgY29uc3QgYXJjaGl2ZUZpbGVzID0gYWxsRmlsZXMuZmlsdGVyKGZpbGUgPT5cbiAgICAgICAgICAgIGZpbGUucGF0aC5zdGFydHNXaXRoKGFyY2hpdmVGb2xkZXJQYXRoICsgJy8nKSB8fCBmaWxlLnBhdGggPT09IGFyY2hpdmVGb2xkZXJQYXRoXG4gICAgICAgICk7XG5cbiAgICAgICAgaWYgKGFyY2hpdmVGaWxlcy5sZW5ndGggPT09IDApIHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoYE5vIGZpbGVzIGZvdW5kIGluICR7YXJjaGl2ZUZvbGRlclBhdGh9YCk7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlKTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIG5ldyBOb3RpY2UoYFNjYW5uaW5nICR7YXJjaGl2ZUZpbGVzLmxlbmd0aH0gZmlsZXMgaW4gQXJjaGl2ZS4uLmApO1xuXG4gICAgICAgIGxldCBmaWxlc01vZGlmaWVkID0gMDtcbiAgICAgICAgbGV0IHRvdGFsVGFza3NDYW5jZWxsZWQgPSAwO1xuICAgICAgICBjb25zdCBlcnJvcnMgPSBbXTtcblxuICAgICAgICBmb3IgKGNvbnN0IGZpbGUgb2YgYXJjaGl2ZUZpbGVzKSB7XG4gICAgICAgICAgICBjb25zdCByZXN1bHQgPSBhd2FpdCB0aGlzLmNhbmNlbFRhc2tzSW5GaWxlKGZpbGUpO1xuXG4gICAgICAgICAgICBpZiAocmVzdWx0LmVycm9yKSB7XG4gICAgICAgICAgICAgICAgZXJyb3JzLnB1c2goeyBmaWxlOiBmaWxlLm5hbWUsIGVycm9yOiByZXN1bHQuZXJyb3IgfSk7XG4gICAgICAgICAgICB9IGVsc2UgaWYgKHJlc3VsdC5tb2RpZmllZCkge1xuICAgICAgICAgICAgICAgIGZpbGVzTW9kaWZpZWQrKztcbiAgICAgICAgICAgICAgICB0b3RhbFRhc2tzQ2FuY2VsbGVkICs9IHJlc3VsdC50YXNrQ291bnQ7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICAvLyBTaG93IHN1bW1hcnlcbiAgICAgICAgaWYgKGVycm9ycy5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKFxuICAgICAgICAgICAgICAgIGBDb21wbGV0ZWQgd2l0aCBlcnJvcnM6ICR7ZmlsZXNNb2RpZmllZH0gZmlsZXMgdXBkYXRlZCwgYCArXG4gICAgICAgICAgICAgICAgYCR7dG90YWxUYXNrc0NhbmNlbGxlZH0gdGFza3MgY2FuY2VsbGVkLCAke2Vycm9ycy5sZW5ndGh9IGVycm9yc2BcbiAgICAgICAgICAgICk7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKCdRdWljayBQQVJBOiBFcnJvcnMgZHVyaW5nIHRhc2sgY2FuY2VsbGF0aW9uOicsIGVycm9ycyk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKFxuICAgICAgICAgICAgICAgIGBBcmNoaXZlIHRhc2tzIGNhbmNlbGxlZDogJHt0b3RhbFRhc2tzQ2FuY2VsbGVkfSB0YXNrcyBpbiAke2ZpbGVzTW9kaWZpZWR9IGZpbGVzYFxuICAgICAgICAgICAgKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUsIHtcbiAgICAgICAgICAgIGFyY2hpdmVGaWxlczogYXJjaGl2ZUZpbGVzLmxlbmd0aCxcbiAgICAgICAgICAgIGZpbGVzTW9kaWZpZWQsXG4gICAgICAgICAgICB0b3RhbFRhc2tzQ2FuY2VsbGVkLFxuICAgICAgICAgICAgZXJyb3JzOiBlcnJvcnMubGVuZ3RoXG4gICAgICAgIH0pO1xuXG4gICAgICAgIGlmICh0aGlzLnNldHRpbmdzLmRpYWdub3N0aWNzLnByb2ZpbGluZ0VuYWJsZWQpIHsgY29uc29sZS5sb2coYFF1aWNrIFBBUkE6IEFyY2hpdmUgdGFzayBjYW5jZWxsYXRpb24gY29tcGxldGUgLSAke2ZpbGVzTW9kaWZpZWR9IGZpbGVzLCAke3RvdGFsVGFza3NDYW5jZWxsZWR9IHRhc2tzYCk7IH1cbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBDYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4gY3VycmVudCBmaWxlXG4gICAgICovXG4gICAgYXN5bmMgY2FuY2VsQ3VycmVudEZpbGVUYXNrcygpIHtcbiAgICAgICAgY29uc3QgaGFuZGxlID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ3Rhc2tzOmNhbmNlbC1jdXJyZW50Jyk7XG4gICAgICAgIGNvbnN0IGZpbGUgPSB0aGlzLmFwcC53b3Jrc3BhY2UuZ2V0QWN0aXZlRmlsZSgpO1xuXG4gICAgICAgIGlmICghZmlsZSkge1xuICAgICAgICAgICAgbmV3IE5vdGljZSgnTm8gYWN0aXZlIGZpbGUnKTtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUpO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgdGhpcy5jYW5jZWxUYXNrc0luRmlsZShmaWxlKTtcblxuICAgICAgICBpZiAocmVzdWx0LmVycm9yKSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKGBFcnJvciBjYW5jZWxsaW5nIHRhc2tzOiAke3Jlc3VsdC5lcnJvci5tZXNzYWdlfWApO1xuICAgICAgICB9IGVsc2UgaWYgKHJlc3VsdC5tb2RpZmllZCkge1xuICAgICAgICAgICAgbmV3IE5vdGljZShgQ2FuY2VsbGVkICR7cmVzdWx0LnRhc2tDb3VudH0gdGFza3MgaW4gJHtmaWxlLm5hbWV9YCk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKCdObyBvcGVuIHRhc2tzIGZvdW5kIGluIGN1cnJlbnQgZmlsZScpO1xuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKGhhbmRsZSk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogUHJldmlldyB3aGljaCB0YXNrcyB3b3VsZCBiZSBjYW5jZWxsZWQgKGRyeSBydW4pXG4gICAgICovXG4gICAgYXN5bmMgcHJldmlld0FyY2hpdmVUYXNrQ2FuY2VsbGF0aW9uKCkge1xuICAgICAgICBjb25zdCBoYW5kbGUgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgndGFza3M6cHJldmlldy1hcmNoaXZlJyk7XG4gICAgICAgIGNvbnN0IGFyY2hpdmVGb2xkZXJQYXRoID0gdGhpcy5zZXR0aW5ncy5wYXJhRm9sZGVycz8uYXJjaGl2ZSB8fCAnNCAtIEFSQ0hJVkUnO1xuXG4gICAgICAgIGNvbnN0IGFsbEZpbGVzID0gdGhpcy5hcHAudmF1bHQuZ2V0TWFya2Rvd25GaWxlcygpO1xuICAgICAgICBjb25zdCBhcmNoaXZlRmlsZXMgPSBhbGxGaWxlcy5maWx0ZXIoZmlsZSA9PlxuICAgICAgICAgICAgZmlsZS5wYXRoLnN0YXJ0c1dpdGgoYXJjaGl2ZUZvbGRlclBhdGggKyAnLycpIHx8IGZpbGUucGF0aCA9PT0gYXJjaGl2ZUZvbGRlclBhdGhcbiAgICAgICAgKTtcblxuICAgICAgICBpZiAoYXJjaGl2ZUZpbGVzLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICAgICAgbmV3IE5vdGljZShgTm8gZmlsZXMgZm91bmQgaW4gJHthcmNoaXZlRm9sZGVyUGF0aH1gKTtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUpO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgbGV0IHRvdGFsVGFza3MgPSAwO1xuICAgICAgICBjb25zdCBmaWxlc1dpdGhUYXNrcyA9IFtdO1xuXG4gICAgICAgIGZvciAoY29uc3QgZmlsZSBvZiBhcmNoaXZlRmlsZXMpIHtcbiAgICAgICAgICAgIGNvbnN0IGNvbnRlbnQgPSBhd2FpdCB0aGlzLmFwcC52YXVsdC5yZWFkKGZpbGUpO1xuICAgICAgICAgICAgY29uc3QgdGFza01hdGNoZXMgPSBjb250ZW50Lm1hdGNoKC9eKFxccyopKFstKitdKVxccytcXFtcXHNcXF0oLiopL2dtKTtcblxuICAgICAgICAgICAgaWYgKHRhc2tNYXRjaGVzICYmIHRhc2tNYXRjaGVzLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgICAgICB0b3RhbFRhc2tzICs9IHRhc2tNYXRjaGVzLmxlbmd0aDtcbiAgICAgICAgICAgICAgICBmaWxlc1dpdGhUYXNrcy5wdXNoKHtcbiAgICAgICAgICAgICAgICAgICAgcGF0aDogZmlsZS5wYXRoLFxuICAgICAgICAgICAgICAgICAgICBuYW1lOiBmaWxlLm5hbWUsXG4gICAgICAgICAgICAgICAgICAgIHRhc2tDb3VudDogdGFza01hdGNoZXMubGVuZ3RoXG4gICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBpZiAodG90YWxUYXNrcyA9PT0gMCkge1xuICAgICAgICAgICAgbmV3IE5vdGljZSgnTm8gb3BlbiB0YXNrcyBmb3VuZCBpbiBBcmNoaXZlIGZvbGRlcicpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgaWYgKHRoaXMuc2V0dGluZ3MuZGlhZ25vc3RpY3MucHJvZmlsaW5nRW5hYmxlZCkge1xuICAgICAgICAgICAgICAgIGNvbnNvbGUubG9nKCdRdWljayBQQVJBOiBBcmNoaXZlIHRhc2sgcHJldmlldzonLCB7XG4gICAgICAgICAgICAgICAgICAgIHRvdGFsRmlsZXM6IGFyY2hpdmVGaWxlcy5sZW5ndGgsXG4gICAgICAgICAgICAgICAgICAgIGZpbGVzV2l0aFRhc2tzOiBmaWxlc1dpdGhUYXNrcy5sZW5ndGgsXG4gICAgICAgICAgICAgICAgICAgIHRvdGFsT3BlblRhc2tzOiB0b3RhbFRhc2tzLFxuICAgICAgICAgICAgICAgICAgICBmaWxlczogZmlsZXNXaXRoVGFza3NcbiAgICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgbmV3IE5vdGljZShcbiAgICAgICAgICAgICAgICBgUHJldmlldzogJHt0b3RhbFRhc2tzfSBvcGVuIHRhc2tzIGZvdW5kIGluICR7ZmlsZXNXaXRoVGFza3MubGVuZ3RofSBmaWxlcy4gYCArXG4gICAgICAgICAgICAgICAgYENoZWNrIGNvbnNvbGUgZm9yIGRldGFpbHMuYFxuICAgICAgICAgICAgKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUsIHtcbiAgICAgICAgICAgIHRvdGFsVGFza3MsXG4gICAgICAgICAgICBmaWxlc1dpdGhUYXNrczogZmlsZXNXaXRoVGFza3MubGVuZ3RoXG4gICAgICAgIH0pO1xuICAgIH1cbn1cblxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuLy8gU0VUVElOR1MgVEFCXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG5cbmNsYXNzIFF1aWNrUGFyYVNldHRpbmdUYWIgZXh0ZW5kcyBQbHVnaW5TZXR0aW5nVGFiIHtcbiAgICBjb25zdHJ1Y3RvcihhcHAsIHBsdWdpbikge1xuICAgICAgICBzdXBlcihhcHAsIHBsdWdpbik7XG4gICAgICAgIHRoaXMucGx1Z2luID0gcGx1Z2luO1xuICAgIH1cblxuICAgIGRpc3BsYXkoKSB7XG4gICAgICAgIGNvbnN0IHsgY29udGFpbmVyRWwgfSA9IHRoaXM7XG4gICAgICAgIGNvbnRhaW5lckVsLmVtcHR5KCk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ2gxJywgeyB0ZXh0OiAnUXVpY2sgUEFSQSBTZXR0aW5ncycgfSk7XG5cbiAgICAgICAgLy8gSGVhZGVyIGRlc2NyaXB0aW9uXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgdGV4dDogJ1F1aWNrIFBBUkEgaGVscHMgeW91IG9yZ2FuaXplIHlvdXIgT2JzaWRpYW4gdmF1bHQgdXNpbmcgdGhlIFBBUkEgbWV0aG9kIChQcm9qZWN0cywgQXJlYXMsIFJlc291cmNlcywgQXJjaGl2ZSkuIFRoaXMgcGx1Z2luIGF1dG9tYXRlcyBmb2xkZXIgc2V0dXAsIHRlbXBsYXRlIGRlcGxveW1lbnQsIGFuZCB0YXNrIG1hbmFnZW1lbnQgZm9yIGFyY2hpdmVkIG5vdGVzLicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgdGV4dDogJ0xlYXJuIG1vcmUgYWJvdXQgUEFSQTogU2VlIHRoZSBcIlBBUkEgTWV0aG9kIE92ZXJ2aWV3XCIgbm90ZSBpbiB5b3VyIFJlc291cmNlcyBmb2xkZXIuJyxcbiAgICAgICAgICAgIGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbidcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ2hyJyk7XG5cbiAgICAgICAgLy8gQWN0aW9ucyBTZWN0aW9uIC0gQVQgVEhFIFRPUFxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbCkuc2V0TmFtZSgnUXVpY2sgQWN0aW9ucycpLnNldEhlYWRpbmcoKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdcdUQ4M0RcdURFODAgUnVuIFNldHVwIFdpemFyZCcpXG4gICAgICAgICAgICAuc2V0RGVzYygnTGF1bmNoIHRoZSBzdGVwLWJ5LXN0ZXAgc2V0dXAgd2l6YXJkIHRvIGNyZWF0ZSB5b3VyIFBBUkEgZm9sZGVyIHN0cnVjdHVyZSBhbmQgZGVwbG95IHRlbXBsYXRlcycpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnUnVuIFNldHVwIFdpemFyZCcpXG4gICAgICAgICAgICAgICAgLnNldEN0YSgpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5wcm92aXNpb25pbmdNYW5hZ2VyLnJ1blNldHVwV2l6YXJkKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1x1RDgzRFx1REQwRCBDaGVjayBEZXBlbmRlbmNpZXMnKVxuICAgICAgICAgICAgLnNldERlc2MoJ1ZlcmlmeSB0aGF0IHJlcXVpcmVkIHBsdWdpbnMgKFRlbXBsYXRlciwgVGFza3MpIGFyZSBpbnN0YWxsZWQuIE1ha2Ugc3VyZSBlYWNoIHBsdWdpbiBpcyBhbHNvIGFjdGl2ZSBhZnRlciBpbnN0YWxsYXRpb24uJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdDaGVjayBEZXBlbmRlbmNpZXMnKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uY2hlY2tEZXBlbmRlbmNpZXModHJ1ZSk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1x1RDgzQ1x1REZGN1x1RkUwRiBVcGRhdGUgQWxsIFBBUkEgVGFncycpXG4gICAgICAgICAgICAuc2V0RGVzYygnQnVsayB1cGRhdGUgUEFSQSB0YWdzIGZvciBhbGwgZmlsZXMgaW4geW91ciB2YXVsdCB0byBtYXRjaCB0aGVpciBjdXJyZW50IGZvbGRlciBsb2NhdGlvbnMnKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ1VwZGF0ZSBBbGwgVGFncycpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi50YWdnaW5nTWFuYWdlci5idWxrVXBkYXRlVGFncygpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdcdUQ4M0RcdURDREQgRGVwbG95IFBBUkEgVGVtcGxhdGVzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdJbnN0YWxsIGRlZmF1bHQgdGVtcGxhdGVzIGZvciBub3RlcyBpbiBlYWNoIFBBUkEgZm9sZGVyIChpbmJveCwgcHJvamVjdHMsIGFyZWFzLCByZXNvdXJjZXMsIGFyY2hpdmUpLCBwbHVzIHRoZSBQQVJBIE1ldGhvZCBPdmVydmlldyBndWlkZS4gVGhlc2UgYXJlIHN0YXJ0aW5nIHBvaW50cyB5b3UgY2FuIGN1c3RvbWl6ZSB0byB5b3VyIGxpa2luZy4gU2V0IHRoZXNlIHRlbXBsYXRlcyBpbiBUZW1wbGF0ZXIgcGx1Z2luIHNldHRpbmdzIHRvIHVzZSB0aGVtIHdoZW4gY3JlYXRpbmcgbmV3IG5vdGVzLiBPbmx5IGNyZWF0ZXMgbWlzc2luZyB0ZW1wbGF0ZXMsIHdpbGwgbm90IG92ZXJ3cml0ZSB5b3VyIGN1c3RvbWl6YXRpb25zLicpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnRGVwbG95IFRlbXBsYXRlcycpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi50ZW1wbGF0ZU1hbmFnZXIuZGVwbG95QWxsVGVtcGxhdGVzKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1x1Mjc0QyBDYW5jZWwgQXJjaGl2ZSBUYXNrcycpXG4gICAgICAgICAgICAuc2V0RGVzYygnQ2FuY2VsIGFsbCBvcGVuIHRhc2tzIGluIHlvdXIgQXJjaGl2ZSBmb2xkZXIuIFVzZWZ1bCBmb3IgY2xlYW5pbmcgdXAgdGFza3MgZnJvbSBjYW5jZWxsZWQgb3IgY29tcGxldGVkIHByb2plY3RzLicpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnQ2FuY2VsIEFyY2hpdmUgVGFza3MnKVxuICAgICAgICAgICAgICAgIC5zZXRXYXJuaW5nKClcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGlmIChjb25maXJtKCdUaGlzIHdpbGwgY2FuY2VsIGFsbCBvcGVuIHRhc2tzIGluIHlvdXIgQXJjaGl2ZSBmb2xkZXIgYnkgY29udmVydGluZyBbIF0gdG8gWy1dLiBUaGlzIGNhbm5vdCBiZSB1bmRvbmUgZXhjZXB0IHRocm91Z2ggdW5kbyBoaXN0b3J5LlxcblxcbkNvbnRpbnVlPycpKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi50YXNrTWFuYWdlci5jYW5jZWxBcmNoaXZlVGFza3MoKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICAvLyBEZXBlbmRlbmN5IGxpbmtzXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKS5zZXROYW1lKCdSZXF1aXJlZCBEZXBlbmRlbmNpZXMnKS5zZXRIZWFkaW5nKCk7XG5cbiAgICAgICAgY29uc3QgdGVtcGxhdGVyTGluayA9IGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdkaXYnLCB7IGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbicgfSk7XG4gICAgICAgIHRlbXBsYXRlckxpbmsuYXBwZW5kVGV4dCgnXFx1MjAyMiAnKTtcbiAgICAgICAgdGVtcGxhdGVyTGluay5jcmVhdGVFbCgnc3Ryb25nJywgeyB0ZXh0OiAnVGVtcGxhdGVyJyB9KTtcbiAgICAgICAgdGVtcGxhdGVyTGluay5hcHBlbmRUZXh0KCc6IFJlcXVpcmVkIGZvciB0ZW1wbGF0ZSB2YXJpYWJsZSBzdWJzdGl0dXRpb24uICcpO1xuICAgICAgICB0ZW1wbGF0ZXJMaW5rLmNyZWF0ZUVsKCdhJywgeyB0ZXh0OiAnSW5zdGFsbCBmcm9tIENvbW11bml0eSBQbHVnaW5zJywgaHJlZjogJ29ic2lkaWFuOi8vc2hvdy1wbHVnaW4/aWQ9dGVtcGxhdGVyLW9ic2lkaWFuJyB9KTtcblxuICAgICAgICBjb25zdCB0YXNrc0xpbmsgPSBjb250YWluZXJFbC5jcmVhdGVFbCgnZGl2JywgeyBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nIH0pO1xuICAgICAgICB0YXNrc0xpbmsuYXBwZW5kVGV4dCgnXFx1MjAyMiAnKTtcbiAgICAgICAgdGFza3NMaW5rLmNyZWF0ZUVsKCdzdHJvbmcnLCB7IHRleHQ6ICdUYXNrcycgfSk7XG4gICAgICAgIHRhc2tzTGluay5hcHBlbmRUZXh0KCc6IFJlcXVpcmVkIGZvciB0YXNrIG1hbmFnZW1lbnQgZmVhdHVyZXMuICcpO1xuICAgICAgICB0YXNrc0xpbmsuY3JlYXRlRWwoJ2EnLCB7IHRleHQ6ICdJbnN0YWxsIGZyb20gQ29tbXVuaXR5IFBsdWdpbnMnLCBocmVmOiAnb2JzaWRpYW46Ly9zaG93LXBsdWdpbj9pZD1vYnNpZGlhbi10YXNrcy1wbHVnaW4nIH0pO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdocicpO1xuXG4gICAgICAgIC8vIFBBUkEgRm9sZGVycyBTZWN0aW9uXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKS5zZXROYW1lKCdQQVJBIEZvbGRlciBDb25maWd1cmF0aW9uJykuc2V0SGVhZGluZygpO1xuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgIHRleHQ6ICdDb25maWd1cmUgdGhlIG5hbWVzIG9mIHlvdXIgZml2ZSBjb3JlIFBBUkEgZm9sZGVycy4gVGhlc2UgZm9sZGVycyB3aWxsIGJlIGNyZWF0ZWQgYXV0b21hdGljYWxseSBkdXJpbmcgc2V0dXAgaWYgdGhleSBkb25cXCd0IGV4aXN0LiBUaGUgcGx1Z2luIHVzZXMgdGhlc2UgcGF0aHMgdG8gZGV0ZXJtaW5lIHdoZXJlIG5vdGVzIGJlbG9uZyBhbmQgd2hhdCBwcm9wZXJ0aWVzIHRvIGFzc2lnbi4nLFxuICAgICAgICAgICAgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJ1xuICAgICAgICB9KTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgIHRleHQ6ICdOb3RlOiBGb2xkZXIgbmFtZXMgYXJlIGNhc2UtaW5zZW5zaXRpdmUuIFRoZSBwbHVnaW4gd2lsbCBtYXRjaCBcIjEgLSBwcm9qZWN0c1wiLCBcIjEgLSBQcm9qZWN0c1wiLCBvciBcIjEgLSBQUk9KRUNUU1wiIGVxdWFsbHkuJyxcbiAgICAgICAgICAgIGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbidcbiAgICAgICAgfSk7XG5cbiAgICAgICAgLy8gQ3JlYXRlIGZvbGRlciBzdWdnZXN0aW9ucyBkYXRhbGlzdCAoc2hhcmVkIGJ5IGFsbCBmb2xkZXIgaW5wdXRzKVxuICAgICAgICBjb25zdCBmb2xkZXJzID0gdGhpcy5hcHAudmF1bHQuZ2V0QWxsTG9hZGVkRmlsZXMoKVxuICAgICAgICAgICAgLmZpbHRlcihmID0+IGYuY2hpbGRyZW4gIT09IHVuZGVmaW5lZClcbiAgICAgICAgICAgIC5tYXAoZiA9PiBmLnBhdGgpXG4gICAgICAgICAgICAuc29ydCgpO1xuICAgICAgICBjb25zdCBkYXRhbGlzdElkID0gJ3BhcmEtZm9sZGVyLXN1Z2dlc3QnO1xuICAgICAgICBjb25zdCBkYXRhbGlzdCA9IGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdkYXRhbGlzdCcsIHsgYXR0cjogeyBpZDogZGF0YWxpc3RJZCB9IH0pO1xuICAgICAgICBmb2xkZXJzLmZvckVhY2goZm9sZGVyID0+IHtcbiAgICAgICAgICAgIGRhdGFsaXN0LmNyZWF0ZUVsKCdvcHRpb24nLCB7IHZhbHVlOiBmb2xkZXIgfSk7XG4gICAgICAgIH0pO1xuXG4gICAgICAgIGNvbnN0IGluYm94U2V0dGluZyA9IG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ0luYm94IEZvbGRlcicpXG4gICAgICAgICAgICAuc2V0RGVzYygnVG9wLWxldmVsIGZvbGRlciBmb3IgaW5ib3ggaXRlbXMnKTtcbiAgICAgICAgY29uc3QgaW5ib3hJbnB1dCA9IGluYm94U2V0dGluZy5jb250cm9sRWwuY3JlYXRlRWwoJ2lucHV0Jywge1xuICAgICAgICAgICAgdHlwZTogJ3RleHQnLFxuICAgICAgICAgICAgcGxhY2Vob2xkZXI6ICcwIC0gSU5CT1gnLFxuICAgICAgICAgICAgdmFsdWU6IHRoaXMucGx1Z2luLnNldHRpbmdzLnBhcmFGb2xkZXJzLmluYm94LFxuICAgICAgICAgICAgYXR0cjogeyBsaXN0OiBkYXRhbGlzdElkIH1cbiAgICAgICAgfSk7XG4gICAgICAgIGluYm94SW5wdXQuc3R5bGUud2lkdGggPSAnMTAwJSc7XG4gICAgICAgIGluYm94SW5wdXQuYWRkRXZlbnRMaXN0ZW5lcignaW5wdXQnLCBhc3luYyAoZSkgPT4ge1xuICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MucGFyYUZvbGRlcnMuaW5ib3ggPSBlLnRhcmdldC52YWx1ZS50cmltKCk7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29uc3QgcHJvamVjdHNTZXR0aW5nID0gbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnUHJvamVjdHMgRm9sZGVyJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdUb3AtbGV2ZWwgZm9sZGVyIGZvciBhY3RpdmUgcHJvamVjdHMnKTtcbiAgICAgICAgY29uc3QgcHJvamVjdHNJbnB1dCA9IHByb2plY3RzU2V0dGluZy5jb250cm9sRWwuY3JlYXRlRWwoJ2lucHV0Jywge1xuICAgICAgICAgICAgdHlwZTogJ3RleHQnLFxuICAgICAgICAgICAgcGxhY2Vob2xkZXI6ICcxIC0gUFJPSkVDVFMnLFxuICAgICAgICAgICAgdmFsdWU6IHRoaXMucGx1Z2luLnNldHRpbmdzLnBhcmFGb2xkZXJzLnByb2plY3RzLFxuICAgICAgICAgICAgYXR0cjogeyBsaXN0OiBkYXRhbGlzdElkIH1cbiAgICAgICAgfSk7XG4gICAgICAgIHByb2plY3RzSW5wdXQuc3R5bGUud2lkdGggPSAnMTAwJSc7XG4gICAgICAgIHByb2plY3RzSW5wdXQuYWRkRXZlbnRMaXN0ZW5lcignaW5wdXQnLCBhc3luYyAoZSkgPT4ge1xuICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MucGFyYUZvbGRlcnMucHJvamVjdHMgPSBlLnRhcmdldC52YWx1ZS50cmltKCk7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29uc3QgYXJlYXNTZXR0aW5nID0gbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnQXJlYXMgRm9sZGVyJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdUb3AtbGV2ZWwgZm9sZGVyIGZvciBvbmdvaW5nIGFyZWFzJyk7XG4gICAgICAgIGNvbnN0IGFyZWFzSW5wdXQgPSBhcmVhc1NldHRpbmcuY29udHJvbEVsLmNyZWF0ZUVsKCdpbnB1dCcsIHtcbiAgICAgICAgICAgIHR5cGU6ICd0ZXh0JyxcbiAgICAgICAgICAgIHBsYWNlaG9sZGVyOiAnMiAtIEFSRUFTJyxcbiAgICAgICAgICAgIHZhbHVlOiB0aGlzLnBsdWdpbi5zZXR0aW5ncy5wYXJhRm9sZGVycy5hcmVhcyxcbiAgICAgICAgICAgIGF0dHI6IHsgbGlzdDogZGF0YWxpc3RJZCB9XG4gICAgICAgIH0pO1xuICAgICAgICBhcmVhc0lucHV0LnN0eWxlLndpZHRoID0gJzEwMCUnO1xuICAgICAgICBhcmVhc0lucHV0LmFkZEV2ZW50TGlzdGVuZXIoJ2lucHV0JywgYXN5bmMgKGUpID0+IHtcbiAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnBhcmFGb2xkZXJzLmFyZWFzID0gZS50YXJnZXQudmFsdWUudHJpbSgpO1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgIH0pO1xuXG4gICAgICAgIGNvbnN0IHJlc291cmNlc1NldHRpbmcgPSBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdSZXNvdXJjZXMgRm9sZGVyJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdUb3AtbGV2ZWwgZm9sZGVyIGZvciByZWZlcmVuY2UgbWF0ZXJpYWxzJyk7XG4gICAgICAgIGNvbnN0IHJlc291cmNlc0lucHV0ID0gcmVzb3VyY2VzU2V0dGluZy5jb250cm9sRWwuY3JlYXRlRWwoJ2lucHV0Jywge1xuICAgICAgICAgICAgdHlwZTogJ3RleHQnLFxuICAgICAgICAgICAgcGxhY2Vob2xkZXI6ICczIC0gUkVTT1VSQ0VTJyxcbiAgICAgICAgICAgIHZhbHVlOiB0aGlzLnBsdWdpbi5zZXR0aW5ncy5wYXJhRm9sZGVycy5yZXNvdXJjZXMsXG4gICAgICAgICAgICBhdHRyOiB7IGxpc3Q6IGRhdGFsaXN0SWQgfVxuICAgICAgICB9KTtcbiAgICAgICAgcmVzb3VyY2VzSW5wdXQuc3R5bGUud2lkdGggPSAnMTAwJSc7XG4gICAgICAgIHJlc291cmNlc0lucHV0LmFkZEV2ZW50TGlzdGVuZXIoJ2lucHV0JywgYXN5bmMgKGUpID0+IHtcbiAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnBhcmFGb2xkZXJzLnJlc291cmNlcyA9IGUudGFyZ2V0LnZhbHVlLnRyaW0oKTtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICB9KTtcblxuICAgICAgICBjb25zdCBhcmNoaXZlU2V0dGluZyA9IG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ0FyY2hpdmUgRm9sZGVyJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdUb3AtbGV2ZWwgZm9sZGVyIGZvciBhcmNoaXZlZCBpdGVtcycpO1xuICAgICAgICBjb25zdCBhcmNoaXZlSW5wdXQgPSBhcmNoaXZlU2V0dGluZy5jb250cm9sRWwuY3JlYXRlRWwoJ2lucHV0Jywge1xuICAgICAgICAgICAgdHlwZTogJ3RleHQnLFxuICAgICAgICAgICAgcGxhY2Vob2xkZXI6ICc0IC0gQVJDSElWRScsXG4gICAgICAgICAgICB2YWx1ZTogdGhpcy5wbHVnaW4uc2V0dGluZ3MucGFyYUZvbGRlcnMuYXJjaGl2ZSxcbiAgICAgICAgICAgIGF0dHI6IHsgbGlzdDogZGF0YWxpc3RJZCB9XG4gICAgICAgIH0pO1xuICAgICAgICBhcmNoaXZlSW5wdXQuc3R5bGUud2lkdGggPSAnMTAwJSc7XG4gICAgICAgIGFyY2hpdmVJbnB1dC5hZGRFdmVudExpc3RlbmVyKCdpbnB1dCcsIGFzeW5jIChlKSA9PiB7XG4gICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5wYXJhRm9sZGVycy5hcmNoaXZlID0gZS50YXJnZXQudmFsdWUudHJpbSgpO1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgIH0pO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdocicpO1xuXG4gICAgICAgIC8vIFRhZ2dpbmcgQmVoYXZpb3IgU2VjdGlvblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbCkuc2V0TmFtZSgnQXV0b21hdGljIFRhZ2dpbmcgQmVoYXZpb3InKS5zZXRIZWFkaW5nKCk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnQ29udHJvbCBob3cgdGhlIHBsdWdpbiBhdXRvbWF0aWNhbGx5IGFzc2lnbnMgcHJvcGVydGllcyBhbmQgdGFncyB3aGVuIHlvdSBjcmVhdGUgb3IgbW92ZSBub3Rlcy4gVGhlIFwicGFyYVwiIHByb3BlcnR5IChsb2NrZWQgdG8gdGhpcyBuYW1lKSBhbHdheXMgcmVmbGVjdHMgYSBub3RlXFwncyBjdXJyZW50IFBBUkEgbG9jYXRpb24sIHdoaWxlIHN1YmZvbGRlciB0YWdzIHByb3ZpZGUgaGlzdG9yaWNhbCBjb250ZXh0LicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1ByZXNlcnZlIFN1YmZvbGRlciBUYWdzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdXaGVuIGVuYWJsZWQsIHRhZ3MgZnJvbSBzdWJmb2xkZXIgbmFtZXMgcGVyc2lzdCBldmVuIHdoZW4geW91IG1vdmUgbm90ZXMgYmV0d2VlbiBQQVJBIGZvbGRlcnMuIFRoaXMgcHJlc2VydmVzIHByb2plY3QgY29udGV4dCBvdmVyIHRpbWUuJylcbiAgICAgICAgICAgIC5hZGRUb2dnbGUodG9nZ2xlID0+IHRvZ2dsZVxuICAgICAgICAgICAgICAgIC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy50YWdnaW5nLnBlcnNpc3RTdWJmb2xkZXJUYWdzKVxuICAgICAgICAgICAgICAgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MudGFnZ2luZy5wZXJzaXN0U3ViZm9sZGVyVGFncyA9IHZhbHVlO1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ2hyJyk7XG5cbiAgICAgICAgLy8gVGVtcGxhdGUgTWFuYWdlbWVudCBTZWN0aW9uXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKS5zZXROYW1lKCdQQVJBIFRlbXBsYXRlcycpLnNldEhlYWRpbmcoKTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgIHRleHQ6ICdNYW5hZ2UgdGhlIGRlZmF1bHQgdGVtcGxhdGVzIHRoYXQgZ2V0IGRlcGxveWVkIHRvIHlvdXIgdmF1bHQuIFRlbXBsYXRlcyBhcmUgc3RvcmVkIGluIFwiMyAtIFJFU09VUkNFUy9URU1QTEFURVMvXCIgYW5kIHVzZSBUZW1wbGF0ZXIgc3ludGF4IGZvciBkeW5hbWljIGNvbnRlbnQuJyxcbiAgICAgICAgICAgIGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbidcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnTm90ZTogVGVtcGxhdGUgZmlsZXMgdGhlbXNlbHZlcyBuZXZlciByZWNlaXZlIFBBUkEgcHJvcGVydGllcyAtIHRoZXkgcmVtYWluIFwiY2xlYW5cIiBzbyBuZXcgbm90ZXMgY3JlYXRlZCBmcm9tIHRoZW0gc3RhcnQgZnJlc2guJyxcbiAgICAgICAgICAgIGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbidcbiAgICAgICAgfSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnQXV0by1EZXBsb3kgVGVtcGxhdGVzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdBdXRvbWF0aWNhbGx5IGRlcGxveSB0ZW1wbGF0ZXMgZHVyaW5nIHNldHVwIHdpemFyZCcpXG4gICAgICAgICAgICAuYWRkVG9nZ2xlKHRvZ2dsZSA9PiB0b2dnbGVcbiAgICAgICAgICAgICAgICAuc2V0VmFsdWUodGhpcy5wbHVnaW4uc2V0dGluZ3MudGVtcGxhdGVzLmF1dG9EZXBsb3lPblNldHVwKVxuICAgICAgICAgICAgICAgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MudGVtcGxhdGVzLmF1dG9EZXBsb3lPblNldHVwID0gdmFsdWU7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdDbGVhbiBUZW1wbGF0ZSBGaWxlcycpXG4gICAgICAgICAgICAuc2V0RGVzYygnVXNlIHRoaXMgaWYgd2hlbiB5b3UgY3JlYXRlIG5ldyBub3RlcywgdGhleSBhcmUgYmVpbmcgcHJlLWFzc2lnbmVkIG9kZCB0YWdzIG9yIFBBUkEgcHJvcGVydGllcyB0aGF0IGRvblxcJ3QgbWF0Y2ggdGhlIGZvbGRlciB5b3UgcGxhY2UgdGhlbSBpbi4gVGhpcyByZXNldHMgdGVtcGxhdGUgZmlsZXMgdG8gcmVtb3ZlIGFueSBhY2NpZGVudGFsbHkgc2F2ZWQgZnJvbnRtYXR0ZXIuJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdDbGVhbiBUZW1wbGF0ZXMnKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4udGFnZ2luZ01hbmFnZXIuY2xlYW5UZW1wbGF0ZUZpbGVzKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdocicpO1xuXG4gICAgICAgIC8vIERpYWdub3N0aWNzIFNlY3Rpb25cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpLnNldE5hbWUoJ0RpYWdub3N0aWNzICYgUHJvZmlsaW5nJykuc2V0SGVhZGluZygpO1xuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgIHRleHQ6ICdVc2UgdGhlc2Ugb3B0aW9ucyB3aGlsZSB3b3JraW5nIG9uIElzc3VlIEIgKG1vYmlsZSBvcHRpbWl6YXRpb24pIHRvIGNhcHR1cmUgcGVyZm9ybWFuY2UgdGltaW5ncyBhbmQgZXZlbnQgY291bnRzLiBEaXNhYmxlIHByb2ZpbGluZyB3aGVuIG5vdCBhY3RpdmVseSBiZW5jaG1hcmtpbmcuJyxcbiAgICAgICAgICAgIGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbidcbiAgICAgICAgfSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnRW5hYmxlIHByb2ZpbGluZyBsb2dzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdSZWNvcmRzIHRpbWluZyBkYXRhIGZvciBrZXkgb3BlcmF0aW9ucyBhbmQgd2FybnMgd2hlbiBhIGNhbGwgZXhjZWVkcyB0aGUgY29uZmlndXJlZCB0aHJlc2hvbGQuJylcbiAgICAgICAgICAgIC5hZGRUb2dnbGUodG9nZ2xlID0+IHRvZ2dsZVxuICAgICAgICAgICAgICAgIC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5kaWFnbm9zdGljcy5wcm9maWxpbmdFbmFibGVkKVxuICAgICAgICAgICAgICAgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MuZGlhZ25vc3RpY3MucHJvZmlsaW5nRW5hYmxlZCA9IHZhbHVlO1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcblxuICAgICAgICAgICAgICAgICAgICBpZiAoIXZhbHVlICYmIHRoaXMucGx1Z2luLnNldHRpbmdzLmRpYWdub3N0aWNzLmxvZ1N1bW1hcnlPblVubG9hZCkge1xuICAgICAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4ubG9nUGVyZm9ybWFuY2VTbmFwc2hvdCgncHJvZmlsaW5nLWRpc2FibGVkJyk7XG4gICAgICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5hcHBseVByb2ZpbGVyU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnU2xvdyBvcGVyYXRpb24gdGhyZXNob2xkIChtcyknKVxuICAgICAgICAgICAgLnNldERlc2MoJ09wZXJhdGlvbnMgdGFraW5nIGxvbmdlciB0aGFuIHRoaXMgd2lsbCB0cmlnZ2VyIGEgY29uc29sZSB3YXJuaW5nLicpXG4gICAgICAgICAgICAuYWRkVGV4dCh0ZXh0ID0+IHRleHRcbiAgICAgICAgICAgICAgICAuc2V0UGxhY2Vob2xkZXIoJzIwMCcpXG4gICAgICAgICAgICAgICAgLnNldFZhbHVlKFN0cmluZyh0aGlzLnBsdWdpbi5zZXR0aW5ncy5kaWFnbm9zdGljcy5zbG93T3BlcmF0aW9uVGhyZXNob2xkTXMpKVxuICAgICAgICAgICAgICAgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgcGFyc2VkID0gTnVtYmVyKHZhbHVlKTtcbiAgICAgICAgICAgICAgICAgICAgaWYgKCFOdW1iZXIuaXNOYU4ocGFyc2VkKSAmJiBwYXJzZWQgPiAwKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5kaWFnbm9zdGljcy5zbG93T3BlcmF0aW9uVGhyZXNob2xkTXMgPSBwYXJzZWQ7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLmFwcGx5UHJvZmlsZXJTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ0xvZyBzdW1tYXJ5IG9uIHVubG9hZCcpXG4gICAgICAgICAgICAuc2V0RGVzYygnQXV0b21hdGljYWxseSBsb2dzIGEgcHJvZmlsaW5nIHN1bW1hcnkgd2hlbiB0aGUgcGx1Z2luIHVubG9hZHMgb3IgcHJvZmlsaW5nIGlzIHR1cm5lZCBvZmYuJylcbiAgICAgICAgICAgIC5hZGRUb2dnbGUodG9nZ2xlID0+IHRvZ2dsZVxuICAgICAgICAgICAgICAgIC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5kaWFnbm9zdGljcy5sb2dTdW1tYXJ5T25VbmxvYWQpXG4gICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5kaWFnbm9zdGljcy5sb2dTdW1tYXJ5T25VbmxvYWQgPSB2YWx1ZTtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ0xvZyBzbmFwc2hvdCBub3cnKVxuICAgICAgICAgICAgLnNldERlc2MoJ1dyaXRlcyB0aGUgY3VycmVudCBjb3VudGVycyBhbmQgdGltaW5ncyB0byB0aGUgZGV2ZWxvcGVyIGNvbnNvbGUuJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdMb2cgU25hcHNob3QnKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKCgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgaWYgKCF0aGlzLnBsdWdpbi5zZXR0aW5ncy5kaWFnbm9zdGljcy5wcm9maWxpbmdFbmFibGVkKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBuZXcgTm90aWNlKCdFbmFibGUgcHJvZmlsaW5nIGJlZm9yZSBsb2dnaW5nIGEgc25hcHNob3QuJyk7XG4gICAgICAgICAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4ubG9nUGVyZm9ybWFuY2VTbmFwc2hvdCgnc2V0dGluZ3MtcGFuZWwnKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnUmVzZXQgcHJvZmlsaW5nIHNlc3Npb24nKVxuICAgICAgICAgICAgLnNldERlc2MoJ0NsZWFycyBhY2N1bXVsYXRlZCBjb3VudGVycy90aW1pbmdzIGFuZCByZXN0YXJ0cyB0aGUgcHJvZmlsaW5nIGNsb2NrLicpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnUmVzZXQgQ291bnRlcnMnKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKCgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgaWYgKHRoaXMucGx1Z2luLnByb2ZpbGVyKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5wcm9maWxlci5yZXNldCgpO1xuICAgICAgICAgICAgICAgICAgICAgICAgbmV3IE5vdGljZSgnUHJvZmlsaW5nIHNlc3Npb24gcmVzZXQuJyk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ2hyJyk7XG5cbiAgICAgICAgLy8gVGFzayBNYW5hZ2VtZW50IFNlY3Rpb25cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpLnNldE5hbWUoJ1Rhc2sgTWFuYWdlbWVudCcpLnNldEhlYWRpbmcoKTtcbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnV2hlbiBub3RlcyBhcmUgbW92ZWQgdG8gQXJjaGl2ZSwgdGhleSBvZnRlbiBjb250YWluIG9wZW4gdGFza3MgdGhhdCBhcmUgbm8gbG9uZ2VyIHJlbGV2YW50LiBVc2UgdGhlc2UgdG9vbHMgdG8gYXV0b21hdGljYWxseSBjYW5jZWwgdGhvc2UgdGFza3MuJyxcbiAgICAgICAgICAgIGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbidcbiAgICAgICAgfSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnQXV0b21hdGljYWxseSBjYW5jZWwgdGFza3Mgd2hlbiBhcmNoaXZpbmcnKVxuICAgICAgICAgICAgLnNldERlc2MoJ1doZW4gYSBub3RlIGlzIG1vdmVkIHRvIEFyY2hpdmUsIGF1dG9tYXRpY2FsbHkgY2FuY2VsIGFsbCBvcGVuIHRhc2tzIFsgXSBcdTIxOTIgWy1dLiBEaXNhYmxlZCBieSBkZWZhdWx0IGZvciBzYWZldHkuJylcbiAgICAgICAgICAgIC5hZGRUb2dnbGUodG9nZ2xlID0+IHRvZ2dsZVxuICAgICAgICAgICAgICAgIC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy50YXNrcy5hdXRvQ2FuY2VsT25BcmNoaXZlKVxuICAgICAgICAgICAgICAgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MudGFza3MuYXV0b0NhbmNlbE9uQXJjaGl2ZSA9IHZhbHVlO1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnU2hvdyBub3RpY2VzIGZvciBhdXRvLWNhbmNlbGxlZCB0YXNrcycpXG4gICAgICAgICAgICAuc2V0RGVzYygnRGlzcGxheSBhIG5vdGlmaWNhdGlvbiB3aGVuIHRhc2tzIGFyZSBhdXRvbWF0aWNhbGx5IGNhbmNlbGxlZCBkdXJpbmcgYXJjaGl2aW5nJylcbiAgICAgICAgICAgIC5hZGRUb2dnbGUodG9nZ2xlID0+IHRvZ2dsZVxuICAgICAgICAgICAgICAgIC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy50YXNrcy5zaG93Q2FuY2VsbGF0aW9uTm90aWNlcylcbiAgICAgICAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnRhc2tzLnNob3dDYW5jZWxsYXRpb25Ob3RpY2VzID0gdmFsdWU7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbCkuc2V0TmFtZSgnTWFudWFsIFRhc2sgT3BlcmF0aW9ucycpLnNldEhlYWRpbmcoKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdcdUQ4M0RcdUREMEQgUHJldmlldyBBcmNoaXZlIFRhc2tzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdTZWUgaG93IG1hbnkgb3BlbiB0YXNrcyBleGlzdCBpbiB5b3VyIEFyY2hpdmUgZm9sZGVyIHdpdGhvdXQgbWFraW5nIGFueSBjaGFuZ2VzJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdQcmV2aWV3JylcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnRhc2tNYW5hZ2VyLnByZXZpZXdBcmNoaXZlVGFza0NhbmNlbGxhdGlvbigpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdcdTI3NEMgQ2FuY2VsIEFyY2hpdmUgVGFza3MnKVxuICAgICAgICAgICAgLnNldERlc2MoJ0NhbmNlbCBhbGwgb3BlbiB0YXNrcyBpbiBBcmNoaXZlIGZvbGRlciAoY29udmVydHMgWyBdIHRvIFstXSkuIFRoaXMgaXMgdXNlZnVsIGZvciBjbGVhbmluZyB1cCBkdXBsaWNhdGl2ZSBvciBjYW5jZWxsZWQgdGFza3MuJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdDYW5jZWwgQXJjaGl2ZSBUYXNrcycpXG4gICAgICAgICAgICAgICAgLnNldFdhcm5pbmcoKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgaWYgKGNvbmZpcm0oJ1RoaXMgd2lsbCBjYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4geW91ciBBcmNoaXZlIGZvbGRlciBieSBjb252ZXJ0aW5nIFsgXSB0byBbLV0uIFRoaXMgY2Fubm90IGJlIHVuZG9uZSBleGNlcHQgdGhyb3VnaCB1bmRvIGhpc3RvcnkuXFxuXFxuQ29udGludWU/JykpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnRhc2tNYW5hZ2VyLmNhbmNlbEFyY2hpdmVUYXNrcygpO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1x1Mjc0QyBDYW5jZWwgQ3VycmVudCBGaWxlIFRhc2tzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdDYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4gdGhlIGN1cnJlbnRseSBhY3RpdmUgZmlsZScpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnQ2FuY2VsIEN1cnJlbnQgRmlsZScpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi50YXNrTWFuYWdlci5jYW5jZWxDdXJyZW50RmlsZVRhc2tzKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgdGV4dDogJ1RpcDogWW91IGNhbiBhbHNvIGFjY2VzcyB0aGVzZSBjb21tYW5kcyBmcm9tIHRoZSBDb21tYW5kIFBhbGV0dGUgKEN0cmwvQ21kK1ApLicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdocicpO1xuXG4gICAgICAgIC8vIEFkdmFuY2VkIFNlY3Rpb25cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpLnNldE5hbWUoJ0FkdmFuY2VkIFNldHRpbmdzJykuc2V0SGVhZGluZygpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1Jlc2V0IHRvIERlZmF1bHRzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdcdTI2QTBcdUZFMEYgV0FSTklORzogVGhpcyB3aWxsIHJlc3RvcmUgYWxsIHNldHRpbmdzIHRvIGRlZmF1bHRzIEFORCByZWdlbmVyYXRlIGFsbCB0ZW1wbGF0ZXMgZnJvbSBkZWZhdWx0cywgb3ZlcndyaXRpbmcgYW55IGN1c3RvbWl6YXRpb25zIHlvdSBtYWRlLiBZb3VyIGZvbGRlcnMgYW5kIG5vdGVzIHdpbGwgbm90IGJlIGFmZmVjdGVkLicpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnUmVzZXQgQWxsIFNldHRpbmdzJylcbiAgICAgICAgICAgICAgICAuc2V0V2FybmluZygpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBpZiAoY29uZmlybSgnXHUyNkEwXHVGRTBGIFdBUk5JTkc6IFRoaXMgd2lsbDpcXG5cXG4xLiBSZXNldCBBTEwgcGx1Z2luIHNldHRpbmdzIHRvIGRlZmF1bHRzXFxuMi4gT1ZFUldSSVRFIGFsbCB0ZW1wbGF0ZXMgd2l0aCBkZWZhdWx0cyAoeW91ciBjdXN0b20gdGVtcGxhdGUgY2hhbmdlcyB3aWxsIGJlIGxvc3QpXFxuXFxuWW91ciBmb2xkZXJzIGFuZCBub3RlcyB3aWxsIE5PVCBiZSBhZmZlY3RlZC5cXG5cXG5BcmUgeW91IHN1cmUgeW91IHdhbnQgdG8gY29udGludWU/JykpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIC8vIFJlc2V0IHNldHRpbmdzXG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncyA9IE9iamVjdC5hc3NpZ24oe30sIERFRkFVTFRfU0VUVElOR1MpO1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG5cbiAgICAgICAgICAgICAgICAgICAgICAgIC8vIEZvcmNlIHJlZ2VuZXJhdGUgYWxsIHRlbXBsYXRlc1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4udGVtcGxhdGVNYW5hZ2VyLmZvcmNlUmVnZW5lcmF0ZUFsbFRlbXBsYXRlcygpO1xuXG4gICAgICAgICAgICAgICAgICAgICAgICAvLyBSZWZyZXNoIHNldHRpbmdzIFVJXG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLmRpc3BsYXkoKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0pKTtcbiAgICB9XG59XG5cbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cbi8vIE1BSU4gUExVR0lOIENMQVNTXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG5cbm1vZHVsZS5leHBvcnRzID0gY2xhc3MgUXVpY2tQYXJhUGx1Z2luIGV4dGVuZHMgUGx1Z2luIHtcbiAgICBhc3luYyBvbmxvYWQoKSB7XG4gICAgICAgIC8vIExvYWQgc2V0dGluZ3NcbiAgICAgICAgYXdhaXQgdGhpcy5sb2FkU2V0dGluZ3MoKTtcbiAgICAgICAgdGhpcy5pbml0aWFsaXplUHJvZmlsZXIoKTtcbiAgICAgICAgY29uc3Qgb25sb2FkVGltZXIgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgncGx1Z2luOm9ubG9hZCcpO1xuXG4gICAgICAgIC8vIEluaXRpYWxpemUgbWFuYWdlcnMgKG9yZGVyIG1hdHRlcnM6IHRhc2tNYW5hZ2VyIG11c3QgZXhpc3QgYmVmb3JlIHRhZ2dpbmdNYW5hZ2VyKVxuICAgICAgICB0aGlzLmRlcGVuZGVuY3lNYW5hZ2VyID0gbmV3IERlcGVuZGVuY3lNYW5hZ2VyKHRoaXMuYXBwKTtcbiAgICAgICAgdGhpcy5wcm92aXNpb25pbmdNYW5hZ2VyID0gbmV3IFByb3Zpc2lvbmluZ01hbmFnZXIodGhpcy5hcHAsIHRoaXMuc2V0dGluZ3MpO1xuICAgICAgICB0aGlzLnRhc2tNYW5hZ2VyID0gbmV3IFRhc2tNYW5hZ2VyKHRoaXMuYXBwLCB0aGlzLnNldHRpbmdzLCB0aGlzLnByb2ZpbGVyKTtcbiAgICAgICAgdGhpcy50YWdnaW5nTWFuYWdlciA9IG5ldyBUYWdnaW5nTWFuYWdlcih0aGlzLmFwcCwgdGhpcy5zZXR0aW5ncywgdGhpcy5wcm9maWxlciwgdGhpcy50YXNrTWFuYWdlcik7XG4gICAgICAgIHRoaXMuYWdlbmRhTWFuYWdlciA9IG5ldyBBZ2VuZGFNYW5hZ2VyKHRoaXMuYXBwLCB0aGlzLnNldHRpbmdzLCB0aGlzLnByb2ZpbGVyKTtcbiAgICAgICAgdGhpcy50ZW1wbGF0ZU1hbmFnZXIgPSBuZXcgVGVtcGxhdGVNYW5hZ2VyKHRoaXMuYXBwLCB0aGlzLnNldHRpbmdzLCB0aGlzLnByb2ZpbGVyKTtcblxuICAgICAgICAvLyBDaGVjayBkZXBlbmRlbmNpZXMgb24gbG9hZFxuICAgICAgICBhd2FpdCB0aGlzLmNoZWNrRGVwZW5kZW5jaWVzKCk7XG5cbiAgICAgICAgLy8gUmVnaXN0ZXIgZmlsZSBldmVudCBsaXN0ZW5lcnMgZm9yIGF1dG8tdGFnZ2luZ1xuICAgICAgICB0aGlzLnJlZ2lzdGVyRXZlbnQoXG4gICAgICAgICAgICB0aGlzLmFwcC52YXVsdC5vbigncmVuYW1lJywgYXN5bmMgKGZpbGUsIG9sZFBhdGgpID0+IHtcbiAgICAgICAgICAgICAgICBpZiAoZmlsZS5leHRlbnNpb24gIT09ICdtZCcpIHJldHVybjtcbiAgICAgICAgICAgICAgICBpZiAob2xkUGF0aCAhPT0gZmlsZS5wYXRoKSB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmluY3JlbWVudCgnZXZlbnRzOnJlbmFtZScpO1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBoYW5kbGUgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgnZXZlbnRzOnJlbmFtZTp1cGRhdGUnKTtcbiAgICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMudGFnZ2luZ01hbmFnZXIudXBkYXRlUGFyYVRhZ3MoZmlsZSk7XG4gICAgICAgICAgICAgICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlLCB7IHBhdGg6IGZpbGUucGF0aCB9KTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH0pXG4gICAgICAgICk7XG5cbiAgICAgICAgdGhpcy5yZWdpc3RlckV2ZW50KFxuICAgICAgICAgICAgdGhpcy5hcHAudmF1bHQub24oJ2NyZWF0ZScsIGFzeW5jIChmaWxlKSA9PiB7XG4gICAgICAgICAgICAgICAgaWYgKGZpbGUuZXh0ZW5zaW9uICE9PSAnbWQnKSByZXR1cm47XG4gICAgICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uaW5jcmVtZW50KCdldmVudHM6Y3JlYXRlJyk7XG4gICAgICAgICAgICAgICAgLy8gTG9uZ2VyIGRlbGF5IHRvIGxldCBUZW1wbGF0ZXIgZmluaXNoIHdyaXRpbmdcbiAgICAgICAgICAgICAgICBzZXRUaW1lb3V0KGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgaGFuZGxlID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ2V2ZW50czpjcmVhdGU6dXBkYXRlJyk7XG4gICAgICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnRhZ2dpbmdNYW5hZ2VyLnVwZGF0ZVBhcmFUYWdzKGZpbGUpO1xuICAgICAgICAgICAgICAgICAgICB9IGZpbmFsbHkge1xuICAgICAgICAgICAgICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKGhhbmRsZSwgeyBwYXRoOiBmaWxlLnBhdGggfSk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9LCA1MDApO1xuICAgICAgICAgICAgfSlcbiAgICAgICAgKTtcblxuICAgICAgICAvLyBBbHNvIGxpc3RlbiBmb3IgbW9kaWZ5IGV2ZW50cyB0byBjYXRjaCBUZW1wbGF0ZXIgdXBkYXRlc1xuICAgICAgICB0aGlzLnJlZ2lzdGVyRXZlbnQoXG4gICAgICAgICAgICB0aGlzLmFwcC52YXVsdC5vbignbW9kaWZ5JywgYXN5bmMgKGZpbGUpID0+IHtcbiAgICAgICAgICAgICAgICBpZiAoZmlsZS5leHRlbnNpb24gIT09ICdtZCcpIHJldHVybjtcbiAgICAgICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5pbmNyZW1lbnQoJ2V2ZW50czptb2RpZnknKTtcblxuICAgICAgICAgICAgICAgIC8vIE9ubHkgcHJvY2VzcyByZWNlbnQgZmlsZXMgKGNyZWF0ZWQgaW4gbGFzdCA1IHNlY29uZHMpXG4gICAgICAgICAgICAgICAgY29uc3Qgc3RhdCA9IGZpbGUuc3RhdCA/PyBhd2FpdCB0aGlzLmFwcC52YXVsdC5hZGFwdGVyLnN0YXQoZmlsZS5wYXRoKTtcbiAgICAgICAgICAgICAgICBjb25zdCBmaWxlQWdlID0gRGF0ZS5ub3coKSAtIHN0YXQuY3RpbWU7XG5cbiAgICAgICAgICAgICAgICBpZiAoZmlsZUFnZSA8IDUwMDApIHsgIC8vIEZpbGUgY3JlYXRlZCBpbiBsYXN0IDUgc2Vjb25kc1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBoYW5kbGUgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgnZXZlbnRzOm1vZGlmeTp1cGRhdGUnKTtcbiAgICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMudGFnZ2luZ01hbmFnZXIudXBkYXRlUGFyYVRhZ3MoZmlsZSk7XG4gICAgICAgICAgICAgICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlLCB7IHBhdGg6IGZpbGUucGF0aCwgZmlsZUFnZSB9KTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmluY3JlbWVudCgnZXZlbnRzOm1vZGlmeTpza2lwcGVkLWFnZScpO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH0pXG4gICAgICAgICk7XG5cbiAgICAgICAgLy8gUmVnaXN0ZXIgY29tbWFuZHNcbiAgICAgICAgdGhpcy5hZGRDb21tYW5kKHtcbiAgICAgICAgICAgIGlkOiAnc2V0dXAtcGFyYScsXG4gICAgICAgICAgICBuYW1lOiAnUnVuIFBBUkEgU2V0dXAgV2l6YXJkJyxcbiAgICAgICAgICAgIGNhbGxiYWNrOiBhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wcm92aXNpb25pbmdNYW5hZ2VyLnJ1blNldHVwV2l6YXJkKCk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XG4gICAgICAgICAgICBpZDogJ3VwZGF0ZS1wYXJhLXRhZ3MnLFxuICAgICAgICAgICAgbmFtZTogJ1VwZGF0ZSBQQVJBIHRhZ3MgZm9yIGN1cnJlbnQgZmlsZScsXG4gICAgICAgICAgICBjYWxsYmFjazogYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgIGNvbnN0IGZpbGUgPSB0aGlzLmFwcC53b3Jrc3BhY2UuZ2V0QWN0aXZlRmlsZSgpO1xuICAgICAgICAgICAgICAgIGlmIChmaWxlKSB7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMudGFnZ2luZ01hbmFnZXIudXBkYXRlUGFyYVRhZ3MoZmlsZSk7XG4gICAgICAgICAgICAgICAgICAgIG5ldyBOb3RpY2UoJ1BBUkEgdGFncyB1cGRhdGVkIScpO1xuICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgIG5ldyBOb3RpY2UoJ05vIGFjdGl2ZSBmaWxlJyk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICd1cGRhdGUtYWxsLXBhcmEtdGFncycsXG4gICAgICAgICAgICBuYW1lOiAnVXBkYXRlIFBBUkEgdGFncyBmb3IgYWxsIGZpbGVzJyxcbiAgICAgICAgICAgIGNhbGxiYWNrOiBhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy50YWdnaW5nTWFuYWdlci5idWxrVXBkYXRlVGFncygpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdkZXBsb3ktdGVtcGxhdGVzJyxcbiAgICAgICAgICAgIG5hbWU6ICdEZXBsb3kgUEFSQSB0ZW1wbGF0ZXMnLFxuICAgICAgICAgICAgY2FsbGJhY2s6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnRlbXBsYXRlTWFuYWdlci5kZXBsb3lBbGxUZW1wbGF0ZXMoKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfSk7XG5cbiAgICAgICAgdGhpcy5hZGRDb21tYW5kKHtcbiAgICAgICAgICAgIGlkOiAnY2xlYW4tdGVtcGxhdGUtZmlsZXMnLFxuICAgICAgICAgICAgbmFtZTogJ0NsZWFuIFBBUkEgcHJvcGVydGllcyBmcm9tIHRlbXBsYXRlIGZpbGVzJyxcbiAgICAgICAgICAgIGNhbGxiYWNrOiBhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy50YWdnaW5nTWFuYWdlci5jbGVhblRlbXBsYXRlRmlsZXMoKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfSk7XG5cbiAgICAgICAgdGhpcy5hZGRDb21tYW5kKHtcbiAgICAgICAgICAgIGlkOiAnbG9nLXBlcmZvcm1hbmNlLXNuYXBzaG90JyxcbiAgICAgICAgICAgIG5hbWU6ICdMb2cgcHJvZmlsaW5nIHNuYXBzaG90IHRvIGNvbnNvbGUnLFxuICAgICAgICAgICAgY2FsbGJhY2s6ICgpID0+IHtcbiAgICAgICAgICAgICAgICBpZiAoIXRoaXMuc2V0dGluZ3MuZGlhZ25vc3RpY3M/LnByb2ZpbGluZ0VuYWJsZWQpIHtcbiAgICAgICAgICAgICAgICAgICAgbmV3IE5vdGljZSgnRW5hYmxlIHByb2ZpbGluZyBpbiBzZXR0aW5ncyBiZWZvcmUgbG9nZ2luZyBhIHNuYXBzaG90LicpO1xuICAgICAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIHRoaXMubG9nUGVyZm9ybWFuY2VTbmFwc2hvdCgnY29tbWFuZCcpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdjaGVjay1kZXBlbmRlbmNpZXMnLFxuICAgICAgICAgICAgbmFtZTogJ0NoZWNrIHBsdWdpbiBkZXBlbmRlbmNpZXMnLFxuICAgICAgICAgICAgY2FsbGJhY2s6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLmNoZWNrRGVwZW5kZW5jaWVzKHRydWUpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdjYW5jZWwtYXJjaGl2ZS10YXNrcycsXG4gICAgICAgICAgICBuYW1lOiAnQ2FuY2VsIGFsbCBvcGVuIHRhc2tzIGluIEFyY2hpdmUgZm9sZGVyJyxcbiAgICAgICAgICAgIGNhbGxiYWNrOiBhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy50YXNrTWFuYWdlci5jYW5jZWxBcmNoaXZlVGFza3MoKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfSk7XG5cbiAgICAgICAgdGhpcy5hZGRDb21tYW5kKHtcbiAgICAgICAgICAgIGlkOiAnY2FuY2VsLWN1cnJlbnQtZmlsZS10YXNrcycsXG4gICAgICAgICAgICBuYW1lOiAnQ2FuY2VsIGFsbCBvcGVuIHRhc2tzIGluIGN1cnJlbnQgZmlsZScsXG4gICAgICAgICAgICBjYWxsYmFjazogYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMudGFza01hbmFnZXIuY2FuY2VsQ3VycmVudEZpbGVUYXNrcygpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdwcmV2aWV3LWFyY2hpdmUtdGFzay1jYW5jZWxsYXRpb24nLFxuICAgICAgICAgICAgbmFtZTogJ1ByZXZpZXcgYXJjaGl2ZSB0YXNrIGNhbmNlbGxhdGlvbiAoZHJ5IHJ1biknLFxuICAgICAgICAgICAgY2FsbGJhY2s6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnRhc2tNYW5hZ2VyLnByZXZpZXdBcmNoaXZlVGFza0NhbmNlbGxhdGlvbigpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICAvLyBBZGQgc2V0dGluZ3MgdGFiXG4gICAgICAgIHRoaXMuYWRkU2V0dGluZ1RhYihuZXcgUXVpY2tQYXJhU2V0dGluZ1RhYih0aGlzLmFwcCwgdGhpcykpO1xuXG4gICAgICAgIC8vIEZpcnN0LXJ1biBjaGVja1xuICAgICAgICBpZiAodGhpcy5zZXR0aW5ncy5maXJzdFJ1bikge1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5oYW5kbGVGaXJzdFJ1bigpO1xuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKG9ubG9hZFRpbWVyLCB7IHN0YXR1czogJ2xvYWRlZCcgfSk7XG4gICAgfVxuXG4gICAgaW5pdGlhbGl6ZVByb2ZpbGVyKCkge1xuICAgICAgICB0aGlzLnByb2ZpbGVyID0gbmV3IFBlcmZvcm1hbmNlUHJvZmlsZXIoe1xuICAgICAgICAgICAgZW5hYmxlZDogdGhpcy5zZXR0aW5ncz8uZGlhZ25vc3RpY3M/LnByb2ZpbGluZ0VuYWJsZWQsXG4gICAgICAgICAgICBzbG93VGhyZXNob2xkOiB0aGlzLnNldHRpbmdzPy5kaWFnbm9zdGljcz8uc2xvd09wZXJhdGlvblRocmVzaG9sZE1zXG4gICAgICAgIH0pO1xuICAgIH1cblxuICAgIGFwcGx5UHJvZmlsZXJTZXR0aW5ncygpIHtcbiAgICAgICAgaWYgKCF0aGlzLnByb2ZpbGVyKSB7XG4gICAgICAgICAgICB0aGlzLmluaXRpYWxpemVQcm9maWxlcigpO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5wcm9maWxlci5jb25maWd1cmUoe1xuICAgICAgICAgICAgc2xvd1RocmVzaG9sZDogdGhpcy5zZXR0aW5ncz8uZGlhZ25vc3RpY3M/LnNsb3dPcGVyYXRpb25UaHJlc2hvbGRNc1xuICAgICAgICB9KTtcbiAgICAgICAgdGhpcy5wcm9maWxlci5zZXRFbmFibGVkKHRoaXMuc2V0dGluZ3M/LmRpYWdub3N0aWNzPy5wcm9maWxpbmdFbmFibGVkKTtcbiAgICB9XG5cbiAgICBsb2dQZXJmb3JtYW5jZVNuYXBzaG90KHJlYXNvbiA9ICdtYW51YWwnKSB7XG4gICAgICAgIGlmICghdGhpcy5wcm9maWxlcikge1xuICAgICAgICAgICAgY29uc29sZS5pbmZvKCdRdWljayBQQVJBOiBQcm9maWxlciBub3QgaW5pdGlhbGl6ZWQnKTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIHRoaXMucHJvZmlsZXIubG9nU3VtbWFyeShyZWFzb24pO1xuICAgIH1cblxuICAgIGFzeW5jIGNoZWNrRGVwZW5kZW5jaWVzKHNob3dOb3RpY2UgPSBmYWxzZSkge1xuICAgICAgICBjb25zdCByZXN1bHQgPSBhd2FpdCB0aGlzLmRlcGVuZGVuY3lNYW5hZ2VyLmNoZWNrRGVwZW5kZW5jaWVzKCk7XG5cbiAgICAgICAgaWYgKCFyZXN1bHQuYWxsTWV0KSB7XG4gICAgICAgICAgICBpZiAoc2hvd05vdGljZSkge1xuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMuZGVwZW5kZW5jeU1hbmFnZXIuc2hvd0RlcGVuZGVuY3lXYXJuaW5nKHJlc3VsdC5taXNzaW5nKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGNvbnNvbGUud2FybignUXVpY2sgUEFSQTogU29tZSBkZXBlbmRlbmNpZXMgYXJlIG1pc3NpbmcnLCByZXN1bHQubWlzc2luZyk7XG4gICAgICAgIH0gZWxzZSBpZiAoc2hvd05vdGljZSkge1xuICAgICAgICAgICAgbmV3IE5vdGljZSgnQWxsIGRlcGVuZGVuY2llcyBhcmUgaW5zdGFsbGVkIScpO1xuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIHJlc3VsdDtcbiAgICB9XG5cbiAgICBhc3luYyBoYW5kbGVGaXJzdFJ1bigpIHtcbiAgICAgICAgLy8gV2FpdCBhIGJpdCBmb3IgT2JzaWRpYW4gdG8gZnVsbHkgbG9hZFxuICAgICAgICBzZXRUaW1lb3V0KGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoJ1dlbGNvbWUgdG8gUXVpY2sgUEFSQSEgQ2xpY2sgdGhlIGdyaWQgaWNvbiB0byBydW4gc2V0dXAuJyk7XG5cbiAgICAgICAgICAgIC8vIE1hcmsgZmlyc3QgcnVuIGFzIGNvbXBsZXRlXG4gICAgICAgICAgICB0aGlzLnNldHRpbmdzLmZpcnN0UnVuID0gZmFsc2U7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICB9LCAyMDAwKTtcbiAgICB9XG5cbiAgICBhc3luYyBsb2FkU2V0dGluZ3MoKSB7XG4gICAgICAgIGNvbnN0IHNhdmVkID0gKGF3YWl0IHRoaXMubG9hZERhdGEoKSkgfHwge307XG5cbiAgICAgICAgLy8gU3RhcnQgZnJvbSBhIGZyZXNoIGNvcHkgb2YgdGhlIGRlZmF1bHRzIHNvIGVkaXRzIG5ldmVyIGxlYWsgYmFjayBpbnRvIERFRkFVTFRfU0VUVElOR1MsXG4gICAgICAgIC8vIGFuZCBtZXJnZSBlYWNoIHNldHRpbmdzIGdyb3VwIHNvIGEgcGFydGlhbGx5IHNhdmVkIGdyb3VwIGtlZXBzIGl0cyBtaXNzaW5nIGRlZmF1bHRzXG4gICAgICAgIGNvbnN0IGRlZmF1bHRzID0gSlNPTi5wYXJzZShKU09OLnN0cmluZ2lmeShERUZBVUxUX1NFVFRJTkdTKSk7XG4gICAgICAgIHRoaXMuc2V0dGluZ3MgPSBPYmplY3QuYXNzaWduKHt9LCBkZWZhdWx0cywgc2F2ZWQpO1xuICAgICAgICBmb3IgKGNvbnN0IFtncm91cCwgZ3JvdXBEZWZhdWx0c10gb2YgT2JqZWN0LmVudHJpZXMoZGVmYXVsdHMpKSB7XG4gICAgICAgICAgICBpZiAoZ3JvdXBEZWZhdWx0cyAmJiB0eXBlb2YgZ3JvdXBEZWZhdWx0cyA9PT0gJ29iamVjdCcgJiYgIUFycmF5LmlzQXJyYXkoZ3JvdXBEZWZhdWx0cykpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBzYXZlZEdyb3VwID0gc2F2ZWRbZ3JvdXBdO1xuICAgICAgICAgICAgICAgIHRoaXMuc2V0dGluZ3NbZ3JvdXBdID0gT2JqZWN0LmFzc2lnbihncm91cERlZmF1bHRzLCB0eXBlb2Ygc2F2ZWRHcm91cCA9PT0gJ29iamVjdCcgPyBzYXZlZEdyb3VwIDogdW5kZWZpbmVkKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIC8vIE1pZ3JhdGlvbjogQ29udmVydCBvbGQgYWdlbmRhR2VuZXJhdGlvbiBzZXR0aW5ncyB0byBuZXcgcHJvamVjdFVwZGF0ZXMgaWYgbmVlZGVkXG4gICAgICAgIGlmICh0aGlzLnNldHRpbmdzLmFnZW5kYUdlbmVyYXRpb24gJiYgIXNhdmVkLnByb2plY3RVcGRhdGVzKSB7XG4gICAgICAgICAgICBpZiAodGhpcy5zZXR0aW5ncy5kaWFnbm9zdGljcz8ucHJvZmlsaW5nRW5hYmxlZCkgeyBjb25zb2xlLmxvZygnTWlncmF0aW5nIG9sZCBhZ2VuZGFHZW5lcmF0aW9uIHNldHRpbmdzIHRvIHByb2plY3RVcGRhdGVzJyk7IH1cbiAgICAgICAgICAgIHRoaXMuc2V0dGluZ3MucHJvamVjdFVwZGF0ZXMgPSB7XG4gICAgICAgICAgICAgICAgZW5hYmxlZDogdGhpcy5zZXR0aW5ncy5hZ2VuZGFHZW5lcmF0aW9uLmVuYWJsZWQgfHwgZmFsc2UsXG4gICAgICAgICAgICAgICAga2FuYmFuRmlsZTogdGhpcy5zZXR0aW5ncy5hZ2VuZGFHZW5lcmF0aW9uLmthbmJhbkZpbGUgfHwgJzAgLSBJTkJPWC9Qcm9qZWN0IERhc2hib2FyZC5tZCcsXG4gICAgICAgICAgICAgICAgY29uZmlnczogW11cbiAgICAgICAgICAgIH07XG4gICAgICAgICAgICAvLyBPbGQgc2V0dGluZ3MgYXJlIHByZXNlcnZlZCBmb3IgYmFja3dhcmQgY29tcGF0aWJpbGl0eSBidXQgbm90IGFjdGl2ZWx5IHVzZWRcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIEVuc3VyZSBrYW5iYW5GaWxlIGV4aXN0cyBpbiBwcm9qZWN0VXBkYXRlc1xuICAgICAgICBpZiAoIXRoaXMuc2V0dGluZ3MucHJvamVjdFVwZGF0ZXMua2FuYmFuRmlsZSkge1xuICAgICAgICAgICAgdGhpcy5zZXR0aW5ncy5wcm9qZWN0VXBkYXRlcy5rYW5iYW5GaWxlID0gJzAgLSBJTkJPWC9Qcm9qZWN0IERhc2hib2FyZC5tZCc7XG4gICAgICAgIH1cblxuICAgICAgICAvLyBSZW1vdmUgbWlncmF0ZU9sZFRhZ3MgaWYgaXQgZXhpc3RzIChubyBsb25nZXIgcmVsZXZhbnQgZm9yIG5ldyB1c2VycylcbiAgICAgICAgaWYgKHRoaXMuc2V0dGluZ3MudGFnZ2luZyAmJiB0aGlzLnNldHRpbmdzLnRhZ2dpbmcubWlncmF0ZU9sZFRhZ3MgIT09IHVuZGVmaW5lZCkge1xuICAgICAgICAgICAgZGVsZXRlIHRoaXMuc2V0dGluZ3MudGFnZ2luZy5taWdyYXRlT2xkVGFncztcbiAgICAgICAgfVxuICAgIH1cblxuICAgIGFzeW5jIHNhdmVTZXR0aW5ncygpIHtcbiAgICAgICAgYXdhaXQgdGhpcy5zYXZlRGF0YSh0aGlzLnNldHRpbmdzKTtcbiAgICB9XG5cbiAgICBvbnVubG9hZCgpIHtcbiAgICAgICAgaWYgKHRoaXMuc2V0dGluZ3M/LmRpYWdub3N0aWNzPy5wcm9maWxpbmdFbmFibGVkICYmIHRoaXMuc2V0dGluZ3MuZGlhZ25vc3RpY3MubG9nU3VtbWFyeU9uVW5sb2FkKSB7XG4gICAgICAgICAgICB0aGlzLmxvZ1BlcmZvcm1hbmNlU25hcHNob3QoJ3BsdWdpbi11bmxvYWQnKTtcbiAgICAgICAgfVxuICAgIH1cbn07XG5cbi8vIEV4cG9zZWQgZm9yIHRlc3RzOyBPYnNpZGlhbiBsb2FkcyBvbmx5IHRoZSBkZWZhdWx0IGV4cG9ydC5cbm1vZHVsZS5leHBvcnRzLlRhZ2dpbmdNYW5hZ2VyID0gVGFnZ2luZ01hbmFnZXI7XG5tb2R1bGUuZXhwb3J0cy5wbGFuUGFyYUZyb250bWF0dGVyID0gcGxhblBhcmFGcm9udG1hdHRlcjtcbiJdLAogICJtYXBwaW5ncyI6ICI7Ozs7OztBQUFBO0FBQUEsZ0NBQUFBLFVBQUFDLFNBQUE7QUFBQSxRQUFNQyx1QkFBTixNQUEwQjtBQUFBLE1BQ3RCLFlBQVksVUFBVSxDQUFDLEdBQUc7QUFEOUI7QUFFUSxhQUFLLFdBQVUsYUFBUSxZQUFSLFlBQW1CO0FBQ2xDLGFBQUssaUJBQWdCLGFBQVEsa0JBQVIsWUFBeUI7QUFDOUMsYUFBSyxNQUFNO0FBQUEsTUFDZjtBQUFBLE1BRUEsUUFBUTtBQUNKLGFBQUssU0FBUyxvQkFBSSxJQUFJO0FBQ3RCLGFBQUssUUFBUSxvQkFBSSxJQUFJO0FBQ3JCLGFBQUssV0FBVyxvQkFBSSxJQUFJO0FBQ3hCLGFBQUssZUFBZSxLQUFLLElBQUk7QUFDN0IsYUFBSyxlQUFlO0FBQUEsTUFDeEI7QUFBQSxNQUVBLE1BQU07QUFDRixZQUFJLE9BQU8sZ0JBQWdCLGVBQWUsT0FBTyxZQUFZLFFBQVEsWUFBWTtBQUM3RSxpQkFBTyxZQUFZLElBQUk7QUFBQSxRQUMzQjtBQUNBLGVBQU8sS0FBSyxJQUFJO0FBQUEsTUFDcEI7QUFBQSxNQUVBLFdBQVcsU0FBUztBQUNoQixZQUFJLEtBQUssWUFBWSxTQUFTO0FBQzFCO0FBQUEsUUFDSjtBQUVBLGFBQUssVUFBVTtBQUNmLFlBQUksU0FBUztBQUNULGVBQUssTUFBTTtBQUNYLGtCQUFRLEtBQUssc0NBQXNDO0FBQUEsUUFDdkQsT0FBTztBQUNILGtCQUFRLEtBQUssdUNBQXVDO0FBQUEsUUFDeEQ7QUFBQSxNQUNKO0FBQUEsTUFFQSxVQUFVLFVBQVUsQ0FBQyxHQUFHO0FBQ3BCLFlBQUksT0FBTyxRQUFRLGtCQUFrQixZQUFZLENBQUMsT0FBTyxNQUFNLFFBQVEsYUFBYSxHQUFHO0FBQ25GLGVBQUssZ0JBQWdCLFFBQVE7QUFBQSxRQUNqQztBQUFBLE1BQ0o7QUFBQSxNQUVBLE1BQU0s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QUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLE1BNkJyQix3QkFBd0I7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLE1BNkJ4QixxQkFBcUI7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLE1BNkJyQix5QkFBeUI7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLE1BNkJ6Qix1QkFBdUI7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxNQStCdkIsd0JBQXdCO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLE1Bc0R4QiwyQkFBMkI7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFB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QUk7QUFBQSxFQUNYO0FBQUEsRUFFQSxNQUFNLGVBQWU7QUF2cEZ6QjtBQXdwRlEsVUFBTSxRQUFTLE1BQU0sS0FBSyxTQUFTLEtBQU0sQ0FBQztBQUkxQyxVQUFNLFdBQVcsS0FBSyxNQUFNLEtBQUssVUFBVSxnQkFBZ0IsQ0FBQztBQUM1RCxTQUFLLFdBQVcsT0FBTyxPQUFPLENBQUMsR0FBRyxVQUFVLEtBQUs7QUFDakQsZUFBVyxDQUFDLE9BQU8sYUFBYSxLQUFLLE9BQU8sUUFBUSxRQUFRLEdBQUc7QUFDM0QsVUFBSSxpQkFBaUIsT0FBTyxrQkFBa0IsWUFBWSxDQUFDLE1BQU0sUUFBUSxhQUFhLEdBQUc7QUFDckYsY0FBTSxhQUFhLE1BQU0sS0FBSztBQUM5QixhQUFLLFNBQVMsS0FBSyxJQUFJLE9BQU8sT0FBTyxlQUFlLE9BQU8sZUFBZSxXQUFXLGFBQWEsTUFBUztBQUFBLE1BQy9HO0FBQUEsSUFDSjtBQUdBLFFBQUksS0FBSyxTQUFTLG9CQUFvQixDQUFDLE1BQU0sZ0JBQWdCO0FBQ3pELFdBQUksVUFBSyxTQUFTLGdCQUFkLG1CQUEyQixrQkFBa0I7QUFBRSxnQkFBUSxJQUFJLDJEQUEyRDtBQUFBLE1BQUc7QUFDN0gsV0FBSyxTQUFTLGlCQUFpQjtBQUFBLFFBQzNCLFNBQVMsS0FBSyxTQUFTLGlCQUFpQixXQUFXO0FBQUEsUUFDbkQsWUFBWSxLQUFLLFNBQVMsaUJBQWlCLGNBQWM7QUFBQSxRQUN6RCxTQUFTLENBQUM7QUFBQSxNQUNkO0FBQUEsSUFFSjtBQUdBLFFBQUksQ0FBQyxLQUFLLFNBQVMsZUFBZSxZQUFZO0FBQzFDLFdBQUssU0FBUyxlQUFlLGFBQWE7QUFBQSxJQUM5QztBQUdBLFFBQUksS0FBSyxTQUFTLFdBQVcsS0FBSyxTQUFTLFFBQVEsbUJBQW1CLFFBQVc7QUFDN0UsYUFBTyxLQUFLLFNBQVMsUUFBUTtBQUFBLElBQ2pDO0FBQUEsRUFDSjtBQUFBLEVBRUEsTUFBTSxlQUFlO0FBQ2pCLFVBQU0sS0FBSyxTQUFTLEtBQUssUUFBUTtBQUFBLEVBQ3JDO0FBQUEsRUFFQSxXQUFXO0FBL3JGZjtBQWdzRlEsVUFBSSxnQkFBSyxhQUFMLG1CQUFlLGdCQUFmLG1CQUE0QixxQkFBb0IsS0FBSyxTQUFTLFlBQVksb0JBQW9CO0FBQzlGLFdBQUssdUJBQXVCLGVBQWU7QUFBQSxJQUMvQztBQUFBLEVBQ0o7QUFDSjtBQUdBLE9BQU8sUUFBUSxpQkFBaUI7QUFDaEMsT0FBTyxRQUFRLHNCQUFzQjsiLAogICJuYW1lcyI6IFsiZXhwb3J0cyIsICJtb2R1bGUiLCAiUGVyZm9ybWFuY2VQcm9maWxlciIsICJfYSIsICJfYiJdCn0K
