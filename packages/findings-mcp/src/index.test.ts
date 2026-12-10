import { expect, test } from "vitest";
import { packageName } from "./index.ts";

test("workspace smoke test", () => {
  expect(packageName).toBe("@bughound/findings-mcp");
});
