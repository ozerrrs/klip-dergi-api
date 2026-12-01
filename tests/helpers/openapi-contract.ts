import Ajv from "ajv/dist/2020";
import addFormats from "ajv-formats";
import YAML from "yaml";
import { readFileSync } from "node:fs";

const openApi = YAML.parse(readFileSync("openapi.yaml", "utf-8"));

const ajv = new Ajv({
  allErrors: true,
  strict: false,
});

addFormats(ajv);

function createValidator(schema: object) {
  return ajv.compile({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    components: openApi.components,
    ...schema,
  });
}

const validators = {
  clipFeed: createValidator({
    $ref: "#/components/schemas/ClipFeed",
  }),

  peopleList: createValidator({
    type: "array",
    items: {
      $ref: "#/components/schemas/PersonData",
    },
  }),

  personData: createValidator({
    $ref: "#/components/schemas/PersonData",
  }),

  suggestions: createValidator({
    type: "array",
    items: {
      $ref: "#/components/schemas/PersonSuggestion",
    },
  }),

  topics: createValidator({
    $ref: "#/components/schemas/TopicList",
  }),

  // 400, 404 ve 500 aynı gövdeyi döner; hepsi bununla kontrol edilir
  errorResponse: createValidator({
    $ref: "#/components/schemas/ErrorResponse",
  }),
};

export function validateOpenApi(
  schemaName: keyof typeof validators,
  data: unknown,
) {
  const validator = validators[schemaName];
  const success = validator(data);

  return {
    success,
    errors: validator.errors ?? [],
  };
}
