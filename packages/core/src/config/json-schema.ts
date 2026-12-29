import * as z from "zod";

import { configSchema } from "./schema";
import { SCHEMA_URL } from "./write";

/** For autocomplete and checks in editors. */
export function configJsonSchema(): Record<string, unknown> {
  const { $schema, ...schema } = z.toJSONSchema(configSchema, { target: "draft-7", io: "input" });
  return {
    $schema,
    $id: SCHEMA_URL,
    title: "gh-stats-board config",
    ...schema,
  };
}
