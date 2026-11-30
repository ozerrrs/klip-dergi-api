import Ajv from "ajv/dist/2020";
import addFormats from "ajv-formats";
import YAML from "yaml";
import { readFileSync } from "node:fs";

const openApi = YAML.parse(readFileSync("openapi.yaml", "utf-8"));

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);

const validateClipFeed = ajv.compile({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  components: openApi.components,
  $ref: "#/components/schemas/ClipFeed",
});

export function isValidClipFeed(data: unknown) {
  return validateClipFeed(data);
}

export function getClipFeedErrors() {
  return validateClipFeed.errors;
}
