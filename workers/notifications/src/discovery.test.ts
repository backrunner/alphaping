import { describe, expect, it } from "vitest";

import { dimensionForEvent } from "./discovery.js";

describe("notification event dimensions", () => {
  it("routes healthy transitions from degraded, down, or offline states to recovery channels", () => {
    for (const previousState of ["degraded", "down", "offline"]) {
      expect(
        dimensionForEvent({
          previous_state: previousState,
          current_state: "healthy",
          reason_code: "check_healthy",
        }),
      ).toBe("recovery");
    }
  });

  it("ignores maintenance, unknown, and non-incident healthy transitions", () => {
    expect(
      dimensionForEvent({
        previous_state: "unknown",
        current_state: "healthy",
        reason_code: "check_healthy",
      }),
    ).toBeNull();
    expect(
      dimensionForEvent({
        previous_state: "maintenance",
        current_state: "healthy",
        reason_code: "maintenance_window_ended",
      }),
    ).toBeNull();
    expect(
      dimensionForEvent({
        previous_state: "healthy",
        current_state: "maintenance",
        reason_code: "maintenance_window",
      }),
    ).toBeNull();
    expect(
      dimensionForEvent({
        previous_state: "healthy",
        current_state: "unknown",
        reason_code: "check_unknown",
      }),
    ).toBeNull();
  });

  it("routes machine threshold transitions to resource channels", () => {
    expect(
      dimensionForEvent({
        previous_state: "healthy",
        current_state: "degraded",
        reason_code: "resource_threshold",
      }),
    ).toBe("resource");
  });

  it("routes offline and check failures to availability channels", () => {
    expect(
      dimensionForEvent({
        previous_state: "healthy",
        current_state: "offline",
        reason_code: "report_timeout",
      }),
    ).toBe("availability");
    expect(
      dimensionForEvent({
        previous_state: "healthy",
        current_state: "down",
        reason_code: "check_down",
      }),
    ).toBe("availability");
  });
});
