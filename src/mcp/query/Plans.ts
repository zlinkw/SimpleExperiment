import * as fs from "node:fs";
import * as path from "node:path";
const { parseDocument, LineCounter, isMap, isSeq, isScalar }: typeof import("yaml") = require("../../vendor/yaml");
import type { DocumentOptions, ParseOptions, SchemaOptions, ToJSOptions } from "yaml";
import { buildExperimentMatrix } from "../../features/PlanBuilder";
import { planYamlTags } from "../../core/PlanYaml";
import { businessError, emit, queryContext, usageError } from "./Support";

export function planBuild(flags: {suite?:string;base?:string;seeds?:string}): number {
  const suite=flags.suite||"suite",baseConfig=flags.base||"config.yaml";
  const seeds=(flags.seeds===undefined?"1":flags.seeds).split(",").map(seed=>seed.trim());
  if(seeds.some(seed=>!/^[+-]?\d+$/.test(seed)))throw usageError("seeds must contain explicit integers");
  if(new Set(seeds.map(seed=>BigInt(seed).toString())).size!==seeds.length)throw usageError("seeds must not contain duplicates");
  const result=buildExperimentMatrix({suite,baseConfig,seeds,variables:[]});emit({suite,baseConfig,seeds,yaml:result.yaml});return 0;
}
export function planMatrix(fileArg:string): number {
  const file=path.isAbsolute(fileArg)?fileArg:path.resolve(queryContext().root,fileArg);
  if(!fs.existsSync(file))throw businessError(`plan file not found: ${fileArg}`);
  const result = readPlanMatrix(file);
  emit(result.preview); return 0;
}

export function readPlanMatrix(file: string, compare = false) {
  if(!fs.existsSync(file))throw businessError(`plan file not found: ${file}`);
  return parsePlanMatrix(fs.readFileSync(file,"utf8"), compare);
}

export function parsePlanMatrix(yaml: string, compare = false) {
  let document: unknown;
  const lineCounter = new LineCounter();
  const parseOptions: DocumentOptions & ParseOptions & SchemaOptions & ToJSOptions = { version: "1.1", uniqueKeys: false, mapAsMap: true, maxAliasCount: -1, intAsBigInt: true,
    customTags: tags => planYamlTags(tags).map(tag => typeof tag !== "string" && !("collection" in tag) && tag.tag === "tag:yaml.org,2002:bool" && tag.test instanceof RegExp
      ? tag.test.test("y") ? { ...tag, test: /^(?:[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/ }
        : tag.test.test("n") ? { ...tag, test: /^(?:[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/ } : tag : tag) };
  let syntax: ReturnType<typeof parseDocument>;
  try {
    syntax = parseDocument(yaml, { ...parseOptions, lineCounter });
    for (const warning of syntax.warnings) process.emitWarning(warning);
    if (syntax.errors.length) throw syntax.errors[0];
    document = syntax.toJS(parseOptions);
  }
  catch (error) { throw businessError(`PLAN_YAML_INVALID: ${error instanceof Error ? error.message : String(error)}`); }
  if (document instanceof Map && document.has("command")) {
    const plan = document;
    const matrix = plan.has("matrix") ? plan.get("matrix") : new Map();
    if (!(matrix instanceof Map)) throw businessError("PLAN_MATRIX_INVALID");
    const rawEntries = Array.from(matrix.entries());
    if (rawEntries.some(([key, values]) => typeof key !== "string" || !key || !Array.isArray(values) || !values.length)) throw businessError("PLAN_MATRIX_INVALID");
    if (rawEntries.some(([, values]) => (values as unknown[]).some(value => !["string", "number", "boolean", "bigint"].includes(typeof value))))
      throw businessError("PLAN_MATRIX_VALUE_INVALID");
    const displayValue = (value: unknown): unknown => {
      if (typeof value === "bigint") return value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)
        ? Number(value) : { yamlType: "integer", value: value.toString() };
      if (typeof value === "number" && (!Number.isFinite(value) || Object.is(value, -0)))
        return { yamlType: "float", value: Number.isNaN(value) ? "nan" : value === Infinity ? "inf" : value === -Infinity ? "-inf" : "-0.0" };
      return value;
    };
    const entries = rawEntries.map(([key, values]) => [key, (values as unknown[]).map(displayValue)] as const);
    const combinations = entries.reduce<Record<string, unknown>[]>((rows, [key, values]) =>
      rows.flatMap(row => (values as unknown[]).map(value => ({ ...row, [key]: value }))), [{}]);
    let typedCombinations: Record<string, unknown>[] | undefined, identities: string[] | undefined;
    if (compare) {
      const rawRows = rawEntries.reduce<Record<string, unknown>[]>((rows, [key, values]) =>
        rows.flatMap(row => (values as unknown[]).map(value => ({ ...row, [key]: value }))), [{}]);
      typedCombinations = rawRows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) =>
        [key, typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && !Object.is(value, -0)
          ? { yamlType: "float", value: String(value) } : displayValue(value)])));
      identities = rawRows.map(row => JSON.stringify(Object.keys(row).sort().map(key => {
        const value = row[key];
        return [key, typeof value, typeof value === "bigint" ? value.toString() :
          typeof value === "number" && !Number.isFinite(value) ? String(value) :
          typeof value === "number" && Object.is(value, -0) ? "-0" : value];
      })));
    }
    const duplicateKeys: { mapping: string; key: string; locations: { line: number; column: number }[] }[] = [];
    const visit = (node: unknown, mapping: string): void => {
      if (isMap(node)) {
        const keys = new Map<string, { line: number; column: number }[]>();
        for (const pair of node.items) {
          if (isScalar(pair.key) && typeof pair.key.value === "string" && pair.key.range) {
            const key = pair.key.value, position = lineCounter.linePos(pair.key.range[0]);
            const locations = keys.get(key) || [];
            locations.push({ line: position.line, column: position.col }); keys.set(key, locations);
            visit(pair.value, `${mapping}[${JSON.stringify(key)}]`);
          } else visit(pair.value, mapping);
        }
        for (const [key, locations] of keys) if (locations.length > 1) duplicateKeys.push({ mapping, key, locations });
      } else if (isSeq(node)) node.items.forEach((item, index) => visit(item, `${mapping}[${index}]`));
    };
    visit(syntax.contents, "$");
    const preview = { count: combinations.length, ...(typeof plan.get("plan_id") === "string" ? { planId: plan.get("plan_id") } : {}),
      ...(typeof plan.get("name") === "string" ? { name: plan.get("name") } : {}), matrix: Object.fromEntries(entries), combinations,
      ...(duplicateKeys.length ? { duplicateKeys } : {}),
      note: "参数组合预览；超出 JSON 精度的整数和特殊浮点数以 yamlType/value 表示。未校验命令、路径、资源或执行准备。" +
        (duplicateKeys.length ? " 同一映射存在重复键，按最后出现的值预览；位置见 duplicateKeys。" : "") };
    return { preview, identities, typedCombinations };
  }
  throw businessError("PLAN_FORMAT_UNSUPPORTED: PLAN 须声明实际 command；旧科研格式不再展开。");
}
