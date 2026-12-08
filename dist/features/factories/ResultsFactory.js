"use strict";
/**
 * ResultsFactory — Results 工厂
 * 封装结果解析（parser preset / csv/json 解析 / leaderboard），委托给 features/Results
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DefaultResultsFactory = void 0;
exports.createResultsFactory = createResultsFactory;
function tryRequire(id) {
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return require(id);
    }
    catch {
        return undefined;
    }
}
class DefaultResultsFactory {
    opts;
    constructor(opts = {}) { this.opts = opts; }
    selectPreset(fileName, presets, text, parserConfig) {
        const mod = tryRequire("../Results");
        if (mod?.selectResultPreset)
            return mod.selectResultPreset(fileName, presets, text, parserConfig);
        const pm = tryRequire("../Results/ResultParser");
        if (pm?.selectPreset)
            return pm.selectPreset(fileName, presets, text, parserConfig);
        throw new Error("结果解析 preset 实现不可用。");
    }
    preview(text, sourceFile, preset, parserConfig = {}) {
        const effPreset = (preset ?? this.selectPreset(sourceFile, undefined, text, parserConfig));
        const mod = tryRequire("../Results");
        if (mod?.previewResultParse)
            return mod.previewResultParse(text, sourceFile, effPreset, parserConfig);
        const pm = tryRequire("../Results/ResultParser");
        if (pm?.previewParse)
            return pm.previewParse(text, sourceFile, effPreset, parserConfig);
        throw new Error("结果解析预览实现不可用。");
    }
    previewTextMetrics(text, sourceFile, opts = {}) {
        const mod = tryRequire("../Results");
        if (mod?.previewTextMetricParse)
            return mod.previewTextMetricParse(text, sourceFile, opts);
        throw new Error("文本指标解析预览实现不可用。");
    }
    parse(text, sourceFile, preset, parserConfig = {}) {
        const name = typeof sourceFile === "string" ? sourceFile : String(sourceFile?.path || "results.csv");
        const effectivePreset = preset ?? this.selectPreset(name, undefined, text, parserConfig);
        const source = typeof sourceFile === "string" ? { path: sourceFile, type: /\.json$/i.test(name) ? "json" : "csv", endpoint: "local" } : sourceFile;
        const mod = tryRequire("../Results");
        if (mod?.parseResultFile)
            return mod.parseResultFile(text, source, effectivePreset, parserConfig);
        const pm = tryRequire("../Results/ResultParser");
        if (pm?.parseFile)
            return pm.parseFile(text, source, effectivePreset, parserConfig);
        throw new Error("结果文件解析实现不可用。");
    }
    validate(records, rules) {
        const mod = tryRequire("../Results");
        if (mod?.validateResultRecords)
            return mod.validateResultRecords(records, rules);
        throw new Error("结果记录校验实现不可用。");
    }
    leaderboard(records, config, issues = []) {
        const mod = tryRequire("../Results");
        if (mod?.buildResultLeaderboard)
            return mod.buildResultLeaderboard(records, config, issues);
        throw new Error("结果排行榜构建实现不可用。");
    }
    createParser(presetId) {
        const id = presetId ?? this.opts.defaultPresetId;
        const getPreset = (name, text, cfg) => {
            if (!id)
                return this.selectPreset(name, undefined, text, cfg);
            const preset = tryRequire("../Results")?.builtInResultPresets?.find(item => item.id === id);
            if (!preset)
                throw new Error(`未知结果解析预设：${id}`);
            return preset;
        };
        return {
            presetId: id ?? "auto",
            parse: (text, sourceFile, cfg) => {
                const name = typeof sourceFile === "string" ? sourceFile : sourceFile?.["path"] ?? "results.csv";
                const preset = getPreset(name, text, cfg);
                const src = typeof sourceFile === "string" ? { path: sourceFile, type: /\.json$/i.test(name) ? "json" : "csv", endpoint: "local" } : sourceFile;
                return this.parse(text, src, preset, cfg);
            },
            preview: (text, sourceFile, cfg) => {
                return this.preview(text, sourceFile, getPreset(sourceFile, text, cfg), cfg);
            },
        };
    }
}
exports.DefaultResultsFactory = DefaultResultsFactory;
function createResultsFactory(opts) {
    return new DefaultResultsFactory(opts);
}
