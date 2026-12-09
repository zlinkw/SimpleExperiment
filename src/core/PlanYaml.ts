import type { Tags } from "yaml";

/** Keep a relative working directory as text, matching the Worker's PyYAML. */
export function planYamlTags(tags: Tags): Tags {
    return tags.map(tag => typeof tag !== "string" && tag.tag === "tag:yaml.org,2002:float" && "test" in tag && tag.test?.test(".")
        ? { ...tag, test: /^(?=.*[0-9])[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/ } : tag);
}

export const PLAN_YAML_OPTIONS = { version: "1.1" as const, uniqueKeys: false, customTags: planYamlTags };
