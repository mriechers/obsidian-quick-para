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
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsic3JjL3BlcmZvcm1hbmNlLXByb2ZpbGVyLmpzIiwgInNyYy9pbmRleC5qcyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiY2xhc3MgUGVyZm9ybWFuY2VQcm9maWxlciB7XG4gICAgY29uc3RydWN0b3Iob3B0aW9ucyA9IHt9KSB7XG4gICAgICAgIHRoaXMuZW5hYmxlZCA9IG9wdGlvbnMuZW5hYmxlZCA/PyBmYWxzZTtcbiAgICAgICAgdGhpcy5zbG93VGhyZXNob2xkID0gb3B0aW9ucy5zbG93VGhyZXNob2xkID8/IDIwMDtcbiAgICAgICAgdGhpcy5yZXNldCgpO1xuICAgIH1cblxuICAgIHJlc2V0KCkge1xuICAgICAgICB0aGlzLnRpbWVycyA9IG5ldyBNYXAoKTtcbiAgICAgICAgdGhpcy5zdGF0cyA9IG5ldyBNYXAoKTtcbiAgICAgICAgdGhpcy5jb3VudGVycyA9IG5ldyBNYXAoKTtcbiAgICAgICAgdGhpcy5zZXNzaW9uU3RhcnQgPSBEYXRlLm5vdygpO1xuICAgICAgICB0aGlzLnRpbWVyQ291bnRlciA9IDA7XG4gICAgfVxuXG4gICAgbm93KCkge1xuICAgICAgICBpZiAodHlwZW9mIHBlcmZvcm1hbmNlICE9PSAndW5kZWZpbmVkJyAmJiB0eXBlb2YgcGVyZm9ybWFuY2Uubm93ID09PSAnZnVuY3Rpb24nKSB7XG4gICAgICAgICAgICByZXR1cm4gcGVyZm9ybWFuY2Uubm93KCk7XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIERhdGUubm93KCk7XG4gICAgfVxuXG4gICAgc2V0RW5hYmxlZChlbmFibGVkKSB7XG4gICAgICAgIGlmICh0aGlzLmVuYWJsZWQgPT09IGVuYWJsZWQpIHtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIHRoaXMuZW5hYmxlZCA9IGVuYWJsZWQ7XG4gICAgICAgIGlmIChlbmFibGVkKSB7XG4gICAgICAgICAgICB0aGlzLnJlc2V0KCk7XG4gICAgICAgICAgICBjb25zb2xlLmluZm8oJ1tRdWljayBQQVJBXVtQZXJmXSBQcm9maWxpbmcgZW5hYmxlZCcpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgY29uc29sZS5pbmZvKCdbUXVpY2sgUEFSQV1bUGVyZl0gUHJvZmlsaW5nIGRpc2FibGVkJyk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICBjb25maWd1cmUob3B0aW9ucyA9IHt9KSB7XG4gICAgICAgIGlmICh0eXBlb2Ygb3B0aW9ucy5zbG93VGhyZXNob2xkID09PSAnbnVtYmVyJyAmJiAhTnVtYmVyLmlzTmFOKG9wdGlvbnMuc2xvd1RocmVzaG9sZCkpIHtcbiAgICAgICAgICAgIHRoaXMuc2xvd1RocmVzaG9sZCA9IG9wdGlvbnMuc2xvd1RocmVzaG9sZDtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIHN0YXJ0KGxhYmVsKSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8ICFsYWJlbCkge1xuICAgICAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBoYW5kbGUgPSBgJHtsYWJlbH06JHt0aGlzLnRpbWVyQ291bnRlcisrfWA7XG4gICAgICAgIHRoaXMudGltZXJzLnNldChoYW5kbGUsIHtcbiAgICAgICAgICAgIGxhYmVsLFxuICAgICAgICAgICAgc3RhcnQ6IHRoaXMubm93KClcbiAgICAgICAgfSk7XG4gICAgICAgIHJldHVybiBoYW5kbGU7XG4gICAgfVxuXG4gICAgZW5kKGhhbmRsZSwgY29udGV4dCA9IHt9KSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8ICFoYW5kbGUpIHtcbiAgICAgICAgICAgIHJldHVybiBudWxsO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgdGltZXIgPSB0aGlzLnRpbWVycy5nZXQoaGFuZGxlKTtcbiAgICAgICAgaWYgKCF0aW1lcikge1xuICAgICAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBkdXJhdGlvbiA9IHRoaXMubm93KCkgLSB0aW1lci5zdGFydDtcbiAgICAgICAgdGhpcy50aW1lcnMuZGVsZXRlKGhhbmRsZSk7XG4gICAgICAgIHRoaXMucmVjb3JkRHVyYXRpb24odGltZXIubGFiZWwsIGR1cmF0aW9uLCBjb250ZXh0KTtcbiAgICAgICAgcmV0dXJuIGR1cmF0aW9uO1xuICAgIH1cblxuICAgIGFzeW5jIHRpbWUobGFiZWwsIGZuLCBjb250ZXh0QnVpbGRlcikge1xuICAgICAgICBpZiAodHlwZW9mIGZuICE9PSAnZnVuY3Rpb24nKSB7XG4gICAgICAgICAgICByZXR1cm4gbnVsbDtcbiAgICAgICAgfVxuXG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkKSB7XG4gICAgICAgICAgICByZXR1cm4gZm4oKTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IGhhbmRsZSA9IHRoaXMuc3RhcnQobGFiZWwpO1xuICAgICAgICB0cnkge1xuICAgICAgICAgICAgcmV0dXJuIGF3YWl0IGZuKCk7XG4gICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICBjb25zdCBjb250ZXh0ID0gdHlwZW9mIGNvbnRleHRCdWlsZGVyID09PSAnZnVuY3Rpb24nXG4gICAgICAgICAgICAgICAgPyBjb250ZXh0QnVpbGRlcigpXG4gICAgICAgICAgICAgICAgOiAoY29udGV4dEJ1aWxkZXIgfHwge30pO1xuICAgICAgICAgICAgdGhpcy5lbmQoaGFuZGxlLCBjb250ZXh0KTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIHJlY29yZER1cmF0aW9uKGxhYmVsLCBkdXJhdGlvbiwgY29udGV4dCA9IHt9KSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8IHR5cGVvZiBkdXJhdGlvbiAhPT0gJ251bWJlcicpIHtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IHN0YXRzID0gdGhpcy5zdGF0cy5nZXQobGFiZWwpIHx8IHtcbiAgICAgICAgICAgIGNvdW50OiAwLFxuICAgICAgICAgICAgdG90YWxNczogMCxcbiAgICAgICAgICAgIG1heE1zOiAwLFxuICAgICAgICAgICAgbWluTXM6IG51bGwsXG4gICAgICAgICAgICBsYXN0Q29udGV4dDogbnVsbFxuICAgICAgICB9O1xuXG4gICAgICAgIHN0YXRzLmNvdW50ICs9IDE7XG4gICAgICAgIHN0YXRzLnRvdGFsTXMgKz0gZHVyYXRpb247XG4gICAgICAgIHN0YXRzLm1heE1zID0gTWF0aC5tYXgoc3RhdHMubWF4TXMsIGR1cmF0aW9uKTtcbiAgICAgICAgc3RhdHMubWluTXMgPSBzdGF0cy5taW5NcyA9PT0gbnVsbCA/IGR1cmF0aW9uIDogTWF0aC5taW4oc3RhdHMubWluTXMsIGR1cmF0aW9uKTtcbiAgICAgICAgc3RhdHMubGFzdENvbnRleHQgPSBjb250ZXh0O1xuXG4gICAgICAgIHRoaXMuc3RhdHMuc2V0KGxhYmVsLCBzdGF0cyk7XG5cbiAgICAgICAgY29uc3QgZHVyYXRpb25MYWJlbCA9IGR1cmF0aW9uLnRvRml4ZWQoMik7XG4gICAgICAgIGlmIChkdXJhdGlvbiA+PSB0aGlzLnNsb3dUaHJlc2hvbGQpIHtcbiAgICAgICAgICAgIGNvbnNvbGUud2FybihgW1F1aWNrIFBBUkFdW1BlcmZdICR7bGFiZWx9IHRvb2sgJHtkdXJhdGlvbkxhYmVsfW1zYCwgY29udGV4dCk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBjb25zb2xlLmRlYnVnKGBbUXVpY2sgUEFSQV1bUGVyZl0gJHtsYWJlbH06ICR7ZHVyYXRpb25MYWJlbH1tc2AsIGNvbnRleHQpO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgaW5jcmVtZW50KGxhYmVsKSB7XG4gICAgICAgIGlmICghdGhpcy5lbmFibGVkIHx8ICFsYWJlbCkge1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgY291bnQgPSAodGhpcy5jb3VudGVycy5nZXQobGFiZWwpIHx8IDApICsgMTtcbiAgICAgICAgdGhpcy5jb3VudGVycy5zZXQobGFiZWwsIGNvdW50KTtcbiAgICAgICAgcmV0dXJuIGNvdW50O1xuICAgIH1cblxuICAgIHN1bW1hcml6ZSgpIHtcbiAgICAgICAgY29uc3Qgc3RhdHMgPSB7fTtcbiAgICAgICAgZm9yIChjb25zdCBbbGFiZWwsIGVudHJ5XSBvZiB0aGlzLnN0YXRzLmVudHJpZXMoKSkge1xuICAgICAgICAgICAgc3RhdHNbbGFiZWxdID0ge1xuICAgICAgICAgICAgICAgIGNvdW50OiBlbnRyeS5jb3VudCxcbiAgICAgICAgICAgICAgICB0b3RhbE1zOiBOdW1iZXIoZW50cnkudG90YWxNcy50b0ZpeGVkKDIpKSxcbiAgICAgICAgICAgICAgICBhdmdNczogZW50cnkuY291bnQgPyBOdW1iZXIoKGVudHJ5LnRvdGFsTXMgLyBlbnRyeS5jb3VudCkudG9GaXhlZCgyKSkgOiAwLFxuICAgICAgICAgICAgICAgIG1heE1zOiBOdW1iZXIoZW50cnkubWF4TXMudG9GaXhlZCgyKSksXG4gICAgICAgICAgICAgICAgbWluTXM6IGVudHJ5Lm1pbk1zID09PSBudWxsID8gbnVsbCA6IE51bWJlcihlbnRyeS5taW5Ncy50b0ZpeGVkKDIpKVxuICAgICAgICAgICAgfTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IGNvdW50ZXJzID0ge307XG4gICAgICAgIGZvciAoY29uc3QgW2xhYmVsLCBjb3VudF0gb2YgdGhpcy5jb3VudGVycy5lbnRyaWVzKCkpIHtcbiAgICAgICAgICAgIGNvdW50ZXJzW2xhYmVsXSA9IGNvdW50O1xuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgIGVuYWJsZWQ6IHRoaXMuZW5hYmxlZCxcbiAgICAgICAgICAgIHNsb3dUaHJlc2hvbGQ6IHRoaXMuc2xvd1RocmVzaG9sZCxcbiAgICAgICAgICAgIHNlc3Npb25TdGFydDogdGhpcy5zZXNzaW9uU3RhcnQsXG4gICAgICAgICAgICBzZXNzaW9uRHVyYXRpb25NczogRGF0ZS5ub3coKSAtIHRoaXMuc2Vzc2lvblN0YXJ0LFxuICAgICAgICAgICAgc3RhdHMsXG4gICAgICAgICAgICBjb3VudGVyc1xuICAgICAgICB9O1xuICAgIH1cblxuICAgIGxvZ1N1bW1hcnkocmVhc29uID0gJ21hbnVhbCcpIHtcbiAgICAgICAgaWYgKCF0aGlzLmVuYWJsZWQpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuaW5mbygnW1F1aWNrIFBBUkFdW1BlcmZdIFByb2ZpbGluZyBkaXNhYmxlZDsgbm8gc3VtbWFyeSB0byBsb2cuJyk7XG4gICAgICAgICAgICByZXR1cm4gbnVsbDtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IHN1bW1hcnkgPSB0aGlzLnN1bW1hcml6ZSgpO1xuICAgICAgICBjb25zb2xlLmdyb3VwKGBbUXVpY2sgUEFSQV1bUGVyZl0gU3VtbWFyeSAoJHtyZWFzb259KWApO1xuICAgICAgICBjb25zb2xlLmluZm8oJ1Nlc3Npb24gZHVyYXRpb24gKG1zKTonLCBzdW1tYXJ5LnNlc3Npb25EdXJhdGlvbk1zKTtcbiAgICAgICAgY29uc29sZS5pbmZvKCdTbG93IHRocmVzaG9sZCAobXMpOicsIHN1bW1hcnkuc2xvd1RocmVzaG9sZCk7XG4gICAgICAgIGNvbnNvbGUuaW5mbygnRXZlbnQgY291bnRlcnM6Jywgc3VtbWFyeS5jb3VudGVycyk7XG4gICAgICAgIGNvbnNvbGUuaW5mbygnVGltaW5nIHN0YXRzOicsIHN1bW1hcnkuc3RhdHMpO1xuICAgICAgICBjb25zb2xlLmdyb3VwRW5kKCk7XG4gICAgICAgIHJldHVybiBzdW1tYXJ5O1xuICAgIH1cbn1cblxubW9kdWxlLmV4cG9ydHMgPSB7IFBlcmZvcm1hbmNlUHJvZmlsZXIgfTtcbiIsICJjb25zdCB7IFBsdWdpbiwgTm90aWNlLCBNb2RhbCwgUGx1Z2luU2V0dGluZ1RhYiwgU2V0dGluZyB9ID0gcmVxdWlyZSgnb2JzaWRpYW4nKTtcbmNvbnN0IHsgUGVyZm9ybWFuY2VQcm9maWxlciB9ID0gcmVxdWlyZSgnLi9wZXJmb3JtYW5jZS1wcm9maWxlcicpO1xuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBERUZBVUxUIFNFVFRJTkdTXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG5cbmNvbnN0IERFRkFVTFRfU0VUVElOR1MgPSB7XG4gICAgZmlyc3RSdW46IHRydWUsXG4gICAgcGFyYUZvbGRlcnM6IHtcbiAgICAgICAgaW5ib3g6IFwiMCAtIElOQk9YXCIsXG4gICAgICAgIHByb2plY3RzOiBcIjEgLSBQUk9KRUNUU1wiLFxuICAgICAgICBhcmVhczogXCIyIC0gQVJFQVNcIixcbiAgICAgICAgcmVzb3VyY2VzOiBcIjMgLSBSRVNPVVJDRVNcIixcbiAgICAgICAgYXJjaGl2ZTogXCI0IC0gQVJDSElWRVwiXG4gICAgfSxcbiAgICB0ZW1wbGF0ZXM6IHtcbiAgICAgICAgYXV0b0RlcGxveU9uU2V0dXA6IHRydWUsXG4gICAgICAgIGJhY2t1cEJlZm9yZU92ZXJ3cml0ZTogdHJ1ZVxuICAgIH0sXG4gICAgdGFnZ2luZzoge1xuICAgICAgICBwcm9wZXJ0eU5hbWU6IFwicGFyYVwiLCAgLy8gTG9ja2VkIC0gbm90IHVzZXItY29uZmlndXJhYmxlXG4gICAgICAgIHBlcnNpc3RTdWJmb2xkZXJUYWdzOiB0cnVlXG4gICAgfSxcbiAgICB0YXNrczoge1xuICAgICAgICBhdXRvQ2FuY2VsT25BcmNoaXZlOiBmYWxzZSwgIC8vIERlZmF1bHQ6IGRpc2FibGVkIGZvciBzYWZldHlcbiAgICAgICAgc2hvd0NhbmNlbGxhdGlvbk5vdGljZXM6IHRydWUgIC8vIFNob3cgZmVlZGJhY2sgd2hlbiBhdXRvLWNhbmNlbGxpbmdcbiAgICB9LFxuICAgIGRpYWdub3N0aWNzOiB7XG4gICAgICAgIHByb2ZpbGluZ0VuYWJsZWQ6IGZhbHNlLFxuICAgICAgICBzbG93T3BlcmF0aW9uVGhyZXNob2xkTXM6IDIwMCxcbiAgICAgICAgbG9nU3VtbWFyeU9uVW5sb2FkOiB0cnVlXG4gICAgfSxcbiAgICBwcm9qZWN0VXBkYXRlczoge1xuICAgICAgICBlbmFibGVkOiBmYWxzZSxcbiAgICAgICAga2FuYmFuRmlsZTogXCIwIC0gSU5CT1gvUHJvamVjdCBEYXNoYm9hcmQubWRcIixcbiAgICAgICAgY29uZmlnczogW11cbiAgICB9XG59O1xuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBERVBFTkRFTkNZIE1BTkFHRVJcbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cblxuY2xhc3MgRGVwZW5kZW5jeU1hbmFnZXIge1xuICAgIGNvbnN0cnVjdG9yKGFwcCkge1xuICAgICAgICB0aGlzLmFwcCA9IGFwcDtcbiAgICAgICAgdGhpcy5yZXF1aXJlZFBsdWdpbnMgPSB7XG4gICAgICAgICAgICAndGVtcGxhdGVyLW9ic2lkaWFuJzoge1xuICAgICAgICAgICAgICAgIG5hbWU6ICdUZW1wbGF0ZXInLFxuICAgICAgICAgICAgICAgIGRlc2NyaXB0aW9uOiAnUmVxdWlyZWQgZm9yIHRlbXBsYXRlIHZhcmlhYmxlIHN1YnN0aXR1dGlvbicsXG4gICAgICAgICAgICAgICAgdXJsOiAnaHR0cHM6Ly9naXRodWIuY29tL1NpbGVudFZvaWQxMy9UZW1wbGF0ZXInXG4gICAgICAgICAgICB9LFxuICAgICAgICAgICAgJ29ic2lkaWFuLXRhc2tzLXBsdWdpbic6IHtcbiAgICAgICAgICAgICAgICBuYW1lOiAnVGFza3MnLFxuICAgICAgICAgICAgICAgIGRlc2NyaXB0aW9uOiAnUmVxdWlyZWQgZm9yIHRhc2sgbWFuYWdlbWVudCcsXG4gICAgICAgICAgICAgICAgdXJsOiAnaHR0cHM6Ly9naXRodWIuY29tL29ic2lkaWFuLXRhc2tzLWdyb3VwL29ic2lkaWFuLXRhc2tzJ1xuICAgICAgICAgICAgfVxuICAgICAgICB9O1xuXG4gICAgICAgIHRoaXMub3B0aW9uYWxQbHVnaW5zID0ge307XG4gICAgfVxuXG4gICAgYXN5bmMgY2hlY2tEZXBlbmRlbmNpZXMoKSB7XG4gICAgICAgIGNvbnN0IG1pc3NpbmcgPSBbXTtcbiAgICAgICAgY29uc3QgaW5zdGFsbGVkID0gW107XG5cbiAgICAgICAgZm9yIChjb25zdCBbcGx1Z2luSWQsIGluZm9dIG9mIE9iamVjdC5lbnRyaWVzKHRoaXMucmVxdWlyZWRQbHVnaW5zKSkge1xuICAgICAgICAgICAgaWYgKHRoaXMuaXNQbHVnaW5FbmFibGVkKHBsdWdpbklkKSkge1xuICAgICAgICAgICAgICAgIGluc3RhbGxlZC5wdXNoKGluZm8ubmFtZSk7XG4gICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIG1pc3NpbmcucHVzaCh7IC4uLmluZm8sIHBsdWdpbklkLCByZXF1aXJlZDogdHJ1ZSB9KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIGZvciAoY29uc3QgW3BsdWdpbklkLCBpbmZvXSBvZiBPYmplY3QuZW50cmllcyh0aGlzLm9wdGlvbmFsUGx1Z2lucykpIHtcbiAgICAgICAgICAgIGlmICh0aGlzLmlzUGx1Z2luRW5hYmxlZChwbHVnaW5JZCkpIHtcbiAgICAgICAgICAgICAgICBpbnN0YWxsZWQucHVzaChpbmZvLm5hbWUpO1xuICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICBtaXNzaW5nLnB1c2goeyAuLi5pbmZvLCBwbHVnaW5JZCwgcmVxdWlyZWQ6IGZhbHNlIH0pO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgIGFsbE1ldDogbWlzc2luZy5maWx0ZXIocCA9PiBwLnJlcXVpcmVkKS5sZW5ndGggPT09IDAsXG4gICAgICAgICAgICBpbnN0YWxsZWQsXG4gICAgICAgICAgICBtaXNzaW5nXG4gICAgICAgIH07XG4gICAgfVxuXG4gICAgaXNQbHVnaW5JbnN0YWxsZWQocGx1Z2luSWQpIHtcbiAgICAgICAgcmV0dXJuIHRoaXMuYXBwLnBsdWdpbnMubWFuaWZlc3RzW3BsdWdpbklkXSAhPT0gdW5kZWZpbmVkO1xuICAgIH1cblxuICAgIGlzUGx1Z2luRW5hYmxlZChwbHVnaW5JZCkge1xuICAgICAgICByZXR1cm4gdGhpcy5hcHAucGx1Z2lucy5lbmFibGVkUGx1Z2lucy5oYXMocGx1Z2luSWQpO1xuICAgIH1cblxuICAgIGFzeW5jIHNob3dEZXBlbmRlbmN5V2FybmluZyhtaXNzaW5nKSB7XG4gICAgICAgIGNvbnN0IG1vZGFsID0gbmV3IERlcGVuZGVuY3lXYXJuaW5nTW9kYWwodGhpcy5hcHAsIG1pc3NpbmcpO1xuICAgICAgICBtb2RhbC5vcGVuKCk7XG4gICAgfVxufVxuXG5jbGFzcyBEZXBlbmRlbmN5V2FybmluZ01vZGFsIGV4dGVuZHMgTW9kYWwge1xuICAgIGNvbnN0cnVjdG9yKGFwcCwgbWlzc2luZykge1xuICAgICAgICBzdXBlcihhcHApO1xuICAgICAgICB0aGlzLm1pc3NpbmcgPSBtaXNzaW5nO1xuICAgIH1cblxuICAgIG9uT3BlbigpIHtcbiAgICAgICAgY29uc3QgeyBjb250ZW50RWwgfSA9IHRoaXM7XG4gICAgICAgIGNvbnRlbnRFbC5lbXB0eSgpO1xuXG4gICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDInLCB7IHRleHQ6ICdQbHVnaW4gRGVwZW5kZW5jaWVzJyB9KTtcblxuICAgICAgICBjb25zdCByZXF1aXJlZCA9IHRoaXMubWlzc2luZy5maWx0ZXIocCA9PiBwLnJlcXVpcmVkKTtcbiAgICAgICAgY29uc3Qgb3B0aW9uYWwgPSB0aGlzLm1pc3NpbmcuZmlsdGVyKHAgPT4gIXAucmVxdWlyZWQpO1xuXG4gICAgICAgIGlmIChyZXF1aXJlZC5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ2gzJywgeyB0ZXh0OiAnUmVxdWlyZWQgUGx1Z2lucyAoTWlzc2luZyknIH0pO1xuICAgICAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgICAgIHRleHQ6ICdUaGVzZSBwbHVnaW5zIGFyZSByZXF1aXJlZCBmb3IgUXVpY2sgUEFSQSB0byBmdW5jdGlvbiBwcm9wZXJseS4nLFxuICAgICAgICAgICAgICAgIGNsczogJ21vZC13YXJuaW5nJ1xuICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgIGNvbnN0IHJlcUxpc3QgPSBjb250ZW50RWwuY3JlYXRlRWwoJ3VsJyk7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IHBsdWdpbiBvZiByZXF1aXJlZCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IGxpID0gcmVxTGlzdC5jcmVhdGVFbCgnbGknKTtcbiAgICAgICAgICAgICAgICBsaS5jcmVhdGVFbCgnc3Ryb25nJywgeyB0ZXh0OiBwbHVnaW4ubmFtZSB9KTtcbiAgICAgICAgICAgICAgICBsaS5hcHBlbmRUZXh0KGA6ICR7cGx1Z2luLmRlc2NyaXB0aW9ufWApO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdicicpO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdhJywgeyB0ZXh0OiAnSW5zdGFsbCcsIGhyZWY6IHBsdWdpbi51cmwgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBpZiAob3B0aW9uYWwubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMycsIHsgdGV4dDogJ09wdGlvbmFsIFBsdWdpbnMgKE1pc3NpbmcpJyB9KTtcbiAgICAgICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgICAgICB0ZXh0OiAnVGhlc2UgcGx1Z2lucyBlbmhhbmNlIFF1aWNrIFBBUkEgYnV0IGFyZSBub3QgcmVxdWlyZWQuJ1xuICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgIGNvbnN0IG9wdExpc3QgPSBjb250ZW50RWwuY3JlYXRlRWwoJ3VsJyk7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IHBsdWdpbiBvZiBvcHRpb25hbCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IGxpID0gb3B0TGlzdC5jcmVhdGVFbCgnbGknKTtcbiAgICAgICAgICAgICAgICBsaS5jcmVhdGVFbCgnc3Ryb25nJywgeyB0ZXh0OiBwbHVnaW4ubmFtZSB9KTtcbiAgICAgICAgICAgICAgICBsaS5hcHBlbmRUZXh0KGA6ICR7cGx1Z2luLmRlc2NyaXB0aW9ufWApO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdicicpO1xuICAgICAgICAgICAgICAgIGxpLmNyZWF0ZUVsKCdhJywgeyB0ZXh0OiAnSW5zdGFsbCcsIGhyZWY6IHBsdWdpbi51cmwgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBpZiAodGhpcy5taXNzaW5nLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywgeyB0ZXh0OiAnQWxsIGRlcGVuZGVuY2llcyBhcmUgaW5zdGFsbGVkIScgfSk7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBidXR0b25Db250YWluZXIgPSBjb250ZW50RWwuY3JlYXRlRWwoJ2RpdicsIHsgY2xzOiAnbW9kYWwtYnV0dG9uLWNvbnRhaW5lcicgfSk7XG4gICAgICAgIGNvbnN0IGNsb3NlQnV0dG9uID0gYnV0dG9uQ29udGFpbmVyLmNyZWF0ZUVsKCdidXR0b24nLCB7IHRleHQ6ICdDbG9zZScgfSk7XG4gICAgICAgIGNsb3NlQnV0dG9uLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4gdGhpcy5jbG9zZSgpKTtcbiAgICB9XG5cbiAgICBvbkNsb3NlKCkge1xuICAgICAgICBjb25zdCB7IGNvbnRlbnRFbCB9ID0gdGhpcztcbiAgICAgICAgY29udGVudEVsLmVtcHR5KCk7XG4gICAgfVxufVxuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBQUk9WSVNJT05JTkcgTUFOQUdFUlxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuXG5jbGFzcyBQcm92aXNpb25pbmdNYW5hZ2VyIHtcbiAgICBjb25zdHJ1Y3RvcihhcHAsIHNldHRpbmdzKSB7XG4gICAgICAgIHRoaXMuYXBwID0gYXBwO1xuICAgICAgICB0aGlzLnNldHRpbmdzID0gc2V0dGluZ3M7XG4gICAgfVxuXG4gICAgYXN5bmMgZGV0ZWN0RXhpc3RpbmdTdHJ1Y3R1cmUoKSB7XG4gICAgICAgIGNvbnN0IGRldGVjdGVkID0ge307XG4gICAgICAgIGNvbnN0IGZvbGRlcnMgPSB0aGlzLmFwcC52YXVsdC5nZXRBbGxMb2FkZWRGaWxlcygpXG4gICAgICAgICAgICAuZmlsdGVyKGYgPT4gZi5jaGlsZHJlbiAhPT0gdW5kZWZpbmVkKTsgLy8gT25seSBmb2xkZXJzXG5cbiAgICAgICAgZm9yIChjb25zdCBbbG9jYXRpb24sIGZvbGRlck5hbWVdIG9mIE9iamVjdC5lbnRyaWVzKHRoaXMuc2V0dGluZ3MucGFyYUZvbGRlcnMpKSB7XG4gICAgICAgICAgICBjb25zdCBleGlzdHMgPSBmb2xkZXJzLnNvbWUoZiA9PiBmLnBhdGggPT09IGZvbGRlck5hbWUpO1xuICAgICAgICAgICAgZGV0ZWN0ZWRbbG9jYXRpb25dID0geyBleGlzdHMsIHBhdGg6IGZvbGRlck5hbWUgfTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiBkZXRlY3RlZDtcbiAgICB9XG5cbiAgICBhc3luYyBwcm92aXNpb25Gb2xkZXJzKGNyZWF0ZU1pc3NpbmdPbmx5ID0gdHJ1ZSkge1xuICAgICAgICBjb25zdCBzdHJ1Y3R1cmUgPSBhd2FpdCB0aGlzLmRldGVjdEV4aXN0aW5nU3RydWN0dXJlKCk7XG4gICAgICAgIGNvbnN0IGNyZWF0ZWQgPSBbXTtcbiAgICAgICAgY29uc3Qgc2tpcHBlZCA9IFtdO1xuXG4gICAgICAgIGZvciAoY29uc3QgW2xvY2F0aW9uLCBpbmZvXSBvZiBPYmplY3QuZW50cmllcyhzdHJ1Y3R1cmUpKSB7XG4gICAgICAgICAgICBpZiAoaW5mby5leGlzdHMgJiYgY3JlYXRlTWlzc2luZ09ubHkpIHtcbiAgICAgICAgICAgICAgICBza2lwcGVkLnB1c2goaW5mby5wYXRoKTtcbiAgICAgICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC52YXVsdC5jcmVhdGVGb2xkZXIoaW5mby5wYXRoKTtcbiAgICAgICAgICAgICAgICBjcmVhdGVkLnB1c2goaW5mby5wYXRoKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICAgICAgaWYgKGVycm9yLm1lc3NhZ2UuaW5jbHVkZXMoJ2FscmVhZHkgZXhpc3RzJykpIHtcbiAgICAgICAgICAgICAgICAgICAgc2tpcHBlZC5wdXNoKGluZm8ucGF0aCk7XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcihgRmFpbGVkIHRvIGNyZWF0ZSBmb2xkZXIgJHtpbmZvLnBhdGh9OmAsIGVycm9yKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4geyBjcmVhdGVkLCBza2lwcGVkIH07XG4gICAgfVxuXG4gICAgYXN5bmMgcnVuU2V0dXBXaXphcmQoKSB7XG4gICAgICAgIGNvbnN0IG1vZGFsID0gbmV3IFNldHVwV2l6YXJkTW9kYWwodGhpcy5hcHAsIHRoaXMpO1xuICAgICAgICBtb2RhbC5vcGVuKCk7XG4gICAgfVxufVxuXG5jbGFzcyBTZXR1cFdpemFyZE1vZGFsIGV4dGVuZHMgTW9kYWwge1xuICAgIGNvbnN0cnVjdG9yKGFwcCwgcHJvdmlzaW9uaW5nTWFuYWdlcikge1xuICAgICAgICBzdXBlcihhcHApO1xuICAgICAgICB0aGlzLnByb3Zpc2lvbmluZ01hbmFnZXIgPSBwcm92aXNpb25pbmdNYW5hZ2VyO1xuICAgICAgICB0aGlzLnN0ZXAgPSAxO1xuICAgICAgICB0aGlzLnRvdGFsU3RlcHMgPSAzO1xuICAgIH1cblxuICAgIG9uT3BlbigpIHtcbiAgICAgICAgdGhpcy5yZW5kZXJTdGVwKCk7XG4gICAgfVxuXG4gICAgcmVuZGVyU3RlcCgpIHtcbiAgICAgICAgY29uc3QgeyBjb250ZW50RWwgfSA9IHRoaXM7XG4gICAgICAgIGNvbnRlbnRFbC5lbXB0eSgpO1xuXG4gICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDInLCB7IHRleHQ6IGBRdWljayBQQVJBIFNldHVwIChTdGVwICR7dGhpcy5zdGVwfS8ke3RoaXMudG90YWxTdGVwc30pYCB9KTtcblxuICAgICAgICBzd2l0Y2ggKHRoaXMuc3RlcCkge1xuICAgICAgICAgICAgY2FzZSAxOlxuICAgICAgICAgICAgICAgIHRoaXMucmVuZGVyV2VsY29tZVN0ZXAoY29udGVudEVsKTtcbiAgICAgICAgICAgICAgICBicmVhaztcbiAgICAgICAgICAgIGNhc2UgMjpcbiAgICAgICAgICAgICAgICB0aGlzLnJlbmRlckZvbGRlclN0ZXAoY29udGVudEVsKTtcbiAgICAgICAgICAgICAgICBicmVhaztcbiAgICAgICAgICAgIGNhc2UgMzpcbiAgICAgICAgICAgICAgICB0aGlzLnJlbmRlckNvbmZpcm1TdGVwKGNvbnRlbnRFbCk7XG4gICAgICAgICAgICAgICAgYnJlYWs7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICByZW5kZXJXZWxjb21lU3RlcChjb250ZW50RWwpIHtcbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywgeyB0ZXh0OiAnV2VsY29tZSB0byBRdWljayBQQVJBISBUaGlzIHdpemFyZCB3aWxsIGhlbHAgeW91IHNldCB1cCB5b3VyIHZhdWx0IHdpdGggdGhlIFBBUkEgbWV0aG9kLicgfSk7XG5cbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMycsIHsgdGV4dDogJ1doYXQgaXMgUEFSQT8nIH0pO1xuICAgICAgICBjb25zdCBsaXN0ID0gY29udGVudEVsLmNyZWF0ZUVsKCd1bCcpO1xuICAgICAgICBsaXN0LmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogJ1Byb2plY3RzOiBBY3RpdmUgd29yayB3aXRoIGRlYWRsaW5lcycgfSk7XG4gICAgICAgIGxpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnQXJlYXM6IE9uZ29pbmcgcmVzcG9uc2liaWxpdGllcycgfSk7XG4gICAgICAgIGxpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnUmVzb3VyY2VzOiBSZWZlcmVuY2UgbWF0ZXJpYWxzJyB9KTtcbiAgICAgICAgbGlzdC5jcmVhdGVFbCgnbGknLCB7IHRleHQ6ICdBcmNoaXZlOiBDb21wbGV0ZWQgb3IgaW5hY3RpdmUgaXRlbXMnIH0pO1xuXG4gICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgncCcsIHsgdGV4dDogJ1RoaXMgd2l6YXJkIHdpbGw6JyB9KTtcbiAgICAgICAgY29uc3Qgc2V0dXBMaXN0ID0gY29udGVudEVsLmNyZWF0ZUVsKCdvbCcpO1xuICAgICAgICBzZXR1cExpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnQ3JlYXRlIFBBUkEgZm9sZGVyIHN0cnVjdHVyZScgfSk7XG4gICAgICAgIHNldHVwTGlzdC5jcmVhdGVFbCgnbGknLCB7IHRleHQ6ICdEZXBsb3kgbm90ZSB0ZW1wbGF0ZXMnIH0pO1xuICAgICAgICBzZXR1cExpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiAnQ29uZmlndXJlIGF1dG9tYXRpYyB0YWdnaW5nJyB9KTtcblxuICAgICAgICB0aGlzLnJlbmRlckJ1dHRvbnMoY29udGVudEVsLCBmYWxzZSwgdHJ1ZSk7XG4gICAgfVxuXG4gICAgYXN5bmMgcmVuZGVyRm9sZGVyU3RlcChjb250ZW50RWwpIHtcbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdwJywgeyB0ZXh0OiAnQ2hlY2tpbmcgZXhpc3RpbmcgZm9sZGVyIHN0cnVjdHVyZS4uLicgfSk7XG5cbiAgICAgICAgY29uc3Qgc3RydWN0dXJlID0gYXdhaXQgdGhpcy5wcm92aXNpb25pbmdNYW5hZ2VyLmRldGVjdEV4aXN0aW5nU3RydWN0dXJlKCk7XG5cbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMycsIHsgdGV4dDogJ1BBUkEgRm9sZGVycycgfSk7XG4gICAgICAgIGNvbnN0IHRhYmxlID0gY29udGVudEVsLmNyZWF0ZUVsKCd0YWJsZScsIHsgY2xzOiAncGFyYS1mb2xkZXJzLXRhYmxlJyB9KTtcblxuICAgICAgICBjb25zdCBoZWFkZXIgPSB0YWJsZS5jcmVhdGVFbCgndHInKTtcbiAgICAgICAgaGVhZGVyLmNyZWF0ZUVsKCd0aCcsIHsgdGV4dDogJ0xvY2F0aW9uJyB9KTtcbiAgICAgICAgaGVhZGVyLmNyZWF0ZUVsKCd0aCcsIHsgdGV4dDogJ0ZvbGRlciBQYXRoJyB9KTtcbiAgICAgICAgaGVhZGVyLmNyZWF0ZUVsKCd0aCcsIHsgdGV4dDogJ1N0YXR1cycgfSk7XG5cbiAgICAgICAgZm9yIChjb25zdCBbbG9jYXRpb24sIGluZm9dIG9mIE9iamVjdC5lbnRyaWVzKHN0cnVjdHVyZSkpIHtcbiAgICAgICAgICAgIGNvbnN0IHJvdyA9IHRhYmxlLmNyZWF0ZUVsKCd0cicpO1xuICAgICAgICAgICAgcm93LmNyZWF0ZUVsKCd0ZCcsIHsgdGV4dDogbG9jYXRpb24uY2hhckF0KDApLnRvVXBwZXJDYXNlKCkgKyBsb2NhdGlvbi5zbGljZSgxKSB9KTtcbiAgICAgICAgICAgIHJvdy5jcmVhdGVFbCgndGQnLCB7IHRleHQ6IGluZm8ucGF0aCB9KTtcbiAgICAgICAgICAgIGNvbnN0IHN0YXR1c0NlbGwgPSByb3cuY3JlYXRlRWwoJ3RkJyk7XG4gICAgICAgICAgICBzdGF0dXNDZWxsLmNyZWF0ZUVsKCdzcGFuJywge1xuICAgICAgICAgICAgICAgIHRleHQ6IGluZm8uZXhpc3RzID8gJ0V4aXN0cycgOiAnV2lsbCBjcmVhdGUnLFxuICAgICAgICAgICAgICAgIGNsczogaW5mby5leGlzdHMgPyAncGFyYS1leGlzdHMnIDogJ3BhcmEtY3JlYXRlJ1xuICAgICAgICAgICAgfSk7XG4gICAgICAgIH1cblxuICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnRXhpc3RpbmcgZm9sZGVycyB3aWxsIG5vdCBiZSBtb2RpZmllZC4gT25seSBtaXNzaW5nIGZvbGRlcnMgd2lsbCBiZSBjcmVhdGVkLicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMucmVuZGVyQnV0dG9ucyhjb250ZW50RWwsIHRydWUsIHRydWUpO1xuICAgIH1cblxuICAgIGFzeW5jIHJlbmRlckNvbmZpcm1TdGVwKGNvbnRlbnRFbCkge1xuICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ3AnLCB7IHRleHQ6ICdDcmVhdGluZyBmb2xkZXJzLi4uJyB9KTtcblxuICAgICAgICBjb25zdCByZXN1bHQgPSBhd2FpdCB0aGlzLnByb3Zpc2lvbmluZ01hbmFnZXIucHJvdmlzaW9uRm9sZGVycyh0cnVlKTtcblxuICAgICAgICBjb250ZW50RWwuZW1wdHkoKTtcbiAgICAgICAgY29udGVudEVsLmNyZWF0ZUVsKCdoMicsIHsgdGV4dDogJ1NldHVwIENvbXBsZXRlIScgfSk7XG5cbiAgICAgICAgaWYgKHJlc3VsdC5jcmVhdGVkLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDMnLCB7IHRleHQ6ICdDcmVhdGVkIEZvbGRlcnMnIH0pO1xuICAgICAgICAgICAgY29uc3QgY3JlYXRlZExpc3QgPSBjb250ZW50RWwuY3JlYXRlRWwoJ3VsJyk7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IGZvbGRlciBvZiByZXN1bHQuY3JlYXRlZCkge1xuICAgICAgICAgICAgICAgIGNyZWF0ZWRMaXN0LmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogZm9sZGVyIH0pO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgaWYgKHJlc3VsdC5za2lwcGVkLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIGNvbnRlbnRFbC5jcmVhdGVFbCgnaDMnLCB7IHRleHQ6ICdFeGlzdGluZyBGb2xkZXJzIChTa2lwcGVkKScgfSk7XG4gICAgICAgICAgICBjb25zdCBza2lwcGVkTGlzdCA9IGNvbnRlbnRFbC5jcmVhdGVFbCgndWwnKTtcbiAgICAgICAgICAgIGZvciAoY29uc3QgZm9sZGVyIG9mIHJlc3VsdC5za2lwcGVkKSB7XG4gICAgICAgICAgICAgICAgc2tpcHBlZExpc3QuY3JlYXRlRWwoJ2xpJywgeyB0ZXh0OiBmb2xkZXIgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBjb250ZW50RWwuY3JlYXRlRWwoJ2gzJywgeyB0ZXh0OiAnTmV4dCBTdGVwcycgfSk7XG4gICAgICAgIGNvbnN0IG5leHRTdGVwcyA9IGNvbnRlbnRFbC5jcmVhdGVFbCgnb2wnKTtcbiAgICAgICAgbmV4dFN0ZXBzLmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogJ0luc3RhbGwgVGVtcGxhdGVyIGFuZCBUYXNrcyBwbHVnaW5zIChpZiBub3QgYWxyZWFkeSBpbnN0YWxsZWQpJyB9KTtcbiAgICAgICAgbmV4dFN0ZXBzLmNyZWF0ZUVsKCdsaScsIHsgdGV4dDogJ0RlcGxveSB0ZW1wbGF0ZXMgdXNpbmcgdGhlIFwiRGVwbG95IFBBUkEgdGVtcGxhdGVzXCIgY29tbWFuZCcgfSk7XG4gICAgICAgIG5leHRTdGVwcy5jcmVhdGVFbCgnbGknLCB7IHRleHQ6ICdTdGFydCBjcmVhdGluZyBub3RlcyBpbiB5b3VyIFBBUkEgZm9sZGVycyEnIH0pO1xuXG4gICAgICAgIHRoaXMucmVuZGVyQnV0dG9ucyhjb250ZW50RWwsIGZhbHNlLCBmYWxzZSwgdHJ1ZSk7XG4gICAgfVxuXG4gICAgcmVuZGVyQnV0dG9ucyhjb250ZW50RWwsIHNob3dCYWNrLCBzaG93TmV4dCwgc2hvd0Nsb3NlID0gZmFsc2UpIHtcbiAgICAgICAgY29uc3QgYnV0dG9uQ29udGFpbmVyID0gY29udGVudEVsLmNyZWF0ZUVsKCdkaXYnLCB7IGNsczogJ21vZGFsLWJ1dHRvbi1jb250YWluZXInIH0pO1xuXG4gICAgICAgIGlmIChzaG93QmFjaykge1xuICAgICAgICAgICAgY29uc3QgYmFja0J1dHRvbiA9IGJ1dHRvbkNvbnRhaW5lci5jcmVhdGVFbCgnYnV0dG9uJywgeyB0ZXh0OiAnQmFjaycgfSk7XG4gICAgICAgICAgICBiYWNrQnV0dG9uLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4ge1xuICAgICAgICAgICAgICAgIHRoaXMuc3RlcC0tO1xuICAgICAgICAgICAgICAgIHRoaXMucmVuZGVyU3RlcCgpO1xuICAgICAgICAgICAgfSk7XG4gICAgICAgIH1cblxuICAgICAgICBpZiAoc2hvd05leHQpIHtcbiAgICAgICAgICAgIGNvbnN0IG5leHRCdXR0b24gPSBidXR0b25Db250YWluZXIuY3JlYXRlRWwoJ2J1dHRvbicsIHsgdGV4dDogJ05leHQnLCBjbHM6ICdtb2QtY3RhJyB9KTtcbiAgICAgICAgICAgIG5leHRCdXR0b24uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiB7XG4gICAgICAgICAgICAgICAgdGhpcy5zdGVwKys7XG4gICAgICAgICAgICAgICAgdGhpcy5yZW5kZXJTdGVwKCk7XG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfVxuXG4gICAgICAgIGlmIChzaG93Q2xvc2UpIHtcbiAgICAgICAgICAgIGNvbnN0IGNsb3NlQnV0dG9uID0gYnV0dG9uQ29udGFpbmVyLmNyZWF0ZUVsKCdidXR0b24nLCB7IHRleHQ6ICdDbG9zZScsIGNsczogJ21vZC1jdGEnIH0pO1xuICAgICAgICAgICAgY2xvc2VCdXR0b24uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiB0aGlzLmNsb3NlKCkpO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgY2FuY2VsQnV0dG9uID0gYnV0dG9uQ29udGFpbmVyLmNyZWF0ZUVsKCdidXR0b24nLCB7IHRleHQ6ICdDYW5jZWwnIH0pO1xuICAgICAgICBjYW5jZWxCdXR0b24uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiB0aGlzLmNsb3NlKCkpO1xuICAgIH1cblxuICAgIG9uQ2xvc2UoKSB7XG4gICAgICAgIGNvbnN0IHsgY29udGVudEVsIH0gPSB0aGlzO1xuICAgICAgICBjb250ZW50RWwuZW1wdHkoKTtcbiAgICB9XG59XG5cbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cbi8vIFRBR0dJTkcgTUFOQUdFUlxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuXG4vKipcbiAqIFdvcmsgb3V0IHdoaWNoIHBsdWdpbi1vd25lZCBmcm9udG1hdHRlciBrZXlzIG5lZWQgdG8gY2hhbmdlIGZvciBhIG5vdGUuXG4gKiBQdXJlOiByZWFkcyBgY3VycmVudGAsIG5ldmVyIG11dGF0ZXMgaXQuIFJldHVybnMgb25seSB0aGUga2V5cyB3aG9zZSB2YWx1ZXNcbiAqIGRpZmZlciwgb3IgbnVsbCB3aGVuIHRoZSBub3RlIGFscmVhZHkgbWF0Y2hlcyAoY29udHJhY3QgY2xhdXNlIEcxNCkuXG4gKi9cbmZ1bmN0aW9uIHBsYW5QYXJhRnJvbnRtYXR0ZXIoY3VycmVudCwgeyBwcm9wZXJ0eU5hbWUsIHBhcmFMb2NhdGlvbiwgc3ViZm9sZGVyVGFncywgYXJjaGl2ZURhdGUsIGNyZWF0ZWREYXRlIH0pIHtcbiAgICBjb25zdCByYXdUYWdzID0gQXJyYXkuaXNBcnJheShjdXJyZW50LnRhZ3MpXG4gICAgICAgID8gY3VycmVudC50YWdzLm1hcCh0YWcgPT4gdGFnLnRvU3RyaW5nKCkpXG4gICAgICAgIDogY3VycmVudC50YWdzXG4gICAgICAgICAgICA/IFtjdXJyZW50LnRhZ3MudG9TdHJpbmcoKV1cbiAgICAgICAgICAgIDogW107XG5cbiAgICAvLyBEcm9wIG9sZCBwYXJhLyogdGFncyBhbmQgdGFncyB0aGUgcGx1Z2luIG1hbmFnZXMsIGtlZXAgZXZlcnl0aGluZyBlbHNlXG4gICAgLy8gKGluY2x1ZGluZyBjb250ZXh0IHRhZ3MgZnJvbSBlYXJsaWVyIGxvY2F0aW9ucylcbiAgICBjb25zdCBrZXB0VGFncyA9IHJhd1RhZ3MuZmlsdGVyKHRhZyA9PiB7XG4gICAgICAgIGNvbnN0IGxvd2VyID0gdGFnLnRvTG93ZXJDYXNlKCk7XG4gICAgICAgIHJldHVybiAhdGFnLnN0YXJ0c1dpdGgoJ3BhcmEvJykgJiZcbiAgICAgICAgICAgIGxvd2VyICE9PSAndGVtcGxhdGVzJyAmJlxuICAgICAgICAgICAgbG93ZXIgIT09ICd0ZW1wbGF0ZScgJiZcbiAgICAgICAgICAgIGxvd2VyICE9PSAncmVzb3VyY2VzJyAmJlxuICAgICAgICAgICAgbG93ZXIgIT09ICdhbGwnO1xuICAgIH0pO1xuICAgIGNvbnN0IG5leHRUYWdzID0gQXJyYXkuZnJvbShuZXcgU2V0KGtlcHRUYWdzKSk7XG4gICAgZm9yIChjb25zdCBzdWJmb2xkZXJUYWcgb2Ygc3ViZm9sZGVyVGFncykge1xuICAgICAgICBpZiAoIW5leHRUYWdzLmluY2x1ZGVzKHN1YmZvbGRlclRhZykpIG5leHRUYWdzLnB1c2goc3ViZm9sZGVyVGFnKTtcbiAgICB9XG5cbiAgICBjb25zdCBkZXNpcmVkID0geyB0YWdzOiBbJ2FsbCcsIC4uLm5leHRUYWdzXSwgW3Byb3BlcnR5TmFtZV06IHBhcmFMb2NhdGlvbiB9O1xuICAgIGlmIChhcmNoaXZlRGF0ZSAmJiAhY3VycmVudC5hcmNoaXZlZCkgZGVzaXJlZC5hcmNoaXZlZCA9IGFyY2hpdmVEYXRlO1xuICAgIGlmICghY3VycmVudC5jcmVhdGVkICYmIGNyZWF0ZWREYXRlKSBkZXNpcmVkLmNyZWF0ZWQgPSBjcmVhdGVkRGF0ZTtcblxuICAgIGNvbnN0IGNoYW5nZXMgPSB7fTtcbiAgICBmb3IgKGNvbnN0IFtrZXksIHZhbHVlXSBvZiBPYmplY3QuZW50cmllcyhkZXNpcmVkKSkge1xuICAgICAgICBpZiAoSlNPTi5zdHJpbmdpZnkoY3VycmVudFtrZXldKSAhPT0gSlNPTi5zdHJpbmdpZnkodmFsdWUpKSBjaGFuZ2VzW2tleV0gPSB2YWx1ZTtcbiAgICB9XG4gICAgcmV0dXJuIE9iamVjdC5rZXlzKGNoYW5nZXMpLmxlbmd0aCA/IGNoYW5nZXMgOiBudWxsO1xufVxuXG5jbGFzcyBUYWdnaW5nTWFuYWdlciB7XG4gICAgY29uc3RydWN0b3IoYXBwLCBzZXR0aW5ncywgcHJvZmlsZXIpIHtcbiAgICAgICAgdGhpcy5hcHAgPSBhcHA7XG4gICAgICAgIHRoaXMuc2V0dGluZ3MgPSBzZXR0aW5ncztcbiAgICAgICAgdGhpcy5wcm9maWxlciA9IHByb2ZpbGVyO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIERldGVybWluZSBQQVJBIGxvY2F0aW9uIGFuZCBzdWJmb2xkZXIgdGFnKHMpIGJhc2VkIG9uIGZpbGUgcGF0aFxuICAgICAqXG4gICAgICogTG9naWM6XG4gICAgICogLSBQQVJBIGxvY2F0aW9uIGlzIHN0b3JlZCBhcyBhIHByb3BlcnR5IChlLmcuLCBwYXJhOiBcInByb2plY3RzXCIpXG4gICAgICogLSBTdWJmb2xkZXIgdGFncyBhcmUgYXBwbGllZCBzZXBhcmF0ZWx5IGFuZCBwZXJzaXN0IGFjcm9zcyBtb3Zlc1xuICAgICAqIC0gRXhhbXBsZTogXCIxIC0gUHJvamVjdHMvUEJTV0kvU29tZSBQcm9qZWN0Lm1kXCJcbiAgICAgKiAgIFJlc3VsdHMgaW46IHBhcmEgcHJvcGVydHkgPSBcInByb2plY3RzXCIsIHRhZ3MgaW5jbHVkZSBcInBic3dpXCJcbiAgICAgKi9cbiAgICBnZXRUYWdzRnJvbVBhdGgoZmlsZVBhdGgpIHtcbiAgICAgICAgbGV0IHBhcmFMb2NhdGlvbiA9IG51bGw7XG4gICAgICAgIGNvbnN0IHN1YmZvbGRlclRhZ3MgPSBbXTtcblxuICAgICAgICAvLyBGaW5kIG1hdGNoaW5nIFBBUkEgcm9vdCBmb2xkZXIgKGNhc2UtaW5zZW5zaXRpdmUpXG4gICAgICAgIGZvciAoY29uc3QgW2xvY2F0aW9uLCBmb2xkZXJOYW1lXSBvZiBPYmplY3QuZW50cmllcyh0aGlzLnNldHRpbmdzLnBhcmFGb2xkZXJzKSkge1xuICAgICAgICAgICAgY29uc3QgbG93ZXJGaWxlUGF0aCA9IGZpbGVQYXRoLnRvTG93ZXJDYXNlKCk7XG4gICAgICAgICAgICBjb25zdCBsb3dlckZvbGRlck5hbWUgPSBmb2xkZXJOYW1lLnRvTG93ZXJDYXNlKCk7XG5cbiAgICAgICAgICAgIGlmIChsb3dlckZpbGVQYXRoLnN0YXJ0c1dpdGgobG93ZXJGb2xkZXJOYW1lICsgJy8nKSB8fCBsb3dlckZpbGVQYXRoID09PSBsb3dlckZvbGRlck5hbWUpIHtcbiAgICAgICAgICAgICAgICBwYXJhTG9jYXRpb24gPSBsb2NhdGlvbjtcblxuICAgICAgICAgICAgICAgIC8vIEV4dHJhY3Qgc3ViZm9sZGVyIHBhdGggYWZ0ZXIgdGhlIFBBUkEgcm9vdCAodXNlIG9yaWdpbmFsIGNhc2UgZm9yIGV4dHJhY3Rpb24pXG4gICAgICAgICAgICAgICAgY29uc3QgcmVtYWluaW5nUGF0aCA9IGZpbGVQYXRoLnN1YnN0cmluZyhmb2xkZXJOYW1lLmxlbmd0aCArIDEpO1xuICAgICAgICAgICAgICAgIGNvbnN0IHBhdGhQYXJ0cyA9IHJlbWFpbmluZ1BhdGguc3BsaXQoJy8nKTtcblxuICAgICAgICAgICAgICAgIC8vIElmIHRoZXJlIGFyZSBzdWJmb2xkZXJzIChub3QganVzdCB0aGUgZmlsZW5hbWUpLCBhZGQgdGhlbSBhcyB0YWdzXG4gICAgICAgICAgICAgICAgaWYgKHBhdGhQYXJ0cy5sZW5ndGggPiAxKSB7XG4gICAgICAgICAgICAgICAgICAgIC8vIEZpcnN0IHN1YmZvbGRlciBiZWNvbWVzIGEgdGFnIChsb3dlcmNhc2UsIG5vIHNwYWNlcylcbiAgICAgICAgICAgICAgICAgICAgY29uc3Qgc3ViZm9sZGVyID0gcGF0aFBhcnRzWzBdO1xuICAgICAgICAgICAgICAgICAgICBpZiAoc3ViZm9sZGVyKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAvLyBDb252ZXJ0IHRvIGxvd2VyY2FzZSBrZWJhYi1jYXNlXG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBzdWJmb2xkZXJUYWcgPSBzdWJmb2xkZXJcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAudG9Mb3dlckNhc2UoKVxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIC5yZXBsYWNlKC9cXHMrL2csICctJylcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAucmVwbGFjZSgvW15hLXowLTlcXC1dL2csICcnKTtcblxuICAgICAgICAgICAgICAgICAgICAgICAgaWYgKHN1YmZvbGRlclRhZykge1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIHN1YmZvbGRlclRhZ3MucHVzaChzdWJmb2xkZXJUYWcpO1xuICAgICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgYnJlYWs7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4geyBwYXJhTG9jYXRpb24sIHN1YmZvbGRlclRhZ3MgfTtcbiAgICB9XG5cbiAgICBhc3luYyB1cGRhdGVQYXJhVGFncyhmaWxlKSB7XG4gICAgICAgIGlmICghZmlsZSkgcmV0dXJuO1xuXG4gICAgICAgIGNvbnN0IGZpbGVQYXRoID0gZmlsZS5wYXRoO1xuICAgICAgICBjb25zdCB0aW1lciA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCd0YWdnaW5nOnVwZGF0ZScpO1xuICAgICAgICBjb25zdCBjb250ZXh0ID0geyBwYXRoOiBmaWxlUGF0aCB9O1xuXG4gICAgICAgIC8vIFNraXAgZmlsZXMgaW4gVEVNUExBVEVTIGZvbGRlciAtIHRlbXBsYXRlcyBzaG91bGRuJ3QgZ2V0IFBBUkEgcHJvcGVydGllc1xuICAgICAgICBpZiAoZmlsZVBhdGguaW5jbHVkZXMoJy9URU1QTEFURVMvJykgfHwgZmlsZVBhdGguc3RhcnRzV2l0aCgnVEVNUExBVEVTLycpKSB7XG4gICAgICAgICAgICBpZiAodGhpcy5zZXR0aW5ncy5kaWFnbm9zdGljcy5wcm9maWxpbmdFbmFibGVkKSB7IGNvbnNvbGUubG9nKCdRdWljayBQQVJBOiBTa2lwcGluZyB0ZW1wbGF0ZSBmaWxlOicsIGZpbGVQYXRoKTsgfVxuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uaW5jcmVtZW50KCd0YWdnaW5nOnNraXA6dGVtcGxhdGVzJyk7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHsgLi4uY29udGV4dCwgcmVhc29uOiAndGVtcGxhdGUnIH0pO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgLy8gRGV0ZXJtaW5lIFBBUkEgbG9jYXRpb24gYW5kIHN1YmZvbGRlciB0YWdzXG4gICAgICAgIGNvbnN0IHsgcGFyYUxvY2F0aW9uLCBzdWJmb2xkZXJUYWdzIH0gPSB0aGlzLmdldFRhZ3NGcm9tUGF0aChmaWxlUGF0aCk7XG5cbiAgICAgICAgLy8gSWYgZmlsZSBpcyBub3QgaW4gYSBQQVJBIGZvbGRlciwgc2tpcFxuICAgICAgICBpZiAoIXBhcmFMb2NhdGlvbikge1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uaW5jcmVtZW50KCd0YWdnaW5nOnNraXA6bm9uLXBhcmEnKTtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZCh0aW1lciwgeyAuLi5jb250ZXh0LCByZWFzb246ICdvdXRzaWRlLXBhcmEnIH0pO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgbGV0IGNyZWF0ZWREYXRlID0gbnVsbDtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIC8vIFVzZSBjYWNoZWQgc3RhdCBmaXJzdDsgZmFsbCBiYWNrIHRvIGFkYXB0ZXIuc3RhdCB3aGljaCBpcyBhc3luY1xuICAgICAgICAgICAgY29uc3Qgc3RhdCA9IGZpbGUuc3RhdCA/PyBhd2FpdCB0aGlzLmFwcC52YXVsdC5hZGFwdGVyLnN0YXQoZmlsZS5wYXRoKTtcbiAgICAgICAgICAgIGlmIChzdGF0Py5jdGltZSkge1xuICAgICAgICAgICAgICAgIGNyZWF0ZWREYXRlID0gbmV3IERhdGUoc3RhdC5jdGltZSkudG9JU09TdHJpbmcoKS5zcGxpdCgnVCcpWzBdO1xuICAgICAgICAgICAgfVxuICAgICAgICB9IGNhdGNoIChzdGF0RXJyb3IpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ1F1aWNrIFBBUkE6IEZhaWxlZCB0byByZWFkIGZpbGUgc3RhdCBkYXRhJywgc3RhdEVycm9yKTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IGFyY2hpdmVEYXRlID0gcGFyYUxvY2F0aW9uID09PSAnYXJjaGl2ZSdcbiAgICAgICAgICAgID8gbmV3IERhdGUoKS50b0lTT1N0cmluZygpLnNwbGl0KCdUJylbMF1cbiAgICAgICAgICAgIDogbnVsbDtcblxuICAgICAgICBjb25zdCBwbGFuID0ge1xuICAgICAgICAgICAgcHJvcGVydHlOYW1lOiB0aGlzLnNldHRpbmdzLnRhZ2dpbmcucHJvcGVydHlOYW1lIHx8ICdwYXJhJyxcbiAgICAgICAgICAgIHBhcmFMb2NhdGlvbixcbiAgICAgICAgICAgIHN1YmZvbGRlclRhZ3M6IHRoaXMuc2V0dGluZ3MudGFnZ2luZy5wZXJzaXN0U3ViZm9sZGVyVGFncyA/IHN1YmZvbGRlclRhZ3MgOiBbXSxcbiAgICAgICAgICAgIGFyY2hpdmVEYXRlLFxuICAgICAgICAgICAgY3JlYXRlZERhdGVcbiAgICAgICAgfTtcblxuICAgICAgICAvLyBHMTQ6IHdyaXRlIG9ubHkgd2hlbiBhIHBsdWdpbi1vd25lZCB2YWx1ZSB3b3VsZCBjaGFuZ2UsIHNvIG5vdGVzIHRoYXRcbiAgICAgICAgLy8gYWxyZWFkeSBtYXRjaCB0aGVpciBmb2xkZXIgKGUuZy4gYSBwcmUtd3JpdHRlbiBidWxrIG1vdmUpIGFyZSBsZWZ0IGFsb25lXG4gICAgICAgIGNvbnN0IGNhY2hlZCA9IHRoaXMuYXBwLm1ldGFkYXRhQ2FjaGU/LmdldEZpbGVDYWNoZShmaWxlKT8uZnJvbnRtYXR0ZXI7XG4gICAgICAgIGlmIChjYWNoZWQgJiYgIXBsYW5QYXJhRnJvbnRtYXR0ZXIoY2FjaGVkLCBwbGFuKSkge1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uaW5jcmVtZW50KCd0YWdnaW5nOnNraXA6dW5jaGFuZ2VkJyk7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHsgLi4uY29udGV4dCwgcmVhc29uOiAndW5jaGFuZ2VkJyB9KTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC5maWxlTWFuYWdlci5wcm9jZXNzRnJvbnRNYXR0ZXIoZmlsZSwgKGZyb250bWF0dGVyKSA9PiB7XG4gICAgICAgICAgICAgICAgT2JqZWN0LmFzc2lnbihmcm9udG1hdHRlciwgcGxhblBhcmFGcm9udG1hdHRlcihmcm9udG1hdHRlciwgcGxhbikpO1xuICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgIC8vIE9ubHkgbG9nIGluIHZlcmJvc2UgbW9kZSBvciB3aGVuIHByb2ZpbGluZ1xuICAgICAgICAgICAgaWYgKHRoaXMucHJvZmlsZXI/LmlzRW5hYmxlZCgpIHx8IHRoaXMuc2V0dGluZ3MuZGVidWc/LnZlcmJvc2VMb2dnaW5nKSB7XG4gICAgICAgICAgICAgICAgY29uc29sZS5sb2coYFF1aWNrIFBBUkE6IFVwZGF0ZWQgdGFncyBmb3IgJHtmaWxlLm5hbWV9IC0gUEFSQTogJHtwYXJhTG9jYXRpb259LCBTdWJmb2xkZXJzOiAke3N1YmZvbGRlclRhZ3Muam9pbignLCAnKX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmluY3JlbWVudCgndGFnZ2luZzp1cGRhdGVkJyk7XG4gICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKCdFcnJvciB1cGRhdGluZyBQQVJBIHRhZ3M6JywgZXJyb3IpO1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uaW5jcmVtZW50KCd0YWdnaW5nOmVycm9ycycpO1xuICAgICAgICB9IGZpbmFsbHkge1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKHRpbWVyLCB7IC4uLmNvbnRleHQsIHBhcmFMb2NhdGlvbiB9KTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIGFzeW5jIGJ1bGtVcGRhdGVUYWdzKHByZXZpZXcgPSB0cnVlKSB7XG4gICAgICAgIGNvbnN0IGZpbGVzID0gdGhpcy5hcHAudmF1bHQuZ2V0TWFya2Rvd25GaWxlcygpO1xuICAgICAgICBjb25zdCB0aW1lciA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCd0YWdnaW5nOmJ1bGstdXBkYXRlJyk7XG4gICAgICAgIGxldCB1cGRhdGVkID0gMDtcbiAgICAgICAgbGV0IHNraXBwZWQgPSAwO1xuICAgICAgICBjb25zdCBlcnJvcnMgPSBbXTtcblxuICAgICAgICB0cnkge1xuICAgICAgICAgICAgaWYgKHByZXZpZXcpIHtcbiAgICAgICAgICAgICAgICAvLyBUT0RPOiBJbXBsZW1lbnQgcHJldmlldyBtb2RlXG4gICAgICAgICAgICAgICAgbmV3IE5vdGljZShgUHJldmlldyBtb2RlIG5vdCB5ZXQgaW1wbGVtZW50ZWQuIFdpbGwgdXBkYXRlICR7ZmlsZXMubGVuZ3RofSBmaWxlcy5gKTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgbmV3IE5vdGljZShgVXBkYXRpbmcgUEFSQSB0YWdzIGZvciAke2ZpbGVzLmxlbmd0aH0gZmlsZXMuLi5gKTtcblxuICAgICAgICAgICAgLy8gUHJvY2VzcyBmaWxlcyBpbiBiYXRjaGVzIGZvciBiZXR0ZXIgcGVyZm9ybWFuY2VcbiAgICAgICAgICAgIGNvbnN0IEJBVENIX1NJWkUgPSA1MDsgLy8gUHJvY2VzcyA1MCBmaWxlcyBjb25jdXJyZW50bHlcbiAgICAgICAgICAgIGNvbnN0IGJhdGNoZXMgPSBbXTtcblxuICAgICAgICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCBmaWxlcy5sZW5ndGg7IGkgKz0gQkFUQ0hfU0laRSkge1xuICAgICAgICAgICAgICAgIGJhdGNoZXMucHVzaChmaWxlcy5zbGljZShpLCBpICsgQkFUQ0hfU0laRSkpO1xuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAvLyBQcm9jZXNzIGVhY2ggYmF0Y2hcbiAgICAgICAgICAgIGZvciAobGV0IGJhdGNoSW5kZXggPSAwOyBiYXRjaEluZGV4IDwgYmF0Y2hlcy5sZW5ndGg7IGJhdGNoSW5kZXgrKykge1xuICAgICAgICAgICAgICAgIGNvbnN0IGJhdGNoID0gYmF0Y2hlc1tiYXRjaEluZGV4XTtcblxuICAgICAgICAgICAgICAgIC8vIFNob3cgcHJvZ3Jlc3MgZm9yIGxhcmdlIG9wZXJhdGlvbnNcbiAgICAgICAgICAgICAgICBpZiAoZmlsZXMubGVuZ3RoID4gMTAwICYmIGJhdGNoSW5kZXggJSA1ID09PSAwKSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IHByb2dyZXNzID0gTWF0aC5yb3VuZCgoYmF0Y2hJbmRleCAvIGJhdGNoZXMubGVuZ3RoKSAqIDEwMCk7XG4gICAgICAgICAgICAgICAgICAgIG5ldyBOb3RpY2UoYFByb2dyZXNzOiAke3Byb2dyZXNzfSUgKCR7YmF0Y2hJbmRleCAqIEJBVENIX1NJWkV9LyR7ZmlsZXMubGVuZ3RofSBmaWxlcylgLCAyMDAwKTtcbiAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICAvLyBQcm9jZXNzIGJhdGNoIGluIHBhcmFsbGVsXG4gICAgICAgICAgICAgICAgY29uc3QgcmVzdWx0cyA9IGF3YWl0IFByb21pc2UuYWxsU2V0dGxlZChcbiAgICAgICAgICAgICAgICAgICAgYmF0Y2gubWFwKGFzeW5jIChmaWxlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMudXBkYXRlUGFyYVRhZ3MoZmlsZSk7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgcmV0dXJuIHsgc3VjY2VzczogdHJ1ZSwgZmlsZTogZmlsZS5uYW1lIH07XG4gICAgICAgICAgICAgICAgICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIHJldHVybiB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIHN1Y2Nlc3M6IGZhbHNlLFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBmaWxlOiBmaWxlLm5hbWUsXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIGVycm9yOiBlcnJvci5tZXNzYWdlXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgfSlcbiAgICAgICAgICAgICAgICApO1xuXG4gICAgICAgICAgICAgICAgLy8gQ291bnQgcmVzdWx0c1xuICAgICAgICAgICAgICAgIGZvciAoY29uc3QgcmVzdWx0IG9mIHJlc3VsdHMpIHtcbiAgICAgICAgICAgICAgICAgICAgaWYgKHJlc3VsdC5zdGF0dXMgPT09ICdmdWxmaWxsZWQnICYmIHJlc3VsdC52YWx1ZS5zdWNjZXNzKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICB1cGRhdGVkKys7XG4gICAgICAgICAgICAgICAgICAgIH0gZWxzZSBpZiAocmVzdWx0LnN0YXR1cyA9PT0gJ2Z1bGZpbGxlZCcgJiYgIXJlc3VsdC52YWx1ZS5zdWNjZXNzKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBlcnJvcnMucHVzaChyZXN1bHQudmFsdWUpO1xuICAgICAgICAgICAgICAgICAgICB9IGVsc2UgaWYgKHJlc3VsdC5zdGF0dXMgPT09ICdyZWplY3RlZCcpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGVycm9ycy5wdXNoKHsgZmlsZTogJ3Vua25vd24nLCBlcnJvcjogcmVzdWx0LnJlYXNvbiB9KTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgLy8gU2hvdyBmaW5hbCBzdW1tYXJ5XG4gICAgICAgICAgICBsZXQgbWVzc2FnZSA9IGBVcGRhdGVkIFBBUkEgdGFncyBmb3IgJHt1cGRhdGVkfSBmaWxlcyFgO1xuICAgICAgICAgICAgaWYgKGVycm9ycy5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICAgICAgbWVzc2FnZSArPSBgICgke2Vycm9ycy5sZW5ndGh9IGVycm9ycylgO1xuICAgICAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ1F1aWNrIFBBUkE6IEJ1bGsgdXBkYXRlIGVycm9yczonLCBlcnJvcnMpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgbmV3IE5vdGljZShtZXNzYWdlKTtcblxuICAgICAgICB9IGZpbmFsbHkge1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKHRpbWVyLCB7XG4gICAgICAgICAgICAgICAgdG90YWxGaWxlczogZmlsZXMubGVuZ3RoLFxuICAgICAgICAgICAgICAgIHVwZGF0ZWQsXG4gICAgICAgICAgICAgICAgc2tpcHBlZCxcbiAgICAgICAgICAgICAgICBlcnJvcnM6IGVycm9ycy5sZW5ndGhcbiAgICAgICAgICAgIH0pO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgYXN5bmMgbWlncmF0ZU9sZFRhZ3MoKSB7XG4gICAgICAgIC8vIEVuYWJsZSBtaWdyYXRpb24gc2V0dGluZ1xuICAgICAgICB0aGlzLnNldHRpbmdzLnRhZ2dpbmcubWlncmF0ZU9sZFRhZ3MgPSB0cnVlO1xuXG4gICAgICAgIC8vIFJ1biBidWxrIHVwZGF0ZVxuICAgICAgICBhd2FpdCB0aGlzLmJ1bGtVcGRhdGVUYWdzKGZhbHNlKTtcblxuICAgICAgICAvLyBEaXNhYmxlIG1pZ3JhdGlvbiBzZXR0aW5nXG4gICAgICAgIHRoaXMuc2V0dGluZ3MudGFnZ2luZy5taWdyYXRlT2xkVGFncyA9IGZhbHNlO1xuXG4gICAgICAgIG5ldyBOb3RpY2UoJ01pZ3JhdGlvbiBjb21wbGV0ZSEgT2xkIHBhcmEvKiB0YWdzIGhhdmUgYmVlbiBjb252ZXJ0ZWQgdG8gcHJvcGVydGllcy4nKTtcbiAgICB9XG5cbiAgICBhc3luYyBjbGVhblRlbXBsYXRlRmlsZXMoKSB7XG4gICAgICAgIC8vIEZpbmQgYWxsIGZpbGVzIGluIFRFTVBMQVRFUyBmb2xkZXJzXG4gICAgICAgIGNvbnN0IGZpbGVzID0gdGhpcy5hcHAudmF1bHQuZ2V0TWFya2Rvd25GaWxlcygpLmZpbHRlcihmID0+XG4gICAgICAgICAgICBmLnBhdGguaW5jbHVkZXMoJy9URU1QTEFURVMvJykgfHwgZi5wYXRoLnN0YXJ0c1dpdGgoJ1RFTVBMQVRFUy8nKVxuICAgICAgICApO1xuXG4gICAgICAgIGlmIChmaWxlcy5sZW5ndGggPT09IDApIHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoJ05vIHRlbXBsYXRlIGZpbGVzIGZvdW5kIHRvIGNsZWFuLicpO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgbmV3IE5vdGljZShgQ2xlYW5pbmcgJHtmaWxlcy5sZW5ndGh9IHRlbXBsYXRlIGZpbGVzLi4uYCk7XG4gICAgICAgIGxldCBjbGVhbmVkID0gMDtcblxuICAgICAgICBmb3IgKGNvbnN0IGZpbGUgb2YgZmlsZXMpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5hcHAuZmlsZU1hbmFnZXIucHJvY2Vzc0Zyb250TWF0dGVyKGZpbGUsIChmcm9udG1hdHRlcikgPT4ge1xuICAgICAgICAgICAgICAgICAgICBsZXQgbW9kaWZpZWQgPSBmYWxzZTtcblxuICAgICAgICAgICAgICAgICAgICAvLyBSZW1vdmUgcGFyYSBwcm9wZXJ0eVxuICAgICAgICAgICAgICAgICAgICBpZiAoZnJvbnRtYXR0ZXIucGFyYSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgZGVsZXRlIGZyb250bWF0dGVyLnBhcmE7XG4gICAgICAgICAgICAgICAgICAgICAgICBtb2RpZmllZCA9IHRydWU7XG4gICAgICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgICAgICAvLyBSZW1vdmUgcGFyYS8qIHRhZ3NcbiAgICAgICAgICAgICAgICAgICAgaWYgKGZyb250bWF0dGVyLnRhZ3MpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IHJhd1RhZ3MgPSBBcnJheS5pc0FycmF5KGZyb250bWF0dGVyLnRhZ3MpXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgPyBmcm9udG1hdHRlci50YWdzXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgOiBbZnJvbnRtYXR0ZXIudGFnc107XG5cbiAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IGNsZWFuZWRUYWdzID0gcmF3VGFncy5maWx0ZXIodGFnID0+ICFTdHJpbmcodGFnKS5zdGFydHNXaXRoKCdwYXJhLycpKTtcblxuICAgICAgICAgICAgICAgICAgICAgICAgaWYgKGNsZWFuZWRUYWdzLmxlbmd0aCAhPT0gcmF3VGFncy5sZW5ndGgpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBmcm9udG1hdHRlci50YWdzID0gY2xlYW5lZFRhZ3M7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgbW9kaWZpZWQgPSB0cnVlO1xuICAgICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICAgICAgLy8gUmVtb3ZlIGFyY2hpdmVkIGRhdGUgKHRlbXBsYXRlcyBzaG91bGRuJ3QgaGF2ZSB0aGlzKVxuICAgICAgICAgICAgICAgICAgICBpZiAoZnJvbnRtYXR0ZXIuYXJjaGl2ZWQpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGRlbGV0ZSBmcm9udG1hdHRlci5hcmNoaXZlZDtcbiAgICAgICAgICAgICAgICAgICAgICAgIG1vZGlmaWVkID0gdHJ1ZTtcbiAgICAgICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgICAgIGlmIChtb2RpZmllZCkge1xuICAgICAgICAgICAgICAgICAgICAgICAgY2xlYW5lZCsrO1xuICAgICAgICAgICAgICAgICAgICAgICAgaWYgKHRoaXMuc2V0dGluZ3MuZGlhZ25vc3RpY3MucHJvZmlsaW5nRW5hYmxlZCkgeyBjb25zb2xlLmxvZyhgUXVpY2sgUEFSQTogQ2xlYW5lZCB0ZW1wbGF0ZSBmaWxlOiAke2ZpbGUucGF0aH1gKTsgfVxuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoYEVycm9yIGNsZWFuaW5nIHRlbXBsYXRlICR7ZmlsZS5wYXRofTpgLCBlcnJvcik7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBuZXcgTm90aWNlKGBDbGVhbmVkICR7Y2xlYW5lZH0gdGVtcGxhdGUgZmlsZXMhYCk7XG4gICAgfVxufVxuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBURU1QTEFURSBNQU5BR0VSXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG5cbmNsYXNzIFRlbXBsYXRlTWFuYWdlciB7XG4gICAgY29uc3RydWN0b3IoYXBwLCBzZXR0aW5ncywgcHJvZmlsZXIpIHtcbiAgICAgICAgdGhpcy5hcHAgPSBhcHA7XG4gICAgICAgIHRoaXMuc2V0dGluZ3MgPSBzZXR0aW5ncztcbiAgICAgICAgdGhpcy5wcm9maWxlciA9IHByb2ZpbGVyO1xuXG4gICAgICAgIC8vIEVtYmVkZGVkIHRlbXBsYXRlcyAtIHRoZXNlIHdpbGwgYmUgZGVwbG95ZWQgdG8gdGhlIHZhdWx0XG4gICAgICAgIHRoaXMudGVtcGxhdGVzID0ge1xuICAgICAgICAgICAgJ2RlZmF1bHQtdGVtcGxhdGUubWQnOiBgLS0tXG50YWdzOlxuICAtIGFsbFxuY3JlYXRlZDogPCUgdHAuZmlsZS5jcmVhdGlvbl9kYXRlKCkgJT5cbi0tLVxuXG4jIyBcdUQ4M0RcdURERDIgVGFza3MgaW4gdGhpcyBub3RlXG5cXGBcXGBcXGB0YXNrc1xucGF0aCBpbmNsdWRlcyB7e3F1ZXJ5LmZpbGUucGF0aH19XG5ub3QgZG9uZVxuc29ydCBieSBkdWVcbnNvcnQgYnkgcHJpb3JpdHlcblxuXG5cXGBcXGBcXGBcblxuLS0tXG4jIyBSZXNvdXJjZXNcbipBZGQgbGlua3MgdG8gZnJlcXVlbnQgcmVmZXJlbmNlIG9yIHdvcmtpbmcgZG9jdW1lbnRzKlxuXG5cblxuXG4tLS1cbiMjIE5vdGVzXG4qVG8gZG8gaXRlbXMgd2lsbCBhbGwgYmUgY29sbGVjdGVkIGF0IHRoZSB0b3Agb2YgdGhlIG5vdGUuKlxuLSBbIF0gU3RhcnQgbm90ZXNcbi0gWyBdXG5cblxuYCxcbiAgICAgICAgICAgICdpbmJveC10ZW1wbGF0ZS5tZCc6IGAtLS1cbnRhZ3M6XG4gIC0gYWxsXG5jcmVhdGVkOiA8JSB0cC5maWxlLmNyZWF0aW9uX2RhdGUoKSAlPlxuLS0tXG5cbiMjIFx1RDgzRFx1REREMiBUYXNrcyBpbiB0aGlzIG5vdGVcblxcYFxcYFxcYHRhc2tzXG5wYXRoIGluY2x1ZGVzIHt7cXVlcnkuZmlsZS5wYXRofX1cbm5vdCBkb25lXG5zb3J0IGJ5IGR1ZVxuc29ydCBieSBwcmlvcml0eVxuXG5cblxcYFxcYFxcYFxuXG4tLS1cbiMjIFJlc291cmNlc1xuKkFkZCBsaW5rcyB0byBmcmVxdWVudCByZWZlcmVuY2Ugb3Igd29ya2luZyBkb2N1bWVudHMqXG5cblxuXG5cbi0tLVxuIyMgTm90ZXNcbipUbyBkbyBpdGVtcyB3aWxsIGFsbCBiZSBjb2xsZWN0ZWQgYXQgdGhlIHRvcCBvZiB0aGUgbm90ZS4qXG4tIFsgXSBTdGFydCBub3Rlc1xuLSBbIF1cbmAsXG4gICAgICAgICAgICAncHJvamVjdHMtdGVtcGxhdGUubWQnOiBgLS0tXG50YWdzOlxuICAtIGFsbFxuY3JlYXRlZDogPCUgdHAuZmlsZS5jcmVhdGlvbl9kYXRlKCkgJT5cbi0tLVxuXG4jIyBcdUQ4M0RcdURERDIgVGFza3MgaW4gdGhpcyBub3RlXG5cXGBcXGBcXGB0YXNrc1xucGF0aCBpbmNsdWRlcyB7e3F1ZXJ5LmZpbGUucGF0aH19XG5ub3QgZG9uZVxuc29ydCBieSBkdWVcbnNvcnQgYnkgcHJpb3JpdHlcblxuXG5cXGBcXGBcXGBcblxuLS0tXG4jIyBSZXNvdXJjZXNcbipBZGQgbGlua3MgdG8gZnJlcXVlbnQgcmVmZXJlbmNlIG9yIHdvcmtpbmcgZG9jdW1lbnRzKlxuXG5cblxuXG4tLS1cbiMjIE5vdGVzXG4qVG8gZG8gaXRlbXMgd2lsbCBhbGwgYmUgY29sbGVjdGVkIGF0IHRoZSB0b3Agb2YgdGhlIG5vdGUuKlxuLSBbIF0gU3RhcnQgbm90ZXNcbi0gWyBdXG5gLFxuICAgICAgICAgICAgJ2FyZWFzLXRlbXBsYXRlLm1kJzogYC0tLVxudGFnczpcbiAgLSBhbGxcbmNyZWF0ZWQ6IDwlIHRwLmZpbGUuY3JlYXRpb25fZGF0ZSgpICU+XG4tLS1cblxuIyMgXHVEODNEXHVEREQyIFRhc2tzIGluIHRoaXMgbm90ZVxuXFxgXFxgXFxgdGFza3NcbnBhdGggaW5jbHVkZXMge3txdWVyeS5maWxlLnBhdGh9fVxubm90IGRvbmVcbnNvcnQgYnkgZHVlXG5zb3J0IGJ5IHByaW9yaXR5XG5cblxuXFxgXFxgXFxgXG5cbi0tLVxuIyMgUmVzb3VyY2VzXG4qQWRkIGxpbmtzIHRvIGZyZXF1ZW50IHJlZmVyZW5jZSBvciB3b3JraW5nIGRvY3VtZW50cypcblxuXG5cblxuLS0tXG4jIyBOb3Rlc1xuKlRvIGRvIGl0ZW1zIHdpbGwgYWxsIGJlIGNvbGxlY3RlZCBhdCB0aGUgdG9wIG9mIHRoZSBub3RlLipcbi0gWyBdIFN0YXJ0IG5vdGVzXG4tIFsgXVxuYCxcbiAgICAgICAgICAgICdyZXNvdXJjZXMtdGVtcGxhdGUubWQnOiBgLS0tXG50YWdzOlxuICAtIGFsbFxuY3JlYXRlZDogPCUgdHAuZmlsZS5jcmVhdGlvbl9kYXRlKCkgJT5cbi0tLVxuXG4jIyBcdUQ4M0RcdURERDIgVGFza3MgaW4gdGhpcyBub3RlXG5cXGBcXGBcXGB0YXNrc1xucGF0aCBpbmNsdWRlcyB7e3F1ZXJ5LmZpbGUucGF0aH19XG5ub3QgZG9uZVxuc29ydCBieSBkdWVcbnNvcnQgYnkgcHJpb3JpdHlcblxuXG5cXGBcXGBcXGBcblxuLS0tXG4jIyBSZXNvdXJjZXNcbipBZGQgbGlua3MgdG8gZnJlcXVlbnQgcmVmZXJlbmNlIG9yIHdvcmtpbmcgZG9jdW1lbnRzKlxuXG5cblxuXG4tLS1cbiMjIE5vdGVzXG4qVG8gZG8gaXRlbXMgd2lsbCBhbGwgYmUgY29sbGVjdGVkIGF0IHRoZSB0b3Agb2YgdGhlIG5vdGUuKlxuLSBbIF0gU3RhcnQgbm90ZXNcbi0gWyBdXG5gLFxuICAgICAgICAgICAgJ2FyY2hpdmUtdGVtcGxhdGUubWQnOiBgLS0tXG50YWdzOlxuICAtIGFsbFxuY3JlYXRlZDogPCUgdHAuZmlsZS5jcmVhdGlvbl9kYXRlKCkgJT5cbmFyY2hpdmVkOiA8JSB0cC5maWxlLmNyZWF0aW9uX2RhdGUoKSAlPlxuLS0tXG5cbiMjIFx1RDgzRFx1REREMiBUYXNrcyBpbiB0aGlzIG5vdGVcblxcYFxcYFxcYHRhc2tzXG5wYXRoIGluY2x1ZGVzIHt7cXVlcnkuZmlsZS5wYXRofX1cbm5vdCBkb25lXG5zb3J0IGJ5IGR1ZVxuc29ydCBieSBwcmlvcml0eVxuXG5cblxcYFxcYFxcYFxuXG4tLS1cbiMjIFJlc291cmNlc1xuKkFkZCBsaW5rcyB0byBmcmVxdWVudCByZWZlcmVuY2Ugb3Igd29ya2luZyBkb2N1bWVudHMqXG5cblxuXG5cbi0tLVxuIyMgTm90ZXNcbipUbyBkbyBpdGVtcyB3aWxsIGFsbCBiZSBjb2xsZWN0ZWQgYXQgdGhlIHRvcCBvZiB0aGUgbm90ZS4qXG4tIFsgXSBTdGFydCBub3Rlc1xuLSBbIF1cblxuYCxcbiAgICAgICAgICAgICdQcm9qZWN0IERhc2hib2FyZC5tZCc6IGAtLS1cbmthbmJhbi1wbHVnaW46IGJvYXJkXG50YWdzOlxuICAtIGFsbFxuY3JlYXRlZDogPCUgdHAuZmlsZS5jcmVhdGlvbl9kYXRlKCkgJT5cbi0tLVxuXG4jIyBJTkJPWFxuXG5cblxuIyMgQkFDS0JVUk5FUlxuXG5cblxuIyMgTkVYVCBXRUVLXG5cblxuXG4jIyBUSElTIFdFRUtcblxuXG5cbiMjIEJsb2NrZWRcblxuXG5cbiMjIFRPTU9SUk9XXG5cblxuXG4jIyBUT0RBWVxuXG4tIFsgXSAjIyMgW1tEYWlseSBhbmQgV2Vla2x5IFRhc2tzXV0gXHUyMDE0IGRvIHRoZXNlIFRPREFZIVxuXG5cXGBcXGBcXGB0YXNrc1xucGF0aCBpbmNsdWRlcyBEYWlseSBhbmQgV2Vla2x5IFRhc2tzXG5ub3QgZG9uZVxuKGR1ZSB0b2RheSkgT1IgKGR1ZSBiZWZvcmUgdG9tb3Jyb3cpXG5oaWRlIHJlY3VycmVuY2UgcnVsZVxuaGlkZSBlZGl0IGJ1dHRvblxuc29ydCBieSBkZXNjcmlwdGlvblxuXFxgXFxgXFxgXG5cblxuIyMgRG9pbmdcblxuXG5cbiMjIERvbmVcblxuKipDb21wbGV0ZSoqXG5cbmAsXG4gICAgICAgICAgICAnUEFSQSBNZXRob2QgT3ZlcnZpZXcubWQnOiBgLS0tXG50YWdzOlxuICAtIGFsbFxuICAtIHBhcmEtbWV0aG9kb2xvZ3lcbmNyZWF0ZWQ6IDwlIHRwLmZpbGUuY3JlYXRpb25fZGF0ZSgpICU+XG5wYXJhOiByZXNvdXJjZXNcbi0tLVxuXG4jIFBBUkEgTWV0aG9kIE92ZXJ2aWV3XG5cbldlbGNvbWUgdG8geW91ciBQQVJBLW9yZ2FuaXplZCB2YXVsdCEgVGhpcyBub3RlIGV4cGxhaW5zIHRoZSBQQVJBIG1ldGhvZCBhbmQgaG93IHRoZSBRdWljayBQQVJBIHBsdWdpbiBpbXBsZW1lbnRzIGl0LlxuXG4jIyBXaGF0IGlzIFBBUkE/XG5cblBBUkEgaXMgYW4gb3JnYW5pemF0aW9uYWwgc3lzdGVtIGNyZWF0ZWQgYnkgVGlhZ28gRm9ydGUgdGhhdCBkaXZpZGVzIGFsbCBpbmZvcm1hdGlvbiBpbnRvIGZvdXIgY2F0ZWdvcmllcyBiYXNlZCBvbiAqKmFjdGlvbmFiaWxpdHkqKiBhbmQgKip0aW1lIGhvcml6b24qKi5cblxuIyMjIFRoZSBGb3VyIENhdGVnb3JpZXNcblxuIyMjIyBcdUQ4M0RcdURDRTUgKipQcm9qZWN0cyoqIChcXGAxIC0gUFJPSkVDVFNcXGApXG4qKkRlZmluaXRpb24qKjogU2hvcnQtdGVybSBlZmZvcnRzIHdpdGggYSBzcGVjaWZpYyBnb2FsIGFuZCBkZWFkbGluZS5cblxuKipDaGFyYWN0ZXJpc3RpY3MqKjpcbi0gSGFzIGEgY2xlYXIgZW5kIHN0YXRlIG9yIGRlbGl2ZXJhYmxlXG4tIFRpbWUtYm91bmQgKGRlYWRsaW5lIG9yIHRhcmdldCBkYXRlKVxuLSBSZXF1aXJlcyBtdWx0aXBsZSBzdGVwcyB0byBjb21wbGV0ZVxuLSBBY3RpdmUgd29yayBpbiBwcm9ncmVzc1xuXG4qKkV4YW1wbGVzKio6XG4tIFBsYW4gUTQgbWFya2V0aW5nIGNhbXBhaWduXG4tIFdyaXRlIGFubnVhbCByZXBvcnRcbi0gT3JnYW5pemUgdGVhbSBvZmZzaXRlXG4tIExhdW5jaCBuZXcgd2Vic2l0ZSBmZWF0dXJlXG5cbioqUXVpY2sgUEFSQSBCZWhhdmlvcioqOlxuLSBOb3RlcyBpbiBQcm9qZWN0cyBnZXQgXFxgcGFyYTogcHJvamVjdHNcXGAgcHJvcGVydHlcbi0gU3ViZm9sZGVyIG5hbWVzIGJlY29tZSBwZXJzaXN0ZW50IHRhZ3MgKGUuZy4sIFxcYHBic3dpXFxgLCBcXGBwZXJzb25hbFxcYClcbi0gV2hlbiBtb3ZlZCB0byBBcmNoaXZlLCBwcm9qZWN0cyBnZXQgXFxgYXJjaGl2ZWRcXGAgZGF0ZSBwcm9wZXJ0eVxuXG4tLS1cblxuIyMjIyBcdUQ4M0NcdURGQUYgKipBcmVhcyoqIChcXGAyIC0gQVJFQVNcXGApXG4qKkRlZmluaXRpb24qKjogT25nb2luZyByZXNwb25zaWJpbGl0aWVzIHRoYXQgcmVxdWlyZSByZWd1bGFyIGF0dGVudGlvbiBidXQgaGF2ZSBubyBlbmQgZGF0ZS5cblxuKipDaGFyYWN0ZXJpc3RpY3MqKjpcbi0gTm8gZGVmaW5lZCBlbmRwb2ludCAtIGNvbnRpbnVlcyBpbmRlZmluaXRlbHlcbi0gU3RhbmRhcmRzIHRvIG1haW50YWluIHJhdGhlciB0aGFuIGdvYWxzIHRvIGFjaGlldmVcbi0gUmVxdWlyZXMgY29uc2lzdGVudCwgcmVjdXJyaW5nIGF0dGVudGlvblxuLSBTdWNjZXNzID0gbWFpbnRhaW5pbmcgYSBzdGFuZGFyZCBvdmVyIHRpbWVcblxuKipFeGFtcGxlcyoqOlxuLSBIZWFsdGggJiBmaXRuZXNzXG4tIFByb2Zlc3Npb25hbCBkZXZlbG9wbWVudFxuLSBUZWFtIG1hbmFnZW1lbnRcbi0gRmluYW5jaWFsIHBsYW5uaW5nXG4tIFJlbGF0aW9uc2hpcHNcblxuKipRdWljayBQQVJBIEJlaGF2aW9yKio6XG4tIE5vdGVzIGluIEFyZWFzIGdldCBcXGBwYXJhOiBhcmVhc1xcYCBwcm9wZXJ0eVxuLSBBcmVhcyByZXByZXNlbnQgbG9uZy10ZXJtIGNvbW1pdG1lbnRzXG4tIE1vdmluZyBiZXR3ZWVuIFByb2plY3RzIGFuZCBBcmVhcyBjaGFuZ2VzIHRoZSBwcm9wZXJ0eSBidXQgcHJlc2VydmVzIGNvbnRleHQgdGFnc1xuXG4tLS1cblxuIyMjIyBcdUQ4M0RcdURDREEgKipSZXNvdXJjZXMqKiAoXFxgMyAtIFJFU09VUkNFU1xcYClcbioqRGVmaW5pdGlvbioqOiBSZWZlcmVuY2UgbWF0ZXJpYWxzIGFuZCBpbmZvcm1hdGlvbiB5b3Ugd2FudCB0byBrZWVwIGZvciBmdXR1cmUgdXNlLlxuXG4qKkNoYXJhY3RlcmlzdGljcyoqOlxuLSBOb3QgY3VycmVudGx5IGFjdGlvbmFibGVcbi0gVmFsdWFibGUgZm9yIHJlZmVyZW5jZSBvciBpbnNwaXJhdGlvblxuLSBDb3VsZCBiZWNvbWUgcmVsZXZhbnQgdG8gUHJvamVjdHMgb3IgQXJlYXMgbGF0ZXJcbi0gT3JnYW5pemVkIGJ5IHRvcGljIG9yIHRoZW1lXG5cbioqRXhhbXBsZXMqKjpcbi0gUmVzZWFyY2ggYXJ0aWNsZXNcbi0gVGVtcGxhdGVzXG4tIEhvdy10byBndWlkZXNcbi0gTWVldGluZyBub3RlcyBhcmNoaXZlXG4tIERvY3VtZW50YXRpb25cbi0gTGVhcm5pbmcgbWF0ZXJpYWxzXG5cbioqUXVpY2sgUEFSQSBCZWhhdmlvcioqOlxuLSBOb3RlcyBpbiBSZXNvdXJjZXMgZ2V0IFxcYHBhcmE6IHJlc291cmNlc1xcYCBwcm9wZXJ0eVxuLSBUZW1wbGF0ZXMgc3RvcmVkIGluIFxcYFRFTVBMQVRFUy9cXGAgc3ViZm9sZGVyIGFyZSBleGNsdWRlZCBmcm9tIGF1dG8tdGFnZ2luZ1xuLSBUaGlzIGlzIHdoZXJlIHlvdSBrZWVwIHJldXNhYmxlIGFzc2V0c1xuXG4tLS1cblxuIyMjIyBcdUQ4M0RcdURDRTYgKipBcmNoaXZlKiogKFxcYDQgLSBBUkNISVZFXFxgKVxuKipEZWZpbml0aW9uKio6IENvbXBsZXRlZCBwcm9qZWN0cyBhbmQgaW5hY3RpdmUgaXRlbXMgZnJvbSBvdGhlciBjYXRlZ29yaWVzLlxuXG4qKkNoYXJhY3RlcmlzdGljcyoqOlxuLSBObyBsb25nZXIgYWN0aXZlIG9yIHJlbGV2YW50XG4tIEtlcHQgZm9yIGhpc3RvcmljYWwgcmVmZXJlbmNlXG4tIE91dCBvZiBzaWdodCBidXQgcmV0cmlldmFibGUgaWYgbmVlZGVkXG4tIE9yZ2FuaXplZCBieSBvcmlnaW5hbCBjYXRlZ29yeVxuXG4qKkV4YW1wbGVzKio6XG4tIENvbXBsZXRlZCBwcm9qZWN0c1xuLSBPbGQgYXJlYXMgeW91J3JlIG5vIGxvbmdlciByZXNwb25zaWJsZSBmb3Jcbi0gT3V0ZGF0ZWQgcmVzb3VyY2VzXG4tIFBhc3QgbWVldGluZyBub3Rlc1xuXG4qKlF1aWNrIFBBUkEgQmVoYXZpb3IqKjpcbi0gTm90ZXMgbW92ZWQgdG8gQXJjaGl2ZSBnZXQgXFxgcGFyYTogYXJjaGl2ZVxcYCBwcm9wZXJ0eVxuLSBBdXRvbWF0aWNhbGx5IGFkZHMgXFxgYXJjaGl2ZWQ6IFlZWVktTU0tRERcXGAgZGF0ZSBwcm9wZXJ0eVxuLSBQcmV2aW91cyBjb250ZXh0IHRhZ3MgcGVyc2lzdCBmb3Igc2VhcmNoYWJpbGl0eVxuXG4tLS1cblxuIyMgSG93IFF1aWNrIFBBUkEgSW1wbGVtZW50cyBUaGlzXG5cbiMjIyBBdXRvbWF0aWMgUHJvcGVydGllc1xuXG5UaGUgcGx1Z2luIGF1dG9tYXRpY2FsbHkgbWFpbnRhaW5zIGEgXFxgcGFyYVxcYCBwcm9wZXJ0eSBpbiBldmVyeSBub3RlJ3MgZnJvbnRtYXR0ZXIgdGhhdCByZWZsZWN0cyBpdHMgY3VycmVudCBQQVJBIGxvY2F0aW9uLlxuXG4qKlZhbHVlcyoqOiBcXGBpbmJveFxcYCwgXFxgcHJvamVjdHNcXGAsIFxcYGFyZWFzXFxgLCBcXGByZXNvdXJjZXNcXGAsIFxcYGFyY2hpdmVcXGBcblxuIyMjIFBlcnNpc3RlbnQgQ29udGV4dCBUYWdzXG5cbkFzIG5vdGVzIG1vdmUgZGVlcGVyIGludG8gc3ViZm9sZGVycywgdGhlIHBsdWdpbiBjcmVhdGVzICoqcGVyc2lzdGVudCB0YWdzKiogZnJvbSBmb2xkZXIgbmFtZXMuXG5cbioqV2hlbiB5b3UgbW92ZSB0aGlzIG5vdGUgdG8gQXJjaGl2ZSoqLCBpdCBiZWNvbWVzOlxuLSBQcm9wZXJ0eTogXFxgcGFyYTogYXJjaGl2ZVxcYCAodXBkYXRlZClcbi0gVGFncyBwcmVzZXJ2ZSBwcm9qZWN0IGNvbnRleHRcblxuVGhpcyBwcmVzZXJ2ZXMgcHJvamVjdCBjb250ZXh0IGV2ZW4gYWZ0ZXIgYXJjaGl2aW5nLlxuXG4jIyMgVGhlIEluYm94XG5cblRoZSBcXGAwIC0gSU5CT1hcXGAgZm9sZGVyIGlzIGEgc3BlY2lhbCBzdGFnaW5nIGFyZWE6XG5cbioqUHVycG9zZSoqOiBDYXB0dXJlIGlkZWFzIHF1aWNrbHkgd2l0aG91dCBkZWNpZGluZyB3aGVyZSB0aGV5IGJlbG9uZ1xuXG4qKldvcmtmbG93Kio6XG4xLiBDcmVhdGUgbmV3IG5vdGVzIGluIEluYm94XG4yLiBQcm9jZXNzIHJlZ3VsYXJseSAoZGFpbHkvd2Vla2x5KVxuMy4gTW92ZSB0byBhcHByb3ByaWF0ZSBQQVJBIGNhdGVnb3J5IG9uY2UgeW91IGtub3cgd2hhdCBpdCBpc1xuXG4qKlByb2plY3QgVXBkYXRlcyoqOiBBdXRvbWF0aWMgcHJvamVjdCBzdGF0dXMgcmVwb3J0cyBhcmUgY3JlYXRlZCBoZXJlIGZvciBwcm9jZXNzaW5nLlxuXG4tLS1cblxuIyMgUEFSQSBXb3JrZmxvd1xuXG4jIyMgRGFpbHkvV2Vla2x5IFByb2Nlc3NpbmdcblxuKipSZXZpZXcgeW91ciBJbmJveCoqOlxuMS4gSWRlbnRpZnkgd2hpY2ggY2F0ZWdvcnkgZWFjaCBpdGVtIGJlbG9uZ3MgdG9cbjIuIE1vdmUgbm90ZXMgdG8gUHJvamVjdHMsIEFyZWFzLCBSZXNvdXJjZXMsIG9yIEFyY2hpdmVcbjMuIEtlZXAgSW5ib3ggYXMgY2xvc2UgdG8gZW1wdHkgYXMgcG9zc2libGVcblxuKipVc2UgdGhlIFByb2plY3QgRGFzaGJvYXJkKio6XG4tIEthbmJhbiBib2FyZCBpbiBJbmJveCBmb3IgdHJhY2tpbmcgYWN0aXZlIHdvcmtcbi0gVmlzdWFsaXplIHdoYXQncyBUT0RBWSwgVE9NT1JST1csIFRISVMgV0VFS1xuLSBTZWUgQkxPQ0tFRCBpdGVtcyB0aGF0IG5lZWQgYXR0ZW50aW9uXG5cbi0tLVxuXG4jIyBMZWFybmluZyBNb3JlXG5cbiMjIyBPZmZpY2lhbCBQQVJBIFJlc291cmNlc1xuXG4qKlRpYWdvIEZvcnRlJ3MgT3JpZ2luYWwgQXJ0aWNsZSoqOlxuaHR0cHM6Ly9mb3J0ZWxhYnMuY29tL2Jsb2cvcGFyYS9cblxuKipCdWlsZGluZyBhIFNlY29uZCBCcmFpbioqOlxuQm9vayBieSBUaWFnbyBGb3J0ZSBjb3ZlcmluZyBQQVJBIGFuZCBwZXJzb25hbCBrbm93bGVkZ2UgbWFuYWdlbWVudFxuaHR0cHM6Ly93d3cuYnVpbGRpbmdhc2Vjb25kYnJhaW4uY29tL1xuXG4qKkZvcnRlIExhYnMgQmxvZyoqOlxuaHR0cHM6Ly9mb3J0ZWxhYnMuY29tL2Jsb2cvXG5cbiMjIyBXaXRoaW4gWW91ciBWYXVsdFxuXG4qKlRlbXBsYXRlcyoqOiBTZWUgXFxgMyAtIFJFU09VUkNFUy9URU1QTEFURVMvXFxgIGZvciBhbGwgYXZhaWxhYmxlIHRlbXBsYXRlc1xuXG4qKlByb2plY3QgRGFzaGJvYXJkKio6IEV4YW1wbGUga2FuYmFuIGJvYXJkIGluIFxcYDAgLSBJTkJPWC9Qcm9qZWN0IERhc2hib2FyZC5tZFxcYFxuXG4qKlBsdWdpbiBEb2N1bWVudGF0aW9uKio6IENoZWNrIHRoZSBRdWljayBQQVJBIHBsdWdpbiBSRUFETUUgZm9yIHRlY2huaWNhbCBkZXRhaWxzXG5cbi0tLVxuXG4qKkxhc3QgVXBkYXRlZCoqOiAyMDI1LTExLTA1XG4qKlBsdWdpbiBWZXJzaW9uKio6IDAuMi4wXG4qKk1ldGhvZCBTb3VyY2UqKjogRm9ydGUgTGFicyBQQVJBIFN5c3RlbVxuYFxuICAgICAgICB9O1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIExpc3QgYWxsIGF2YWlsYWJsZSB0ZW1wbGF0ZXNcbiAgICAgKi9cbiAgICBsaXN0QXZhaWxhYmxlVGVtcGxhdGVzKCkge1xuICAgICAgICByZXR1cm4gT2JqZWN0LmtleXModGhpcy50ZW1wbGF0ZXMpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIEdldCB0ZW1wbGF0ZSBjb250ZW50XG4gICAgICovXG4gICAgZ2V0VGVtcGxhdGUodGVtcGxhdGVOYW1lKSB7XG4gICAgICAgIHJldHVybiB0aGlzLnRlbXBsYXRlc1t0ZW1wbGF0ZU5hbWVdO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIERlcGxveSBhIHNpbmdsZSB0ZW1wbGF0ZSB0byB0aGUgdmF1bHRcbiAgICAgKiBTbWFydCByZWdlbmVyYXRpb246IE9ubHkgY3JlYXRlcyBtaXNzaW5nIGZpbGVzLCBuZXZlciBvdmVyd3JpdGVzIGV4aXN0aW5nIHRlbXBsYXRlc1xuICAgICAqL1xuICAgIGFzeW5jIGRlcGxveVRlbXBsYXRlKHRlbXBsYXRlTmFtZSwgZGVzdGluYXRpb24pIHtcbiAgICAgICAgY29uc3QgdGltZXIgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgndGVtcGxhdGVzOmRlcGxveScpO1xuICAgICAgICBjb25zdCBjb250ZXh0ID0geyB0ZW1wbGF0ZU5hbWUsIGRlc3RpbmF0aW9uIH07XG4gICAgICAgIGNvbnN0IGNvbnRlbnQgPSB0aGlzLmdldFRlbXBsYXRlKHRlbXBsYXRlTmFtZSk7XG5cbiAgICAgICAgaWYgKCFjb250ZW50KSB7XG4gICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoYFRlbXBsYXRlIG5vdCBmb3VuZDogJHt0ZW1wbGF0ZU5hbWV9YCk7XG4gICAgICAgIH1cblxuICAgICAgICAvLyBFbnN1cmUgZGVzdGluYXRpb24gZm9sZGVyIGV4aXN0c1xuICAgICAgICBjb25zdCBmb2xkZXJQYXRoID0gZGVzdGluYXRpb24uc3Vic3RyaW5nKDAsIGRlc3RpbmF0aW9uLmxhc3RJbmRleE9mKCcvJykpO1xuICAgICAgICBpZiAoZm9sZGVyUGF0aCAmJiAhdGhpcy5hcHAudmF1bHQuZ2V0QWJzdHJhY3RGaWxlQnlQYXRoKGZvbGRlclBhdGgpKSB7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC52YXVsdC5jcmVhdGVGb2xkZXIoZm9sZGVyUGF0aCk7XG4gICAgICAgIH1cblxuICAgICAgICAvLyBDaGVjayBpZiBmaWxlIGFscmVhZHkgZXhpc3RzXG4gICAgICAgIGNvbnN0IGV4aXN0aW5nRmlsZSA9IHRoaXMuYXBwLnZhdWx0LmdldEFic3RyYWN0RmlsZUJ5UGF0aChkZXN0aW5hdGlvbik7XG5cbiAgICAgICAgbGV0IHJlc3VsdCA9IHsgc3RhdHVzOiAnc2tpcHBlZCcsIHJlYXNvbjogJ2V4aXN0cycgfTtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGlmIChleGlzdGluZ0ZpbGUpIHtcbiAgICAgICAgICAgICAgICAvLyBGaWxlIGV4aXN0cyAtIHNraXAgdG8gcHJlc2VydmUgdXNlciBjdXN0b21pemF0aW9uc1xuICAgICAgICAgICAgICAgIHJlc3VsdCA9IHsgc3RhdHVzOiAnc2tpcHBlZCcsIHJlYXNvbjogJ2V4aXN0cycgfTtcbiAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgLy8gRmlsZSBkb2Vzbid0IGV4aXN0IC0gY3JlYXRlIGZyb20gdGVtcGxhdGVcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC52YXVsdC5jcmVhdGUoZGVzdGluYXRpb24sIGNvbnRlbnQpO1xuICAgICAgICAgICAgICAgIHJlc3VsdCA9IHsgc3RhdHVzOiAnY3JlYXRlZCcgfTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybiByZXN1bHQ7XG4gICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHsgLi4uY29udGV4dCwgc3RhdHVzOiByZXN1bHQuc3RhdHVzIH0pO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogRGVwbG95IGFsbCB0ZW1wbGF0ZXMgdG8gZGVmYXVsdCBsb2NhdGlvbnNcbiAgICAgKiBVc2VzIHNtYXJ0IHJlZ2VuZXJhdGlvbjogb25seSBjcmVhdGVzIG1pc3NpbmcgdGVtcGxhdGVzXG4gICAgICovXG4gICAgYXN5bmMgZGVwbG95QWxsVGVtcGxhdGVzKCkge1xuICAgICAgICBjb25zdCB0aW1lciA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCd0ZW1wbGF0ZXM6ZGVwbG95LWFsbCcpO1xuICAgICAgICBsZXQgY3JlYXRlZCA9IDA7XG4gICAgICAgIGxldCBza2lwcGVkID0gMDtcbiAgICAgICAgbGV0IGVycm9ycyA9IDA7XG5cbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoJ0RlcGxveWluZyBQQVJBIHRlbXBsYXRlcy4uLicpO1xuXG4gICAgICAgICAgICBjb25zdCBkZWZhdWx0RGVzdGluYXRpb25zID0ge1xuICAgICAgICAgICAgICAgICdkZWZhdWx0LXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL2RlZmF1bHQtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdpbmJveC10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9pbmJveC10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ3Byb2plY3RzLXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL3Byb2plY3RzLXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAnYXJlYXMtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvYXJlYXMtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdyZXNvdXJjZXMtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvcmVzb3VyY2VzLXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAnYXJjaGl2ZS10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9hcmNoaXZlLXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAnUHJvamVjdCBEYXNoYm9hcmQubWQnOiAnMCAtIElOQk9YL1Byb2plY3QgRGFzaGJvYXJkLm1kJyxcbiAgICAgICAgICAgICAgICAnUEFSQSBNZXRob2QgT3ZlcnZpZXcubWQnOiAnMyAtIFJFU09VUkNFUy9QQVJBIE1ldGhvZCBPdmVydmlldy5tZCdcbiAgICAgICAgICAgIH07XG5cbiAgICAgICAgICAgIGZvciAoY29uc3QgW3RlbXBsYXRlTmFtZSwgZGVzdGluYXRpb25dIG9mIE9iamVjdC5lbnRyaWVzKGRlZmF1bHREZXN0aW5hdGlvbnMpKSB7XG4gICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgdGhpcy5kZXBsb3lUZW1wbGF0ZSh0ZW1wbGF0ZU5hbWUsIGRlc3RpbmF0aW9uKTtcbiAgICAgICAgICAgICAgICAgICAgaWYgKHJlc3VsdC5zdGF0dXMgPT09ICdjcmVhdGVkJykge1xuICAgICAgICAgICAgICAgICAgICAgICAgY3JlYXRlZCsrO1xuICAgICAgICAgICAgICAgICAgICB9IGVsc2UgaWYgKHJlc3VsdC5zdGF0dXMgPT09ICdza2lwcGVkJykge1xuICAgICAgICAgICAgICAgICAgICAgICAgc2tpcHBlZCsrO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcihgRmFpbGVkIHRvIGRlcGxveSAke3RlbXBsYXRlTmFtZX06YCwgZXJyb3IpO1xuICAgICAgICAgICAgICAgICAgICBlcnJvcnMrKztcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIC8vIFJlcG9ydCByZXN1bHRzXG4gICAgICAgICAgICBjb25zdCBwYXJ0cyA9IFtdO1xuICAgICAgICAgICAgaWYgKGNyZWF0ZWQgPiAwKSBwYXJ0cy5wdXNoKGAke2NyZWF0ZWR9IGNyZWF0ZWRgKTtcbiAgICAgICAgICAgIGlmIChza2lwcGVkID4gMCkgcGFydHMucHVzaChgJHtza2lwcGVkfSBza2lwcGVkYCk7XG4gICAgICAgICAgICBpZiAoZXJyb3JzID4gMCkgcGFydHMucHVzaChgJHtlcnJvcnN9IGVycm9yc2ApO1xuXG4gICAgICAgICAgICBuZXcgTm90aWNlKGBUZW1wbGF0ZXM6ICR7cGFydHMuam9pbignLCAnKX1gKTtcbiAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ0Vycm9yIGRlcGxveWluZyB0ZW1wbGF0ZXM6JywgZXJyb3IpO1xuICAgICAgICAgICAgbmV3IE5vdGljZShgRXJyb3IgZGVwbG95aW5nIHRlbXBsYXRlczogJHtlcnJvci5tZXNzYWdlfWAsIDUwMDApO1xuICAgICAgICB9IGZpbmFsbHkge1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKHRpbWVyLCB7IGNyZWF0ZWQsIHNraXBwZWQsIGVycm9ycyB9KTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIC8qKlxuICAgICAqIEZvcmNlIHJlZ2VuZXJhdGUgYWxsIHRlbXBsYXRlcyAoY2FsbGVkIGJ5IFJlc2V0IFNldHRpbmdzKVxuICAgICAqIFRoaXMgaXMgdGhlIE9OTFkgbWV0aG9kIHRoYXQgb3ZlcndyaXRlcyBleGlzdGluZyB0ZW1wbGF0ZXNcbiAgICAgKi9cbiAgICBhc3luYyBmb3JjZVJlZ2VuZXJhdGVBbGxUZW1wbGF0ZXMoKSB7XG4gICAgICAgIGNvbnN0IHRpbWVyID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ3RlbXBsYXRlczpmb3JjZS1yZWdlbmVyYXRlJyk7XG4gICAgICAgIGxldCByZWdlbmVyYXRlZCA9IDA7XG5cbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoJ1JlZ2VuZXJhdGluZyBhbGwgdGVtcGxhdGVzIGZyb20gZGVmYXVsdHMuLi4nKTtcblxuICAgICAgICAgICAgY29uc3QgZGVmYXVsdERlc3RpbmF0aW9ucyA9IHtcbiAgICAgICAgICAgICAgICAnZGVmYXVsdC10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9kZWZhdWx0LXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAnaW5ib3gtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvaW5ib3gtdGVtcGxhdGUubWQnLFxuICAgICAgICAgICAgICAgICdwcm9qZWN0cy10ZW1wbGF0ZS5tZCc6ICczIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9wcm9qZWN0cy10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ2FyZWFzLXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL2FyZWFzLXRlbXBsYXRlLm1kJyxcbiAgICAgICAgICAgICAgICAncmVzb3VyY2VzLXRlbXBsYXRlLm1kJzogJzMgLSBSRVNPVVJDRVMvVEVNUExBVEVTL3Jlc291cmNlcy10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ2FyY2hpdmUtdGVtcGxhdGUubWQnOiAnMyAtIFJFU09VUkNFUy9URU1QTEFURVMvYXJjaGl2ZS10ZW1wbGF0ZS5tZCcsXG4gICAgICAgICAgICAgICAgJ1Byb2plY3QgRGFzaGJvYXJkLm1kJzogJzAgLSBJTkJPWC9Qcm9qZWN0IERhc2hib2FyZC5tZCcsXG4gICAgICAgICAgICAgICAgJ1BBUkEgTWV0aG9kIE92ZXJ2aWV3Lm1kJzogJzMgLSBSRVNPVVJDRVMvUEFSQSBNZXRob2QgT3ZlcnZpZXcubWQnXG4gICAgICAgICAgICB9O1xuXG4gICAgICAgICAgICBmb3IgKGNvbnN0IFt0ZW1wbGF0ZU5hbWUsIGRlc3RpbmF0aW9uXSBvZiBPYmplY3QuZW50cmllcyhkZWZhdWx0RGVzdGluYXRpb25zKSkge1xuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGNvbnRlbnQgPSB0aGlzLmdldFRlbXBsYXRlKHRlbXBsYXRlTmFtZSk7XG5cbiAgICAgICAgICAgICAgICAgICAgLy8gRW5zdXJlIGZvbGRlciBleGlzdHNcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgZm9sZGVyUGF0aCA9IGRlc3RpbmF0aW9uLnN1YnN0cmluZygwLCBkZXN0aW5hdGlvbi5sYXN0SW5kZXhPZignLycpKTtcbiAgICAgICAgICAgICAgICAgICAgaWYgKGZvbGRlclBhdGggJiYgIXRoaXMuYXBwLnZhdWx0LmdldEFic3RyYWN0RmlsZUJ5UGF0aChmb2xkZXJQYXRoKSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5hcHAudmF1bHQuY3JlYXRlRm9sZGVyKGZvbGRlclBhdGgpO1xuICAgICAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICAgICAgY29uc3QgZXhpc3RpbmdGaWxlID0gdGhpcy5hcHAudmF1bHQuZ2V0QWJzdHJhY3RGaWxlQnlQYXRoKGRlc3RpbmF0aW9uKTtcblxuICAgICAgICAgICAgICAgICAgICBpZiAoZXhpc3RpbmdGaWxlKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAvLyBPdmVyd3JpdGUgZXhpc3RpbmdcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMuYXBwLnZhdWx0Lm1vZGlmeShleGlzdGluZ0ZpbGUsIGNvbnRlbnQpO1xuICAgICAgICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgICAgICAgICAgLy8gQ3JlYXRlIG5ld1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5hcHAudmF1bHQuY3JlYXRlKGRlc3RpbmF0aW9uLCBjb250ZW50KTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICByZWdlbmVyYXRlZCsrO1xuICAgICAgICAgICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoYEZhaWxlZCB0byByZWdlbmVyYXRlICR7dGVtcGxhdGVOYW1lfTpgLCBlcnJvcik7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICBuZXcgTm90aWNlKGBSZWdlbmVyYXRlZCAke3JlZ2VuZXJhdGVkfSB0ZW1wbGF0ZXMgZnJvbSBkZWZhdWx0cyFgKTtcbiAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ0Vycm9yIHJlZ2VuZXJhdGluZyB0ZW1wbGF0ZXM6JywgZXJyb3IpO1xuICAgICAgICAgICAgbmV3IE5vdGljZShgRXJyb3IgcmVnZW5lcmF0aW5nIHRlbXBsYXRlczogJHtlcnJvci5tZXNzYWdlfWAsIDUwMDApO1xuICAgICAgICB9IGZpbmFsbHkge1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKHRpbWVyLCB7IHJlZ2VuZXJhdGVkIH0pO1xuICAgICAgICB9XG4gICAgfVxufVxuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBBR0VOREEgTUFOQUdFUlxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuXG5jbGFzcyBBZ2VuZGFNYW5hZ2VyIHtcbiAgICBjb25zdHJ1Y3RvcihhcHAsIHNldHRpbmdzLCBwcm9maWxlcikge1xuICAgICAgICB0aGlzLmFwcCA9IGFwcDtcbiAgICAgICAgdGhpcy5zZXR0aW5ncyA9IHNldHRpbmdzO1xuICAgICAgICB0aGlzLnByb2ZpbGVyID0gcHJvZmlsZXI7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogR2V0IHRoZSBkYXRlIG9mIHRoZSB1cGNvbWluZyBNb25kYXkgaW4gTU0vREQvWVkgZm9ybWF0XG4gICAgICogSWYgdG9kYXkgaXMgTW9uZGF5LCByZXR1cm5zIHRvZGF5J3MgZGF0ZVxuICAgICAqL1xuICAgIGdldE5leHRNb25kYXlEYXRlKCkge1xuICAgICAgICBjb25zdCB0b2RheSA9IG5ldyBEYXRlKCk7XG4gICAgICAgIGNvbnN0IGRheU9mV2VlayA9IHRvZGF5LmdldERheSgpOyAvLyAwID0gU3VuZGF5LCAxID0gTW9uZGF5LCBldGMuXG5cbiAgICAgICAgbGV0IGRheXNVbnRpbE1vbmRheTtcbiAgICAgICAgaWYgKGRheU9mV2VlayA9PT0gMSkge1xuICAgICAgICAgICAgLy8gVG9kYXkgaXMgTW9uZGF5XG4gICAgICAgICAgICBkYXlzVW50aWxNb25kYXkgPSAwO1xuICAgICAgICB9IGVsc2UgaWYgKGRheU9mV2VlayA9PT0gMCkge1xuICAgICAgICAgICAgLy8gVG9kYXkgaXMgU3VuZGF5LCBuZXh0IE1vbmRheSBpcyAxIGRheSBhd2F5XG4gICAgICAgICAgICBkYXlzVW50aWxNb25kYXkgPSAxO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgLy8gQ2FsY3VsYXRlIGRheXMgdW50aWwgbmV4dCBNb25kYXlcbiAgICAgICAgICAgIGRheXNVbnRpbE1vbmRheSA9IDggLSBkYXlPZldlZWs7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBtb25kYXkgPSBuZXcgRGF0ZSh0b2RheSk7XG4gICAgICAgIG1vbmRheS5zZXREYXRlKHRvZGF5LmdldERhdGUoKSArIGRheXNVbnRpbE1vbmRheSk7XG5cbiAgICAgICAgY29uc3QgbW9udGggPSBTdHJpbmcobW9uZGF5LmdldE1vbnRoKCkgKyAxKS5wYWRTdGFydCgyLCAnMCcpO1xuICAgICAgICBjb25zdCBkYXkgPSBTdHJpbmcobW9uZGF5LmdldERhdGUoKSkucGFkU3RhcnQoMiwgJzAnKTtcbiAgICAgICAgY29uc3QgeWVhciA9IFN0cmluZyhtb25kYXkuZ2V0RnVsbFllYXIoKSkuc2xpY2UoLTIpO1xuXG4gICAgICAgIHJldHVybiBgJHttb250aH0vJHtkYXl9LyR7eWVhcn1gO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIFBhcnNlIHRoZSBQcm9qZWN0IERhc2hib2FyZCBrYW5iYW4gYm9hcmRcbiAgICAgKiBSZXR1cm5zIHNlY3Rpb25zOiBkb25lLCBkb2luZywgdG9kYXksIHRvbW9ycm93LCB0aGlzX3dlZWssIGJsb2NrZWRcbiAgICAgKi9cbiAgICBhc3luYyBwYXJzZUthbmJhbkJvYXJkKGthbmJhblBhdGgpIHtcbiAgICAgICAgLy8gVXNlIHByb3ZpZGVkIHBhdGggb3IgZmFsbCBiYWNrIHRvIHNldHRpbmdzXG4gICAgICAgIGNvbnN0IGJvYXJkUGF0aCA9IGthbmJhblBhdGggfHwgdGhpcy5zZXR0aW5ncy5wcm9qZWN0VXBkYXRlcz8ua2FuYmFuRmlsZSB8fCAnMCAtIElOQk9YL1Byb2plY3QgRGFzaGJvYXJkLm1kJztcbiAgICAgICAgY29uc3QgdGltZXIgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgnYWdlbmRhOnBhcnNlLWthbmJhbicpO1xuICAgICAgICBjb25zdCBjb250ZXh0ID0geyBib2FyZFBhdGggfTtcbiAgICAgICAgbGV0IGZpbGUgPSB0aGlzLmFwcC52YXVsdC5nZXRBYnN0cmFjdEZpbGVCeVBhdGgoYm9hcmRQYXRoKTtcbiAgICAgICAgbGV0IHNlY3Rpb25zID0gbnVsbDtcblxuICAgICAgICB0cnkge1xuICAgICAgICAgICAgaWYgKCFmaWxlKSB7XG4gICAgICAgICAgICAgICAgLy8gVHJ5IHRvIHJlY3JlYXRlIGZyb20gdGVtcGxhdGVcbiAgICAgICAgICAgICAgICBuZXcgTm90aWNlKCdQcm9qZWN0IERhc2hib2FyZCBub3QgZm91bmQuIENyZWF0aW5nIGZyb20gdGVtcGxhdGUuLi4nKTtcbiAgICAgICAgICAgICAgICBjb25zdCB0ZW1wbGF0ZU1hbmFnZXIgPSBuZXcgVGVtcGxhdGVNYW5hZ2VyKHRoaXMuYXBwLCB0aGlzLnNldHRpbmdzLCB0aGlzLnByb2ZpbGVyKTtcblxuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRlbXBsYXRlTWFuYWdlci5kZXBsb3lUZW1wbGF0ZSgnUHJvamVjdCBEYXNoYm9hcmQubWQnLCBib2FyZFBhdGgpO1xuICAgICAgICAgICAgICAgICAgICBmaWxlID0gdGhpcy5hcHAudmF1bHQuZ2V0QWJzdHJhY3RGaWxlQnlQYXRoKGJvYXJkUGF0aCk7XG5cbiAgICAgICAgICAgICAgICAgICAgaWYgKCFmaWxlKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoYEZhaWxlZCB0byBjcmVhdGUga2FuYmFuIGJvYXJkIGF0OiAke2JvYXJkUGF0aH1gKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgICAgIG5ldyBOb3RpY2UoJ1Byb2plY3QgRGFzaGJvYXJkIGNyZWF0ZWQgc3VjY2Vzc2Z1bGx5IScpO1xuICAgICAgICAgICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ0Vycm9yIGNyZWF0aW5nIFByb2plY3QgRGFzaGJvYXJkOicsIGVycm9yKTtcbiAgICAgICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBLYW5iYW4gYm9hcmQgbm90IGZvdW5kIGFuZCBjb3VsZCBub3QgYmUgY3JlYXRlZDogJHtib2FyZFBhdGh9YCk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICBjb25zdCBjb250ZW50ID0gYXdhaXQgdGhpcy5hcHAudmF1bHQucmVhZChmaWxlKTtcblxuICAgICAgICAgICAgc2VjdGlvbnMgPSB7XG4gICAgICAgICAgICAgICAgZG9uZTogW10sXG4gICAgICAgICAgICAgICAgZG9pbmc6IFtdLFxuICAgICAgICAgICAgICAgIHRvZGF5OiBbXSxcbiAgICAgICAgICAgICAgICB0b21vcnJvdzogW10sXG4gICAgICAgICAgICAgICAgdGhpc193ZWVrOiBbXSxcbiAgICAgICAgICAgICAgICBibG9ja2VkOiBbXVxuICAgICAgICAgICAgfTtcblxuICAgICAgICAgICAgLy8gRXh0cmFjdCBzZWN0aW9ucyB1c2luZyByZWdleFxuICAgICAgICAgICAgLy8gUGF0dGVybjogIyMgU0VDVElPTl9OQU1FIGZvbGxvd2VkIGJ5IGNvbnRlbnQgdW50aWwgbmV4dCAjIyBvciBlbmRcbiAgICAgICAgICAgIGNvbnN0IHNlY3Rpb25SZWdleCA9IC9eIyNcXHMrKC4rPykkXFxuKC4qPykoPz1eIyN8XFxaKS9nbXM7XG4gICAgICAgICAgICBjb25zdCBtYXRjaGVzID0gWy4uLmNvbnRlbnQubWF0Y2hBbGwoc2VjdGlvblJlZ2V4KV07XG5cbiAgICAgICAgICAgIGZvciAoY29uc3QgbWF0Y2ggb2YgbWF0Y2hlcykge1xuICAgICAgICAgICAgICAgIGNvbnN0IHNlY3Rpb25OYW1lID0gbWF0Y2hbMV0udHJpbSgpLnRvTG93ZXJDYXNlKCk7XG4gICAgICAgICAgICAgICAgY29uc3Qgc2VjdGlvbkNvbnRlbnQgPSBtYXRjaFsyXTtcblxuICAgICAgICAgICAgICAgIC8vIE1hcCBzZWN0aW9uIG5hbWVzIHRvIG91ciBrZXlzXG4gICAgICAgICAgICAgICAgbGV0IGtleSA9IG51bGw7XG4gICAgICAgICAgICAgICAgaWYgKHNlY3Rpb25OYW1lID09PSAnZG9uZScpIGtleSA9ICdkb25lJztcbiAgICAgICAgICAgICAgICBlbHNlIGlmIChzZWN0aW9uTmFtZSA9PT0gJ2RvaW5nJykga2V5ID0gJ2RvaW5nJztcbiAgICAgICAgICAgICAgICBlbHNlIGlmIChzZWN0aW9uTmFtZSA9PT0gJ3RvZGF5Jykga2V5ID0gJ3RvZGF5JztcbiAgICAgICAgICAgICAgICBlbHNlIGlmIChzZWN0aW9uTmFtZSA9PT0gJ3RvbW9ycm93Jykga2V5ID0gJ3RvbW9ycm93JztcbiAgICAgICAgICAgICAgICBlbHNlIGlmIChzZWN0aW9uTmFtZSA9PT0gJ3RoaXMgd2VlaycpIGtleSA9ICd0aGlzX3dlZWsnO1xuICAgICAgICAgICAgICAgIGVsc2UgaWYgKHNlY3Rpb25OYW1lID09PSAnYmxvY2tlZCcpIGtleSA9ICdibG9ja2VkJztcblxuICAgICAgICAgICAgICAgIGlmIChrZXkpIHtcbiAgICAgICAgICAgICAgICAgICAgc2VjdGlvbnNba2V5XSA9IHRoaXMuZXh0cmFjdFRhc2tzKHNlY3Rpb25Db250ZW50KTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm4gc2VjdGlvbnM7XG4gICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICBjb25zdCBzZWN0aW9uQ291bnQgPSBzZWN0aW9ucyA/IE9iamVjdC5rZXlzKHNlY3Rpb25zKS5sZW5ndGggOiAwO1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKHRpbWVyLCB7IC4uLmNvbnRleHQsIHNlY3Rpb25Db3VudCB9KTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIC8qKlxuICAgICAqIEV4dHJhY3QgdGFzayBpdGVtcyBmcm9tIHNlY3Rpb24gY29udGVudFxuICAgICAqL1xuICAgIGV4dHJhY3RUYXNrcyhzZWN0aW9uQ29udGVudCkge1xuICAgICAgICBjb25zdCB0YXNrcyA9IFtdO1xuICAgICAgICBjb25zdCBsaW5lcyA9IHNlY3Rpb25Db250ZW50LnNwbGl0KCdcXG4nKTtcblxuICAgICAgICBmb3IgKGNvbnN0IGxpbmUgb2YgbGluZXMpIHtcbiAgICAgICAgICAgIC8vIE1hdGNoIGNoZWNrYm94IGl0ZW1zOiAtIFsgXSBvciAtIFt4XVxuICAgICAgICAgICAgaWYgKC9eXFxzKi1cXHMrXFxbWyB4XVxcXS9pLnRlc3QobGluZSkpIHtcbiAgICAgICAgICAgICAgICB0YXNrcy5wdXNoKGxpbmUudHJpbSgpKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiB0YXNrcztcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBVcGRhdGUgYSBwcm9qZWN0IHVwZGF0ZSBhZ2VuZGEgd2l0aCBkYXRhIGZyb20ga2FuYmFuIGJvYXJkXG4gICAgICpcbiAgICAgKiBAcGFyYW0ge3N0cmluZ30gYWdlbmRhUGF0aCAtIFBhdGggdG8gdGhlIGFnZW5kYSBmaWxlIChlLmcuLCBcIjAgLSBJTkJPWC9VUERBVEUgXHUyMDE0IFByb2plY3QgTmFtZS5tZFwiKVxuICAgICAqIEBwYXJhbSB7c3RyaW5nfSBrYW5iYW5QYXRoIC0gT3B0aW9uYWwgcGF0aCB0byBrYW5iYW4gYm9hcmQgKGRlZmF1bHRzIHRvIHNldHRpbmdzKVxuICAgICAqIEBwYXJhbSB7c3RyaW5nfSBwcm9qZWN0Rm9sZGVyIC0gT3B0aW9uYWwgcHJvamVjdCBmb2xkZXIgdG8gZmlsdGVyIHRhc2tzIChkZWZhdWx0cyB0byBhbGwgcHJvamVjdHMpXG4gICAgICovXG4gICAgYXN5bmMgdXBkYXRlUHJvamVjdEFnZW5kYShhZ2VuZGFQYXRoLCBrYW5iYW5QYXRoID0gbnVsbCwgcHJvamVjdEZvbGRlciA9IG51bGwpIHtcbiAgICAgICAgY29uc3QgdGltZXIgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgnYWdlbmRhOnVwZGF0ZScpO1xuICAgICAgICBjb25zdCBjb250ZXh0ID0ge1xuICAgICAgICAgICAgYWdlbmRhUGF0aCxcbiAgICAgICAgICAgIGthbmJhblBhdGg6IGthbmJhblBhdGggfHwgdGhpcy5zZXR0aW5ncy5wcm9qZWN0VXBkYXRlcz8ua2FuYmFuRmlsZSxcbiAgICAgICAgICAgIHByb2plY3RGb2xkZXJcbiAgICAgICAgfTtcbiAgICAgICAgbGV0IHN1Y2Nlc3MgPSBmYWxzZTtcblxuICAgICAgICB0cnkge1xuICAgICAgICAgICAgbmV3IE5vdGljZSgnVXBkYXRpbmcgcHJvamVjdCBhZ2VuZGEuLi4nKTtcblxuICAgICAgICAgICAgLy8gUGFyc2Uga2FuYmFuIGJvYXJkXG4gICAgICAgICAgICBjb25zdCBrYW5iYW5EYXRhID0gYXdhaXQgdGhpcy5wYXJzZUthbmJhbkJvYXJkKGthbmJhblBhdGgpO1xuXG4gICAgICAgICAgICAvLyBHZXQgbmV4dCBNb25kYXkgZGF0ZVxuICAgICAgICAgICAgY29uc3QgbW9uZGF5RGF0ZSA9IHRoaXMuZ2V0TmV4dE1vbmRheURhdGUoKTtcblxuICAgICAgICAgICAgLy8gR2V0IGFnZW5kYSBmaWxlXG4gICAgICAgICAgICBjb25zdCBmaWxlID0gdGhpcy5hcHAudmF1bHQuZ2V0QWJzdHJhY3RGaWxlQnlQYXRoKGFnZW5kYVBhdGgpO1xuXG4gICAgICAgICAgICBpZiAoIWZpbGUpIHtcbiAgICAgICAgICAgICAgICBuZXcgTm90aWNlKGBBZ2VuZGEgZmlsZSBub3QgZm91bmQ6ICR7YWdlbmRhUGF0aH1gLCA1MDAwKTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIGNvbnN0IGNvbnRlbnQgPSBhd2FpdCB0aGlzLmFwcC52YXVsdC5yZWFkKGZpbGUpO1xuXG4gICAgICAgICAgICAvLyBDaGVjayBpZiBNb25kYXkgc2VjdGlvbiBleGlzdHNcbiAgICAgICAgICAgIGNvbnN0IG1vbmRheVBhdHRlcm4gPSBuZXcgUmVnRXhwKGAjIyMgJHt0aGlzLmVzY2FwZVJlZ2V4KG1vbmRheURhdGUpfWApO1xuICAgICAgICAgICAgY29uc3QgaGFzTW9uZGF5U2VjdGlvbiA9IG1vbmRheVBhdHRlcm4udGVzdChjb250ZW50KTtcblxuICAgICAgICAgICAgbGV0IHVwZGF0ZWRDb250ZW50ID0gY29udGVudDtcblxuICAgICAgICAgICAgaWYgKCFoYXNNb25kYXlTZWN0aW9uKSB7XG4gICAgICAgICAgICAgICAgLy8gQ3JlYXRlIG5ldyBNb25kYXkgc2VjdGlvblxuICAgICAgICAgICAgICAgIHVwZGF0ZWRDb250ZW50ID0gdGhpcy5jcmVhdGVNb25kYXlTZWN0aW9uKGNvbnRlbnQsIG1vbmRheURhdGUpO1xuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAvLyBVcGRhdGUgdGhlIE1vbmRheSBzZWN0aW9uIHdpdGgga2FuYmFuIGRhdGEgKG5vdyBhc3luYylcbiAgICAgICAgICAgIHVwZGF0ZWRDb250ZW50ID0gYXdhaXQgdGhpcy51cGRhdGVNb25kYXlTZWN0aW9uKHVwZGF0ZWRDb250ZW50LCBtb25kYXlEYXRlLCBrYW5iYW5EYXRhLCBwcm9qZWN0Rm9sZGVyKTtcblxuICAgICAgICAgICAgLy8gV3JpdGUgYmFjayB0byBmaWxlXG4gICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC52YXVsdC5tb2RpZnkoZmlsZSwgdXBkYXRlZENvbnRlbnQpO1xuXG4gICAgICAgICAgICBuZXcgTm90aWNlKCdQcm9qZWN0IGFnZW5kYSB1cGRhdGVkIHN1Y2Nlc3NmdWxseSEnKTtcbiAgICAgICAgICAgIHN1Y2Nlc3MgPSB0cnVlO1xuICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcignRXJyb3IgdXBkYXRpbmcgcHJvamVjdCBhZ2VuZGE6JywgZXJyb3IpO1xuICAgICAgICAgICAgbmV3IE5vdGljZShgRXJyb3IgdXBkYXRpbmcgYWdlbmRhOiAke2Vycm9yLm1lc3NhZ2V9YCwgNTAwMCk7XG4gICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQodGltZXIsIHsgLi4uY29udGV4dCwgc3VjY2VzcyB9KTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIC8qKlxuICAgICAqIENyZWF0ZSBhIG5ldyBNb25kYXkgc2VjdGlvbiBpbiB0aGUgYWdlbmRhXG4gICAgICovXG4gICAgY3JlYXRlTW9uZGF5U2VjdGlvbihjb250ZW50LCBtb25kYXlEYXRlKSB7XG4gICAgICAgIGNvbnN0IG5ld1NlY3Rpb24gPSBgIyMjICR7bW9uZGF5RGF0ZX1cblxuIyMjIyBQcm9qZWN0c1xuPCEtLSBBVVRPLU1BTkFHRUQgLS0+XG4qQXV0by11cGRhdGVkIGZyb20gUHJvamVjdCBEYXNoYm9hcmQqXG5cbjwhLS0gRU5EIEFVVE8tTUFOQUdFRCAtLT5cblxuIyMjIyBCbG9ja2VkL2ZlZWRiYWNrIG5lZWRlZFxuPCEtLSBBVVRPLU1BTkFHRUQgLS0+XG4qQXV0by11cGRhdGVkIGZyb20gUHJvamVjdCBEYXNoYm9hcmQgXCJCbG9ja2VkXCIgc2VjdGlvbipcblxuPCEtLSBFTkQgQVVUTy1NQU5BR0VEIC0tPlxuXG4jIyMjIERhaWx5IEhpZ2hsaWdodHMgKFRoaXMgV2VlaylcbjwhLS0gQVVUTy1NQU5BR0VEIC0tPlxuKkNvbXBsZXRlZCB0YXNrcyBmcm9tIFByb2plY3QgRGFzaGJvYXJkIFwiRG9uZVwiIHNlY3Rpb24qXG5cbjwhLS0gRU5EIEFVVE8tTUFOQUdFRCAtLT5cblxuIyMjIyBGZWVkYmFjay91cGRhdGVzL25vdGVzIGZyb20gbWVldGluZ1xuICAqICooYWRkIGFueSBub3RlcyBhbmQgYWN0aW9uIGl0ZW1zIGhlcmUgYWZ0ZXIgdGhlIG1lZXRpbmcpKlxuXG4tLS1cblxuYDtcblxuICAgICAgICAvLyBJbnNlcnQgYWZ0ZXIgXCIjIyBOb3Rlc1wiIHNlY3Rpb25cbiAgICAgICAgY29uc3Qgbm90ZXNQYXR0ZXJuID0gLygjIyBOb3Rlcy4qP1xcbi4qP1xcbikvcztcbiAgICAgICAgY29uc3QgbWF0Y2ggPSBjb250ZW50Lm1hdGNoKG5vdGVzUGF0dGVybik7XG5cbiAgICAgICAgaWYgKG1hdGNoKSB7XG4gICAgICAgICAgICBjb25zdCBpbnNlcnRQb3MgPSBtYXRjaC5pbmRleCArIG1hdGNoWzBdLmxlbmd0aDtcbiAgICAgICAgICAgIHJldHVybiBjb250ZW50LnNsaWNlKDAsIGluc2VydFBvcykgKyAnXFxuJyArIG5ld1NlY3Rpb24gKyBjb250ZW50LnNsaWNlKGluc2VydFBvcyk7XG4gICAgICAgIH1cblxuICAgICAgICAvLyBGYWxsYmFjazogYXBwZW5kIGF0IGVuZFxuICAgICAgICByZXR1cm4gY29udGVudCArICdcXG5cXG4nICsgbmV3U2VjdGlvbjtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBVcGRhdGUgdGhlIE1vbmRheSBzZWN0aW9uIHdpdGgga2FuYmFuIGRhdGFcbiAgICAgKlxuICAgICAqIEBwYXJhbSB7c3RyaW5nfSBjb250ZW50IC0gRnVsbCBhZ2VuZGEgZmlsZSBjb250ZW50XG4gICAgICogQHBhcmFtIHtzdHJpbmd9IG1vbmRheURhdGUgLSBGb3JtYXR0ZWQgTW9uZGF5IGRhdGVcbiAgICAgKiBAcGFyYW0ge09iamVjdH0ga2FuYmFuRGF0YSAtIFBhcnNlZCBrYW5iYW4gYm9hcmQgZGF0YVxuICAgICAqIEBwYXJhbSB7c3RyaW5nfSBwcm9qZWN0Rm9sZGVyIC0gT3B0aW9uYWwgcHJvamVjdCBmb2xkZXIgdG8gZmlsdGVyIHRhc2tzXG4gICAgICovXG4gICAgYXN5bmMgdXBkYXRlTW9uZGF5U2VjdGlvbihjb250ZW50LCBtb25kYXlEYXRlLCBrYW5iYW5EYXRhLCBwcm9qZWN0Rm9sZGVyID0gbnVsbCkge1xuICAgICAgICAvLyBGaW5kIHRoZSBNb25kYXkgc2VjdGlvblxuICAgICAgICBjb25zdCBzZWN0aW9uUGF0dGVybiA9IG5ldyBSZWdFeHAoXG4gICAgICAgICAgICBgKCMjIyAke3RoaXMuZXNjYXBlUmVnZXgobW9uZGF5RGF0ZSl9XFxcXHMqXFxcXG4pKC4qPykoPz1cXFxcbiMjIyB8XFxcXG4tLS18XFxcXFopYCxcbiAgICAgICAgICAgICdzJ1xuICAgICAgICApO1xuICAgICAgICBjb25zdCBtYXRjaCA9IGNvbnRlbnQubWF0Y2goc2VjdGlvblBhdHRlcm4pO1xuXG4gICAgICAgIGlmICghbWF0Y2gpIHtcbiAgICAgICAgICAgIGlmICh0aGlzLnNldHRpbmdzLmRpYWdub3N0aWNzLnByb2ZpbGluZ0VuYWJsZWQpIHsgY29uc29sZS53YXJuKGBDb3VsZCBub3QgZmluZCBNb25kYXkgc2VjdGlvbiBmb3IgJHttb25kYXlEYXRlfWApOyB9XG4gICAgICAgICAgICByZXR1cm4gY29udGVudDtcbiAgICAgICAgfVxuXG4gICAgICAgIGxldCBzZWN0aW9uQm9keSA9IG1hdGNoWzJdO1xuXG4gICAgICAgIC8vIFVwZGF0ZSBQcm9qZWN0cyBzZWN0aW9uIHdpdGggb3B0aW9uYWwgZm9sZGVyIGZpbHRlciAobm93IGFzeW5jKVxuICAgICAgICAvLyBQcm9qZWN0cyBzZWN0aW9uIG5vdyBpbmNsdWRlcyBib3RoIG9wZW4gYW5kIGNvbXBsZXRlZCB0YXNrcyBncm91cGVkIGJ5IHByb2plY3RcbiAgICAgICAgY29uc3QgcHJvamVjdHNDb250ZW50ID0gYXdhaXQgdGhpcy5mb3JtYXRQcm9qZWN0c1NlY3Rpb24oa2FuYmFuRGF0YSwgcHJvamVjdEZvbGRlcik7XG4gICAgICAgIHNlY3Rpb25Cb2R5ID0gdGhpcy51cGRhdGVBdXRvU2VjdGlvbihzZWN0aW9uQm9keSwgJ1Byb2plY3RzJywgcHJvamVjdHNDb250ZW50KTtcblxuICAgICAgICAvLyBVcGRhdGUgQmxvY2tlZCBzZWN0aW9uXG4gICAgICAgIGNvbnN0IGJsb2NrZWRDb250ZW50ID0gdGhpcy5mb3JtYXRCbG9ja2VkU2VjdGlvbihrYW5iYW5EYXRhKTtcbiAgICAgICAgc2VjdGlvbkJvZHkgPSB0aGlzLnVwZGF0ZUF1dG9TZWN0aW9uKHNlY3Rpb25Cb2R5LCAnQmxvY2tlZC9mZWVkYmFjayBuZWVkZWQnLCBibG9ja2VkQ29udGVudCk7XG5cbiAgICAgICAgLy8gTm90ZTogRGFpbHkgSGlnaGxpZ2h0cyBzZWN0aW9uIHJlbW92ZWQgLSBjb21wbGV0ZWQgdGFza3Mgbm93IGludGVncmF0ZWQgdW5kZXIgdGhlaXIgcHJvamVjdHNcblxuICAgICAgICAvLyBSZWNvbnN0cnVjdCBjb250ZW50XG4gICAgICAgIHJldHVybiBjb250ZW50LnNsaWNlKDAsIG1hdGNoLmluZGV4KSArIG1hdGNoWzFdICsgc2VjdGlvbkJvZHkgKyBjb250ZW50LnNsaWNlKG1hdGNoLmluZGV4ICsgbWF0Y2hbMF0ubGVuZ3RoKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBVcGRhdGUgYW4gYXV0by1tYW5hZ2VkIHNlY3Rpb25cbiAgICAgKi9cbiAgICB1cGRhdGVBdXRvU2VjdGlvbihib2R5LCBzZWN0aW9uTmFtZSwgbmV3Q29udGVudCkge1xuICAgICAgICBjb25zdCBwYXR0ZXJuID0gbmV3IFJlZ0V4cChcbiAgICAgICAgICAgIGAoIyMjI1xcXFxzKyR7c2VjdGlvbk5hbWV9XFxcXHMqXFxcXG4pKC4qPykoPCEtLVxcXFxzKkFVVE8tTUFOQUdFRFxcXFxzKi0tPikoLio/KSg8IS0tXFxcXHMqRU5EIEFVVE8tTUFOQUdFRFxcXFxzKi0tPilgLFxuICAgICAgICAgICAgJ3MnXG4gICAgICAgICk7XG4gICAgICAgIGNvbnN0IG1hdGNoID0gYm9keS5tYXRjaChwYXR0ZXJuKTtcblxuICAgICAgICBpZiAobWF0Y2gpIHtcbiAgICAgICAgICAgIGNvbnN0IGhlYWRlciA9IG1hdGNoWzFdO1xuICAgICAgICAgICAgY29uc3QgcHJlQXV0byA9IG1hdGNoWzJdO1xuICAgICAgICAgICAgY29uc3QgYXV0b1N0YXJ0ID0gbWF0Y2hbM107XG4gICAgICAgICAgICBjb25zdCBhdXRvRW5kID0gbWF0Y2hbNV07XG5cbiAgICAgICAgICAgIHJldHVybiBib2R5LnNsaWNlKDAsIG1hdGNoLmluZGV4KSArXG4gICAgICAgICAgICAgICAgICAgaGVhZGVyICsgcHJlQXV0byArIGF1dG9TdGFydCArICdcXG4nICsgbmV3Q29udGVudCArICdcXG4nICsgYXV0b0VuZCArXG4gICAgICAgICAgICAgICAgICAgYm9keS5zbGljZShtYXRjaC5pbmRleCArIG1hdGNoWzBdLmxlbmd0aCk7XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4gYm9keTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBGb3JtYXQgdGhlIFByb2plY3RzIHNlY3Rpb24gY29udGVudFxuICAgICAqXG4gICAgICogQHBhcmFtIHtPYmplY3R9IGthbmJhbkRhdGEgLSBQYXJzZWQga2FuYmFuIGJvYXJkIGRhdGFcbiAgICAgKiBAcGFyYW0ge3N0cmluZ30gcHJvamVjdEZvbGRlciAtIE9wdGlvbmFsIHByb2plY3QgZm9sZGVyIHBhdGggdG8gZmlsdGVyIHRhc2tzXG4gICAgICovXG4gICAgYXN5bmMgZm9ybWF0UHJvamVjdHNTZWN0aW9uKGthbmJhbkRhdGEsIHByb2plY3RGb2xkZXIgPSBudWxsKSB7XG4gICAgICAgIGNvbnN0IHRpbWVyID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ2FnZW5kYTpmb3JtYXQtcHJvamVjdHMnKTtcbiAgICAgICAgY29uc3QgbGluZXMgPSBbJypBdXRvLXVwZGF0ZWQgZnJvbSBQcm9qZWN0IERhc2hib2FyZCBhbmQgcHJvamVjdCBmb2xkZXIgdGFza3MqJywgJyddO1xuXG4gICAgICAgIC8vIENvbWJpbmUgYWN0aXZlIHdvcmsgc2VjdGlvbnMgZnJvbSBrYW5iYW5cbiAgICAgICAgY29uc3QgYWN0aXZlVGFza3MgPSBbXG4gICAgICAgICAgICAuLi5rYW5iYW5EYXRhLmRvaW5nLFxuICAgICAgICAgICAgLi4ua2FuYmFuRGF0YS50b2RheSxcbiAgICAgICAgICAgIC4uLmthbmJhbkRhdGEudG9tb3Jyb3csXG4gICAgICAgICAgICAuLi5rYW5iYW5EYXRhLnRoaXNfd2Vla1xuICAgICAgICBdO1xuXG4gICAgICAgIC8vIEdldCBjb21wbGV0ZWQgdGFza3MgZnJvbSBrYW5iYW4gXCJEb25lXCIgc2VjdGlvblxuICAgICAgICBjb25zdCBjb21wbGV0ZWRUYXNrcyA9IHRoaXMuZmlsdGVyUmVjZW50VGFza3Moa2FuYmFuRGF0YS5kb25lLCA3KTtcblxuICAgICAgICAvLyBCdWlsZCBtYXAgb2YgcHJvamVjdCBub3RlcyB3aXRoIHRoZWlyIHRhc2tzXG4gICAgICAgIGNvbnN0IHByb2plY3RNYXAgPSBuZXcgTWFwKCk7IC8vIHByb2plY3Qgd2lraWxpbmsgLT4ge29wZW46IFtdLCBjb21wbGV0ZWQ6IFtdfVxuXG4gICAgICAgIC8vIFByb2Nlc3MgYWN0aXZlIHRhc2tzIGZyb20ga2FuYmFuXG4gICAgICAgIGZvciAoY29uc3QgdGFzayBvZiBhY3RpdmVUYXNrcykge1xuICAgICAgICAgICAgY29uc3Qgd2lraWxpbmtzID0gdGFzay5tYXRjaCgvXFxbXFxbKFteXFxdXSspXFxdXFxdL2cpO1xuICAgICAgICAgICAgaWYgKHdpa2lsaW5rcykge1xuICAgICAgICAgICAgICAgIGZvciAoY29uc3QgbGluayBvZiB3aWtpbGlua3MpIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgcHJvamVjdE5hbWUgPSBsaW5rLnNsaWNlKDIsIC0yKTtcblxuICAgICAgICAgICAgICAgICAgICAvLyBDaGVjayBpZiBwcm9qZWN0IGV4aXN0cyBpbiBmb2xkZXJcbiAgICAgICAgICAgICAgICAgICAgaWYgKHByb2plY3RGb2xkZXIpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IHByb2plY3RGaWxlID0gdGhpcy5hcHAudmF1bHQuZ2V0QWJzdHJhY3RGaWxlQnlQYXRoKGAke3Byb2plY3RGb2xkZXJ9LyR7cHJvamVjdE5hbWV9Lm1kYCk7XG4gICAgICAgICAgICAgICAgICAgICAgICBpZiAoIXByb2plY3RGaWxlKSBjb250aW51ZTtcbiAgICAgICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgICAgIGlmICghcHJvamVjdE1hcC5oYXMobGluaykpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHByb2plY3RNYXAuc2V0KGxpbmssIHsgb3BlbjogW10sIGNvbXBsZXRlZDogW10gfSk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgcHJvamVjdE1hcC5nZXQobGluaykub3Blbi5wdXNoKHRhc2spO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIC8vIFByb2Nlc3MgY29tcGxldGVkIHRhc2tzIGZyb20ga2FuYmFuXG4gICAgICAgIGZvciAoY29uc3QgdGFzayBvZiBjb21wbGV0ZWRUYXNrcykge1xuICAgICAgICAgICAgY29uc3Qgd2lraWxpbmtzID0gdGFzay5tYXRjaCgvXFxbXFxbKFteXFxdXSspXFxdXFxdL2cpO1xuICAgICAgICAgICAgaWYgKHdpa2lsaW5rcykge1xuICAgICAgICAgICAgICAgIGZvciAoY29uc3QgbGluayBvZiB3aWtpbGlua3MpIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgcHJvamVjdE5hbWUgPSBsaW5rLnNsaWNlKDIsIC0yKTtcblxuICAgICAgICAgICAgICAgICAgICAvLyBDaGVjayBpZiBwcm9qZWN0IGV4aXN0cyBpbiBmb2xkZXJcbiAgICAgICAgICAgICAgICAgICAgaWYgKHByb2plY3RGb2xkZXIpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IHByb2plY3RGaWxlID0gdGhpcy5hcHAudmF1bHQuZ2V0QWJzdHJhY3RGaWxlQnlQYXRoKGAke3Byb2plY3RGb2xkZXJ9LyR7cHJvamVjdE5hbWV9Lm1kYCk7XG4gICAgICAgICAgICAgICAgICAgICAgICBpZiAoIXByb2plY3RGaWxlKSBjb250aW51ZTtcbiAgICAgICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgICAgIGlmICghcHJvamVjdE1hcC5oYXMobGluaykpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHByb2plY3RNYXAuc2V0KGxpbmssIHsgb3BlbjogW10sIGNvbXBsZXRlZDogW10gfSk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgcHJvamVjdE1hcC5nZXQobGluaykuY29tcGxldGVkLnB1c2godGFzayk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gSWYgcHJvamVjdEZvbGRlciBzcGVjaWZpZWQsIGFsc28gZXh0cmFjdCB0YXNrcyBkaXJlY3RseSBmcm9tIHByb2plY3Qgbm90ZXNcbiAgICAgICAgaWYgKHByb2plY3RGb2xkZXIpIHtcbiAgICAgICAgICAgIGNvbnN0IGZpbGVzID0gdGhpcy5hcHAudmF1bHQuZ2V0TWFya2Rvd25GaWxlcygpXG4gICAgICAgICAgICAgICAgLmZpbHRlcihmaWxlID0+IGZpbGUucGF0aC5zdGFydHNXaXRoKHByb2plY3RGb2xkZXIgKyAnLycpKTtcblxuICAgICAgICAgICAgZm9yIChjb25zdCBmaWxlIG9mIGZpbGVzKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgY29udGVudCA9IGF3YWl0IHRoaXMuYXBwLnZhdWx0LnJlYWQoZmlsZSk7XG4gICAgICAgICAgICAgICAgY29uc3QgbGluayA9IGBbWyR7ZmlsZS5iYXNlbmFtZX1dXWA7XG5cbiAgICAgICAgICAgICAgICBpZiAoIXByb2plY3RNYXAuaGFzKGxpbmspKSB7XG4gICAgICAgICAgICAgICAgICAgIHByb2plY3RNYXAuc2V0KGxpbmssIHsgb3BlbjogW10sIGNvbXBsZXRlZDogW10gfSk7XG4gICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgLy8gRXh0cmFjdCB0YXNrcyBmcm9tIG5vdGVcbiAgICAgICAgICAgICAgICBjb25zdCB0YXNrUmVnZXggPSAvXltcXHMtXSpcXFtbIHhYXVxcXVxccysoLispJC9nbTtcbiAgICAgICAgICAgICAgICBjb25zdCBtYXRjaGVzID0gWy4uLmNvbnRlbnQubWF0Y2hBbGwodGFza1JlZ2V4KV07XG5cbiAgICAgICAgICAgICAgICBmb3IgKGNvbnN0IG1hdGNoIG9mIG1hdGNoZXMpIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgZnVsbExpbmUgPSBtYXRjaFswXTtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgaXNDb21wbGV0ZWQgPSAvXFxbeFxcXS9pLnRlc3QoZnVsbExpbmUpO1xuXG4gICAgICAgICAgICAgICAgICAgIGlmIChpc0NvbXBsZXRlZCkge1xuICAgICAgICAgICAgICAgICAgICAgICAgLy8gQ2hlY2sgaWYgY29tcGxldGVkIHJlY2VudGx5XG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBkYXRlTWF0Y2ggPSBmdWxsTGluZS5tYXRjaCgvXHUyNzA1XFxzKyhcXGR7NH0pLShcXGR7Mn0pLShcXGR7Mn0pLyk7XG4gICAgICAgICAgICAgICAgICAgICAgICBpZiAoZGF0ZU1hdGNoKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgdGFza0RhdGUgPSBuZXcgRGF0ZShkYXRlTWF0Y2hbMV0sIGRhdGVNYXRjaFsyXSAtIDEsIGRhdGVNYXRjaFszXSk7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgY3V0b2ZmRGF0ZSA9IG5ldyBEYXRlKCk7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgY3V0b2ZmRGF0ZS5zZXREYXRlKGN1dG9mZkRhdGUuZ2V0RGF0ZSgpIC0gNyk7XG5cbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBpZiAodGFza0RhdGUgPj0gY3V0b2ZmRGF0ZSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBwcm9qZWN0TWFwLmdldChsaW5rKS5jb21wbGV0ZWQucHVzaChmdWxsTGluZSk7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgICAgICAgICAgcHJvamVjdE1hcC5nZXQobGluaykub3Blbi5wdXNoKGZ1bGxMaW5lKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIC8vIEZvcm1hdCBvdXRwdXQgZ3JvdXBlZCBieSBwcm9qZWN0XG4gICAgICAgIGlmIChwcm9qZWN0TWFwLnNpemUgPiAwKSB7XG4gICAgICAgICAgICBjb25zdCBzb3J0ZWRQcm9qZWN0cyA9IEFycmF5LmZyb20ocHJvamVjdE1hcC5rZXlzKCkpLnNvcnQoKTtcblxuICAgICAgICAgICAgZm9yIChjb25zdCBwcm9qZWN0TGluayBvZiBzb3J0ZWRQcm9qZWN0cykge1xuICAgICAgICAgICAgICAgIGNvbnN0IHRhc2tzID0gcHJvamVjdE1hcC5nZXQocHJvamVjdExpbmspO1xuXG4gICAgICAgICAgICAgICAgLy8gT25seSBzaG93IHByb2plY3RzIHdpdGggdGFza3NcbiAgICAgICAgICAgICAgICBpZiAodGFza3Mub3Blbi5sZW5ndGggPiAwIHx8IHRhc2tzLmNvbXBsZXRlZC5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICAgICAgICAgIGxpbmVzLnB1c2goJycpO1xuICAgICAgICAgICAgICAgICAgICBsaW5lcy5wdXNoKGAqKiR7cHJvamVjdExpbmt9KipgKTtcblxuICAgICAgICAgICAgICAgICAgICAvLyBTaG93IG9wZW4gdGFza3NcbiAgICAgICAgICAgICAgICAgICAgZm9yIChjb25zdCB0YXNrIG9mIHRhc2tzLm9wZW4pIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGxpbmVzLnB1c2godGFzayk7XG4gICAgICAgICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICAgICAgICAvLyBTaG93IGNvbXBsZXRlZCB0YXNrc1xuICAgICAgICAgICAgICAgICAgICBmb3IgKGNvbnN0IHRhc2sgb2YgdGFza3MuY29tcGxldGVkKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBsaW5lcy5wdXNoKHRhc2spO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAvLyBDYXRjaC1hbGwgc2VjdGlvbiBmb3Igb3JwaGFuZWQgY29tcGxldGVkIHRhc2tzXG4gICAgICAgICAgICBjb25zdCBvcnBoYW5lZENvbXBsZXRlZCA9IFtdO1xuICAgICAgICAgICAgZm9yIChjb25zdCB0YXNrIG9mIGNvbXBsZXRlZFRhc2tzKSB7XG4gICAgICAgICAgICAgICAgY29uc3Qgd2lraWxpbmtzID0gdGFzay5tYXRjaCgvXFxbXFxbKFteXFxdXSspXFxdXFxdL2cpO1xuICAgICAgICAgICAgICAgIGlmICghd2lraWxpbmtzIHx8IHdpa2lsaW5rcy5sZW5ndGggPT09IDApIHtcbiAgICAgICAgICAgICAgICAgICAgb3JwaGFuZWRDb21wbGV0ZWQucHVzaCh0YXNrKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIGlmIChvcnBoYW5lZENvbXBsZXRlZC5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICAgICAgbGluZXMucHVzaCgnJyk7XG4gICAgICAgICAgICAgICAgbGluZXMucHVzaCgnKk90aGVyIGNvbXBsZXRlZCBpdGVtcyAobm90IGxpbmtlZCB0byBzcGVjaWZpYyBwcm9qZWN0IG5vdGVzKToqJyk7XG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCB0YXNrIG9mIG9ycGhhbmVkQ29tcGxldGVkKSB7XG4gICAgICAgICAgICAgICAgICAgIGxpbmVzLnB1c2godGFzayk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgbGluZXMucHVzaCgnLSAqKG5vIGFjdGl2ZSBwcm9qZWN0cyB0aGlzIHdlZWspKicpO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgcmVzdWx0ID0gbGluZXMuam9pbignXFxuJyk7XG4gICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZCh0aW1lciwgeyBwcm9qZWN0Rm9sZGVyLCBwcm9qZWN0Q291bnQ6IHByb2plY3RNYXAuc2l6ZSB9KTtcbiAgICAgICAgcmV0dXJuIHJlc3VsdDtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBGb3JtYXQgdGhlIEJsb2NrZWQgc2VjdGlvbiBjb250ZW50XG4gICAgICovXG4gICAgZm9ybWF0QmxvY2tlZFNlY3Rpb24oa2FuYmFuRGF0YSkge1xuICAgICAgICBjb25zdCBsaW5lcyA9IFsnKkF1dG8tdXBkYXRlZCBmcm9tIFByb2plY3QgRGFzaGJvYXJkIFwiQmxvY2tlZFwiIHNlY3Rpb24qJywgJyddO1xuXG4gICAgICAgIGlmIChrYW5iYW5EYXRhLmJsb2NrZWQubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgZm9yIChjb25zdCB0YXNrIG9mIGthbmJhbkRhdGEuYmxvY2tlZCkge1xuICAgICAgICAgICAgICAgIC8vIFJlbW92ZSBjaGVja2JveCBhbmQgZm9ybWF0XG4gICAgICAgICAgICAgICAgY29uc3QgdGV4dCA9IHRhc2sucmVwbGFjZSgvXi1cXHMrXFxbWyB4XVxcXVxccysvaSwgJycpO1xuICAgICAgICAgICAgICAgIGxpbmVzLnB1c2goYC0gJHt0ZXh0fWApO1xuICAgICAgICAgICAgfVxuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgbGluZXMucHVzaCgnLSAqKG5vbmUpKicpO1xuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIGxpbmVzLmpvaW4oJ1xcbicpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIEZvcm1hdCB0aGUgSGlnaGxpZ2h0cyBzZWN0aW9uIGNvbnRlbnRcbiAgICAgKi9cbiAgICBmb3JtYXRIaWdobGlnaHRzU2VjdGlvbihrYW5iYW5EYXRhKSB7XG4gICAgICAgIGNvbnN0IGxpbmVzID0gWycqQ29tcGxldGVkIHRhc2tzIGZyb20gUHJvamVjdCBEYXNoYm9hcmQgXCJEb25lXCIgc2VjdGlvbionLCAnJ107XG5cbiAgICAgICAgaWYgKGthbmJhbkRhdGEuZG9uZS5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICAvLyBHZXQgdGFza3MgZnJvbSBsYXN0IDcgZGF5c1xuICAgICAgICAgICAgY29uc3QgcmVjZW50VGFza3MgPSB0aGlzLmZpbHRlclJlY2VudFRhc2tzKGthbmJhbkRhdGEuZG9uZSwgNyk7XG4gICAgICAgICAgICBpZiAocmVjZW50VGFza3MubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgICAgIGxpbmVzLnB1c2goLi4ucmVjZW50VGFza3Muc2xpY2UoMCwgMTApKTtcbiAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgbGluZXMucHVzaCgnLSAqKG5vIGNvbXBsZXRlZCB0YXNrcyB0aGlzIHdlZWspKicpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgbGluZXMucHVzaCgnLSAqKG5vIGNvbXBsZXRlZCB0YXNrcyB0aGlzIHdlZWspKicpO1xuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIGxpbmVzLmpvaW4oJ1xcbicpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIEZpbHRlciB0YXNrcyBjb21wbGV0ZWQgaW4gdGhlIGxhc3QgTiBkYXlzXG4gICAgICovXG4gICAgZmlsdGVyUmVjZW50VGFza3ModGFza3MsIGRheXMpIHtcbiAgICAgICAgY29uc3QgY3V0b2ZmRGF0ZSA9IG5ldyBEYXRlKCk7XG4gICAgICAgIGN1dG9mZkRhdGUuc2V0RGF0ZShjdXRvZmZEYXRlLmdldERhdGUoKSAtIGRheXMpO1xuXG4gICAgICAgIHJldHVybiB0YXNrcy5maWx0ZXIodGFzayA9PiB7XG4gICAgICAgICAgICBjb25zdCBkYXRlTWF0Y2ggPSB0YXNrLm1hdGNoKC9cdTI3MDVcXHMrKFxcZHs0fSktKFxcZHsyfSktKFxcZHsyfSkvKTtcbiAgICAgICAgICAgIGlmIChkYXRlTWF0Y2gpIHtcbiAgICAgICAgICAgICAgICBjb25zdCB0YXNrRGF0ZSA9IG5ldyBEYXRlKGRhdGVNYXRjaFsxXSwgZGF0ZU1hdGNoWzJdIC0gMSwgZGF0ZU1hdGNoWzNdKTtcbiAgICAgICAgICAgICAgICByZXR1cm4gdGFza0RhdGUgPj0gY3V0b2ZmRGF0ZTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybiB0cnVlOyAvLyBJbmNsdWRlIHRhc2tzIHdpdGhvdXQgZGF0ZXNcbiAgICAgICAgfSk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICogRXh0cmFjdCB0YXNrcyBmcm9tIG5vdGVzIGluIGEgcHJvamVjdCBmb2xkZXJcbiAgICAgKiBSZXR1cm5zIGFuIG9iamVjdCB3aXRoIGFjdGl2ZSBhbmQgY29tcGxldGVkIHRhc2tzXG4gICAgICovXG4gICAgYXN5bmMgZXh0cmFjdFRhc2tzRnJvbVByb2plY3RGb2xkZXIocHJvamVjdEZvbGRlcikge1xuICAgICAgICBjb25zdCBhY3RpdmVUYXNrcyA9IFtdO1xuICAgICAgICBjb25zdCBjb21wbGV0ZWRUYXNrcyA9IFtdO1xuXG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICAvLyBHZXQgYWxsIG1hcmtkb3duIGZpbGVzIGluIHRoZSBwcm9qZWN0IGZvbGRlclxuICAgICAgICAgICAgY29uc3QgZmlsZXMgPSB0aGlzLmFwcC52YXVsdC5nZXRNYXJrZG93bkZpbGVzKClcbiAgICAgICAgICAgICAgICAuZmlsdGVyKGZpbGUgPT4gZmlsZS5wYXRoLnN0YXJ0c1dpdGgocHJvamVjdEZvbGRlciArICcvJykpO1xuXG4gICAgICAgICAgICBmb3IgKGNvbnN0IGZpbGUgb2YgZmlsZXMpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBjb250ZW50ID0gYXdhaXQgdGhpcy5hcHAudmF1bHQucmVhZChmaWxlKTtcblxuICAgICAgICAgICAgICAgIC8vIEV4dHJhY3QgdGFzayBsaW5lcyAoYm90aCBjb21wbGV0ZWQgYW5kIGluY29tcGxldGUpXG4gICAgICAgICAgICAgICAgY29uc3QgdGFza1JlZ2V4ID0gL15bXFxzLV0qXFxbWyB4WF1cXF1cXHMrKC4rKSQvZ207XG4gICAgICAgICAgICAgICAgY29uc3QgbWF0Y2hlcyA9IFsuLi5jb250ZW50Lm1hdGNoQWxsKHRhc2tSZWdleCldO1xuXG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCBtYXRjaCBvZiBtYXRjaGVzKSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGZ1bGxMaW5lID0gbWF0Y2hbMF07XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGlzQ29tcGxldGVkID0gL1xcW3hcXF0vaS50ZXN0KGZ1bGxMaW5lKTtcblxuICAgICAgICAgICAgICAgICAgICBpZiAoaXNDb21wbGV0ZWQpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGNvbXBsZXRlZFRhc2tzLnB1c2goZnVsbExpbmUpO1xuICAgICAgICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgICAgICAgICAgYWN0aXZlVGFza3MucHVzaChmdWxsTGluZSk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKGBFcnJvciBleHRyYWN0aW5nIHRhc2tzIGZyb20gJHtwcm9qZWN0Rm9sZGVyfTpgLCBlcnJvcik7XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4geyBhY3RpdmVUYXNrcywgY29tcGxldGVkVGFza3MgfTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBFc2NhcGUgc3BlY2lhbCByZWdleCBjaGFyYWN0ZXJzXG4gICAgICovXG4gICAgZXNjYXBlUmVnZXgoc3RyKSB7XG4gICAgICAgIHJldHVybiBzdHIucmVwbGFjZSgvWy4qKz9eJHt9KCl8W1xcXVxcXFxdL2csICdcXFxcJCYnKTtcbiAgICB9XG59XG5cbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cbi8vIFRBU0sgTUFOQUdFUlxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuXG5jbGFzcyBUYXNrTWFuYWdlciB7XG4gICAgY29uc3RydWN0b3IoYXBwLCBzZXR0aW5ncywgcHJvZmlsZXIpIHtcbiAgICAgICAgdGhpcy5hcHAgPSBhcHA7XG4gICAgICAgIHRoaXMuc2V0dGluZ3MgPSBzZXR0aW5ncztcbiAgICAgICAgdGhpcy5wcm9maWxlciA9IHByb2ZpbGVyO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIENhbmNlbCBhbGwgb3BlbiB0YXNrcyBpbiBhIGZpbGUgYnkgcmVwbGFjaW5nIGNoZWNrYm94ZXNcbiAgICAgKiBDb252ZXJ0czogLSBbIF0gdGFzayAtPiAtIFstXSB0YXNrXG4gICAgICogQWxzbyBoYW5kbGVzOiAqIFsgXSB0YXNrIGFuZCArIFsgXSB0YXNrXG4gICAgICovXG4gICAgYXN5bmMgY2FuY2VsVGFza3NJbkZpbGUoZmlsZSkge1xuICAgICAgICBpZiAoIWZpbGUpIHJldHVybiB7IG1vZGlmaWVkOiBmYWxzZSwgdGFza0NvdW50OiAwIH07XG5cbiAgICAgICAgY29uc3QgaGFuZGxlID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ3Rhc2tzOmNhbmNlbC1maWxlJyk7XG5cbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGNvbnN0IGNvbnRlbnQgPSBhd2FpdCB0aGlzLmFwcC52YXVsdC5yZWFkKGZpbGUpO1xuICAgICAgICAgICAgY29uc3QgbGluZXMgPSBjb250ZW50LnNwbGl0KCdcXG4nKTtcbiAgICAgICAgICAgIGxldCBtb2RpZmllZCA9IGZhbHNlO1xuICAgICAgICAgICAgbGV0IHRhc2tDb3VudCA9IDA7XG5cbiAgICAgICAgICAgIGNvbnN0IG5ld0xpbmVzID0gbGluZXMubWFwKGxpbmUgPT4ge1xuICAgICAgICAgICAgICAgIC8vIE1hdGNoIHRhc2sgbGluZXMgd2l0aCBvcGVuIGNoZWNrYm94ZXM6IC0gWyBdLCAqIFsgXSwgb3IgKyBbIF1cbiAgICAgICAgICAgICAgICAvLyBSZWdleCBleHBsYW5hdGlvbjpcbiAgICAgICAgICAgICAgICAvLyBeKFxccyopICAgICAgLSBTdGFydCBvZiBsaW5lLCBjYXB0dXJlIGxlYWRpbmcgd2hpdGVzcGFjZVxuICAgICAgICAgICAgICAgIC8vIChbLSorXSkgICAgIC0gQ2FwdHVyZSBsaXN0IG1hcmtlclxuICAgICAgICAgICAgICAgIC8vIFxccysgICAgICAgICAtIE9uZSBvciBtb3JlIHNwYWNlcyBhZnRlciBtYXJrZXJcbiAgICAgICAgICAgICAgICAvLyBcXFsgICAgICAgICAgLSBPcGVuaW5nIGJyYWNrZXQgKGVzY2FwZWQpXG4gICAgICAgICAgICAgICAgLy8gXFxzICAgICAgICAgIC0gU3BhY2UgaW5zaWRlIGNoZWNrYm94XG4gICAgICAgICAgICAgICAgLy8gXFxdICAgICAgICAgIC0gQ2xvc2luZyBicmFja2V0IChlc2NhcGVkKVxuICAgICAgICAgICAgICAgIC8vICguKikgICAgICAgIC0gQ2FwdHVyZSBldmVyeXRoaW5nIGFmdGVyIGNoZWNrYm94IChpbmNsdWRpbmcgZW1wdHkpXG4gICAgICAgICAgICAgICAgY29uc3QgdGFza01hdGNoID0gbGluZS5tYXRjaCgvXihcXHMqKShbLSorXSlcXHMrXFxbXFxzXFxdKC4qKS8pO1xuXG4gICAgICAgICAgICAgICAgaWYgKHRhc2tNYXRjaCkge1xuICAgICAgICAgICAgICAgICAgICB0YXNrQ291bnQrKztcbiAgICAgICAgICAgICAgICAgICAgbW9kaWZpZWQgPSB0cnVlO1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBbLCBpbmRlbnQsIG1hcmtlciwgdGFza1RleHRdID0gdGFza01hdGNoO1xuICAgICAgICAgICAgICAgICAgICAvLyBSZXR1cm4gY2FuY2VsbGVkIHRhc2sgZm9ybWF0XG4gICAgICAgICAgICAgICAgICAgIC8vIHRhc2tUZXh0IGFscmVhZHkgaW5jbHVkZXMgYW55IGxlYWRpbmcvdHJhaWxpbmcgc3BhY2VzXG4gICAgICAgICAgICAgICAgICAgIHJldHVybiBgJHtpbmRlbnR9JHttYXJrZXJ9IFstXSR7dGFza1RleHR9YDtcbiAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICByZXR1cm4gbGluZTtcbiAgICAgICAgICAgIH0pO1xuXG4gICAgICAgICAgICBpZiAobW9kaWZpZWQpIHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLmFwcC52YXVsdC5tb2RpZnkoZmlsZSwgbmV3TGluZXMuam9pbignXFxuJykpO1xuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlLCB7IGZpbGU6IGZpbGUubmFtZSwgdGFza0NvdW50LCBtb2RpZmllZCB9KTtcblxuICAgICAgICAgICAgcmV0dXJuIHsgbW9kaWZpZWQsIHRhc2tDb3VudCB9O1xuICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcihgUXVpY2sgUEFSQTogRXJyb3IgY2FuY2VsbGluZyB0YXNrcyBpbiAke2ZpbGUubmFtZX06YCwgZXJyb3IpO1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKGhhbmRsZSk7XG4gICAgICAgICAgICByZXR1cm4geyBtb2RpZmllZDogZmFsc2UsIHRhc2tDb3VudDogMCwgZXJyb3IgfTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIC8qKlxuICAgICAqIENhbmNlbCBhbGwgb3BlbiB0YXNrcyBpbiBBcmNoaXZlIGZvbGRlclxuICAgICAqL1xuICAgIGFzeW5jIGNhbmNlbEFyY2hpdmVUYXNrcygpIHtcbiAgICAgICAgY29uc3QgaGFuZGxlID0gdGhpcy5wcm9maWxlcj8uc3RhcnQoJ3Rhc2tzOmNhbmNlbC1hcmNoaXZlJyk7XG4gICAgICAgIGNvbnN0IGFyY2hpdmVGb2xkZXJQYXRoID0gdGhpcy5zZXR0aW5ncy5wYXJhRm9sZGVycz8uYXJjaGl2ZSB8fCAnNCAtIEFSQ0hJVkUnO1xuXG4gICAgICAgIC8vIEdldCBhbGwgbWFya2Rvd24gZmlsZXMgaW4gdGhlIGFyY2hpdmUgZm9sZGVyXG4gICAgICAgIGNvbnN0IGFsbEZpbGVzID0gdGhpcy5hcHAudmF1bHQuZ2V0TWFya2Rvd25GaWxlcygpO1xuICAgICAgICBjb25zdCBhcmNoaXZlRmlsZXMgPSBhbGxGaWxlcy5maWx0ZXIoZmlsZSA9PlxuICAgICAgICAgICAgZmlsZS5wYXRoLnN0YXJ0c1dpdGgoYXJjaGl2ZUZvbGRlclBhdGggKyAnLycpIHx8IGZpbGUucGF0aCA9PT0gYXJjaGl2ZUZvbGRlclBhdGhcbiAgICAgICAgKTtcblxuICAgICAgICBpZiAoYXJjaGl2ZUZpbGVzLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICAgICAgbmV3IE5vdGljZShgTm8gZmlsZXMgZm91bmQgaW4gJHthcmNoaXZlRm9sZGVyUGF0aH1gKTtcbiAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUpO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgbmV3IE5vdGljZShgU2Nhbm5pbmcgJHthcmNoaXZlRmlsZXMubGVuZ3RofSBmaWxlcyBpbiBBcmNoaXZlLi4uYCk7XG5cbiAgICAgICAgbGV0IGZpbGVzTW9kaWZpZWQgPSAwO1xuICAgICAgICBsZXQgdG90YWxUYXNrc0NhbmNlbGxlZCA9IDA7XG4gICAgICAgIGNvbnN0IGVycm9ycyA9IFtdO1xuXG4gICAgICAgIGZvciAoY29uc3QgZmlsZSBvZiBhcmNoaXZlRmlsZXMpIHtcbiAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IHRoaXMuY2FuY2VsVGFza3NJbkZpbGUoZmlsZSk7XG5cbiAgICAgICAgICAgIGlmIChyZXN1bHQuZXJyb3IpIHtcbiAgICAgICAgICAgICAgICBlcnJvcnMucHVzaCh7IGZpbGU6IGZpbGUubmFtZSwgZXJyb3I6IHJlc3VsdC5lcnJvciB9KTtcbiAgICAgICAgICAgIH0gZWxzZSBpZiAocmVzdWx0Lm1vZGlmaWVkKSB7XG4gICAgICAgICAgICAgICAgZmlsZXNNb2RpZmllZCsrO1xuICAgICAgICAgICAgICAgIHRvdGFsVGFza3NDYW5jZWxsZWQgKz0gcmVzdWx0LnRhc2tDb3VudDtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIC8vIFNob3cgc3VtbWFyeVxuICAgICAgICBpZiAoZXJyb3JzLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoXG4gICAgICAgICAgICAgICAgYENvbXBsZXRlZCB3aXRoIGVycm9yczogJHtmaWxlc01vZGlmaWVkfSBmaWxlcyB1cGRhdGVkLCBgICtcbiAgICAgICAgICAgICAgICBgJHt0b3RhbFRhc2tzQ2FuY2VsbGVkfSB0YXNrcyBjYW5jZWxsZWQsICR7ZXJyb3JzLmxlbmd0aH0gZXJyb3JzYFxuICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ1F1aWNrIFBBUkE6IEVycm9ycyBkdXJpbmcgdGFzayBjYW5jZWxsYXRpb246JywgZXJyb3JzKTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoXG4gICAgICAgICAgICAgICAgYEFyY2hpdmUgdGFza3MgY2FuY2VsbGVkOiAke3RvdGFsVGFza3NDYW5jZWxsZWR9IHRhc2tzIGluICR7ZmlsZXNNb2RpZmllZH0gZmlsZXNgXG4gICAgICAgICAgICApO1xuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKGhhbmRsZSwge1xuICAgICAgICAgICAgYXJjaGl2ZUZpbGVzOiBhcmNoaXZlRmlsZXMubGVuZ3RoLFxuICAgICAgICAgICAgZmlsZXNNb2RpZmllZCxcbiAgICAgICAgICAgIHRvdGFsVGFza3NDYW5jZWxsZWQsXG4gICAgICAgICAgICBlcnJvcnM6IGVycm9ycy5sZW5ndGhcbiAgICAgICAgfSk7XG5cbiAgICAgICAgaWYgKHRoaXMuc2V0dGluZ3MuZGlhZ25vc3RpY3MucHJvZmlsaW5nRW5hYmxlZCkgeyBjb25zb2xlLmxvZyhgUXVpY2sgUEFSQTogQXJjaGl2ZSB0YXNrIGNhbmNlbGxhdGlvbiBjb21wbGV0ZSAtICR7ZmlsZXNNb2RpZmllZH0gZmlsZXMsICR7dG90YWxUYXNrc0NhbmNlbGxlZH0gdGFza3NgKTsgfVxuICAgIH1cblxuICAgIC8qKlxuICAgICAqIENhbmNlbCBhbGwgb3BlbiB0YXNrcyBpbiBjdXJyZW50IGZpbGVcbiAgICAgKi9cbiAgICBhc3luYyBjYW5jZWxDdXJyZW50RmlsZVRhc2tzKCkge1xuICAgICAgICBjb25zdCBoYW5kbGUgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgndGFza3M6Y2FuY2VsLWN1cnJlbnQnKTtcbiAgICAgICAgY29uc3QgZmlsZSA9IHRoaXMuYXBwLndvcmtzcGFjZS5nZXRBY3RpdmVGaWxlKCk7XG5cbiAgICAgICAgaWYgKCFmaWxlKSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKCdObyBhY3RpdmUgZmlsZScpO1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKGhhbmRsZSk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCByZXN1bHQgPSBhd2FpdCB0aGlzLmNhbmNlbFRhc2tzSW5GaWxlKGZpbGUpO1xuXG4gICAgICAgIGlmIChyZXN1bHQuZXJyb3IpIHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoYEVycm9yIGNhbmNlbGxpbmcgdGFza3M6ICR7cmVzdWx0LmVycm9yLm1lc3NhZ2V9YCk7XG4gICAgICAgIH0gZWxzZSBpZiAocmVzdWx0Lm1vZGlmaWVkKSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKGBDYW5jZWxsZWQgJHtyZXN1bHQudGFza0NvdW50fSB0YXNrcyBpbiAke2ZpbGUubmFtZX1gKTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoJ05vIG9wZW4gdGFza3MgZm91bmQgaW4gY3VycmVudCBmaWxlJyk7XG4gICAgICAgIH1cblxuICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBQcmV2aWV3IHdoaWNoIHRhc2tzIHdvdWxkIGJlIGNhbmNlbGxlZCAoZHJ5IHJ1bilcbiAgICAgKi9cbiAgICBhc3luYyBwcmV2aWV3QXJjaGl2ZVRhc2tDYW5jZWxsYXRpb24oKSB7XG4gICAgICAgIGNvbnN0IGhhbmRsZSA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCd0YXNrczpwcmV2aWV3LWFyY2hpdmUnKTtcbiAgICAgICAgY29uc3QgYXJjaGl2ZUZvbGRlclBhdGggPSB0aGlzLnNldHRpbmdzLnBhcmFGb2xkZXJzPy5hcmNoaXZlIHx8ICc0IC0gQVJDSElWRSc7XG5cbiAgICAgICAgY29uc3QgYWxsRmlsZXMgPSB0aGlzLmFwcC52YXVsdC5nZXRNYXJrZG93bkZpbGVzKCk7XG4gICAgICAgIGNvbnN0IGFyY2hpdmVGaWxlcyA9IGFsbEZpbGVzLmZpbHRlcihmaWxlID0+XG4gICAgICAgICAgICBmaWxlLnBhdGguc3RhcnRzV2l0aChhcmNoaXZlRm9sZGVyUGF0aCArICcvJykgfHwgZmlsZS5wYXRoID09PSBhcmNoaXZlRm9sZGVyUGF0aFxuICAgICAgICApO1xuXG4gICAgICAgIGlmIChhcmNoaXZlRmlsZXMubGVuZ3RoID09PSAwKSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKGBObyBmaWxlcyBmb3VuZCBpbiAke2FyY2hpdmVGb2xkZXJQYXRofWApO1xuICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKGhhbmRsZSk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cblxuICAgICAgICBsZXQgdG90YWxUYXNrcyA9IDA7XG4gICAgICAgIGNvbnN0IGZpbGVzV2l0aFRhc2tzID0gW107XG5cbiAgICAgICAgZm9yIChjb25zdCBmaWxlIG9mIGFyY2hpdmVGaWxlcykge1xuICAgICAgICAgICAgY29uc3QgY29udGVudCA9IGF3YWl0IHRoaXMuYXBwLnZhdWx0LnJlYWQoZmlsZSk7XG4gICAgICAgICAgICBjb25zdCB0YXNrTWF0Y2hlcyA9IGNvbnRlbnQubWF0Y2goL14oXFxzKikoWy0qK10pXFxzK1xcW1xcc1xcXSguKikvZ20pO1xuXG4gICAgICAgICAgICBpZiAodGFza01hdGNoZXMgJiYgdGFza01hdGNoZXMubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgICAgIHRvdGFsVGFza3MgKz0gdGFza01hdGNoZXMubGVuZ3RoO1xuICAgICAgICAgICAgICAgIGZpbGVzV2l0aFRhc2tzLnB1c2goe1xuICAgICAgICAgICAgICAgICAgICBwYXRoOiBmaWxlLnBhdGgsXG4gICAgICAgICAgICAgICAgICAgIG5hbWU6IGZpbGUubmFtZSxcbiAgICAgICAgICAgICAgICAgICAgdGFza0NvdW50OiB0YXNrTWF0Y2hlcy5sZW5ndGhcbiAgICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIGlmICh0b3RhbFRhc2tzID09PSAwKSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKCdObyBvcGVuIHRhc2tzIGZvdW5kIGluIEFyY2hpdmUgZm9sZGVyJyk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBpZiAodGhpcy5zZXR0aW5ncy5kaWFnbm9zdGljcy5wcm9maWxpbmdFbmFibGVkKSB7XG4gICAgICAgICAgICAgICAgY29uc29sZS5sb2coJ1F1aWNrIFBBUkE6IEFyY2hpdmUgdGFzayBwcmV2aWV3OicsIHtcbiAgICAgICAgICAgICAgICAgICAgdG90YWxGaWxlczogYXJjaGl2ZUZpbGVzLmxlbmd0aCxcbiAgICAgICAgICAgICAgICAgICAgZmlsZXNXaXRoVGFza3M6IGZpbGVzV2l0aFRhc2tzLmxlbmd0aCxcbiAgICAgICAgICAgICAgICAgICAgdG90YWxPcGVuVGFza3M6IHRvdGFsVGFza3MsXG4gICAgICAgICAgICAgICAgICAgIGZpbGVzOiBmaWxlc1dpdGhUYXNrc1xuICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICBuZXcgTm90aWNlKFxuICAgICAgICAgICAgICAgIGBQcmV2aWV3OiAke3RvdGFsVGFza3N9IG9wZW4gdGFza3MgZm91bmQgaW4gJHtmaWxlc1dpdGhUYXNrcy5sZW5ndGh9IGZpbGVzLiBgICtcbiAgICAgICAgICAgICAgICBgQ2hlY2sgY29uc29sZSBmb3IgZGV0YWlscy5gXG4gICAgICAgICAgICApO1xuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5wcm9maWxlcj8uZW5kKGhhbmRsZSwge1xuICAgICAgICAgICAgdG90YWxUYXNrcyxcbiAgICAgICAgICAgIGZpbGVzV2l0aFRhc2tzOiBmaWxlc1dpdGhUYXNrcy5sZW5ndGhcbiAgICAgICAgfSk7XG4gICAgfVxufVxuXG4vLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4vLyBTRVRUSU5HUyBUQUJcbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cblxuY2xhc3MgUXVpY2tQYXJhU2V0dGluZ1RhYiBleHRlbmRzIFBsdWdpblNldHRpbmdUYWIge1xuICAgIGNvbnN0cnVjdG9yKGFwcCwgcGx1Z2luKSB7XG4gICAgICAgIHN1cGVyKGFwcCwgcGx1Z2luKTtcbiAgICAgICAgdGhpcy5wbHVnaW4gPSBwbHVnaW47XG4gICAgfVxuXG4gICAgZGlzcGxheSgpIHtcbiAgICAgICAgY29uc3QgeyBjb250YWluZXJFbCB9ID0gdGhpcztcbiAgICAgICAgY29udGFpbmVyRWwuZW1wdHkoKTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgnaDEnLCB7IHRleHQ6ICdRdWljayBQQVJBIFNldHRpbmdzJyB9KTtcblxuICAgICAgICAvLyBIZWFkZXIgZGVzY3JpcHRpb25cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnUXVpY2sgUEFSQSBoZWxwcyB5b3Ugb3JnYW5pemUgeW91ciBPYnNpZGlhbiB2YXVsdCB1c2luZyB0aGUgUEFSQSBtZXRob2QgKFByb2plY3RzLCBBcmVhcywgUmVzb3VyY2VzLCBBcmNoaXZlKS4gVGhpcyBwbHVnaW4gYXV0b21hdGVzIGZvbGRlciBzZXR1cCwgdGVtcGxhdGUgZGVwbG95bWVudCwgYW5kIHRhc2sgbWFuYWdlbWVudCBmb3IgYXJjaGl2ZWQgbm90ZXMuJyxcbiAgICAgICAgICAgIGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbidcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnTGVhcm4gbW9yZSBhYm91dCBQQVJBOiBTZWUgdGhlIFwiUEFSQSBNZXRob2QgT3ZlcnZpZXdcIiBub3RlIGluIHlvdXIgUmVzb3VyY2VzIGZvbGRlci4nLFxuICAgICAgICAgICAgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJ1xuICAgICAgICB9KTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgnaHInKTtcblxuICAgICAgICAvLyBBY3Rpb25zIFNlY3Rpb24gLSBBVCBUSEUgVE9QXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKS5zZXROYW1lKCdRdWljayBBY3Rpb25zJykuc2V0SGVhZGluZygpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1x1RDgzRFx1REU4MCBSdW4gU2V0dXAgV2l6YXJkJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdMYXVuY2ggdGhlIHN0ZXAtYnktc3RlcCBzZXR1cCB3aXphcmQgdG8gY3JlYXRlIHlvdXIgUEFSQSBmb2xkZXIgc3RydWN0dXJlIGFuZCBkZXBsb3kgdGVtcGxhdGVzJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdSdW4gU2V0dXAgV2l6YXJkJylcbiAgICAgICAgICAgICAgICAuc2V0Q3RhKClcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnByb3Zpc2lvbmluZ01hbmFnZXIucnVuU2V0dXBXaXphcmQoKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnXHVEODNEXHVERDBEIENoZWNrIERlcGVuZGVuY2llcycpXG4gICAgICAgICAgICAuc2V0RGVzYygnVmVyaWZ5IHRoYXQgcmVxdWlyZWQgcGx1Z2lucyAoVGVtcGxhdGVyLCBUYXNrcykgYXJlIGluc3RhbGxlZC4gTWFrZSBzdXJlIGVhY2ggcGx1Z2luIGlzIGFsc28gYWN0aXZlIGFmdGVyIGluc3RhbGxhdGlvbi4nKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ0NoZWNrIERlcGVuZGVuY2llcycpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5jaGVja0RlcGVuZGVuY2llcyh0cnVlKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnXHVEODNDXHVERkY3XHVGRTBGIFVwZGF0ZSBBbGwgUEFSQSBUYWdzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdCdWxrIHVwZGF0ZSBQQVJBIHRhZ3MgZm9yIGFsbCBmaWxlcyBpbiB5b3VyIHZhdWx0IHRvIG1hdGNoIHRoZWlyIGN1cnJlbnQgZm9sZGVyIGxvY2F0aW9ucycpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cbiAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dCgnVXBkYXRlIEFsbCBUYWdzJylcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnRhZ2dpbmdNYW5hZ2VyLmJ1bGtVcGRhdGVUYWdzKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1x1RDgzRFx1RENERCBEZXBsb3kgUEFSQSBUZW1wbGF0ZXMnKVxuICAgICAgICAgICAgLnNldERlc2MoJ0luc3RhbGwgZGVmYXVsdCB0ZW1wbGF0ZXMgZm9yIG5vdGVzIGluIGVhY2ggUEFSQSBmb2xkZXIgKGluYm94LCBwcm9qZWN0cywgYXJlYXMsIHJlc291cmNlcywgYXJjaGl2ZSksIHBsdXMgdGhlIFBBUkEgTWV0aG9kIE92ZXJ2aWV3IGd1aWRlLiBUaGVzZSBhcmUgc3RhcnRpbmcgcG9pbnRzIHlvdSBjYW4gY3VzdG9taXplIHRvIHlvdXIgbGlraW5nLiBTZXQgdGhlc2UgdGVtcGxhdGVzIGluIFRlbXBsYXRlciBwbHVnaW4gc2V0dGluZ3MgdG8gdXNlIHRoZW0gd2hlbiBjcmVhdGluZyBuZXcgbm90ZXMuIE9ubHkgY3JlYXRlcyBtaXNzaW5nIHRlbXBsYXRlcywgd2lsbCBub3Qgb3ZlcndyaXRlIHlvdXIgY3VzdG9taXphdGlvbnMuJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdEZXBsb3kgVGVtcGxhdGVzJylcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnRlbXBsYXRlTWFuYWdlci5kZXBsb3lBbGxUZW1wbGF0ZXMoKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnXHUyNzRDIENhbmNlbCBBcmNoaXZlIFRhc2tzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdDYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4geW91ciBBcmNoaXZlIGZvbGRlci4gVXNlZnVsIGZvciBjbGVhbmluZyB1cCB0YXNrcyBmcm9tIGNhbmNlbGxlZCBvciBjb21wbGV0ZWQgcHJvamVjdHMuJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdDYW5jZWwgQXJjaGl2ZSBUYXNrcycpXG4gICAgICAgICAgICAgICAgLnNldFdhcm5pbmcoKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgaWYgKGNvbmZpcm0oJ1RoaXMgd2lsbCBjYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4geW91ciBBcmNoaXZlIGZvbGRlciBieSBjb252ZXJ0aW5nIFsgXSB0byBbLV0uIFRoaXMgY2Fubm90IGJlIHVuZG9uZSBleGNlcHQgdGhyb3VnaCB1bmRvIGhpc3RvcnkuXFxuXFxuQ29udGludWU/JykpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnRhc2tNYW5hZ2VyLmNhbmNlbEFyY2hpdmVUYXNrcygpO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIC8vIERlcGVuZGVuY3kgbGlua3NcbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpLnNldE5hbWUoJ1JlcXVpcmVkIERlcGVuZGVuY2llcycpLnNldEhlYWRpbmcoKTtcblxuICAgICAgICBjb25zdCB0ZW1wbGF0ZXJMaW5rID0gY29udGFpbmVyRWwuY3JlYXRlRWwoJ2RpdicsIHsgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJyB9KTtcbiAgICAgICAgdGVtcGxhdGVyTGluay5hcHBlbmRUZXh0KCdcXHUyMDIyICcpO1xuICAgICAgICB0ZW1wbGF0ZXJMaW5rLmNyZWF0ZUVsKCdzdHJvbmcnLCB7IHRleHQ6ICdUZW1wbGF0ZXInIH0pO1xuICAgICAgICB0ZW1wbGF0ZXJMaW5rLmFwcGVuZFRleHQoJzogUmVxdWlyZWQgZm9yIHRlbXBsYXRlIHZhcmlhYmxlIHN1YnN0aXR1dGlvbi4gJyk7XG4gICAgICAgIHRlbXBsYXRlckxpbmsuY3JlYXRlRWwoJ2EnLCB7IHRleHQ6ICdJbnN0YWxsIGZyb20gQ29tbXVuaXR5IFBsdWdpbnMnLCBocmVmOiAnb2JzaWRpYW46Ly9zaG93LXBsdWdpbj9pZD10ZW1wbGF0ZXItb2JzaWRpYW4nIH0pO1xuXG4gICAgICAgIGNvbnN0IHRhc2tzTGluayA9IGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdkaXYnLCB7IGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbicgfSk7XG4gICAgICAgIHRhc2tzTGluay5hcHBlbmRUZXh0KCdcXHUyMDIyICcpO1xuICAgICAgICB0YXNrc0xpbmsuY3JlYXRlRWwoJ3N0cm9uZycsIHsgdGV4dDogJ1Rhc2tzJyB9KTtcbiAgICAgICAgdGFza3NMaW5rLmFwcGVuZFRleHQoJzogUmVxdWlyZWQgZm9yIHRhc2sgbWFuYWdlbWVudCBmZWF0dXJlcy4gJyk7XG4gICAgICAgIHRhc2tzTGluay5jcmVhdGVFbCgnYScsIHsgdGV4dDogJ0luc3RhbGwgZnJvbSBDb21tdW5pdHkgUGx1Z2lucycsIGhyZWY6ICdvYnNpZGlhbjovL3Nob3ctcGx1Z2luP2lkPW9ic2lkaWFuLXRhc2tzLXBsdWdpbicgfSk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ2hyJyk7XG5cbiAgICAgICAgLy8gUEFSQSBGb2xkZXJzIFNlY3Rpb25cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpLnNldE5hbWUoJ1BBUkEgRm9sZGVyIENvbmZpZ3VyYXRpb24nKS5zZXRIZWFkaW5nKCk7XG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgdGV4dDogJ0NvbmZpZ3VyZSB0aGUgbmFtZXMgb2YgeW91ciBmaXZlIGNvcmUgUEFSQSBmb2xkZXJzLiBUaGVzZSBmb2xkZXJzIHdpbGwgYmUgY3JlYXRlZCBhdXRvbWF0aWNhbGx5IGR1cmluZyBzZXR1cCBpZiB0aGV5IGRvblxcJ3QgZXhpc3QuIFRoZSBwbHVnaW4gdXNlcyB0aGVzZSBwYXRocyB0byBkZXRlcm1pbmUgd2hlcmUgbm90ZXMgYmVsb25nIGFuZCB3aGF0IHByb3BlcnRpZXMgdG8gYXNzaWduLicsXG4gICAgICAgICAgICBjbHM6ICdzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb24nXG4gICAgICAgIH0pO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgdGV4dDogJ05vdGU6IEZvbGRlciBuYW1lcyBhcmUgY2FzZS1pbnNlbnNpdGl2ZS4gVGhlIHBsdWdpbiB3aWxsIG1hdGNoIFwiMSAtIHByb2plY3RzXCIsIFwiMSAtIFByb2plY3RzXCIsIG9yIFwiMSAtIFBST0pFQ1RTXCIgZXF1YWxseS4nLFxuICAgICAgICAgICAgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJ1xuICAgICAgICB9KTtcblxuICAgICAgICAvLyBDcmVhdGUgZm9sZGVyIHN1Z2dlc3Rpb25zIGRhdGFsaXN0IChzaGFyZWQgYnkgYWxsIGZvbGRlciBpbnB1dHMpXG4gICAgICAgIGNvbnN0IGZvbGRlcnMgPSB0aGlzLmFwcC52YXVsdC5nZXRBbGxMb2FkZWRGaWxlcygpXG4gICAgICAgICAgICAuZmlsdGVyKGYgPT4gZi5jaGlsZHJlbiAhPT0gdW5kZWZpbmVkKVxuICAgICAgICAgICAgLm1hcChmID0+IGYucGF0aClcbiAgICAgICAgICAgIC5zb3J0KCk7XG4gICAgICAgIGNvbnN0IGRhdGFsaXN0SWQgPSAncGFyYS1mb2xkZXItc3VnZ2VzdCc7XG4gICAgICAgIGNvbnN0IGRhdGFsaXN0ID0gY29udGFpbmVyRWwuY3JlYXRlRWwoJ2RhdGFsaXN0JywgeyBhdHRyOiB7IGlkOiBkYXRhbGlzdElkIH0gfSk7XG4gICAgICAgIGZvbGRlcnMuZm9yRWFjaChmb2xkZXIgPT4ge1xuICAgICAgICAgICAgZGF0YWxpc3QuY3JlYXRlRWwoJ29wdGlvbicsIHsgdmFsdWU6IGZvbGRlciB9KTtcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29uc3QgaW5ib3hTZXR0aW5nID0gbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnSW5ib3ggRm9sZGVyJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdUb3AtbGV2ZWwgZm9sZGVyIGZvciBpbmJveCBpdGVtcycpO1xuICAgICAgICBjb25zdCBpbmJveElucHV0ID0gaW5ib3hTZXR0aW5nLmNvbnRyb2xFbC5jcmVhdGVFbCgnaW5wdXQnLCB7XG4gICAgICAgICAgICB0eXBlOiAndGV4dCcsXG4gICAgICAgICAgICBwbGFjZWhvbGRlcjogJzAgLSBJTkJPWCcsXG4gICAgICAgICAgICB2YWx1ZTogdGhpcy5wbHVnaW4uc2V0dGluZ3MucGFyYUZvbGRlcnMuaW5ib3gsXG4gICAgICAgICAgICBhdHRyOiB7IGxpc3Q6IGRhdGFsaXN0SWQgfVxuICAgICAgICB9KTtcbiAgICAgICAgaW5ib3hJbnB1dC5zdHlsZS53aWR0aCA9ICcxMDAlJztcbiAgICAgICAgaW5ib3hJbnB1dC5hZGRFdmVudExpc3RlbmVyKCdpbnB1dCcsIGFzeW5jIChlKSA9PiB7XG4gICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5wYXJhRm9sZGVycy5pbmJveCA9IGUudGFyZ2V0LnZhbHVlLnRyaW0oKTtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICB9KTtcblxuICAgICAgICBjb25zdCBwcm9qZWN0c1NldHRpbmcgPSBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdQcm9qZWN0cyBGb2xkZXInKVxuICAgICAgICAgICAgLnNldERlc2MoJ1RvcC1sZXZlbCBmb2xkZXIgZm9yIGFjdGl2ZSBwcm9qZWN0cycpO1xuICAgICAgICBjb25zdCBwcm9qZWN0c0lucHV0ID0gcHJvamVjdHNTZXR0aW5nLmNvbnRyb2xFbC5jcmVhdGVFbCgnaW5wdXQnLCB7XG4gICAgICAgICAgICB0eXBlOiAndGV4dCcsXG4gICAgICAgICAgICBwbGFjZWhvbGRlcjogJzEgLSBQUk9KRUNUUycsXG4gICAgICAgICAgICB2YWx1ZTogdGhpcy5wbHVnaW4uc2V0dGluZ3MucGFyYUZvbGRlcnMucHJvamVjdHMsXG4gICAgICAgICAgICBhdHRyOiB7IGxpc3Q6IGRhdGFsaXN0SWQgfVxuICAgICAgICB9KTtcbiAgICAgICAgcHJvamVjdHNJbnB1dC5zdHlsZS53aWR0aCA9ICcxMDAlJztcbiAgICAgICAgcHJvamVjdHNJbnB1dC5hZGRFdmVudExpc3RlbmVyKCdpbnB1dCcsIGFzeW5jIChlKSA9PiB7XG4gICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5wYXJhRm9sZGVycy5wcm9qZWN0cyA9IGUudGFyZ2V0LnZhbHVlLnRyaW0oKTtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICB9KTtcblxuICAgICAgICBjb25zdCBhcmVhc1NldHRpbmcgPSBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdBcmVhcyBGb2xkZXInKVxuICAgICAgICAgICAgLnNldERlc2MoJ1RvcC1sZXZlbCBmb2xkZXIgZm9yIG9uZ29pbmcgYXJlYXMnKTtcbiAgICAgICAgY29uc3QgYXJlYXNJbnB1dCA9IGFyZWFzU2V0dGluZy5jb250cm9sRWwuY3JlYXRlRWwoJ2lucHV0Jywge1xuICAgICAgICAgICAgdHlwZTogJ3RleHQnLFxuICAgICAgICAgICAgcGxhY2Vob2xkZXI6ICcyIC0gQVJFQVMnLFxuICAgICAgICAgICAgdmFsdWU6IHRoaXMucGx1Z2luLnNldHRpbmdzLnBhcmFGb2xkZXJzLmFyZWFzLFxuICAgICAgICAgICAgYXR0cjogeyBsaXN0OiBkYXRhbGlzdElkIH1cbiAgICAgICAgfSk7XG4gICAgICAgIGFyZWFzSW5wdXQuc3R5bGUud2lkdGggPSAnMTAwJSc7XG4gICAgICAgIGFyZWFzSW5wdXQuYWRkRXZlbnRMaXN0ZW5lcignaW5wdXQnLCBhc3luYyAoZSkgPT4ge1xuICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MucGFyYUZvbGRlcnMuYXJlYXMgPSBlLnRhcmdldC52YWx1ZS50cmltKCk7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29uc3QgcmVzb3VyY2VzU2V0dGluZyA9IG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1Jlc291cmNlcyBGb2xkZXInKVxuICAgICAgICAgICAgLnNldERlc2MoJ1RvcC1sZXZlbCBmb2xkZXIgZm9yIHJlZmVyZW5jZSBtYXRlcmlhbHMnKTtcbiAgICAgICAgY29uc3QgcmVzb3VyY2VzSW5wdXQgPSByZXNvdXJjZXNTZXR0aW5nLmNvbnRyb2xFbC5jcmVhdGVFbCgnaW5wdXQnLCB7XG4gICAgICAgICAgICB0eXBlOiAndGV4dCcsXG4gICAgICAgICAgICBwbGFjZWhvbGRlcjogJzMgLSBSRVNPVVJDRVMnLFxuICAgICAgICAgICAgdmFsdWU6IHRoaXMucGx1Z2luLnNldHRpbmdzLnBhcmFGb2xkZXJzLnJlc291cmNlcyxcbiAgICAgICAgICAgIGF0dHI6IHsgbGlzdDogZGF0YWxpc3RJZCB9XG4gICAgICAgIH0pO1xuICAgICAgICByZXNvdXJjZXNJbnB1dC5zdHlsZS53aWR0aCA9ICcxMDAlJztcbiAgICAgICAgcmVzb3VyY2VzSW5wdXQuYWRkRXZlbnRMaXN0ZW5lcignaW5wdXQnLCBhc3luYyAoZSkgPT4ge1xuICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MucGFyYUZvbGRlcnMucmVzb3VyY2VzID0gZS50YXJnZXQudmFsdWUudHJpbSgpO1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgIH0pO1xuXG4gICAgICAgIGNvbnN0IGFyY2hpdmVTZXR0aW5nID0gbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnQXJjaGl2ZSBGb2xkZXInKVxuICAgICAgICAgICAgLnNldERlc2MoJ1RvcC1sZXZlbCBmb2xkZXIgZm9yIGFyY2hpdmVkIGl0ZW1zJyk7XG4gICAgICAgIGNvbnN0IGFyY2hpdmVJbnB1dCA9IGFyY2hpdmVTZXR0aW5nLmNvbnRyb2xFbC5jcmVhdGVFbCgnaW5wdXQnLCB7XG4gICAgICAgICAgICB0eXBlOiAndGV4dCcsXG4gICAgICAgICAgICBwbGFjZWhvbGRlcjogJzQgLSBBUkNISVZFJyxcbiAgICAgICAgICAgIHZhbHVlOiB0aGlzLnBsdWdpbi5zZXR0aW5ncy5wYXJhRm9sZGVycy5hcmNoaXZlLFxuICAgICAgICAgICAgYXR0cjogeyBsaXN0OiBkYXRhbGlzdElkIH1cbiAgICAgICAgfSk7XG4gICAgICAgIGFyY2hpdmVJbnB1dC5zdHlsZS53aWR0aCA9ICcxMDAlJztcbiAgICAgICAgYXJjaGl2ZUlucHV0LmFkZEV2ZW50TGlzdGVuZXIoJ2lucHV0JywgYXN5bmMgKGUpID0+IHtcbiAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnBhcmFGb2xkZXJzLmFyY2hpdmUgPSBlLnRhcmdldC52YWx1ZS50cmltKCk7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ2hyJyk7XG5cbiAgICAgICAgLy8gVGFnZ2luZyBCZWhhdmlvciBTZWN0aW9uXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKS5zZXROYW1lKCdBdXRvbWF0aWMgVGFnZ2luZyBCZWhhdmlvcicpLnNldEhlYWRpbmcoKTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgIHRleHQ6ICdDb250cm9sIGhvdyB0aGUgcGx1Z2luIGF1dG9tYXRpY2FsbHkgYXNzaWducyBwcm9wZXJ0aWVzIGFuZCB0YWdzIHdoZW4geW91IGNyZWF0ZSBvciBtb3ZlIG5vdGVzLiBUaGUgXCJwYXJhXCIgcHJvcGVydHkgKGxvY2tlZCB0byB0aGlzIG5hbWUpIGFsd2F5cyByZWZsZWN0cyBhIG5vdGVcXCdzIGN1cnJlbnQgUEFSQSBsb2NhdGlvbiwgd2hpbGUgc3ViZm9sZGVyIHRhZ3MgcHJvdmlkZSBoaXN0b3JpY2FsIGNvbnRleHQuJyxcbiAgICAgICAgICAgIGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbidcbiAgICAgICAgfSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnUHJlc2VydmUgU3ViZm9sZGVyIFRhZ3MnKVxuICAgICAgICAgICAgLnNldERlc2MoJ1doZW4gZW5hYmxlZCwgdGFncyBmcm9tIHN1YmZvbGRlciBuYW1lcyBwZXJzaXN0IGV2ZW4gd2hlbiB5b3UgbW92ZSBub3RlcyBiZXR3ZWVuIFBBUkEgZm9sZGVycy4gVGhpcyBwcmVzZXJ2ZXMgcHJvamVjdCBjb250ZXh0IG92ZXIgdGltZS4nKVxuICAgICAgICAgICAgLmFkZFRvZ2dsZSh0b2dnbGUgPT4gdG9nZ2xlXG4gICAgICAgICAgICAgICAgLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLnRhZ2dpbmcucGVyc2lzdFN1YmZvbGRlclRhZ3MpXG4gICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy50YWdnaW5nLnBlcnNpc3RTdWJmb2xkZXJUYWdzID0gdmFsdWU7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgnaHInKTtcblxuICAgICAgICAvLyBUZW1wbGF0ZSBNYW5hZ2VtZW50IFNlY3Rpb25cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpLnNldE5hbWUoJ1BBUkEgVGVtcGxhdGVzJykuc2V0SGVhZGluZygpO1xuXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgdGV4dDogJ01hbmFnZSB0aGUgZGVmYXVsdCB0ZW1wbGF0ZXMgdGhhdCBnZXQgZGVwbG95ZWQgdG8geW91ciB2YXVsdC4gVGVtcGxhdGVzIGFyZSBzdG9yZWQgaW4gXCIzIC0gUkVTT1VSQ0VTL1RFTVBMQVRFUy9cIiBhbmQgdXNlIFRlbXBsYXRlciBzeW50YXggZm9yIGR5bmFtaWMgY29udGVudC4nLFxuICAgICAgICAgICAgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJ1xuICAgICAgICB9KTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgIHRleHQ6ICdOb3RlOiBUZW1wbGF0ZSBmaWxlcyB0aGVtc2VsdmVzIG5ldmVyIHJlY2VpdmUgUEFSQSBwcm9wZXJ0aWVzIC0gdGhleSByZW1haW4gXCJjbGVhblwiIHNvIG5ldyBub3RlcyBjcmVhdGVkIGZyb20gdGhlbSBzdGFydCBmcmVzaC4nLFxuICAgICAgICAgICAgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJ1xuICAgICAgICB9KTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdBdXRvLURlcGxveSBUZW1wbGF0ZXMnKVxuICAgICAgICAgICAgLnNldERlc2MoJ0F1dG9tYXRpY2FsbHkgZGVwbG95IHRlbXBsYXRlcyBkdXJpbmcgc2V0dXAgd2l6YXJkJylcbiAgICAgICAgICAgIC5hZGRUb2dnbGUodG9nZ2xlID0+IHRvZ2dsZVxuICAgICAgICAgICAgICAgIC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy50ZW1wbGF0ZXMuYXV0b0RlcGxveU9uU2V0dXApXG4gICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy50ZW1wbGF0ZXMuYXV0b0RlcGxveU9uU2V0dXAgPSB2YWx1ZTtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ0NsZWFuIFRlbXBsYXRlIEZpbGVzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdVc2UgdGhpcyBpZiB3aGVuIHlvdSBjcmVhdGUgbmV3IG5vdGVzLCB0aGV5IGFyZSBiZWluZyBwcmUtYXNzaWduZWQgb2RkIHRhZ3Mgb3IgUEFSQSBwcm9wZXJ0aWVzIHRoYXQgZG9uXFwndCBtYXRjaCB0aGUgZm9sZGVyIHlvdSBwbGFjZSB0aGVtIGluLiBUaGlzIHJlc2V0cyB0ZW1wbGF0ZSBmaWxlcyB0byByZW1vdmUgYW55IGFjY2lkZW50YWxseSBzYXZlZCBmcm9udG1hdHRlci4nKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ0NsZWFuIFRlbXBsYXRlcycpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi50YWdnaW5nTWFuYWdlci5jbGVhblRlbXBsYXRlRmlsZXMoKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ2hyJyk7XG5cbiAgICAgICAgLy8gRGlhZ25vc3RpY3MgU2VjdGlvblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbCkuc2V0TmFtZSgnRGlhZ25vc3RpY3MgJiBQcm9maWxpbmcnKS5zZXRIZWFkaW5nKCk7XG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdwJywge1xuICAgICAgICAgICAgdGV4dDogJ1VzZSB0aGVzZSBvcHRpb25zIHdoaWxlIHdvcmtpbmcgb24gSXNzdWUgQiAobW9iaWxlIG9wdGltaXphdGlvbikgdG8gY2FwdHVyZSBwZXJmb3JtYW5jZSB0aW1pbmdzIGFuZCBldmVudCBjb3VudHMuIERpc2FibGUgcHJvZmlsaW5nIHdoZW4gbm90IGFjdGl2ZWx5IGJlbmNobWFya2luZy4nLFxuICAgICAgICAgICAgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJ1xuICAgICAgICB9KTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdFbmFibGUgcHJvZmlsaW5nIGxvZ3MnKVxuICAgICAgICAgICAgLnNldERlc2MoJ1JlY29yZHMgdGltaW5nIGRhdGEgZm9yIGtleSBvcGVyYXRpb25zIGFuZCB3YXJucyB3aGVuIGEgY2FsbCBleGNlZWRzIHRoZSBjb25maWd1cmVkIHRocmVzaG9sZC4nKVxuICAgICAgICAgICAgLmFkZFRvZ2dsZSh0b2dnbGUgPT4gdG9nZ2xlXG4gICAgICAgICAgICAgICAgLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLmRpYWdub3N0aWNzLnByb2ZpbGluZ0VuYWJsZWQpXG4gICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5kaWFnbm9zdGljcy5wcm9maWxpbmdFbmFibGVkID0gdmFsdWU7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuXG4gICAgICAgICAgICAgICAgICAgIGlmICghdmFsdWUgJiYgdGhpcy5wbHVnaW4uc2V0dGluZ3MuZGlhZ25vc3RpY3MubG9nU3VtbWFyeU9uVW5sb2FkKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5sb2dQZXJmb3JtYW5jZVNuYXBzaG90KCdwcm9maWxpbmctZGlzYWJsZWQnKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLmFwcGx5UHJvZmlsZXJTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdTbG93IG9wZXJhdGlvbiB0aHJlc2hvbGQgKG1zKScpXG4gICAgICAgICAgICAuc2V0RGVzYygnT3BlcmF0aW9ucyB0YWtpbmcgbG9uZ2VyIHRoYW4gdGhpcyB3aWxsIHRyaWdnZXIgYSBjb25zb2xlIHdhcm5pbmcuJylcbiAgICAgICAgICAgIC5hZGRUZXh0KHRleHQgPT4gdGV4dFxuICAgICAgICAgICAgICAgIC5zZXRQbGFjZWhvbGRlcignMjAwJylcbiAgICAgICAgICAgICAgICAuc2V0VmFsdWUoU3RyaW5nKHRoaXMucGx1Z2luLnNldHRpbmdzLmRpYWdub3N0aWNzLnNsb3dPcGVyYXRpb25UaHJlc2hvbGRNcykpXG4gICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBwYXJzZWQgPSBOdW1iZXIodmFsdWUpO1xuICAgICAgICAgICAgICAgICAgICBpZiAoIU51bWJlci5pc05hTihwYXJzZWQpICYmIHBhcnNlZCA+IDApIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLmRpYWdub3N0aWNzLnNsb3dPcGVyYXRpb25UaHJlc2hvbGRNcyA9IHBhcnNlZDtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uYXBwbHlQcm9maWxlclNldHRpbmdzKCk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnTG9nIHN1bW1hcnkgb24gdW5sb2FkJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdBdXRvbWF0aWNhbGx5IGxvZ3MgYSBwcm9maWxpbmcgc3VtbWFyeSB3aGVuIHRoZSBwbHVnaW4gdW5sb2FkcyBvciBwcm9maWxpbmcgaXMgdHVybmVkIG9mZi4nKVxuICAgICAgICAgICAgLmFkZFRvZ2dsZSh0b2dnbGUgPT4gdG9nZ2xlXG4gICAgICAgICAgICAgICAgLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLmRpYWdub3N0aWNzLmxvZ1N1bW1hcnlPblVubG9hZClcbiAgICAgICAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLmRpYWdub3N0aWNzLmxvZ1N1bW1hcnlPblVubG9hZCA9IHZhbHVlO1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnTG9nIHNuYXBzaG90IG5vdycpXG4gICAgICAgICAgICAuc2V0RGVzYygnV3JpdGVzIHRoZSBjdXJyZW50IGNvdW50ZXJzIGFuZCB0aW1pbmdzIHRvIHRoZSBkZXZlbG9wZXIgY29uc29sZS4nKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ0xvZyBTbmFwc2hvdCcpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBpZiAoIXRoaXMucGx1Z2luLnNldHRpbmdzLmRpYWdub3N0aWNzLnByb2ZpbGluZ0VuYWJsZWQpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIG5ldyBOb3RpY2UoJ0VuYWJsZSBwcm9maWxpbmcgYmVmb3JlIGxvZ2dpbmcgYSBzbmFwc2hvdC4nKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5sb2dQZXJmb3JtYW5jZVNuYXBzaG90KCdzZXR0aW5ncy1wYW5lbCcpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdSZXNldCBwcm9maWxpbmcgc2Vzc2lvbicpXG4gICAgICAgICAgICAuc2V0RGVzYygnQ2xlYXJzIGFjY3VtdWxhdGVkIGNvdW50ZXJzL3RpbWluZ3MgYW5kIHJlc3RhcnRzIHRoZSBwcm9maWxpbmcgY2xvY2suJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdSZXNldCBDb3VudGVycycpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBpZiAodGhpcy5wbHVnaW4ucHJvZmlsZXIpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnByb2ZpbGVyLnJlc2V0KCk7XG4gICAgICAgICAgICAgICAgICAgICAgICBuZXcgTm90aWNlKCdQcm9maWxpbmcgc2Vzc2lvbiByZXNldC4nKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgnaHInKTtcblxuICAgICAgICAvLyBUYXNrIE1hbmFnZW1lbnQgU2VjdGlvblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbCkuc2V0TmFtZSgnVGFzayBNYW5hZ2VtZW50Jykuc2V0SGVhZGluZygpO1xuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbCgncCcsIHtcbiAgICAgICAgICAgIHRleHQ6ICdXaGVuIG5vdGVzIGFyZSBtb3ZlZCB0byBBcmNoaXZlLCB0aGV5IG9mdGVuIGNvbnRhaW4gb3BlbiB0YXNrcyB0aGF0IGFyZSBubyBsb25nZXIgcmVsZXZhbnQuIFVzZSB0aGVzZSB0b29scyB0byBhdXRvbWF0aWNhbGx5IGNhbmNlbCB0aG9zZSB0YXNrcy4nLFxuICAgICAgICAgICAgY2xzOiAnc2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uJ1xuICAgICAgICB9KTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdBdXRvbWF0aWNhbGx5IGNhbmNlbCB0YXNrcyB3aGVuIGFyY2hpdmluZycpXG4gICAgICAgICAgICAuc2V0RGVzYygnV2hlbiBhIG5vdGUgaXMgbW92ZWQgdG8gQXJjaGl2ZSwgYXV0b21hdGljYWxseSBjYW5jZWwgYWxsIG9wZW4gdGFza3MgWyBdIFx1MjE5MiBbLV0uIERpc2FibGVkIGJ5IGRlZmF1bHQgZm9yIHNhZmV0eS4nKVxuICAgICAgICAgICAgLmFkZFRvZ2dsZSh0b2dnbGUgPT4gdG9nZ2xlXG4gICAgICAgICAgICAgICAgLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLnRhc2tzLmF1dG9DYW5jZWxPbkFyY2hpdmUpXG4gICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy50YXNrcy5hdXRvQ2FuY2VsT25BcmNoaXZlID0gdmFsdWU7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgIH0pKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKCdTaG93IG5vdGljZXMgZm9yIGF1dG8tY2FuY2VsbGVkIHRhc2tzJylcbiAgICAgICAgICAgIC5zZXREZXNjKCdEaXNwbGF5IGEgbm90aWZpY2F0aW9uIHdoZW4gdGFza3MgYXJlIGF1dG9tYXRpY2FsbHkgY2FuY2VsbGVkIGR1cmluZyBhcmNoaXZpbmcnKVxuICAgICAgICAgICAgLmFkZFRvZ2dsZSh0b2dnbGUgPT4gdG9nZ2xlXG4gICAgICAgICAgICAgICAgLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLnRhc2tzLnNob3dDYW5jZWxsYXRpb25Ob3RpY2VzKVxuICAgICAgICAgICAgICAgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MudGFza3Muc2hvd0NhbmNlbGxhdGlvbk5vdGljZXMgPSB2YWx1ZTtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKS5zZXROYW1lKCdNYW51YWwgVGFzayBPcGVyYXRpb25zJykuc2V0SGVhZGluZygpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1x1RDgzRFx1REQwRCBQcmV2aWV3IEFyY2hpdmUgVGFza3MnKVxuICAgICAgICAgICAgLnNldERlc2MoJ1NlZSBob3cgbWFueSBvcGVuIHRhc2tzIGV4aXN0IGluIHlvdXIgQXJjaGl2ZSBmb2xkZXIgd2l0aG91dCBtYWtpbmcgYW55IGNoYW5nZXMnKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ1ByZXZpZXcnKVxuICAgICAgICAgICAgICAgIC5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4udGFza01hbmFnZXIucHJldmlld0FyY2hpdmVUYXNrQ2FuY2VsbGF0aW9uKCk7XG4gICAgICAgICAgICAgICAgfSkpO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoJ1x1Mjc0QyBDYW5jZWwgQXJjaGl2ZSBUYXNrcycpXG4gICAgICAgICAgICAuc2V0RGVzYygnQ2FuY2VsIGFsbCBvcGVuIHRhc2tzIGluIEFyY2hpdmUgZm9sZGVyIChjb252ZXJ0cyBbIF0gdG8gWy1dKS4gVGhpcyBpcyB1c2VmdWwgZm9yIGNsZWFuaW5nIHVwIGR1cGxpY2F0aXZlIG9yIGNhbmNlbGxlZCB0YXNrcy4nKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoJ0NhbmNlbCBBcmNoaXZlIFRhc2tzJylcbiAgICAgICAgICAgICAgICAuc2V0V2FybmluZygpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBpZiAoY29uZmlybSgnVGhpcyB3aWxsIGNhbmNlbCBhbGwgb3BlbiB0YXNrcyBpbiB5b3VyIEFyY2hpdmUgZm9sZGVyIGJ5IGNvbnZlcnRpbmcgWyBdIHRvIFstXS4gVGhpcyBjYW5ub3QgYmUgdW5kb25lIGV4Y2VwdCB0aHJvdWdoIHVuZG8gaGlzdG9yeS5cXG5cXG5Db250aW51ZT8nKSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4udGFza01hbmFnZXIuY2FuY2VsQXJjaGl2ZVRhc2tzKCk7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnXHUyNzRDIENhbmNlbCBDdXJyZW50IEZpbGUgVGFza3MnKVxuICAgICAgICAgICAgLnNldERlc2MoJ0NhbmNlbCBhbGwgb3BlbiB0YXNrcyBpbiB0aGUgY3VycmVudGx5IGFjdGl2ZSBmaWxlJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdDYW5jZWwgQ3VycmVudCBGaWxlJylcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnRhc2tNYW5hZ2VyLmNhbmNlbEN1cnJlbnRGaWxlVGFza3MoKTtcbiAgICAgICAgICAgICAgICB9KSk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ3AnLCB7XG4gICAgICAgICAgICB0ZXh0OiAnVGlwOiBZb3UgY2FuIGFsc28gYWNjZXNzIHRoZXNlIGNvbW1hbmRzIGZyb20gdGhlIENvbW1hbmQgUGFsZXR0ZSAoQ3RybC9DbWQrUCkuJyxcbiAgICAgICAgICAgIGNsczogJ3NldHRpbmctaXRlbS1kZXNjcmlwdGlvbidcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoJ2hyJyk7XG5cbiAgICAgICAgLy8gQWR2YW5jZWQgU2VjdGlvblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbCkuc2V0TmFtZSgnQWR2YW5jZWQgU2V0dGluZ3MnKS5zZXRIZWFkaW5nKCk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZSgnUmVzZXQgdG8gRGVmYXVsdHMnKVxuICAgICAgICAgICAgLnNldERlc2MoJ1x1MjZBMFx1RkUwRiBXQVJOSU5HOiBUaGlzIHdpbGwgcmVzdG9yZSBhbGwgc2V0dGluZ3MgdG8gZGVmYXVsdHMgQU5EIHJlZ2VuZXJhdGUgYWxsIHRlbXBsYXRlcyBmcm9tIGRlZmF1bHRzLCBvdmVyd3JpdGluZyBhbnkgY3VzdG9taXphdGlvbnMgeW91IG1hZGUuIFlvdXIgZm9sZGVycyBhbmQgbm90ZXMgd2lsbCBub3QgYmUgYWZmZWN0ZWQuJylcbiAgICAgICAgICAgIC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KCdSZXNldCBBbGwgU2V0dGluZ3MnKVxuICAgICAgICAgICAgICAgIC5zZXRXYXJuaW5nKClcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGlmIChjb25maXJtKCdcdTI2QTBcdUZFMEYgV0FSTklORzogVGhpcyB3aWxsOlxcblxcbjEuIFJlc2V0IEFMTCBwbHVnaW4gc2V0dGluZ3MgdG8gZGVmYXVsdHNcXG4yLiBPVkVSV1JJVEUgYWxsIHRlbXBsYXRlcyB3aXRoIGRlZmF1bHRzICh5b3VyIGN1c3RvbSB0ZW1wbGF0ZSBjaGFuZ2VzIHdpbGwgYmUgbG9zdClcXG5cXG5Zb3VyIGZvbGRlcnMgYW5kIG5vdGVzIHdpbGwgTk9UIGJlIGFmZmVjdGVkLlxcblxcbkFyZSB5b3Ugc3VyZSB5b3Ugd2FudCB0byBjb250aW51ZT8nKSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgLy8gUmVzZXQgc2V0dGluZ3NcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzID0gT2JqZWN0LmFzc2lnbih7fSwgREVGQVVMVF9TRVRUSU5HUyk7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcblxuICAgICAgICAgICAgICAgICAgICAgICAgLy8gRm9yY2UgcmVnZW5lcmF0ZSBhbGwgdGVtcGxhdGVzXG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi50ZW1wbGF0ZU1hbmFnZXIuZm9yY2VSZWdlbmVyYXRlQWxsVGVtcGxhdGVzKCk7XG5cbiAgICAgICAgICAgICAgICAgICAgICAgIC8vIFJlZnJlc2ggc2V0dGluZ3MgVUlcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMuZGlzcGxheSgpO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSkpO1xuICAgIH1cbn1cblxuLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuLy8gTUFJTiBQTFVHSU4gQ0xBU1Ncbi8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cblxubW9kdWxlLmV4cG9ydHMgPSBjbGFzcyBRdWlja1BhcmFQbHVnaW4gZXh0ZW5kcyBQbHVnaW4ge1xuICAgIGFzeW5jIG9ubG9hZCgpIHtcbiAgICAgICAgLy8gTG9hZCBzZXR0aW5nc1xuICAgICAgICBhd2FpdCB0aGlzLmxvYWRTZXR0aW5ncygpO1xuICAgICAgICB0aGlzLmluaXRpYWxpemVQcm9maWxlcigpO1xuICAgICAgICBjb25zdCBvbmxvYWRUaW1lciA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCdwbHVnaW46b25sb2FkJyk7XG5cbiAgICAgICAgLy8gSW5pdGlhbGl6ZSBtYW5hZ2VycyAob3JkZXIgbWF0dGVyczogdGFza01hbmFnZXIgbXVzdCBleGlzdCBiZWZvcmUgdGFnZ2luZ01hbmFnZXIpXG4gICAgICAgIHRoaXMuZGVwZW5kZW5jeU1hbmFnZXIgPSBuZXcgRGVwZW5kZW5jeU1hbmFnZXIodGhpcy5hcHApO1xuICAgICAgICB0aGlzLnByb3Zpc2lvbmluZ01hbmFnZXIgPSBuZXcgUHJvdmlzaW9uaW5nTWFuYWdlcih0aGlzLmFwcCwgdGhpcy5zZXR0aW5ncyk7XG4gICAgICAgIHRoaXMudGFza01hbmFnZXIgPSBuZXcgVGFza01hbmFnZXIodGhpcy5hcHAsIHRoaXMuc2V0dGluZ3MsIHRoaXMucHJvZmlsZXIpO1xuICAgICAgICB0aGlzLnRhZ2dpbmdNYW5hZ2VyID0gbmV3IFRhZ2dpbmdNYW5hZ2VyKHRoaXMuYXBwLCB0aGlzLnNldHRpbmdzLCB0aGlzLnByb2ZpbGVyLCB0aGlzLnRhc2tNYW5hZ2VyKTtcbiAgICAgICAgdGhpcy5hZ2VuZGFNYW5hZ2VyID0gbmV3IEFnZW5kYU1hbmFnZXIodGhpcy5hcHAsIHRoaXMuc2V0dGluZ3MsIHRoaXMucHJvZmlsZXIpO1xuICAgICAgICB0aGlzLnRlbXBsYXRlTWFuYWdlciA9IG5ldyBUZW1wbGF0ZU1hbmFnZXIodGhpcy5hcHAsIHRoaXMuc2V0dGluZ3MsIHRoaXMucHJvZmlsZXIpO1xuXG4gICAgICAgIC8vIENoZWNrIGRlcGVuZGVuY2llcyBvbiBsb2FkXG4gICAgICAgIGF3YWl0IHRoaXMuY2hlY2tEZXBlbmRlbmNpZXMoKTtcblxuICAgICAgICAvLyBSZWdpc3RlciBmaWxlIGV2ZW50IGxpc3RlbmVycyBmb3IgYXV0by10YWdnaW5nXG4gICAgICAgIHRoaXMucmVnaXN0ZXJFdmVudChcbiAgICAgICAgICAgIHRoaXMuYXBwLnZhdWx0Lm9uKCdyZW5hbWUnLCBhc3luYyAoZmlsZSwgb2xkUGF0aCkgPT4ge1xuICAgICAgICAgICAgICAgIGlmIChmaWxlLmV4dGVuc2lvbiAhPT0gJ21kJykgcmV0dXJuO1xuICAgICAgICAgICAgICAgIGlmIChvbGRQYXRoICE9PSBmaWxlLnBhdGgpIHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uaW5jcmVtZW50KCdldmVudHM6cmVuYW1lJyk7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGhhbmRsZSA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCdldmVudHM6cmVuYW1lOnVwZGF0ZScpO1xuICAgICAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy50YWdnaW5nTWFuYWdlci51cGRhdGVQYXJhVGFncyhmaWxlKTtcbiAgICAgICAgICAgICAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUsIHsgcGF0aDogZmlsZS5wYXRoIH0pO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfSlcbiAgICAgICAgKTtcblxuICAgICAgICB0aGlzLnJlZ2lzdGVyRXZlbnQoXG4gICAgICAgICAgICB0aGlzLmFwcC52YXVsdC5vbignY3JlYXRlJywgYXN5bmMgKGZpbGUpID0+IHtcbiAgICAgICAgICAgICAgICBpZiAoZmlsZS5leHRlbnNpb24gIT09ICdtZCcpIHJldHVybjtcbiAgICAgICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5pbmNyZW1lbnQoJ2V2ZW50czpjcmVhdGUnKTtcbiAgICAgICAgICAgICAgICAvLyBMb25nZXIgZGVsYXkgdG8gbGV0IFRlbXBsYXRlciBmaW5pc2ggd3JpdGluZ1xuICAgICAgICAgICAgICAgIHNldFRpbWVvdXQoYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBoYW5kbGUgPSB0aGlzLnByb2ZpbGVyPy5zdGFydCgnZXZlbnRzOmNyZWF0ZTp1cGRhdGUnKTtcbiAgICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMudGFnZ2luZ01hbmFnZXIudXBkYXRlUGFyYVRhZ3MoZmlsZSk7XG4gICAgICAgICAgICAgICAgICAgIH0gZmluYWxseSB7XG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQoaGFuZGxlLCB7IHBhdGg6IGZpbGUucGF0aCB9KTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0sIDUwMCk7XG4gICAgICAgICAgICB9KVxuICAgICAgICApO1xuXG4gICAgICAgIC8vIEFsc28gbGlzdGVuIGZvciBtb2RpZnkgZXZlbnRzIHRvIGNhdGNoIFRlbXBsYXRlciB1cGRhdGVzXG4gICAgICAgIHRoaXMucmVnaXN0ZXJFdmVudChcbiAgICAgICAgICAgIHRoaXMuYXBwLnZhdWx0Lm9uKCdtb2RpZnknLCBhc3luYyAoZmlsZSkgPT4ge1xuICAgICAgICAgICAgICAgIGlmIChmaWxlLmV4dGVuc2lvbiAhPT0gJ21kJykgcmV0dXJuO1xuICAgICAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmluY3JlbWVudCgnZXZlbnRzOm1vZGlmeScpO1xuXG4gICAgICAgICAgICAgICAgLy8gT25seSBwcm9jZXNzIHJlY2VudCBmaWxlcyAoY3JlYXRlZCBpbiBsYXN0IDUgc2Vjb25kcylcbiAgICAgICAgICAgICAgICBjb25zdCBzdGF0ID0gZmlsZS5zdGF0ID8/IGF3YWl0IHRoaXMuYXBwLnZhdWx0LmFkYXB0ZXIuc3RhdChmaWxlLnBhdGgpO1xuICAgICAgICAgICAgICAgIGNvbnN0IGZpbGVBZ2UgPSBEYXRlLm5vdygpIC0gc3RhdC5jdGltZTtcblxuICAgICAgICAgICAgICAgIGlmIChmaWxlQWdlIDwgNTAwMCkgeyAgLy8gRmlsZSBjcmVhdGVkIGluIGxhc3QgNSBzZWNvbmRzXG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGhhbmRsZSA9IHRoaXMucHJvZmlsZXI/LnN0YXJ0KCdldmVudHM6bW9kaWZ5OnVwZGF0ZScpO1xuICAgICAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy50YWdnaW5nTWFuYWdlci51cGRhdGVQYXJhVGFncyhmaWxlKTtcbiAgICAgICAgICAgICAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMucHJvZmlsZXI/LmVuZChoYW5kbGUsIHsgcGF0aDogZmlsZS5wYXRoLCBmaWxlQWdlIH0pO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wcm9maWxlcj8uaW5jcmVtZW50KCdldmVudHM6bW9kaWZ5OnNraXBwZWQtYWdlJyk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfSlcbiAgICAgICAgKTtcblxuICAgICAgICAvLyBSZWdpc3RlciBjb21tYW5kc1xuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdzZXR1cC1wYXJhJyxcbiAgICAgICAgICAgIG5hbWU6ICdSdW4gUEFSQSBTZXR1cCBXaXphcmQnLFxuICAgICAgICAgICAgY2FsbGJhY2s6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnByb3Zpc2lvbmluZ01hbmFnZXIucnVuU2V0dXBXaXphcmQoKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfSk7XG5cbiAgICAgICAgdGhpcy5hZGRDb21tYW5kKHtcbiAgICAgICAgICAgIGlkOiAndXBkYXRlLXBhcmEtdGFncycsXG4gICAgICAgICAgICBuYW1lOiAnVXBkYXRlIFBBUkEgdGFncyBmb3IgY3VycmVudCBmaWxlJyxcbiAgICAgICAgICAgIGNhbGxiYWNrOiBhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgY29uc3QgZmlsZSA9IHRoaXMuYXBwLndvcmtzcGFjZS5nZXRBY3RpdmVGaWxlKCk7XG4gICAgICAgICAgICAgICAgaWYgKGZpbGUpIHtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy50YWdnaW5nTWFuYWdlci51cGRhdGVQYXJhVGFncyhmaWxlKTtcbiAgICAgICAgICAgICAgICAgICAgbmV3IE5vdGljZSgnUEFSQSB0YWdzIHVwZGF0ZWQhJyk7XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgbmV3IE5vdGljZSgnTm8gYWN0aXZlIGZpbGUnKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XG4gICAgICAgICAgICBpZDogJ3VwZGF0ZS1hbGwtcGFyYS10YWdzJyxcbiAgICAgICAgICAgIG5hbWU6ICdVcGRhdGUgUEFSQSB0YWdzIGZvciBhbGwgZmlsZXMnLFxuICAgICAgICAgICAgY2FsbGJhY2s6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnRhZ2dpbmdNYW5hZ2VyLmJ1bGtVcGRhdGVUYWdzKCk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XG4gICAgICAgICAgICBpZDogJ2RlcGxveS10ZW1wbGF0ZXMnLFxuICAgICAgICAgICAgbmFtZTogJ0RlcGxveSBQQVJBIHRlbXBsYXRlcycsXG4gICAgICAgICAgICBjYWxsYmFjazogYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMudGVtcGxhdGVNYW5hZ2VyLmRlcGxveUFsbFRlbXBsYXRlcygpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdjbGVhbi10ZW1wbGF0ZS1maWxlcycsXG4gICAgICAgICAgICBuYW1lOiAnQ2xlYW4gUEFSQSBwcm9wZXJ0aWVzIGZyb20gdGVtcGxhdGUgZmlsZXMnLFxuICAgICAgICAgICAgY2FsbGJhY2s6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnRhZ2dpbmdNYW5hZ2VyLmNsZWFuVGVtcGxhdGVGaWxlcygpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdsb2ctcGVyZm9ybWFuY2Utc25hcHNob3QnLFxuICAgICAgICAgICAgbmFtZTogJ0xvZyBwcm9maWxpbmcgc25hcHNob3QgdG8gY29uc29sZScsXG4gICAgICAgICAgICBjYWxsYmFjazogKCkgPT4ge1xuICAgICAgICAgICAgICAgIGlmICghdGhpcy5zZXR0aW5ncy5kaWFnbm9zdGljcz8ucHJvZmlsaW5nRW5hYmxlZCkge1xuICAgICAgICAgICAgICAgICAgICBuZXcgTm90aWNlKCdFbmFibGUgcHJvZmlsaW5nIGluIHNldHRpbmdzIGJlZm9yZSBsb2dnaW5nIGEgc25hcHNob3QuJyk7XG4gICAgICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgdGhpcy5sb2dQZXJmb3JtYW5jZVNuYXBzaG90KCdjb21tYW5kJyk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XG4gICAgICAgICAgICBpZDogJ2NoZWNrLWRlcGVuZGVuY2llcycsXG4gICAgICAgICAgICBuYW1lOiAnQ2hlY2sgcGx1Z2luIGRlcGVuZGVuY2llcycsXG4gICAgICAgICAgICBjYWxsYmFjazogYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMuY2hlY2tEZXBlbmRlbmNpZXModHJ1ZSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XG4gICAgICAgICAgICBpZDogJ2NhbmNlbC1hcmNoaXZlLXRhc2tzJyxcbiAgICAgICAgICAgIG5hbWU6ICdDYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4gQXJjaGl2ZSBmb2xkZXInLFxuICAgICAgICAgICAgY2FsbGJhY2s6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnRhc2tNYW5hZ2VyLmNhbmNlbEFyY2hpdmVUYXNrcygpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLmFkZENvbW1hbmQoe1xuICAgICAgICAgICAgaWQ6ICdjYW5jZWwtY3VycmVudC1maWxlLXRhc2tzJyxcbiAgICAgICAgICAgIG5hbWU6ICdDYW5jZWwgYWxsIG9wZW4gdGFza3MgaW4gY3VycmVudCBmaWxlJyxcbiAgICAgICAgICAgIGNhbGxiYWNrOiBhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy50YXNrTWFuYWdlci5jYW5jZWxDdXJyZW50RmlsZVRhc2tzKCk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XG4gICAgICAgICAgICBpZDogJ3ByZXZpZXctYXJjaGl2ZS10YXNrLWNhbmNlbGxhdGlvbicsXG4gICAgICAgICAgICBuYW1lOiAnUHJldmlldyBhcmNoaXZlIHRhc2sgY2FuY2VsbGF0aW9uIChkcnkgcnVuKScsXG4gICAgICAgICAgICBjYWxsYmFjazogYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMudGFza01hbmFnZXIucHJldmlld0FyY2hpdmVUYXNrQ2FuY2VsbGF0aW9uKCk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIC8vIEFkZCBzZXR0aW5ncyB0YWJcbiAgICAgICAgdGhpcy5hZGRTZXR0aW5nVGFiKG5ldyBRdWlja1BhcmFTZXR0aW5nVGFiKHRoaXMuYXBwLCB0aGlzKSk7XG5cbiAgICAgICAgLy8gRmlyc3QtcnVuIGNoZWNrXG4gICAgICAgIGlmICh0aGlzLnNldHRpbmdzLmZpcnN0UnVuKSB7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLmhhbmRsZUZpcnN0UnVuKCk7XG4gICAgICAgIH1cblxuICAgICAgICB0aGlzLnByb2ZpbGVyPy5lbmQob25sb2FkVGltZXIsIHsgc3RhdHVzOiAnbG9hZGVkJyB9KTtcbiAgICB9XG5cbiAgICBpbml0aWFsaXplUHJvZmlsZXIoKSB7XG4gICAgICAgIHRoaXMucHJvZmlsZXIgPSBuZXcgUGVyZm9ybWFuY2VQcm9maWxlcih7XG4gICAgICAgICAgICBlbmFibGVkOiB0aGlzLnNldHRpbmdzPy5kaWFnbm9zdGljcz8ucHJvZmlsaW5nRW5hYmxlZCxcbiAgICAgICAgICAgIHNsb3dUaHJlc2hvbGQ6IHRoaXMuc2V0dGluZ3M/LmRpYWdub3N0aWNzPy5zbG93T3BlcmF0aW9uVGhyZXNob2xkTXNcbiAgICAgICAgfSk7XG4gICAgfVxuXG4gICAgYXBwbHlQcm9maWxlclNldHRpbmdzKCkge1xuICAgICAgICBpZiAoIXRoaXMucHJvZmlsZXIpIHtcbiAgICAgICAgICAgIHRoaXMuaW5pdGlhbGl6ZVByb2ZpbGVyKCk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cblxuICAgICAgICB0aGlzLnByb2ZpbGVyLmNvbmZpZ3VyZSh7XG4gICAgICAgICAgICBzbG93VGhyZXNob2xkOiB0aGlzLnNldHRpbmdzPy5kaWFnbm9zdGljcz8uc2xvd09wZXJhdGlvblRocmVzaG9sZE1zXG4gICAgICAgIH0pO1xuICAgICAgICB0aGlzLnByb2ZpbGVyLnNldEVuYWJsZWQodGhpcy5zZXR0aW5ncz8uZGlhZ25vc3RpY3M/LnByb2ZpbGluZ0VuYWJsZWQpO1xuICAgIH1cblxuICAgIGxvZ1BlcmZvcm1hbmNlU25hcHNob3QocmVhc29uID0gJ21hbnVhbCcpIHtcbiAgICAgICAgaWYgKCF0aGlzLnByb2ZpbGVyKSB7XG4gICAgICAgICAgICBjb25zb2xlLmluZm8oJ1F1aWNrIFBBUkE6IFByb2ZpbGVyIG5vdCBpbml0aWFsaXplZCcpO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5wcm9maWxlci5sb2dTdW1tYXJ5KHJlYXNvbik7XG4gICAgfVxuXG4gICAgYXN5bmMgY2hlY2tEZXBlbmRlbmNpZXMoc2hvd05vdGljZSA9IGZhbHNlKSB7XG4gICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IHRoaXMuZGVwZW5kZW5jeU1hbmFnZXIuY2hlY2tEZXBlbmRlbmNpZXMoKTtcblxuICAgICAgICBpZiAoIXJlc3VsdC5hbGxNZXQpIHtcbiAgICAgICAgICAgIGlmIChzaG93Tm90aWNlKSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5kZXBlbmRlbmN5TWFuYWdlci5zaG93RGVwZW5kZW5jeVdhcm5pbmcocmVzdWx0Lm1pc3NpbmcpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgY29uc29sZS53YXJuKCdRdWljayBQQVJBOiBTb21lIGRlcGVuZGVuY2llcyBhcmUgbWlzc2luZycsIHJlc3VsdC5taXNzaW5nKTtcbiAgICAgICAgfSBlbHNlIGlmIChzaG93Tm90aWNlKSB7XG4gICAgICAgICAgICBuZXcgTm90aWNlKCdBbGwgZGVwZW5kZW5jaWVzIGFyZSBpbnN0YWxsZWQhJyk7XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4gcmVzdWx0O1xuICAgIH1cblxuICAgIGFzeW5jIGhhbmRsZUZpcnN0UnVuKCkge1xuICAgICAgICAvLyBXYWl0IGEgYml0IGZvciBPYnNpZGlhbiB0byBmdWxseSBsb2FkXG4gICAgICAgIHNldFRpbWVvdXQoYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgbmV3IE5vdGljZSgnV2VsY29tZSB0byBRdWljayBQQVJBISBDbGljayB0aGUgZ3JpZCBpY29uIHRvIHJ1biBzZXR1cC4nKTtcblxuICAgICAgICAgICAgLy8gTWFyayBmaXJzdCBydW4gYXMgY29tcGxldGVcbiAgICAgICAgICAgIHRoaXMuc2V0dGluZ3MuZmlyc3RSdW4gPSBmYWxzZTtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMuc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgIH0sIDIwMDApO1xuICAgIH1cblxuICAgIGFzeW5jIGxvYWRTZXR0aW5ncygpIHtcbiAgICAgICAgY29uc3Qgc2F2ZWQgPSAoYXdhaXQgdGhpcy5sb2FkRGF0YSgpKSB8fCB7fTtcblxuICAgICAgICAvLyBTdGFydCBmcm9tIGEgZnJlc2ggY29weSBvZiB0aGUgZGVmYXVsdHMgc28gZWRpdHMgbmV2ZXIgbGVhayBiYWNrIGludG8gREVGQVVMVF9TRVRUSU5HUyxcbiAgICAgICAgLy8gYW5kIG1lcmdlIGVhY2ggc2V0dGluZ3MgZ3JvdXAgc28gYSBwYXJ0aWFsbHkgc2F2ZWQgZ3JvdXAga2VlcHMgaXRzIG1pc3NpbmcgZGVmYXVsdHNcbiAgICAgICAgY29uc3QgZGVmYXVsdHMgPSBKU09OLnBhcnNlKEpTT04uc3RyaW5naWZ5KERFRkFVTFRfU0VUVElOR1MpKTtcbiAgICAgICAgdGhpcy5zZXR0aW5ncyA9IE9iamVjdC5hc3NpZ24oe30sIGRlZmF1bHRzLCBzYXZlZCk7XG4gICAgICAgIGZvciAoY29uc3QgW2dyb3VwLCBncm91cERlZmF1bHRzXSBvZiBPYmplY3QuZW50cmllcyhkZWZhdWx0cykpIHtcbiAgICAgICAgICAgIGlmIChncm91cERlZmF1bHRzICYmIHR5cGVvZiBncm91cERlZmF1bHRzID09PSAnb2JqZWN0JyAmJiAhQXJyYXkuaXNBcnJheShncm91cERlZmF1bHRzKSkge1xuICAgICAgICAgICAgICAgIGNvbnN0IHNhdmVkR3JvdXAgPSBzYXZlZFtncm91cF07XG4gICAgICAgICAgICAgICAgdGhpcy5zZXR0aW5nc1tncm91cF0gPSBPYmplY3QuYXNzaWduKGdyb3VwRGVmYXVsdHMsIHR5cGVvZiBzYXZlZEdyb3VwID09PSAnb2JqZWN0JyA/IHNhdmVkR3JvdXAgOiB1bmRlZmluZWQpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gTWlncmF0aW9uOiBDb252ZXJ0IG9sZCBhZ2VuZGFHZW5lcmF0aW9uIHNldHRpbmdzIHRvIG5ldyBwcm9qZWN0VXBkYXRlcyBpZiBuZWVkZWRcbiAgICAgICAgaWYgKHRoaXMuc2V0dGluZ3MuYWdlbmRhR2VuZXJhdGlvbiAmJiAhc2F2ZWQucHJvamVjdFVwZGF0ZXMpIHtcbiAgICAgICAgICAgIGlmICh0aGlzLnNldHRpbmdzLmRpYWdub3N0aWNzPy5wcm9maWxpbmdFbmFibGVkKSB7IGNvbnNvbGUubG9nKCdNaWdyYXRpbmcgb2xkIGFnZW5kYUdlbmVyYXRpb24gc2V0dGluZ3MgdG8gcHJvamVjdFVwZGF0ZXMnKTsgfVxuICAgICAgICAgICAgdGhpcy5zZXR0aW5ncy5wcm9qZWN0VXBkYXRlcyA9IHtcbiAgICAgICAgICAgICAgICBlbmFibGVkOiB0aGlzLnNldHRpbmdzLmFnZW5kYUdlbmVyYXRpb24uZW5hYmxlZCB8fCBmYWxzZSxcbiAgICAgICAgICAgICAgICBrYW5iYW5GaWxlOiB0aGlzLnNldHRpbmdzLmFnZW5kYUdlbmVyYXRpb24ua2FuYmFuRmlsZSB8fCAnMCAtIElOQk9YL1Byb2plY3QgRGFzaGJvYXJkLm1kJyxcbiAgICAgICAgICAgICAgICBjb25maWdzOiBbXVxuICAgICAgICAgICAgfTtcbiAgICAgICAgICAgIC8vIE9sZCBzZXR0aW5ncyBhcmUgcHJlc2VydmVkIGZvciBiYWNrd2FyZCBjb21wYXRpYmlsaXR5IGJ1dCBub3QgYWN0aXZlbHkgdXNlZFxuICAgICAgICB9XG5cbiAgICAgICAgLy8gRW5zdXJlIGthbmJhbkZpbGUgZXhpc3RzIGluIHByb2plY3RVcGRhdGVzXG4gICAgICAgIGlmICghdGhpcy5zZXR0aW5ncy5wcm9qZWN0VXBkYXRlcy5rYW5iYW5GaWxlKSB7XG4gICAgICAgICAgICB0aGlzLnNldHRpbmdzLnByb2plY3RVcGRhdGVzLmthbmJhbkZpbGUgPSAnMCAtIElOQk9YL1Byb2plY3QgRGFzaGJvYXJkLm1kJztcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIFJlbW92ZSBtaWdyYXRlT2xkVGFncyBpZiBpdCBleGlzdHMgKG5vIGxvbmdlciByZWxldmFudCBmb3IgbmV3IHVzZXJzKVxuICAgICAgICBpZiAodGhpcy5zZXR0aW5ncy50YWdnaW5nICYmIHRoaXMuc2V0dGluZ3MudGFnZ2luZy5taWdyYXRlT2xkVGFncyAhPT0gdW5kZWZpbmVkKSB7XG4gICAgICAgICAgICBkZWxldGUgdGhpcy5zZXR0aW5ncy50YWdnaW5nLm1pZ3JhdGVPbGRUYWdzO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgYXN5bmMgc2F2ZVNldHRpbmdzKCkge1xuICAgICAgICBhd2FpdCB0aGlzLnNhdmVEYXRhKHRoaXMuc2V0dGluZ3MpO1xuICAgIH1cblxuICAgIG9udW5sb2FkKCkge1xuICAgICAgICBpZiAodGhpcy5zZXR0aW5ncz8uZGlhZ25vc3RpY3M/LnByb2ZpbGluZ0VuYWJsZWQgJiYgdGhpcy5zZXR0aW5ncy5kaWFnbm9zdGljcy5sb2dTdW1tYXJ5T25VbmxvYWQpIHtcbiAgICAgICAgICAgIHRoaXMubG9nUGVyZm9ybWFuY2VTbmFwc2hvdCgncGx1Z2luLXVubG9hZCcpO1xuICAgICAgICB9XG4gICAgfVxufTtcblxuLy8gRXhwb3NlZCBmb3IgdGVzdHM7IE9ic2lkaWFuIGxvYWRzIG9ubHkgdGhlIGRlZmF1bHQgZXhwb3J0LlxubW9kdWxlLmV4cG9ydHMuVGFnZ2luZ01hbmFnZXIgPSBUYWdnaW5nTWFuYWdlcjtcbm1vZHVsZS5leHBvcnRzLnBsYW5QYXJhRnJvbnRtYXR0ZXIgPSBwbGFuUGFyYUZyb250bWF0dGVyO1xuIl0sCiAgIm1hcHBpbmdzIjogIjs7Ozs7O0FBQUE7QUFBQSxnQ0FBQUEsVUFBQUMsU0FBQTtBQUFBLFFBQU1DLHVCQUFOLE1BQTBCO0FBQUEsTUFDdEIsWUFBWSxVQUFVLENBQUMsR0FBRztBQUQ5QjtBQUVRLGFBQUssV0FBVSxhQUFRLFlBQVIsWUFBbUI7QUFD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QUFxQjtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUEsTUE2QnJCLHlCQUF5QjtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUEsTUE2QnpCLHVCQUF1QjtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLE1BK0J2Qix3QkFBd0I7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUEsTUFzRHhCLDJCQUEyQjtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxJQTBML0I7QUFBQSxFQUNKO0FBQUE7QUFBQTtBQUFBO0FBQUEsRUFLQSx5QkFBeUI7QUFDckIsV0FBTyxPQUFPLEtBQUssS0FBSyxTQUFTO0FBQUEsRUFDckM7QUFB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
