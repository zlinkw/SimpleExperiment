"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PLAN_YAML_OPTIONS = void 0;
exports.planYamlTags = planYamlTags;
/** Keep a relative working directory as text, matching the Worker's PyYAML. */
function planYamlTags(tags) {
    return tags.map(tag => typeof tag !== "string" && tag.tag === "tag:yaml.org,2002:float" && "test" in tag && tag.test?.test(".")
        ? { ...tag, test: /^(?=.*[0-9])[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/ } : tag);
}
exports.PLAN_YAML_OPTIONS = { version: "1.1", uniqueKeys: false, customTags: planYamlTags };
