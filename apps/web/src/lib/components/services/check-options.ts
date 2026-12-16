export const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].map((value) => ({
  value,
  label: value,
}));
export const responseLimits = [16_384, 65_536, 262_144].map((size) => ({
  value: String(size),
  label: `${size / 1024} KiB`,
}));
export const assertionSources = [
  { value: "header", label: "Response header" },
  { value: "jsonpath", label: "JSONPath" },
  { value: "body", label: "Response body" },
];
export const assertionOperators = [
  { value: "exists", label: "Exists" },
  { value: "equals", label: "Equals" },
  { value: "contains", label: "Contains" },
  { value: "matches", label: "RE2 matches" },
  { value: "type", label: "Type" },
  { value: "greater_than", label: "Greater than" },
  { value: "less_than", label: "Less than" },
];
export const failureStates = [
  { value: "down", label: "Fault" },
  { value: "degraded", label: "Degraded" },
];
