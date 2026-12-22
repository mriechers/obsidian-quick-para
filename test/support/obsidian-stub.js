// Preloaded with `node --require` so that `require('obsidian')` resolves in Node.
// The obsidian npm package ships type definitions only (no runtime), and esbuild
// marks it external, so tests must supply the few classes src/ touches.
const Module = require('module');

class Plugin {
    constructor(app, manifest) {
        this.app = app;
        this.manifest = manifest;
    }
}

class Notice {
    constructor(message, timeout) {
        Notice.messages.push(message);
        this.timeout = timeout;
    }
}
Notice.messages = [];

class Modal {
    constructor(app) {
        this.app = app;
    }
}

class PluginSettingTab {
    constructor(app, plugin) {
        this.app = app;
        this.plugin = plugin;
    }
}

class Setting {}

const obsidian = { Plugin, Notice, Modal, PluginSettingTab, Setting };

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
    if (request === 'obsidian') return obsidian;
    return originalLoad.call(this, request, ...rest);
};
