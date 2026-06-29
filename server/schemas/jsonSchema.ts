import { toJSONSchema, type z } from "zod";

export type JsonSchemaObject = Record<string, unknown>;

export type JsonSchemaResponseFormat = {
  type: "json_schema";
  json_schema: {
    name: string;
    strict: true;
    schema: JsonSchemaObject;
  };
};

const sanitizeSchemaName = (name: string) => {
  const sanitized = name.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
  return sanitized.length > 0 ? sanitized : "response";
};

const isObjectRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const forceNoAdditionalProperties = (schema: unknown): unknown => {
  if (Array.isArray(schema)) {
    return schema.map(forceNoAdditionalProperties);
  }

  if (!isObjectRecord(schema)) {
    return schema;
  }

  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    next[key] = forceNoAdditionalProperties(value);
  }

  const hasObjectShape = next.type === "object" || isObjectRecord(next.properties);
  if (hasObjectShape) {
    next.additionalProperties = false;
  }

  return next;
};

export const strictJsonSchema = (name: string, schema: z.ZodType): JsonSchemaObject => {
  const jsonSchema = toJSONSchema(schema, {
    target: "draft-7",
    unrepresentable: "any",
  }) as JsonSchemaObject;

  return forceNoAdditionalProperties({
    ...jsonSchema,
    title: sanitizeSchemaName(name),
  }) as JsonSchemaObject;
};

export const jsonSchemaResponseFormat = (
  name: string,
  schema: z.ZodType,
): JsonSchemaResponseFormat => ({
  type: "json_schema",
  json_schema: {
    name: sanitizeSchemaName(name),
    strict: true,
    schema: strictJsonSchema(name, schema),
  },
});
