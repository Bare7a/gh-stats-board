import { describe, expect, test } from "bun:test";

import {
  configJsonSchema,
  configYaml,
  fullConfigYaml,
  presetConfig,
  PRESETS,
} from "@gh-stats-board/core";
import { YAML } from "bun";

import { problems } from "./helpers";

type Schema = Record<string, unknown>;

/** Only what our schema uses. Anything else throws. */
function isValid(value: unknown, schema: Schema): boolean {
  return Object.entries(schema).every(([keyword, rule]) => {
    switch (keyword) {
      case "$schema":
      case "$id":
      case "title":
      case "description":
      case "default":
      case "examples":
        return true;
      case "type":
        return typeMatches(value, rule as string);
      case "const":
        return value === rule;
      case "enum":
        return (rule as unknown[]).includes(value);
      case "anyOf":
        return (rule as Schema[]).some((option) => isValid(value, option));
      case "minimum":
        return typeof value !== "number" || value >= (rule as number);
      case "maximum":
        return typeof value !== "number" || value <= (rule as number);
      case "minLength":
        return typeof value !== "string" || value.length >= (rule as number);
      case "pattern":
        return typeof value !== "string" || new RegExp(rule as string).test(value);
      case "minItems":
        return !Array.isArray(value) || value.length >= (rule as number);
      case "maxItems":
        return !Array.isArray(value) || value.length <= (rule as number);
      case "uniqueItems":
        return !Array.isArray(value) || new Set(value).size === value.length;
      case "items":
        return (
          !Array.isArray(value) ||
          value.every((item, index) =>
            isValid(item, (Array.isArray(rule) ? rule[index] : rule) as Schema),
          )
        );
      case "additionalItems":
        return (
          rule !== false ||
          !Array.isArray(value) ||
          value.length <= (schema.items as readonly Schema[]).length
        );
      case "properties":
        return Object.entries(rule as Record<string, Schema>).every(
          ([key, property]) => !isObject(value) || !(key in value) || isValid(value[key], property),
        );
      case "required":
        return !isObject(value) || (rule as string[]).every((key) => key in value);
      case "additionalProperties": {
        const known = Object.keys(schema.properties ?? {});
        return (
          rule !== false ||
          !isObject(value) ||
          Object.keys(value).every((key) => known.includes(key))
        );
      }
      default:
        throw new Error(`The schema uses "${keyword}", which this test doesn't know`);
    }
  });
}

function typeMatches(value: unknown, type: string): boolean {
  if (type === "array") return Array.isArray(value);
  if (type === "object") return isObject(value);
  if (type === "integer") return Number.isInteger(value);
  return typeof value === type;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

describe("the JSON Schema", () => {
  const schema = configJsonSchema();
  const accepts = (yaml: string) => isValid(YAML.parse(yaml), schema);

  test("says where it lives and what it's for", () => {
    expect(schema).toMatchObject({
      $schema: "http://json-schema.org/draft-07/schema#",
      $id: "https://bare7a.github.io/gh-stats-board/schema/v1.json",
      title: "gh-stats-board config",
      required: ["version"],
      additionalProperties: false,
    });
  });

  test("describes every setting", () => {
    const missing: string[] = [];
    const visit = (node: Schema, path: string) => {
      for (const [key, property] of Object.entries(
        (node.properties ?? {}) as Record<string, Schema>,
      )) {
        if (typeof property.description !== "string") missing.push(`${path}${key}`);
        visit(property, `${path}${key}.`);
      }
      for (const option of (node.anyOf ?? []) as Schema[]) visit(option, path);
    };
    visit(schema, "");
    expect(missing).toEqual([]);
  });

  test("accepts what we write", () => {
    for (const preset of PRESETS) {
      expect(accepts(configYaml(presetConfig(preset)))).toBeTrue();
      expect(accepts(fullConfigYaml(presetConfig(preset)))).toBeTrue();
    }
  });

  // Underlining a good config is as bad as missing a mistake.
  test.each([
    "version: 1",
    "version: 1\nusername: Bare7a",
    "version: 1\nusername: a b",
    "version: 2",
    "layout: compact",
    "version: 1\nlayout: wide",
    "version: 1\nwidth: 320",
    "version: 1\nwidth: 319",
    "version: 1\nwidth: 400.5",
    "version: 1\nmetrics: false",
    "version: 1\nmetrics: true",
    "version: 1\nmetrics: []",
    "version: 1\nmetrics: [stars, stars]",
    "version: 1\nmetrics: [karma]",
    "version: 1\ncount_private: true",
    "version: 1\ncount_private: commits",
    "version: 1\nicons: sections",
    "version: 1\nicons: 1",
    "version: 1\nlanguages: {}",
    "version: 1\nlanguages:\n  limit: 0",
    "version: 1\nlanguages:\n  exclude: ['']",
    "version: 1\nexclude_repositories: [a/b]",
    "version: 1\ntheme:\n  dark:\n    accent: '#FFF'",
    "version: 1\ntheme:\n  dark:\n    accent: '#FFFF'",
    "version: 1\ntheme:\n  dark:\n    accent: white",
    "version: 1\ntheme:\n  dark:\n    graph: ['#000', '#111', '#222', '#333', '#444']",
    "version: 1\ntheme:\n  dark:\n    graph: ['#000']",
    "version: 1\noutput:\n  dark: a.svg",
    "version: 1\noutput:\n  dark: a.png",
    "version: 1\nnope: 1",
    "version: 1\ncontributions:\n  show: [graph]\n  size: 1",
  ])("agrees with the parser on %j", (yaml) => {
    expect(accepts(yaml)).toBe(problems(yaml).length === 0);
  });
});
